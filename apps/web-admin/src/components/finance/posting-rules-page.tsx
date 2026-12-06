import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import {
	Dialog,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Archive, Pencil, Plus, Route as RouteIcon } from 'lucide-react';
import { RowActions } from '@/components/data-table/row-actions';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { useConfirm } from '@/components/confirm-dialog';
import type { TItemKind } from '@/lib/asset-api';
import { toast } from '@/components/toast';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { focusControl } from '@/lib/form-validation';
import {
	archivePostingRule,
	createPostingRule,
	POSTING_DISCRIMINATORS,
	POSTING_EVENT_TYPES,
	POSTING_ROLES,
	postingRulesQueryOptions,
	type TPostingDiscriminator,
	type TPostingEventType,
	type TPostingRole,
	type TPostingRule,
	updatePostingRule,
} from '@/lib/finance-api';
import { usePermission } from '@/lib/use-permission';
import { AccountCombobox } from './account-combobox';
import { POSTABLE_ACCOUNT_FILTER, accountLabel, useAccountLabels } from './account-picker';

const NONE = 'none';

/** Field errors of the rule dialog, by control id. */
type TRuleErrors = Partial<Record<'rule-disc-value' | 'rule-account', string>>;

/** RF-31: extra guidance shown under the role field for roles that need it (M09-8). */
const ROLE_HINTS: Partial<
	Record<
		TPostingRole,
		| 'finance:postingRules.roleHint.bad_debt_expense'
		| 'finance:postingRules.roleHint.bad_debt_allowance'
		| 'finance:postingRules.roleHint.capitalization_counterpart'
		| 'finance:postingRules.roleHint.investor_capital'
		| 'finance:postingRules.roleHint.investor_loan_payable'
		| 'finance:postingRules.roleHint.investor_project_fund'
		| 'finance:postingRules.roleHint.investor_loan_return_expense'
		| 'finance:postingRules.roleHint.project_fund_share_expense'
		| 'finance:postingRules.roleHint.profit_distribution'
		| 'finance:postingRules.roleHint.profit_share_payable'
	>
> = {
	bad_debt_expense: 'finance:postingRules.roleHint.bad_debt_expense',
	bad_debt_allowance: 'finance:postingRules.roleHint.bad_debt_allowance',
	capitalization_counterpart: 'finance:postingRules.roleHint.capitalization_counterpart',
	// M11-4: the investor roles and their proposed default accounts.
	investor_capital: 'finance:postingRules.roleHint.investor_capital',
	investor_loan_payable: 'finance:postingRules.roleHint.investor_loan_payable',
	investor_project_fund: 'finance:postingRules.roleHint.investor_project_fund',
	investor_loan_return_expense: 'finance:postingRules.roleHint.investor_loan_return_expense',
	project_fund_share_expense: 'finance:postingRules.roleHint.project_fund_share_expense',
	profit_distribution: 'finance:postingRules.roleHint.profit_distribution',
	profit_share_payable: 'finance:postingRules.roleHint.profit_share_payable',
};

/**
 * Posting rules (ERP-0128): the account each business-event role posts to.
 * The server resolves the most specific active rule; this page lists them,
 * remaps an account, adds refinements and archives rules.
 */
