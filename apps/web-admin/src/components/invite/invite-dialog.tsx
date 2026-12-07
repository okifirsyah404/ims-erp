import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from '@/components/toast';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, EMAIL_RE, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import { Switch } from '@ims-erp/ui/components/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import {
	employmentTypeLabels,
	employmentTypeNames,
	parseInviteSheet,
	MAX_INVITE_SHEET_ROWS,
	type TInviteSheetError,
} from '@ims-erp/common';
import {
	BULK_INVITE_LIMIT,
	parseBulkInviteRows,
	sendInvitations,
	downloadInvitationTemplate,
	type TBulkInviteError,
	type TBulkInviteResult,
	type TInviteInput,
} from '@/lib/admin-api';
import {
	sendOrgInvitations,
	downloadOrgInvitationTemplate,
} from '@/lib/org-invitation-api';
import { useGrantableOrgRoles } from '@/lib/use-caller-org-roles';
import { RoleCombobox } from './role-combobox';

/** `admin` = `/admin/users` endpoints; `org` = organization endpoints. */
export type TInviteMode = 'admin' | 'org';

/**
 * Invitation dialog, shared by the two entry points.
 *
 * @remarks
 * K12 (PH-UNDANG): this ERP serves a single organization, so the dialog never
 * asks for one. Every invitee joins `organizationId` (the active organization)
 * and needs at least one role; bulk rows read `email, name, role` in both
 * modes, and a spreadsheet `organizationSlug` cell is ignored. The mode only
 * selects the endpoints (`/admin/invitations` vs the organization surface).
 *
 * The dialog is UX only; the backend re-validates every row, re-checks the
 * caller's permission, and fills the single organization itself when a
 * request omits it.
 *
 * P7-6 pattern (U-7g, F101): the single invite marks e-mail, name and role
 * with `*` and words a missing or wrong one under its field (summed up at the
 * top, cursor on the first); bulk and file problems sit under their input;
 * a refused request stays on the dialog instead of only in a toast.
 */
