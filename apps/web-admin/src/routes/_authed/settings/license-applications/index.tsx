import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { Field, FieldGroup } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	APPLICATION_SOURCES,
	applicationsQueryOptions,
	createApplication,
	restoreApplication,
	retireApplication,
	type TApplicationSource,
	type TLicensableApplication,
	updateApplication,
} from '@/lib/license-api';
import { usePermission } from '@/lib/use-permission';

/** `/settings/license-applications` — the applications licenses are sold for (company-wide master data, WA-3-1). */
export const Route = createFileRoute('/_authed/settings/license-applications/')({
	component: ApplicationsPage,
});

function ApplicationsPage() {
	const { t } = useTranslation(['licensing', 'common']);
	const queryClient = useQueryClient();
	const canManage = usePermission('license.create');
	const [showRetired, setShowRetired] = useState(false);
	const { data, isPending, isError, error } = useQuery(applicationsQueryOptions(showRetired));
	const [editing, setEditing] = useState<TLicensableApplication | 'new' | null>(null);
	const [busy, setBusy] = useState(false);

	const open = (app: TLicensableApplication | 'new') => setEditing(app);
	const run = async (work: () => Promise<unknown>) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['licenses', 'applications'] });
			toast.success(t('licensing:applications.saved'));
			setEditing(null);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	// `open` and `run` are re-created every render and only close over state setters.
	const columns = useMemo<ColumnDef<DataTableFeatures, TLicensableApplication, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('licensing:field.code'),
				meta: { cellClassName: 'font-medium' },
			},
			{
				id: 'name',
				header: t('licensing:field.name'),
				cell: ({ row }) => (
					<>
						{row.original.name}
						{row.original.status === 'retired' && (
							<Badge variant='outline' className='ml-2'>
								{t('licensing:applications.retired')}
							</Badge>
						)}
						{row.original.description && (
							<div className='max-w-96 truncate text-xs text-muted-foreground'>
								{row.original.description}
							</div>
						)}
					</>
				),
			},
			{
				id: 'vendor',
				header: t('licensing:field.vendor'),
				cell: ({ row }) => row.original.vendor ?? '—',
			},
			{
				id: 'source',
				header: t('licensing:field.source'),
				cell: ({ row }) => t(`licensing:source.${row.original.source}`),
			},
			{
				id: 'actions',
				header: () => t('common:action.actions'),
				meta: { align: 'right', cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => {
					const active = row.original.status === 'active';
					return (
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{
									key: 'edit',
									label: t('licensing:action.edit'),
									icon: Pencil,
									hidden: !canManage,
									onSelect: () => open(row.original),
								},
								{
									key: 'retire',
									label: t('licensing:applications.retire'),
									icon: Archive,
									destructive: true,
									disabled: busy,
									hidden: !canManage || !active,
									onSelect: () => void run(() => retireApplication(row.original.id)),
								},
								{
									key: 'restore',
									label: t('licensing:applications.restore'),
									icon: RotateCcw,
									disabled: busy,
									hidden: !canManage || active,
									onSelect: () => void run(() => restoreApplication(row.original.id)),
								},
							]}
						/>
					);
				},
			},
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps -- open/run only close over state setters
		[busy, canManage, t],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('licensing:applications.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('licensing:applications.description')}</p>
				</div>
				{canManage && (
					<Button onClick={() => open('new')}>
						<Plus data-icon='inline-start' />
						{t('licensing:applications.new')}
					</Button>
				)}
			</div>
			<Field className='w-52'>
				<FieldLabel htmlFor='applications-visibility'>{t('licensing:applications.visibility')}</FieldLabel>
				<Select
					value={showRetired ? 'all' : 'active'}
					onValueChange={(value: string | null) => setShowRetired(value === 'all')}
				>
					<SelectTrigger id='applications-visibility' className='w-full'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='active'>{t('licensing:applications.activeOnly')}</SelectItem>
						<SelectItem value='all'>{t('licensing:applications.includeRetired')}</SelectItem>
					</SelectContent>
				</Select>
			</Field>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.length === 0 ? (
					<EmptyState title={t('licensing:applications.empty')} />
				) : (
					<DataTable columns={columns} data={data ?? []} loading={isPending} getRowId={(row) => row.id} sortable />
				)}
			</DataTableCard>

			{editing !== null && (
				<ApplicationDialog
					application={editing === 'new' ? null : editing}
					onClose={() => setEditing(null)}
					onSaved={async () => {
						await queryClient.invalidateQueries({ queryKey: ['licenses', 'applications'] });
						toast.success(t('licensing:applications.saved'));
						setEditing(null);
					}}
				/>
			)}
		</div>
	);
}