export function PostingRulesPage() {
	const { t } = useTranslation(['finance', 'common']);
	const confirm = useConfirm();
	const queryClient = useQueryClient();
	const canRead = usePermission('posting_rule.read');
	const canUpdate = usePermission('posting_rule.update');
	const [showInactive, setShowInactive] = useState(false);
	const [dialog, setDialog] = useState<{ rule: TPostingRule | null } | null>(null);

	const { data, isPending, isError, error } = useQuery({
		...postingRulesQueryOptions({ includeInactive: showInactive }),
		enabled: canRead,
	});
	const ruleAccountIds = useMemo(() => (data ?? []).map((rule) => rule.accountId), [data]);
	const accountById = useAccountLabels(ruleAccountIds);

	const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['posting-rules'] });
	const archive = useMutation({
		mutationFn: (id: string) => archivePostingRule(id),
		onSuccess: () => {
			toast.success(t('finance:postingRules.archived'));
			invalidate();
		},
		onError: (e: Error) => toast.error(e.message),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TPostingRule, CellData>[]>(() => {
		// U-12: refinement values that are closed vocabularies (asset kind, payment
		// method) are shown by their label, not the stored code ("vehicle", "cash").
		const discriminatorValueLabel = (type: string, value: string): string => {
			if (type === 'item_kind') return t(`assets:itemKind.${value as TItemKind}`, { defaultValue: value });
			if (type === 'payment_method') return t(`finance:method.${value as 'bank_transfer' | 'cash' | 'card' | 'e_wallet' | 'cheque'}`, { defaultValue: value });
			return value;
		};
		const base: ColumnDef<DataTableFeatures, TPostingRule, CellData>[] = [
			{
				id: 'role',
				header: t('finance:postingRules.role'),
				cell: ({ row }) => t(`finance:postingRules.role.${row.original.role}`),
			},
			{
				id: 'event',
				header: t('finance:postingRules.eventType'),
				cell: ({ row }) => t(`finance:postingRules.event.${row.original.eventType}`),
			},
			{
				id: 'discriminator',
				header: t('finance:postingRules.discriminator'),
				cell: ({ row }) =>
					row.original.discriminatorType === ''
						? t('finance:common.none')
						: `${t(`finance:postingRules.discriminator.${row.original.discriminatorType}`)}: ${discriminatorValueLabel(row.original.discriminatorType, row.original.discriminatorValue)}`,
			},
			{
				id: 'account',
				header: t('finance:postingRules.account'),
				cell: ({ row }) => {
					const account = accountById.get(row.original.accountId);
					return (
						<div className='flex items-center gap-2'>
							<span className='font-mono text-xs'>
								{account ? accountLabel(account) : row.original.accountId}
							</span>
							{row.original.isActive ? null : <Badge variant='outline'>{t('finance:postingRules.inactive')}</Badge>}
						</div>
					);
				},
			},
		];
		if (!canUpdate) return base;
		return [
			...base,
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						disabled={archive.isPending}
						actions={[
							{
								key: 'edit',
								label: t('finance:postingRules.edit'),
								icon: Pencil,
								onSelect: () => setDialog({ rule: row.original }),
							},
							{
								key: 'archive',
								label: t('finance:postingRules.archive'),
								icon: Archive,
								destructive: true,
								onSelect: async () => {
									if (await confirm({ title: t('finance:postingRules.archiveConfirm'), destructive: true })) {
										void archive.mutateAsync(row.original.id);
									}
								},
							},
						]}
					/>
				),
			},
		];
	}, [accountById, archive, canUpdate, confirm, t]);

	if (!canRead) {
		return <EmptyState icon={RouteIcon} title={t('finance:postingRules.title')} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div className='flex items-start justify-between gap-4'>
				<div>
					<h1 className='text-xl font-semibold'>{t('finance:postingRules.title')}</h1>
					<p className='text-muted-foreground text-sm'>{t('finance:postingRules.description')}</p>
				</div>
			</div>
			<div className='flex items-center gap-2'>
				<Checkbox
					id='posting-rules-inactive'
					checked={showInactive}
					onCheckedChange={(checked) => setShowInactive(checked === true)}
				/>
				<FieldLabel htmlFor='posting-rules-inactive'>{t('finance:postingRules.showInactive')}</FieldLabel>
			</div>
			<DataTableCard
				title={t('finance:postingRules.title')}
				action={
					canUpdate ? (
						<Button size='sm' onClick={() => setDialog({ rule: null })}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:postingRules.create')}
						</Button>
					) : null
				}
			>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && (data?.length ?? 0) === 0 ? (
					<EmptyState icon={RouteIcon} title={t('finance:postingRules.empty')} />
				) : (
					<DataTable columns={columns} data={data ?? []} loading={isPending} getRowId={(row) => row.id} />
				)}
			</DataTableCard>
			{dialog ? (
				<PostingRuleDialog
					rule={dialog.rule}
					onClose={() => setDialog(null)}
					onSaved={() => {
						setDialog(null);
						invalidate();
					}}
				/>
			) : null}
		</div>
	);
}

/**
 * Add a posting rule or change the account of one (ERP-0128). P7-6 form
 * pattern (U-7f, F30/F31): `*` on required fields, the refinement value says
 * when it is used, Save disabled only while saving, a refusal kept on the
 * dialog.
 */