export function InviteDialog({
	mode,
	organizationId,
	open,
	onOpenChange,
	onInvited,
}: {
	mode: TInviteMode;
	/** The organization every invitee joins (the active, single organization). */
	organizationId?: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onInvited: () => void;
}) {
	const isAdmin = mode === 'admin';
	const [email, setEmail] = useState('');
	const [name, setName] = useState('');
	// P7-4: several roles per invite; starts empty (the base `member` role is
	// added by the backend and is never picked here).
	const [organizationRoles, setOrganizationRoles] = useState<string[]>([]);
	const [bulk, setBulk] = useState('');
	const [fileRows, setFileRows] = useState<TInviteInput[] | null>(null);
	const [fileErrors, setFileErrors] = useState<string[]>([]);
	const [report, setReport] = useState<string[] | null>(null);
	const [singleErrors, setSingleErrors] = useState<TFormErrors>({});
	const [bulkError, setBulkError] = useState<string | null>(null);
	const [fileError, setFileError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	// Rows the bulk parser rejected before sending (PH-UNDANG-F4): kept until
	// the batch answers, so a clean server summary cannot hide them.
	const skippedRows = useRef<string[]>([]);
	// Permanent vs. temporary employee. Applies to every tab: single, bulk and
	// file rows all create an employee record, and a sheet row without its own
	// `employmentType` cell falls back to this.
	const [isPermanent, setIsPermanent] = useState(true);
	const employmentType = isPermanent ? 'permanent' : 'contract';
	const { t, i18n } = useTranslation(['admin', 'common']);

	// The caller's membership in the single organization governs which roles
	// the dropdown offers.
	const { roles: grantableRoles } = useGrantableOrgRoles(organizationId ?? null);

	// Derived, not synced in an effect: the grantable list loads after the
	// dialog opens, so the *effective* roles are clamped at render time.
	const effectiveRoles = organizationRoles.filter((role) =>
		(grantableRoles as readonly string[]).includes(role),
	);

	const send = useMutation({
		mutationFn: (input: TInviteInput | TInviteInput[]) =>
			isAdmin
				? // The header carries the guard's organization context; the
					// invite's own organization travels in the body.
					sendInvitations(organizationId ?? '', input)
				: sendOrgInvitations(organizationId ?? '', input),
		onSuccess: (result) => {
			// Bulk returns a per-row summary; single returns the invitation.
			const bulkResult = result as TBulkInviteResult | undefined;
			if (bulkResult?.results) {
				const skipped = skippedRows.current;
				skippedRows.current = [];
				const failures = [
					...skipped,
					...bulkResult.results
						.filter((row) => !row.ok)
						.map((row) => (row.ok ? '' : `${row.email}: ${row.error}`))
						.filter(Boolean),
				];
				if (failures.length > 0) {
					setReport(failures);
					toast.error(
						t('invite.sentMixed', {
							succeeded: bulkResult.succeeded,
							failed: bulkResult.failed + skipped.length,
						}),
					);
				} else {
					toast.success(t('invite.sentBulk', { count: bulkResult.succeeded }));
					setReport(null);
					reset();
					onOpenChange(false);
				}
			} else {
				toast.success(t('invite.sent'));
				setReport(null);
				reset();
				onOpenChange(false);
			}
			onInvited();
		},
		onError: (error: Error) => {
			const skipped = skippedRows.current;
			skippedRows.current = [];
			setReport(skipped.length > 0 ? skipped : null);
			// Kept on the dialog, not only in a toast that disappears (F101).
			setFormMessage(error.message);
		},
	});

	function reset() {
		setEmail('');
		setName('');
		setOrganizationRoles([]);
		setBulk('');
		setFileRows(null);
		setFileErrors([]);
		setSingleErrors({});
		setBulkError(null);
		setFileError(null);
		setFormMessage(null);
	}

	function submitSingle() {
		setFormMessage(null);
		const found: TFormErrors = {
			'invite-email': !email.trim()
				? t('invite.emailRequired')
				: !EMAIL_RE.test(email.trim())
					? t('common:formError.invalidFormatExample', { label: t('invite.email'), example: 'nama@perusahaan.co.id' })
					: undefined,
			// `name` is required by the backend contract (it greets the
			// invitee and prefills their profile).
			'invite-name': name.trim() ? undefined : t('invite.nameRequired'),
			// Every invitee joins the single organization, so a role is required.
			'invite-roles': effectiveRoles.length > 0 ? undefined : t('invite.roleRequired'),
		};
		if (!acceptOrFocus(found, setSingleErrors)) return;
		setReport(null);
		send.mutate({
			email: email.trim(),
			name: name.trim(),
			organizationId,
			organizationRoles: effectiveRoles,
			// Every invitation creates an employee record, so the switch
			// always applies.
			employmentType,
		});
	}

	/** Uploaded sheet problems in the UI language (PH-UNDANG-F8). */
	function formatSheetError(error: TInviteSheetError): string {
		const value = error.value ?? '';
		switch (error.code) {
			case 'emailRequired':
				return t('invite.rowError.emailRequired', { row: error.row });
			case 'emailInvalid':
				return t('invite.rowError.emailInvalid', { row: error.row, value });
			case 'nameRequired':
				return t('invite.rowError.nameRequired', { row: error.row });
			case 'duplicateEmail':
				return t('invite.rowError.duplicateEmail', { row: error.row, value });
			case 'unknownRole':
				return t('invite.rowError.unknownRole', { row: error.row, role: value });
			case 'roleNotAllowed':
				return t('invite.rowError.roleNotAllowed', { row: error.row, roles: value });
			case 'unknownEmploymentType':
				return t('invite.rowError.unknownEmploymentType', {
					row: error.row,
					value,
					types: employmentTypeNames.join(', '),
				});
		}
	}

	/** Bulk parse problems in the UI language (ERP-0212). */
	function formatBulkError(error: TBulkInviteError): string {
		switch (error.key) {
			case 'empty':
				return t('invite.rowError.empty');
			case 'tooMany':
				return t('invite.rowError.tooMany', { count: error.count, max: error.max });
			case 'noEmail':
				return t('invite.rowError.noEmail', { row: error.row, line: error.line });
			case 'unknownOrganization':
				return t('invite.rowError.unknownOrganization', { row: error.row, code: error.code });
			case 'unknownRole':
				return t('invite.rowError.unknownRole', { row: error.row, role: error.role });
			case 'noRole':
				return t('invite.rowError.noRole', { row: error.row });
			case 'roleNotAllowed':
				return t('invite.rowError.roleNotAllowed', { row: error.row, roles: error.roles });
		}
	}

	function submitBulk() {
		// `org` row format (`email, name, role`) in both modes: there is no
		// organization code to paste any more (K12).
		const { rows, rowErrors, error } = parseBulkInviteRows(bulk, {
			mode: 'org',
			organizationId,
			organizationRoles: effectiveRoles,
			allowedRoles: grantableRoles,
			employmentType,
			formatError: formatBulkError,
		});
		setFormMessage(null);
		if (error) {
			setBulkError(error);
			focusControl('invite-bulk');
			return;
		}
		// Row-level failures are reported alongside the batch summary, so a
		// single bad code does not discard the rows that parsed cleanly.
		setReport(rowErrors.length > 0 ? rowErrors : null);
		if (rows.length === 0) {
			setBulkError(rowErrors[0] ?? t('invite.rowsEmpty'));
			focusControl('invite-bulk');
			return;
		}
		setBulkError(null);
		skippedRows.current = rowErrors;
		send.mutate(rows);
	}

	async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		if (!file) return;
		setFileRows(null);
		setFileErrors([]);
		if (file.size > 1024 * 1024) {
			setFileErrors([t('invite.fileTooLarge')]);
			return;
		}
		try {
			const buffer = new Uint8Array(await file.arrayBuffer());
			// `allowedRoles` is the same ladder the dropdown uses: the sheet
			// parser reports a disallowed role as a per-row error instead of
			// sending a request the backend will reject.
			const parsed = parseInviteSheet(file.name, buffer, {
				allowedRoles: grantableRoles,
			});
			if (parsed.rows.length === 0 && parsed.errors.length === 0) {
				setFileErrors([t('invite.fileEmpty')]);
				return;
			}
			const errors = parsed.errors.map(formatSheetError);
			// Every row joins the single organization (K12); a sheet's
			// `organizationSlug` cell is ignored. Backend re-validates everything.
			const rows: TInviteInput[] = parsed.rows.flatMap((row) => {
				// Sheet cells carry pipe-separated roles ('sales|warehouse');
				// empty falls back to the dialog defaults.
				const roles = row.role
					? row.role.split('|').map((r) => r.trim()).filter(Boolean)
					: effectiveRoles;
				// P7-4: every row needs at least one role (the sheet cell or the
				// default roles picked on the bulk tab).
				if (roles.length === 0) {
					errors.push(
						t('invite.fileRowError', {
							row: row.row,
							message: t('invite.roleRequired'),
						}),
					);
					return [];
				}
				return [
					{
						email: row.email,
						name: row.name,
						organizationId,
						organizationRoles: roles,
						// A row may override the switch (spreadsheet column).
						employmentType: row.employmentType ?? employmentType,
					},
				];
			});
			setFileRows(rows);
			setFileErrors(errors);
		} catch (error) {
			setFileErrors([
				error instanceof Error ? error.message : t('invite.fileUnreadable'),
			]);
		}
	}

	async function downloadTemplate(format: 'xlsx' | 'csv') {
		try {
			const download = isAdmin
				? downloadInvitationTemplate(format)
				: downloadOrgInvitationTemplate(organizationId ?? '', format);
			await download;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}

	function submitFile() {
		setFormMessage(null);
		if (!fileRows || fileRows.length === 0) {
			setFileError(t('invite.fileEmpty'));
			focusControl('invite-file');
			return;
		}
		setFileError(null);
		setReport(null);
		// File rows with errors are listed under the input before sending.
		skippedRows.current = [];
		send.mutate(fileRows);
	}

	/**
	 * Multi-role picker, restricted to what the caller may actually assign.
	 *
	 * @remarks
	 * `grantableRoles` comes from the shared ladder
	 * (`grantableOrganizationRoles`): `owner` and the base `member` role never
	 * appear, and only an owner sees `hr`. The backend enforces the same rule,
	 * so hiding an option here is UX, not the boundary.
	 */
	const roleSelect = (id: string, placeholder: string, invalid = false) => (
		<>
			<RoleCombobox
				id={id}
				roles={grantableRoles}
				value={effectiveRoles}
				onChange={setOrganizationRoles}
				placeholder={placeholder}
				invalid={invalid}
			/>
			<p className='text-xs text-muted-foreground'>{t('invite.roleHint')}</p>
		</>
	);

	/**
	 * Permanent/temporary switch for the employee record every org invite
	 * creates. One switch, above the tabs, so all three input modes agree.
	 */
	const employmentSwitch = (
		<Field orientation='horizontal' className='items-center justify-between rounded-lg border p-3'>
			<div className='flex flex-col gap-0.5'>
				<FieldLabel htmlFor='invite-employment-type'>
					{t('invite.permanentEmployee')}
				</FieldLabel>
				<p className='text-xs text-muted-foreground'>
					{t('invite.permanentEmployeeHint')}
				</p>
			</div>
			<div className='flex items-center gap-2'>
				<span className='text-xs text-muted-foreground'>
					{employmentTypeLabels[isPermanent ? 'permanent' : 'contract'][
						i18n.language.startsWith('id') ? 'id' : 'en'
					]}
				</span>
				<Switch
					id='invite-employment-type'
					checked={isPermanent}
					onCheckedChange={(checked) => setIsPermanent(checked)}
				/>
			</div>
		</Field>
	);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<ScrollDialogContent className='sm:max-w-2xl'>
				<DialogHeader>
					<DialogTitle>{t('invite.title')}</DialogTitle>
					<DialogDescription>{t('invite.description')}</DialogDescription>
					<p className='text-xs text-muted-foreground'>{t('invite.organizationAuto')}</p>
				</DialogHeader>

				<FormErrorSummary items={[]} formMessage={formMessage} />

				{employmentSwitch}

				<Tabs defaultValue='single'>
					<TabsList>
						<TabsTrigger value='single'>{t('invite.single')}</TabsTrigger>
						<TabsTrigger value='bulk'>{t('invite.bulk')}</TabsTrigger>
						<TabsTrigger value='file'>{t('invite.file')}</TabsTrigger>
					</TabsList>

					<TabsContent value='single' className='pt-4'>
						<form
							noValidate
							className='flex flex-col gap-4'
							onSubmit={(event) => {
								event.preventDefault();
								submitSingle();
							}}
						>
							<RequiredLegend />
							<FormErrorSummary items={summaryItems(singleErrors)} />
							<FieldGroup>
								<FormField id='invite-email' label={t('invite.email')} required error={singleErrors['invite-email']}>
									<Input
										id='invite-email'
										type='email'
										autoComplete='off'
										placeholder={t('invite.emailPlaceholder')}
										aria-invalid={Boolean(singleErrors['invite-email'])}
										value={email}
										onChange={(event) => setEmail(event.target.value)}
									/>
								</FormField>
								<FormField id='invite-name' label={t('invite.name')} required error={singleErrors['invite-name']}>
									<Input
										id='invite-name'
										placeholder={t('invite.namePlaceholder')}
										aria-invalid={Boolean(singleErrors['invite-name'])}
										value={name}
										onChange={(event) => setName(event.target.value)}
									/>
								</FormField>
								<FormField id='invite-roles' label={t('invite.role')} required error={singleErrors['invite-roles']}>
									{roleSelect('invite-roles', t('invite.rolePlaceholder'), Boolean(singleErrors['invite-roles']))}
								</FormField>
							</FieldGroup>
							<DialogFooter className='mt-2'>
								<Button
									type='button'
									variant='outline'
									onClick={() => onOpenChange(false)}
									disabled={send.isPending}
								>
									{t('common:action.cancel')}
								</Button>
								<Button type='submit' disabled={send.isPending}>
									{t('invite.send')}
								</Button>
							</DialogFooter>
						</form>
					</TabsContent>

					<TabsContent value='bulk' className='pt-4'>
						<FieldGroup>
							<Field data-invalid={bulkError ? true : undefined}>
								<FieldLabel htmlFor='invite-bulk' required>
									{t('invite.rows', { max: BULK_INVITE_LIMIT })}
								</FieldLabel>
								<Textarea
									id='invite-bulk'
									className='min-h-40 font-mono text-xs'
									placeholder={t('invite.rowsPlaceholder')}
									aria-invalid={Boolean(bulkError)}
									value={bulk}
									onChange={(event) => setBulk(event.target.value)}
								/>
								{bulkError && <FieldError>{bulkError}</FieldError>}
								<p className='text-xs text-muted-foreground'>
									<Trans
										t={t}
										i18nKey='invite.rowsHint'
										components={{ code: <code />, strong: <strong /> }}
									/>
								</p>
							</Field>
							<Field>
								<FieldLabel htmlFor='invite-default-roles' optional>
									{t('invite.defaultRole')}
								</FieldLabel>
								{roleSelect('invite-default-roles', t('invite.defaultRolePlaceholder'))}
							</Field>
						</FieldGroup>
						<DialogFooter className='mt-6'>
							<Button
								variant='outline'
								onClick={() => onOpenChange(false)}
								disabled={send.isPending}
							>
								{t('common:action.cancel')}
							</Button>
							<Button onClick={submitBulk} disabled={send.isPending}>
								{t('invite.sendBulk')}
							</Button>
						</DialogFooter>
					</TabsContent>

					<TabsContent value='file' className='pt-4'>
						<FieldGroup>
							<Field data-invalid={fileError ? true : undefined}>
								<FieldLabel htmlFor='invite-file' required>
									{t('invite.fileLabel', { max: MAX_INVITE_SHEET_ROWS })}
								</FieldLabel>
								<Input
									id='invite-file'
									type='file'
									accept='.csv,.xlsx,.xls'
									aria-invalid={Boolean(fileError)}
									onChange={(event) => void handleFile(event)}
								/>
								{fileError && <FieldError>{fileError}</FieldError>}
								<p className='text-xs text-muted-foreground'>
									<Trans
										t={t}
										i18nKey='invite.fileHint'
										components={{ code: <code /> }}
									/>
								</p>
								<div className='flex gap-2'>
									<Button
										type='button'
										variant='outline'
										size='sm'
										onClick={() => void downloadTemplate('xlsx')}
									>
										{t('invite.downloadTemplateXlsx')}
									</Button>
									<Button
										type='button'
										variant='outline'
										size='sm'
										onClick={() => void downloadTemplate('csv')}
									>
										{t('invite.downloadTemplateCsv')}
									</Button>
								</div>
							</Field>
							{fileRows && fileRows.length > 0 && (
								<p className='text-sm'>
									{t('invite.fileReady', { count: fileRows.length })}
								</p>
							)}
							{fileErrors.length > 0 && (
								<div className='max-h-40 overflow-auto rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive'>
									{fileErrors.map((line) => (
										<div key={line}>{line}</div>
									))}
								</div>
							)}
						</FieldGroup>
						<DialogFooter className='mt-6'>
							<Button
								variant='outline'
								onClick={() => onOpenChange(false)}
								disabled={send.isPending}
							>
								{t('common:action.cancel')}
							</Button>
							<Button onClick={submitFile} disabled={send.isPending}>
								{t('invite.sendBulk')}
							</Button>
						</DialogFooter>
					</TabsContent>
				</Tabs>

				{report && report.length > 0 && (
					<div className='mt-2 max-h-40 overflow-auto rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive'>
						{report.map((line) => (
							<div key={line}>{line}</div>
						))}
					</div>
				)}
			</ScrollDialogContent>
		</Dialog>
	);
}