/**
 * Add or edit a licensable application (U-7c, F57/F58), P7-6 pattern: name
 * first, then code; both required and checked on submit (Save is never
 * disabled for empty fields); a refused save stays on the dialog. Mounted
 * only while open, so every opening starts from `application` or empty.
 */
function ApplicationDialog({
	application,
	onClose,
	onSaved,
}: {
	application: TLicensableApplication | null;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useTranslation(['licensing', 'common']);
	const [code, setCode] = useState(application?.code ?? '');
	const [name, setName] = useState(application?.name ?? '');
	const [vendor, setVendor] = useState(application?.vendor ?? '');
	const [source, setSource] = useState<TApplicationSource>(application?.source ?? 'third_party');
	const [description, setDescription] = useState(application?.description ?? '');
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	/** B-14 (T-3): an application with a contract or an API key keeps its code and source. */
	const locked = application?.inUse === true;

	function validate(): TFormErrors {
		const codeLabel = t('licensing:field.code');
		return {
			'app-name': name.trim() ? undefined : t('common:formError.required', { label: t('licensing:field.name') }),
			'app-code': !code.trim()
				? t('common:formError.required', { label: codeLabel })
				: !/^[A-Za-z0-9._-]+$/.test(code.trim())
					? t('common:formError.invalidFormatExample', { label: codeLabel, example: 'ACCESS-PRO' })
					: undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(next) => !next && onClose()}>
			<DialogContent>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={async (event) => {
						event.preventDefault();
						setFormMessage(null);
						if (!acceptOrFocus(validate(), setErrors)) return;
						const input = {
							code: code.trim(),
							name: name.trim(),
							vendor: vendor.trim() || null,
							source,
							description: description.trim() || null,
						};
						setBusy(true);
						try {
							await (application ? updateApplication(application.id, input) : createApplication(input));
							await onSaved();
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{application ? t('licensing:applications.edit') : t('licensing:applications.new')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup>
						<FormField id='app-name' label={t('licensing:field.name')} required error={errors['app-name']}>
							<Input
								id='app-name'
								maxLength={200}
								aria-invalid={Boolean(errors['app-name'])}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
						</FormField>
						<FormField
							id='app-code'
							label={t('licensing:field.code')}
							required
							description={locked ? t('licensing:applications.codeLocked') : t('licensing:applications.codeHint')}
							error={errors['app-code']}
						>
							<Input
								id='app-code'
								maxLength={32}
								disabled={locked}
								aria-invalid={Boolean(errors['app-code'])}
								value={code}
								onChange={(event) => setCode(event.target.value)}
							/>
						</FormField>
						<FormField id='app-vendor' label={t('licensing:field.vendor')} optional>
							<Input id='app-vendor' maxLength={200} value={vendor} onChange={(event) => setVendor(event.target.value)} />
						</FormField>
						<FormField id='app-source' label={t('licensing:field.source')} required>
							<Select disabled={locked} value={source} onValueChange={(value: string | null) => setSource(value as TApplicationSource)}>
								<SelectTrigger id='app-source' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{APPLICATION_SOURCES.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`licensing:source.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='app-description' label={t('licensing:field.description')} optional>
							<Textarea id='app-description' rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
						</FormField>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy}>
							{busy ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