function PostingRuleDialog({
	rule,
	onClose,
	onSaved,
}: {
	rule: TPostingRule | null;
	onClose: () => void;
	onSaved: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const [role, setRole] = useState<TPostingRole>(rule?.role ?? 'revenue');
	const [eventType, setEventType] = useState<TPostingEventType>(rule?.eventType ?? '*');
	const [discriminatorType, setDiscriminatorType] = useState<TPostingDiscriminator>(rule?.discriminatorType ?? '');
	const [discriminatorValue, setDiscriminatorValue] = useState(rule?.discriminatorValue ?? '');
	const [accountId, setAccountId] = useState(rule?.accountId ?? '');
	const [isActive, setIsActive] = useState(rule?.isActive ?? true);
	const [errors, setErrors] = useState<TRuleErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () =>
			rule
				? updatePostingRule(rule.id, { accountId, isActive })
				: createPostingRule({
						role,
						eventType,
						discriminatorType,
						discriminatorValue: discriminatorType === '' ? '' : discriminatorValue.trim(),
						accountId,
						description: null,
					}),
		onSuccess: () => {
			toast.success(t('finance:postingRules.saved'));
			onSaved();
		},
		onError: (e: Error) => setFormMessage(e.message),
	});

	const roleHint = ROLE_HINTS[role];

	function validate(): TRuleErrors {
		const next: TRuleErrors = {};
		if (!rule && discriminatorType !== '' && !discriminatorValue.trim()) {
			next['rule-disc-value'] = t('common:formError.required', { label: t('finance:postingRules.discriminatorValue') });
		}
		if (!accountId) next['rule-account'] = t('common:formError.required', { label: t('finance:postingRules.account') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						setFormMessage(null);
						const found = validate();
						setErrors(found);
						const first = Object.keys(found)[0];
						if (first) return focusControl(first);
						save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{rule ? t('finance:postingRules.editTitle') : t('finance:postingRules.create')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summary} formMessage={formMessage} />
					{rule ? <p className='text-muted-foreground text-sm'>{t('finance:postingRules.lockedHint')}</p> : null}
					<Field>
						<FieldLabel htmlFor='rule-role' required={!rule}>
							{t('finance:postingRules.role')}
						</FieldLabel>
						<Select value={role} disabled={rule != null} onValueChange={(v: string | null) => v && setRole(v as TPostingRole)}>
							<SelectTrigger id='rule-role'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{POSTING_ROLES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`finance:postingRules.role.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<FieldDescription>{t('finance:postingRules.roleHint')}</FieldDescription>
						{roleHint ? <FieldDescription>{t(roleHint)}</FieldDescription> : null}
					</Field>
					<Field>
						<FieldLabel htmlFor='rule-event' required={!rule}>
							{t('finance:postingRules.eventType')}
						</FieldLabel>
						<Select
							value={eventType}
							disabled={rule != null}
							onValueChange={(v: string | null) => v && setEventType(v as TPostingEventType)}
						>
							<SelectTrigger id='rule-event'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{POSTING_EVENT_TYPES.map((value) => (
									<SelectItem key={value} value={value}>
										{t(`finance:postingRules.event.${value}`)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='rule-disc' optional={!rule}>
								{t('finance:postingRules.discriminator')}
							</FieldLabel>
							<Select
								value={discriminatorType === '' ? NONE : discriminatorType}
								disabled={rule != null}
								onValueChange={(v: string | null) =>
									setDiscriminatorType(v == null || v === NONE ? '' : (v as TPostingDiscriminator))
								}
							>
								<SelectTrigger id='rule-disc'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{POSTING_DISCRIMINATORS.map((value) => (
										<SelectItem key={value || NONE} value={value || NONE}>
											{t(`finance:postingRules.discriminator.${value || 'none'}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field data-invalid={errors['rule-disc-value'] ? true : undefined}>
							<FieldLabel htmlFor='rule-disc-value' required={!rule && discriminatorType !== ''}>
								{t('finance:postingRules.discriminatorValue')}
							</FieldLabel>
							<Input
								id='rule-disc-value'
								aria-invalid={Boolean(errors['rule-disc-value'])}
								value={discriminatorValue}
								disabled={rule != null || discriminatorType === ''}
								onChange={(event) => setDiscriminatorValue(event.target.value)}
							/>
							{errors['rule-disc-value'] && <FieldError>{errors['rule-disc-value']}</FieldError>}
						</Field>
					</div>
					{rule ? null : <p className='text-muted-foreground -mt-2 text-sm'>{t('finance:postingRules.discriminatorValueHint')}</p>}
					<Field data-invalid={errors['rule-account'] ? true : undefined}>
						<FieldLabel htmlFor='rule-account' required>
							{t('finance:postingRules.account')}
						</FieldLabel>
						<AccountCombobox
							id='rule-account'
							value={accountId === '' ? null : accountId}
							filter={POSTABLE_ACCOUNT_FILTER}
							ariaLabel={t('finance:postingRules.account')}
							onChange={(account) => setAccountId(account?.id ?? '')}
						/>
						<FieldDescription>{t('finance:accountPicker.hintPostable')}</FieldDescription>
						{errors['rule-account'] && <FieldError>{errors['rule-account']}</FieldError>}
					</Field>
					{rule ? (
						<Field orientation='horizontal'>
							<Checkbox id='rule-active' checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
							<FieldLabel htmlFor='rule-active'>{t('finance:costCenters.active')}</FieldLabel>
						</Field>
					) : null}
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
