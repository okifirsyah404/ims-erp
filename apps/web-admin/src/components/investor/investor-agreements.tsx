import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Ban, CircleCheck, FileSignature, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ReasonDialog } from '@/components/finance/reason-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import {
	activateAgreement,
	agreementsQueryOptions,
	cancelAgreement,
	createAgreement,
	formatBps,
	INVESTOR_KEY,
	installmentsQueryOptions,
	LOAN_RETURN_TYPES,
	percentToBps,
	previewLoanSchedule,
	type TAgreement,
	type TLoanReturnType,
	type TLoanTerms,
	type TScheduleRow,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { moneyMinor } from './investor-form';
import { CashBankSelect, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';
import { ProjectCombobox } from './project-combobox';

/** "X is required." with the field label (message pattern 4.5). */
function useRequired() {
	const { t } = useTranslation(['common']);
	return (label: string) => t('common:formError.required', { label });
}

/** One agreement's terms in a line: amount and return or margin share. */
function useAgreementTerms() {
	const { t, i18n } = useTranslation(['finance']);
	const labels = useInvestorLabels();
	return (agreement: TAgreement): string => {
		if (agreement.kind === 'loan') {
			const ret =
				agreement.returnType === 'percent_per_year'
					? t('finance:investor.agreements.termsRate', { rate: formatBps(agreement.returnRateBps, i18n.language) })
					: t('finance:investor.agreements.termsFixed', { amount: formatIdr(agreement.returnAmount ?? 0) });
			return t('finance:investor.agreements.termsLoan', {
				principal: formatIdr(agreement.principalAmount ?? 0),
				ret,
				installments: String(agreement.installmentCount ?? 0),
			});
		}
		if (agreement.kind === 'project_fund') {
			return t('finance:investor.agreements.termsProject', {
				project: agreement.projectCode ? `${agreement.projectCode} — ${agreement.projectTitle ?? ''}` : '—',
				amount: formatIdr(agreement.committedAmount ?? 0),
				share: formatBps(agreement.marginShareBps, i18n.language),
			});
		}
		return labels.kind('capital');
	};
}

/**
 * Agreements tab of the investor detail: capital, loans and project funds,
 * with "new loan" / "new project fund" (owner) and activation when the money
 * arrives.
 */
export function InvestorAgreementsTab({ investorId, investorActive }: { investorId: string; investorActive: boolean }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const terms = useAgreementTerms();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const canCreate = usePermission('capital_commitment.create');
	const canApprove = usePermission('capital_commitment.approve');
	const [dialog, setDialog] = useState<'loan' | 'project_fund' | null>(null);
	const [activating, setActivating] = useState<TAgreement | null>(null);
	const [cancelling, setCancelling] = useState<TAgreement | null>(null);
	const { data, isPending, isError, error } = useQuery(agreementsQueryOptions({ page: 1, limit: 100, investorId }));

	const cancel = useMutation({
		mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelAgreement(id, reason),
		onSuccess: (agreement) => {
			toast.success(t('finance:investor.agreements.cancelled', { code: agreement.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			setCancelling(null);
		},
		onError: (cause) => toast.error(actionError(cause)),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TAgreement, CellData>[]>(
		() => [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{ id: 'kind', header: t('finance:investor.agreements.kind'), cell: ({ row }) => labels.kind(row.original.kind) },
			{ id: 'terms', header: t('finance:investor.agreements.terms'), meta: { cellClassName: 'max-w-96 whitespace-normal' }, cell: ({ row }) => terms(row.original) },
			{
				id: 'received',
				header: t('finance:investor.agreements.received'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.receivedAmount),
			},
			{
				id: 'signedOn',
				header: t('finance:investor.agreements.signedOn'),
				cell: ({ row }) => formatBusinessDate(row.original.signedOn, i18n.language),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<StatusBadge
						value={row.original.status}
						label={labels.agreementStatus(row.original.status)}
						hint={row.original.cancelReason ?? labels.agreementStatusHint(row.original.status)}
					/>
				),
			},
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('finance:common.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('finance:common.actions')}
						actions={[
							{
								key: 'activate',
								label: t('finance:investor.agreements.activate'),
								icon: CircleCheck,
								hidden: !canApprove || row.original.status !== 'draft',
								onSelect: () => setActivating(row.original),
							},
							{
								key: 'cancel',
								label: t('finance:investor.agreements.cancel'),
								icon: Ban,
								destructive: true,
								hidden: !canApprove || row.original.status !== 'draft',
								onSelect: () => setCancelling(row.original),
							},
						]}
					/>
				),
			},
		],
		[canApprove, i18n.language, labels, t, terms],
	);

	const rows = data?.rows ?? [];
	return (
		<div className='space-y-3'>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<p className='text-muted-foreground text-sm'>{t('finance:investor.agreements.description')}</p>
				{canCreate && investorActive ? (
					<div className='flex gap-2'>
						<Button size='sm' variant='outline' onClick={() => setDialog('loan')}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.loan.new')}
						</Button>
						<Button size='sm' variant='outline' onClick={() => setDialog('project_fund')}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.projectFund.new')}
						</Button>
					</div>
				) : null}
			</div>
			{isError ? (
				<ErrorState error={error} />
			) : !isPending && rows.length === 0 ? (
				<EmptyState icon={FileSignature} size='sm' title={t('finance:investor.agreements.empty')} />
			) : (
				<DataTable columns={columns} data={rows} loading={isPending} getRowId={(row) => row.id} />
			)}
			{dialog === 'loan' ? <LoanDialog investorId={investorId} onClose={() => setDialog(null)} /> : null}
			{dialog === 'project_fund' ? <ProjectFundDialog investorId={investorId} onClose={() => setDialog(null)} /> : null}
			{activating ? <ActivateAgreementDialog agreement={activating} onClose={() => setActivating(null)} /> : null}
			{cancelling ? (
				<ReasonDialog
					title={t('finance:investor.agreements.cancelTitle', { code: cancelling.code })}
					description={t('finance:investor.agreements.cancelDescription')}
					confirmLabel={t('finance:investor.agreements.cancel')}
					hint={t('finance:investor.common.reasonHint')}
					minLength={3}
					submitting={cancel.isPending}
					onConfirm={(reason) => cancel.mutate({ id: cancelling.id, reason })}
					onClose={() => setCancelling(null)}
				/>
			) : null}
		</div>
	);
}

/** Read-only schedule (preview or saved) with its totals. */
export function ScheduleTable({ rows, language }: { rows: Pick<TScheduleRow, 'sequence' | 'dueDate' | 'principalAmount' | 'returnAmount' | 'totalAmount'>[]; language: string }) {
	const { t } = useTranslation(['finance']);
	const sum = (key: 'principalAmount' | 'returnAmount' | 'totalAmount') => rows.reduce((total, row) => total + row[key], 0);
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>{t('finance:investor.installments.sequence')}</TableHead>
					<TableHead>{t('finance:investor.installments.dueDate')}</TableHead>
					<TableHead className='text-right'>{t('finance:investor.installments.principal')}</TableHead>
					<TableHead className='text-right'>{t('finance:investor.installments.return')}</TableHead>
					<TableHead className='text-right'>{t('finance:investor.installments.total')}</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{rows.map((row) => (
					<TableRow key={row.sequence}>
						<TableCell>{row.sequence}</TableCell>
						<TableCell>{formatBusinessDate(row.dueDate, language)}</TableCell>
						<TableCell className='text-right tabular-nums'>{formatIdr(row.principalAmount)}</TableCell>
						<TableCell className='text-right tabular-nums'>{formatIdr(row.returnAmount)}</TableCell>
						<TableCell className='text-right tabular-nums'>{formatIdr(row.totalAmount)}</TableCell>
					</TableRow>
				))}
			</TableBody>
			<TableFooter>
				<TableRow>
					<TableCell colSpan={2}>{t('finance:investor.installments.sum')}</TableCell>
					<TableCell className='text-right tabular-nums'>{formatIdr(sum('principalAmount'))}</TableCell>
					<TableCell className='text-right tabular-nums'>{formatIdr(sum('returnAmount'))}</TableCell>
					<TableCell className='text-right tabular-nums'>{formatIdr(sum('totalAmount'))}</TableCell>
				</TableRow>
			</TableFooter>
		</Table>
	);
}

/** Loan terms as typed (money in rupiah, rate in percent). */
type TLoanForm = {
	signedOn: string;
	principal: string;
	returnType: TLoanReturnType;
	rate: string;
	returnAmount: string;
	count: string;
	firstDueDate: string;
	notes: string;
};

/** Validates the loan form; returns the field errors and the terms when valid. */
export function loanTermsFrom(form: TLoanForm): { errors: Partial<Record<keyof TLoanForm, 'required' | 'invalid' | 'order'>>; terms: TLoanTerms | null } {
	const errors: Partial<Record<keyof TLoanForm, 'required' | 'invalid' | 'order'>> = {};
	const principal = moneyMinor(form.principal);
	if (!(principal > 0)) errors.principal = 'required';
	const count = Number(form.count);
	if (form.count.trim() === '') errors.count = 'required';
	else if (!Number.isInteger(count) || count < 1 || count > 120) errors.count = 'invalid';
	let returnRateBps: number | null = null;
	let returnAmount: number | null = null;
	if (form.returnType === 'percent_per_year') {
		if (form.rate.trim() === '') errors.rate = 'required';
		else {
			returnRateBps = percentToBps(form.rate);
			if (returnRateBps === null) errors.rate = 'invalid';
		}
	} else if (form.returnAmount.trim() === '') errors.returnAmount = 'required';
	else returnAmount = moneyMinor(form.returnAmount);
	if (!form.signedOn) errors.signedOn = 'required';
	if (!form.firstDueDate) errors.firstDueDate = 'required';
	else if (form.signedOn && form.firstDueDate <= form.signedOn) errors.firstDueDate = 'order';
	if (Object.keys(errors).length > 0) return { errors, terms: null };
	return {
		errors,
		terms: {
			principalAmount: principal,
			returnType: form.returnType,
			...(form.returnType === 'percent_per_year' ? { returnRateBps } : { returnAmount }),
			installmentCount: count,
			firstDueDate: form.firstDueDate,
		},
	};
}

/** New loan (draft) with the flat schedule preview (G14). */
function LoanDialog({ investorId, onClose }: { investorId: string; onClose: () => void }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const required = useRequired();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const [form, setForm] = useState<TLoanForm>({
		signedOn: todayBusinessDate(),
		principal: '',
		returnType: 'percent_per_year',
		rate: '',
		returnAmount: '',
		count: '12',
		firstDueDate: '',
		notes: '',
	});
	const [touched, setTouched] = useState(false);
	const [preview, setPreview] = useState<TScheduleRow[] | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const { errors, terms } = loanTermsFrom(form);
	const set = <K extends keyof TLoanForm>(key: K, value: TLoanForm[K]) => {
		setForm((current) => ({ ...current, [key]: value }));
		setPreview(null);
		setMessage(null);
	};
	const fieldLabels: Record<keyof TLoanForm, string> = {
		signedOn: t('finance:investor.agreements.signedOn'),
		principal: t('finance:investor.loan.principal'),
		returnType: t('finance:investor.loan.returnType'),
		rate: t('finance:investor.loan.rate'),
		returnAmount: t('finance:investor.loan.returnAmount'),
		count: t('finance:investor.loan.count'),
		firstDueDate: t('finance:investor.loan.firstDueDate'),
		notes: t('finance:investor.loan.notes'),
	};
	const errorText = (key: keyof TLoanForm): string | null => {
		if (!touched || !errors[key]) return null;
		if (errors[key] === 'required') return required(fieldLabels[key]);
		if (errors[key] === 'order') return t('finance:investor.loan.firstDueOrder');
		return t(key === 'count' ? 'finance:investor.loan.countInvalid' : 'finance:investor.loan.rateInvalid');
	};

	const previewMutation = useMutation({
		mutationFn: (loanTerms: TLoanTerms) => previewLoanSchedule(loanTerms),
		onSuccess: setPreview,
		onError: (cause) => setMessage(actionError(cause)),
	});
	const save = useMutation({
		mutationFn: (loanTerms: TLoanTerms) =>
			createAgreement({ kind: 'loan', investorId, signedOn: form.signedOn, notes: form.notes.trim() || null, ...loanTerms }),
		onSuccess: (agreement) => {
			toast.success(t('finance:investor.loan.saved', { code: agreement.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			onClose();
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-3xl'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (terms) save.mutate(terms);
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:investor.loan.title')}</DialogTitle>
						<DialogDescription>{t('finance:investor.loan.description')}</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='loan-signed' label={fieldLabels.signedOn} required error={errorText('signedOn')}>
							<DatePicker id='loan-signed' value={form.signedOn} onChange={(value) => set('signedOn', value)} />
						</FormField>
						<FormField id='loan-principal' label={fieldLabels.principal} required error={errorText('principal')}>
							<MoneyInput id='loan-principal' value={form.principal} onValueChange={(value) => set('principal', value)} aria-invalid={Boolean(errorText('principal')) || undefined} />
						</FormField>
					</div>
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='loan-return-type' label={fieldLabels.returnType} required description={t('finance:investor.loan.returnTypeHelp')}>
							<Select value={form.returnType} onValueChange={(value: string | null) => set('returnType', (value ?? 'percent_per_year') as TLoanReturnType)}>
								<SelectTrigger id='loan-return-type' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{LOAN_RETURN_TYPES.map((value) => (
										<SelectItem key={value} value={value}>
											{labels.returnType(value)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						{form.returnType === 'percent_per_year' ? (
							<FormField id='loan-rate' label={fieldLabels.rate} required description={t('finance:investor.loan.rateHelp')} error={errorText('rate')}>
								<Input id='loan-rate' inputMode='decimal' placeholder={t('finance:investor.loan.rateExample')} value={form.rate} onChange={(event) => set('rate', event.target.value)} aria-invalid={Boolean(errorText('rate')) || undefined} />
							</FormField>
						) : (
							<FormField id='loan-return-amount' label={fieldLabels.returnAmount} required description={t('finance:investor.loan.returnAmountHelp')} error={errorText('returnAmount')}>
								<MoneyInput id='loan-return-amount' value={form.returnAmount} onValueChange={(value) => set('returnAmount', value)} aria-invalid={Boolean(errorText('returnAmount')) || undefined} />
							</FormField>
						)}
					</div>
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='loan-count' label={fieldLabels.count} required description={t('finance:investor.loan.countHelp')} error={errorText('count')}>
							<Input id='loan-count' type='number' min={1} max={120} value={form.count} onChange={(event) => set('count', event.target.value)} aria-invalid={Boolean(errorText('count')) || undefined} />
						</FormField>
						<FormField id='loan-first-due' label={fieldLabels.firstDueDate} required description={t('finance:investor.loan.firstDueHelp')} error={errorText('firstDueDate')}>
							<DatePicker id='loan-first-due' value={form.firstDueDate} min={form.signedOn || undefined} onChange={(value) => set('firstDueDate', value)} />
						</FormField>
					</div>
					<FormField id='loan-notes' label={fieldLabels.notes} optional>
						<Textarea id='loan-notes' rows={2} maxLength={1000} value={form.notes} onChange={(event) => set('notes', event.target.value)} />
					</FormField>
					<div className='flex flex-col gap-2 rounded-md border p-3'>
						<div className='flex items-center justify-between gap-2'>
							<span className='text-sm font-medium'>{t('finance:investor.loan.preview')}</span>
							<Button
								type='button'
								size='sm'
								variant='outline'
								disabled={previewMutation.isPending}
								onClick={() => {
									setTouched(true);
									if (terms) previewMutation.mutate(terms);
								}}
							>
								{t('finance:investor.loan.previewButton')}
							</Button>
						</div>
						{preview ? (
							<ScheduleTable rows={preview} language={i18n.language} />
						) : (
							<p className='text-muted-foreground text-xs'>{t('finance:investor.loan.previewHint')}</p>
						)}
					</div>
					<p className='text-muted-foreground text-xs'>{t('finance:investor.loan.effect')}</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('finance:investor.loan.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

/** New project fund (draft): project, committed amount and margin share. */
function ProjectFundDialog({ investorId, onClose }: { investorId: string; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const required = useRequired();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const [signedOn, setSignedOn] = useState(todayBusinessDate());
	const [projectId, setProjectId] = useState('');
	const [amount, setAmount] = useState('');
	const [share, setShare] = useState('');
	const [notes, setNotes] = useState('');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const committed = moneyMinor(amount);
	const shareBps = percentToBps(share);
	const errors = {
		signedOn: signedOn ? null : required(t('finance:investor.agreements.signedOn')),
		project: projectId ? null : required(t('finance:investor.projectFund.project')),
		amount: committed > 0 ? null : required(t('finance:investor.projectFund.amount')),
		share:
			share.trim() === ''
				? required(t('finance:investor.projectFund.share'))
				: shareBps === null || shareBps < 1
					? t('finance:investor.projectFund.shareInvalid')
					: null,
	};
	const valid = Object.values(errors).every((error) => error === null);
	const shown = (error: string | null) => (touched ? error : null);

	const save = useMutation({
		mutationFn: () =>
			createAgreement({
				kind: 'project_fund',
				investorId,
				signedOn,
				projectId,
				committedAmount: committed,
				marginShareBps: shareBps ?? 0,
				notes: notes.trim() || null,
			}),
		onSuccess: (agreement) => {
			toast.success(t('finance:investor.projectFund.saved', { code: agreement.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			onClose();
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:investor.projectFund.title')}</DialogTitle>
						<DialogDescription>{t('finance:investor.projectFund.description')}</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<FormField id='pf-project' label={t('finance:investor.projectFund.project')} required description={t('finance:investor.projectFund.projectHelp')} error={shown(errors.project)}>
						<ProjectCombobox id='pf-project' value={projectId} onChange={setProjectId} invalid={Boolean(shown(errors.project))} />
					</FormField>
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='pf-amount' label={t('finance:investor.projectFund.amount')} required error={shown(errors.amount)}>
							<MoneyInput id='pf-amount' value={amount} onValueChange={setAmount} aria-invalid={Boolean(shown(errors.amount)) || undefined} />
						</FormField>
						<FormField id='pf-share' label={t('finance:investor.projectFund.share')} required description={t('finance:investor.projectFund.shareHelp')} error={shown(errors.share)}>
							<Input id='pf-share' inputMode='decimal' placeholder={t('finance:investor.loan.rateExample')} value={share} onChange={(event) => setShare(event.target.value)} aria-invalid={Boolean(shown(errors.share)) || undefined} />
						</FormField>
					</div>
					<FormField id='pf-signed' label={t('finance:investor.agreements.signedOn')} required error={shown(errors.signedOn)}>
						<DatePicker id='pf-signed' value={signedOn} onChange={setSignedOn} />
					</FormField>
					<FormField id='pf-notes' label={t('finance:investor.loan.notes')} optional>
						<Textarea id='pf-notes' rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
					</FormField>
					<p className='text-muted-foreground text-xs'>{t('finance:investor.projectFund.effect')}</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('finance:investor.projectFund.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

/** Activate a draft loan or project fund: the money was received (journal + installments). */
function ActivateAgreementDialog({ agreement, onClose }: { agreement: TAgreement; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const required = useRequired();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const [date, setDate] = useState(todayBusinessDate());
	const [accountId, setAccountId] = useState('');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const amount = agreement.kind === 'loan' ? agreement.principalAmount : agreement.committedAmount;
	const errors = {
		date: date ? null : required(t('finance:investor.activate.date')),
		account: accountId ? null : required(t('finance:investor.form.cashBank')),
	};
	const valid = errors.date === null && errors.account === null;
	const shown = (error: string | null) => (touched ? error : null);

	const save = useMutation({
		mutationFn: () => activateAgreement(agreement.id, { effectiveDate: date, cashBankAccountId: accountId }),
		onSuccess: () => {
			toast.success(t('finance:investor.activate.done', { code: agreement.code }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			onClose();
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:investor.activate.title', { code: agreement.code })}</DialogTitle>
						<DialogDescription>
							{t('finance:investor.activate.description', { kind: labels.kind(agreement.kind), amount: formatIdr(amount ?? 0) })}
						</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<FormField id='activate-date' label={t('finance:investor.activate.date')} required description={t('finance:investor.activate.dateHelp')} error={shown(errors.date)}>
						<DatePicker id='activate-date' value={date} max={todayBusinessDate()} onChange={setDate} />
					</FormField>
					<FormField id='activate-account' label={t('finance:investor.form.cashBank')} required description={t('finance:investor.form.cashBankHelp')} error={shown(errors.account)}>
						<CashBankSelect id='activate-account' value={accountId} onChange={setAccountId} invalid={Boolean(shown(errors.account))} />
					</FormField>
					<p className='text-muted-foreground text-xs'>
						{agreement.kind === 'loan' ? t('finance:investor.activate.effectLoan') : t('finance:investor.activate.effectProject')}
					</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('finance:investor.activate.submit')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

/** Installments tab: pick one of the investor's loans and see its schedule. */
export function InvestorInstallmentsTab({ investorId }: { investorId: string }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const loans = useQuery(agreementsQueryOptions({ page: 1, limit: 100, investorId, kind: 'loan' }));
	const live = (loans.data?.rows ?? []).filter((loan) => loan.status === 'active' || loan.status === 'completed');
	const [picked, setPicked] = useState<string | null>(null);
	const loanId = picked ?? live[0]?.id ?? null;
	const installments = useQuery({ ...installmentsQueryOptions(loanId ?? ''), enabled: loanId !== null });

	if (loans.isError) return <ErrorState error={loans.error} />;
	if (!loans.isPending && live.length === 0) {
		return <EmptyState size='sm' title={t('finance:investor.installments.empty')} description={t('finance:investor.installments.emptyHint')} />;
	}
	const rows = installments.data ?? [];
	return (
		<div className='space-y-3'>
			<Select value={loanId ?? ''} onValueChange={(value: string | null) => setPicked(value)}>
				<SelectTrigger className='w-80' aria-label={t('finance:investor.installments.loan')}>
					<SelectValue placeholder={t('finance:investor.installments.loan')} />
				</SelectTrigger>
				<SelectContent>
					{live.map((loan) => (
						<SelectItem key={loan.id} value={loan.id}>
							{loan.code} — {formatIdr(loan.principalAmount ?? 0)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{installments.isError ? (
				<ErrorState error={installments.error} />
			) : (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t('finance:investor.installments.sequence')}</TableHead>
							<TableHead>{t('finance:investor.installments.dueDate')}</TableHead>
							<TableHead className='text-right'>{t('finance:investor.installments.principal')}</TableHead>
							<TableHead className='text-right'>{t('finance:investor.installments.return')}</TableHead>
							<TableHead className='text-right'>{t('finance:investor.installments.total')}</TableHead>
							<TableHead>{t('finance:common.status')}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map((row) => (
							<TableRow key={row.id}>
								<TableCell>{row.sequence}</TableCell>
								<TableCell>{formatBusinessDate(row.dueDate, i18n.language)}</TableCell>
								<TableCell className='text-right tabular-nums'>{formatIdr(row.principalAmount)}</TableCell>
								<TableCell className='text-right tabular-nums'>{formatIdr(row.returnAmount)}</TableCell>
								<TableCell className='text-right tabular-nums'>{formatIdr(row.totalAmount)}</TableCell>
								<TableCell>
									{row.overdue ? (
										<StatusBadge value='rejected' label={t('finance:investor.installments.overdue')} />
									) : (
										<StatusBadge
											value={row.status}
											label={labels.installmentStatus(row.status)}
											hint={row.paidOn ? t('finance:investor.installments.paidOn', { date: formatBusinessDate(row.paidOn, i18n.language) }) : undefined}
										/>
									)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</div>
	);
}
