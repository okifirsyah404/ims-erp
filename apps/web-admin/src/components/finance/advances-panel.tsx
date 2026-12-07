import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, Banknote, CircleCheck, Plus, Receipt, Send, Trash2, Undo2 } from 'lucide-react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { useConfirm } from '@/components/confirm-dialog';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { MoneyInput } from '@/components/money-input';
import { PaymentsTable } from '@/components/finance/payments-table';
import { acceptOrFocus, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import {
	advanceAction,
	advancesQueryOptions,
	createAdvance,
	createSettlement,
	settlementAction,
	settlementQueryOptions,
	settlementsQueryOptions,
	type TEmployeeAdvance,
	type TEmployeePayableType,
	type TExpenseSettlement,
	toMinor,
} from '@/lib/finance-api';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import { employeePickerQueryOptions } from '@/lib/hr-api';
import { AccountCodeLabel, AccountCombobox } from './account-combobox';
import { EXPENSE_ACCOUNT_FILTER } from './account-picker';

import { authClient } from '@/lib/auth-client';
import { getActiveOrganizationId } from '@/lib/organization-store';
import { usePermission } from '@/lib/use-permission';
import { useSelfApproval } from '@/lib/use-self-approval';
import { EmployeePaymentDialog } from './employee-payment-dialog';
import { OverLimitBanner, TravelLineInfo } from './travel-line-info';
import { useConfirmOverLimit } from './travel-over-limit';

const money = (minor: number) => formatAmount(minor);
const today = () => new Date().toISOString().slice(0, 10);

/** RF-32: status badge tooltips naming the next step. */
const advanceHint = {
	draft: 'finance:advances.statusHint.draft',
	submitted: 'finance:advances.statusHint.submitted',
	approved: 'finance:advances.statusHint.approved',
	disbursed: 'finance:advances.statusHint.disbursed',
	settled: 'finance:advances.statusHint.settled',
	cancelled: 'finance:advances.statusHint.cancelled',
} as const;

const settlementHint = {
	draft: 'finance:settlements.statusHint.draft',
	submitted: 'finance:settlements.statusHint.submitted',
	approved: 'finance:settlements.statusHint.approved',
	rejected: 'finance:settlements.statusHint.rejected',
	paid: 'finance:settlements.statusHint.paid',
	cancelled: 'finance:settlements.statusHint.cancelled',
} as const;

type TPay = {
	employeeId: string;
	payableType: TEmployeePayableType;
	payableId: string;
	amount: number;
	exact: boolean;
	direction: 'out' | 'in';
	title: string;
};

/**
 * Employee advances and their settlements (ERP-0144, M09-7) on the expenses
 * page: request, approve, disburse through a payment, settle with expense
 * lines, approve the settlement in one step (RO5), then pay out an excess or
 * take back the rest. Both approvals follow K1 (OB9): one's own advance or
 * settlement is approved only by the owner, after the confirmation, and the
 * server audits it; the requester-side rules (active project task, no
 * unsettled advance) are enforced by the server and explained in the form.
 */
export function AdvancesPanel() {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const me = session?.user.id ?? null;
	const selfApproval = useSelfApproval();
	const confirmOverLimit = useConfirmOverLimit();
	const confirm = useConfirm();
	const can = {
		readAdvance: usePermission('advance.read'),
		createAdvance: usePermission('advance.create'),
		submitAdvance: usePermission('advance.submit'),
		approveAdvance: usePermission('advance.approve'),
		rejectAdvance: usePermission('advance.reject'),
		readSettlement: usePermission('settlement.read'),
		createSettlement: usePermission('settlement.create'),
		submitSettlement: usePermission('settlement.submit'),
		approveSettlement: usePermission('settlement.approve'),
		rejectSettlement: usePermission('settlement.reject'),
		pay: usePermission('payment.create'),
	};
	const advances = useQuery({ ...advancesQueryOptions(), enabled: can.readAdvance });
	const settlements = useQuery({ ...settlementsQueryOptions(), enabled: can.readSettlement });
	const organizationId = getActiveOrganizationId();
	const employees = useQuery(employeePickerQueryOptions(organizationId ? [organizationId] : []));
	const employeeName = useMemo(() => new Map((employees.data ?? []).map((row) => [row.id, row.fullName])), [employees.data]);
	const [creating, setCreating] = useState(false);
	const [settling, setSettling] = useState<TEmployeeAdvance | null>(null);
	const [pay, setPay] = useState<TPay | null>(null);
	const [viewing, setViewing] = useState<TExpenseSettlement | null>(null);

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance', 'advances'] });
	const act = useMutation({
		mutationFn: (input: { kind: 'advance' | 'settlement'; id: string; action: string }): Promise<unknown> =>
			input.kind === 'advance' ? advanceAction(input.id, input.action) : settlementAction(input.id, input.action),
		onSuccess: () => {
			toast.success(t('finance:advances.updated'));
			void refresh();
		},
		onError: (error: Error) => toast.error(error.message),
	});
	/**
	 * K1: approve one's own document only as the owner, after the confirmation.
	 * M09-19 (BP-4): a settlement with lines over the travel limit is confirmed first.
	 */
	const approve = (kind: 'advance' | 'settlement', id: string, own: boolean) =>
		void (async () => {
			if (kind === 'settlement') {
				try {
					const detail = await queryClient.fetchQuery(settlementQueryOptions(id));
					if (!(await confirmOverLimit(detail.items, t('finance:advances.approve')))) return;
				} catch (error) {
					toast.error(error instanceof Error ? error.message : t('common:error.failed'));
					return;
				}
			}
			if (await selfApproval.confirmOwn(own, kind)) act.mutate({ kind, id, action: 'approve' });
		})();
	const advanceRows = advances.data?.data ?? [];
	const settlementRows = settlements.data?.data ?? [];

	const advanceColumns = useMemo<ColumnDef<DataTableFeatures, TEmployeeAdvance, CellData>[]>(() => {
		const actions = (row: TEmployeeAdvance) => {
			const open = row.amount - row.settledAmount;
			const employeeId = row.employeeId ?? '';
			const own = !!me && row.requestedBy === me;
			const mayApprove = can.approveAdvance && row.status === 'submitted' && !selfApproval.blocked(own);
			return [
				{
					key: 'submit',
					label: t('finance:advances.submit'),
					icon: Send,
					hidden: !(can.submitAdvance && row.status === 'draft'),
					onSelect: () => act.mutate({ kind: 'advance', id: row.id, action: 'submit' }),
				},
				{
					key: 'approve',
					label: t('finance:advances.approve'),
					icon: CircleCheck,
					hidden: !mayApprove,
					onSelect: () => approve('advance', row.id, own),
				},
				{
					key: 'cancel',
					label: t('finance:advances.cancel'),
					icon: Ban,
					destructive: true,
					hidden: !(can.rejectAdvance && ['draft', 'submitted', 'approved'].includes(row.status)),
					onSelect: async () => {
						if (await confirm({ title: t('finance:advances.cancelConfirm'), confirmLabel: t('finance:advances.cancelAction'), destructive: true })) {
							act.mutate({ kind: 'advance', id: row.id, action: 'cancel' });
						}
					},
				},
				{
					key: 'disburse',
					label: t('finance:advances.disburse'),
					icon: Banknote,
					hidden: !(can.pay && row.status === 'approved'),
					onSelect: () =>
						setPay({
							employeeId,
							payableType: 'employee_advance',
							payableId: row.id,
							amount: row.amount,
							exact: true,
							direction: 'out',
							title: t('finance:advances.disburse'),
						}),
				},
				{
					key: 'settle',
					label: t('finance:advances.settle'),
					icon: Receipt,
					hidden: !(can.createSettlement && row.status === 'disbursed'),
					onSelect: () => setSettling(row),
				},
				{
					key: 'return',
					label: t('finance:advances.receiveReturn'),
					icon: Undo2,
					hidden: !(can.pay && row.status === 'disbursed' && open > 0),
					onSelect: () =>
						setPay({
							employeeId,
							payableType: 'employee_advance',
							payableId: row.id,
							amount: open,
							exact: false,
							direction: 'in',
							title: t('finance:advances.receiveReturn'),
						}),
				},
			];
		};
		return [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{
				id: 'employee',
				header: t('finance:advances.employee'),
				cell: ({ row }) => employeeName.get(row.original.employeeId ?? '') ?? '—',
			},
			{ accessorKey: 'purpose', header: t('finance:advances.purpose'), meta: { cellClassName: 'max-w-56 truncate' } },
			{
				id: 'amount',
				header: t('finance:common.amount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.amount),
			},
			{
				id: 'settled',
				header: t('finance:advances.settled'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.settledAmount),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<div className='flex flex-wrap gap-1'>
						<Badge variant='outline' title={t(advanceHint[row.original.status])}>
							{t(`finance:advances.status.${row.original.status}`)}
						</Badge>
						{row.original.approvedBy && row.original.approvedBy === row.original.requestedBy ? (
							<Badge variant='secondary' title={t('finance:advances.selfApprovedHint')}>
								{t('finance:advances.selfApproved')}
							</Badge>
						) : null}
					</div>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions label={t('finance:common.actions')} disabled={act.isPending} actions={actions(row.original)} />
				),
			},
		];
	}, [act, can, confirm, employeeName, me, selfApproval, t]);

	const settlementColumns = useMemo<ColumnDef<DataTableFeatures, TExpenseSettlement, CellData>[]>(() => {
		const actions = (row: TExpenseSettlement) => {
			const own = !!me && row.submittedBy === me;
			const selfBlocked = selfApproval.blocked(own);
			const pending = row.status === 'submitted';
			return [
				{
					key: 'detail',
					label: t('finance:settlements.detail'),
					icon: Receipt,
					onSelect: () => setViewing(row),
				},
				{
					key: 'submit',
					label: t('finance:advances.submit'),
					icon: Send,
					hidden: !(can.submitSettlement && row.status === 'draft'),
					onSelect: () => act.mutate({ kind: 'settlement', id: row.id, action: 'submit' }),
				},
				{
					key: 'approve',
					label: t('finance:advances.approve'),
					icon: CircleCheck,
					hidden: !(can.approveSettlement && pending && !selfBlocked),
					onSelect: () => approve('settlement', row.id, own),
				},
				{
					key: 'reject',
					label: t('finance:settlements.reject'),
					icon: Ban,
					destructive: true,
					hidden: !(can.rejectSettlement && pending && !selfBlocked),
					onSelect: () => act.mutate({ kind: 'settlement', id: row.id, action: 'reject' }),
				},
				{
					key: 'payOut',
					label: t('finance:settlements.payOut'),
					icon: Banknote,
					hidden: !(can.pay && row.status === 'approved' && row.payableAmount > row.paidAmount),
					onSelect: () =>
						setPay({
							employeeId: row.employeeId ?? '',
							payableType: 'expense_settlement',
							payableId: row.id,
							amount: row.payableAmount - row.paidAmount,
							exact: false,
							direction: 'out',
							title: t('finance:settlements.payOut'),
						}),
				},
			];
		};
		return [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
			{
				id: 'employee',
				header: t('finance:advances.employee'),
				cell: ({ row }) => employeeName.get(row.original.employeeId ?? '') ?? '—',
			},
			{
				id: 'amount',
				header: t('finance:common.amount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.totalAmount),
			},
			{
				id: 'offset',
				header: t('finance:settlements.offset'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.advanceOffsetAmount),
			},
			{
				id: 'payable',
				header: t('finance:settlements.payable'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => money(row.original.payableAmount),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<div className='flex flex-wrap gap-1'>
						<Badge variant='outline' title={t(settlementHint[row.original.status])}>
							{t(`finance:settlements.status.${row.original.status}`)}
						</Badge>
						{row.original.approvedBy && row.original.approvedBy === row.original.submittedBy ? (
							<Badge variant='secondary' title={t('finance:advances.selfApprovedHint')}>
								{t('finance:advances.selfApproved')}
							</Badge>
						) : null}
					</div>
				),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions label={t('finance:common.actions')} disabled={act.isPending} actions={actions(row.original)} />
				),
			},
		];
	}, [act, can, employeeName, me, selfApproval, t]);

	if (!can.readAdvance && !can.readSettlement) return null;
	return (
		<div className='space-y-6'>
			<Card>
				<CardHeader>
					<CardTitle>{t('finance:advances.title')}</CardTitle>
					<CardDescription>{t('finance:advances.description')}</CardDescription>
					{can.createAdvance ? (
						<CardAction>
							<Button size='sm' onClick={() => setCreating(true)}>
								<Plus className='size-4' data-icon='inline-start' />
								{t('finance:advances.create')}
							</Button>
						</CardAction>
					) : null}
				</CardHeader>
				<CardContent className='space-y-3'>
				<p className='text-muted-foreground text-xs'>{t('finance:advances.statusLegend')}</p>
				{advances.isSuccess && advanceRows.length === 0 ? (
					<EmptyState
						size='sm'
						title={t('finance:advances.empty')}
						description={t('finance:advances.emptyHint')}
						action={
							can.createAdvance ? (
								<Button size='sm' variant='outline' onClick={() => setCreating(true)}>
									{t('finance:advances.create')}
								</Button>
							) : undefined
						}
					/>
				) : (
					<DataTable
						columns={advanceColumns}
						data={advanceRows}
						loading={advances.isPending}
						getRowId={(row) => row.id}
					/>
				)}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('finance:settlements.title')}</CardTitle>
					<CardDescription>{t('finance:settlements.description')}</CardDescription>
				</CardHeader>
				<CardContent className='space-y-3'>
				<p className='text-muted-foreground text-xs'>{t('finance:settlements.statusLegend')}</p>
				{settlements.isSuccess && settlementRows.length === 0 ? (
					<EmptyState size='sm' title={t('finance:settlements.empty')} description={t('finance:settlements.emptyHint')} />
				) : (
					<DataTable
						columns={settlementColumns}
						data={settlementRows}
						loading={settlements.isPending}
						getRowId={(row) => row.id}
					/>
				)}
				</CardContent>
			</Card>

			<PaymentsTable paymentType='employee_payment' title={t('finance:payments.type.employee_payment')} />

			{creating ? <AdvanceDialog onClose={() => setCreating(false)} onSaved={refresh} /> : null}
			{settling ? <SettlementDialog advance={settling} onClose={() => setSettling(null)} onSaved={refresh} /> : null}
			{pay ? <EmployeePaymentDialog {...pay} onClose={() => setPay(null)} /> : null}
			{viewing ? <SettlementDetailDialog settlement={viewing} onClose={() => setViewing(null)} /> : null}
		</div>
	);
}

/**
 * The lines of one settlement (M09-19, BP-4/BP-6): a portal line shows its
 * travel category, the over-limit warning with the limit and the employee's
 * reason, and its receipt; plain ERP lines render as before.
 */
function SettlementDetailDialog({ settlement, onClose }: { settlement: TExpenseSettlement; onClose: () => void }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const detail = useQuery(settlementQueryOptions(settlement.id));
	const items = detail.data?.items ?? [];
	return (
		<Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
			<ScrollDialogContent className='sm:max-w-4xl'>
				<DialogHeader>
					<DialogTitle>{t('finance:settlements.detailTitle', { code: settlement.code })}</DialogTitle>
					<DialogDescription>{t('finance:settlements.detailDescription')}</DialogDescription>
				</DialogHeader>
				{detail.isError ? (
					<ErrorState error={detail.error} />
				) : detail.isPending ? null : items.length === 0 ? (
					<EmptyState size='sm' title={t('finance:settlements.detailEmpty')} />
				) : (
					<div className='flex flex-col gap-3'>
						<OverLimitBanner items={items} />
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t('finance:common.date')}</TableHead>
									<TableHead>{t('finance:settlements.account')}</TableHead>
									<TableHead>{t('finance:settlements.lineDescription')}</TableHead>
									<TableHead>{t('finance:travel.category')}</TableHead>
									<TableHead className='text-right'>{t('finance:common.amount')}</TableHead>
									<TableHead className='text-right'>{t('finance:settlements.tax')}</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{items.map((item) => (
									<TableRow key={item.id} className={item.isOverLimit ? 'bg-destructive/5' : undefined}>
										<TableCell className='whitespace-nowrap'>{formatBusinessDate(item.expenseDate, i18n.language)}</TableCell>
										<TableCell>{item.categoryCode ? <AccountCodeLabel code={item.categoryCode} /> : '—'}</TableCell>
										<TableCell className='max-w-64 whitespace-normal'>{item.description ?? '—'}</TableCell>
										<TableCell className='max-w-64 whitespace-normal'>
											<TravelLineInfo item={item} />
										</TableCell>
										<TableCell className='text-right tabular-nums'>{money(item.amount)}</TableCell>
										<TableCell className='text-right tabular-nums'>{money(item.taxAmount)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				)}
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('finance:settlements.detailClose')}
					</Button>
				</DialogFooter>
			</ScrollDialogContent>
		</Dialog>
	);
}

/**
 * Requests an employee advance (F39). P7-6 form pattern: every field labelled
 * and marked required, one searchable employee picker, Save never disabled
 * for empty fields, errors worded under each field, a server refusal kept on
 * the dialog.
 */
function AdvanceDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const [employeeId, setEmployeeId] = useState('');
	const [amount, setAmount] = useState('');
	const [date, setDate] = useState(today());
	const [purpose, setPurpose] = useState('');
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const save = useMutation({
		mutationFn: () => createAdvance({ employeeId, amount: toMinor(amount), requestDate: date, purpose: purpose.trim() }),
		onSuccess: () => {
			toast.success(t('finance:advances.created'));
			onSaved();
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});
	function validate(): TFormErrors {
		const next: TFormErrors = {};
		if (!employeeId) next['adv-employee'] = t('common:formError.required', { label: t('finance:advances.employee') });
		if (!date) next['adv-date'] = t('common:formError.required', { label: t('finance:common.date') });
		if (toMinor(amount) <= 0) next['adv-amount'] = t('common:formError.required', { label: t('finance:common.amount') });
		if (!purpose.trim()) next['adv-purpose'] = t('common:formError.required', { label: t('finance:advances.purpose') });
		return next;
	}
	return (
		<FormDialog open onOpenChange={(open) => !open && onClose()} title={t('finance:advances.create')} className='sm:max-w-md'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					if (acceptOrFocus(validate(), setErrors)) save.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
				<Field data-invalid={errors['adv-employee'] ? true : undefined}>
					<FieldLabel htmlFor='adv-employee' required>
						{t('finance:advances.employee')}
					</FieldLabel>
					<EmployeeCombobox id='adv-employee' required invalid={Boolean(errors['adv-employee'])} value={employeeId} onChange={setEmployeeId} />
					<FieldDescription>{t('finance:advances.employeeHint')}</FieldDescription>
					{errors['adv-employee'] && <FieldError>{errors['adv-employee']}</FieldError>}
				</Field>
				<div className='grid gap-3 sm:grid-cols-2'>
					<Field data-invalid={errors['adv-date'] ? true : undefined}>
						<FieldLabel htmlFor='adv-date' required>
							{t('finance:common.date')}
						</FieldLabel>
						<DatePicker id='adv-date' required value={date} onChange={setDate} />
						{errors['adv-date'] && <FieldError>{errors['adv-date']}</FieldError>}
					</Field>
					<Field data-invalid={errors['adv-amount'] ? true : undefined}>
						<FieldLabel htmlFor='adv-amount' required>
							{t('finance:common.amount')}
						</FieldLabel>
						<MoneyInput id='adv-amount' aria-invalid={Boolean(errors['adv-amount'])} value={amount} onValueChange={setAmount} />
						<FieldDescription>{t('finance:advances.amountHint')}</FieldDescription>
						{errors['adv-amount'] && <FieldError>{errors['adv-amount']}</FieldError>}
					</Field>
				</div>
				<Field data-invalid={errors['adv-purpose'] ? true : undefined}>
					<FieldLabel htmlFor='adv-purpose' required>
						{t('finance:advances.purpose')}
					</FieldLabel>
					<Input
						id='adv-purpose'
						maxLength={500}
						aria-invalid={Boolean(errors['adv-purpose'])}
						value={purpose}
						onChange={(event) => setPurpose(event.target.value)}
					/>
					{errors['adv-purpose'] && <FieldError>{errors['adv-purpose']}</FieldError>}
				</Field>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('finance:advances.create')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}

type TLine = { key: number; expenseDate: string; categoryCode: string; description: string; amount: string; taxAmount: string };

/**
 * Settles a disbursed advance with expense lines. P7-6 form pattern: every
 * line field labelled, Save never disabled for empty fields, errors worded
 * under each field and summed up at the top, a server refusal kept on the
 * dialog. The payload is unchanged (every line is sent).
 */
function SettlementDialog({ advance, onClose, onSaved }: { advance: TEmployeeAdvance; onClose: () => void; onSaved: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const [date, setDate] = useState(today());
	const [lines, setLines] = useState<TLine[]>([{ key: 1, expenseDate: today(), categoryCode: 'none', description: '', amount: '', taxAmount: '' }]);
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const total = lines.reduce((sum, line) => sum + toMinor(line.amount) + toMinor(line.taxAmount), 0);
	const save = useMutation({
		mutationFn: () =>
			createSettlement({
				employeeAdvanceId: advance.id,
				settlementDate: date,
				items: lines.map((line) => ({
					expenseDate: line.expenseDate,
					categoryCode: line.categoryCode,
					description: line.description.trim() || null,
					amount: toMinor(line.amount),
					taxAmount: toMinor(line.taxAmount),
				})),
			}),
		onSuccess: () => {
			toast.success(t('finance:settlements.created'));
			onSaved();
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});
	const lineId = (key: number, part: string) => `set-line-${key}-${part}`;
	function validate(): TFormErrors {
		const next: TFormErrors = {};
		if (!date) next['set-date'] = t('common:formError.required', { label: t('finance:common.date') });
		for (const line of lines) {
			if (line.categoryCode === 'none') next[lineId(line.key, 'account')] = t('common:formError.required', { label: t('finance:settlements.account') });
		}
		const first = lines[0];
		if (total <= 0 && first) next[lineId(first.key, 'amount')] = t('common:formError.required', { label: t('finance:common.amount') });
		return next;
	}
	const update = (key: number, patch: Partial<TLine>) => setLines(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
	const open = advance.amount - advance.settledAmount;
	return (
		<FormDialog open onOpenChange={(isOpen) => !isOpen && onClose()} title={`${t('finance:advances.settle')} — ${advance.code}`} className='sm:max-w-4xl'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					if (acceptOrFocus(validate(), setErrors)) save.mutate();
				}}
			>
				<p className='text-muted-foreground text-sm'>{t('finance:settlements.openBalance', { amount: money(open) })}</p>
				<RequiredLegend />
				<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
				<Field className='w-48' data-invalid={errors['set-date'] ? true : undefined}>
					<FieldLabel htmlFor='set-date' required>
						{t('finance:common.date')}
					</FieldLabel>
					<DatePicker id='set-date' required value={date} onChange={setDate} />
					{errors['set-date'] && <FieldError>{errors['set-date']}</FieldError>}
				</Field>
				<p className='text-muted-foreground text-xs'>{t('finance:settlements.formHint')}</p>
				<p className='text-muted-foreground text-xs'>{t('finance:accountPicker.hintExpense')}</p>
				{lines.map((line) => {
					const id = (part: string) => lineId(line.key, part);
					return (
						<div key={line.key} className='grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_8rem_7rem_auto]'>
							<Field>
								<FieldLabel htmlFor={id('date')}>{t('finance:common.date')}</FieldLabel>
								<DatePicker id={id('date')} value={line.expenseDate} onChange={(value) => update(line.key, { expenseDate: value })} />
							</Field>
							<Field data-invalid={errors[id('account')] ? true : undefined}>
								<FieldLabel htmlFor={id('account')} required>
									{t('finance:settlements.account')}
								</FieldLabel>
								<AccountCombobox
									id={id('account')}
									value={line.categoryCode === 'none' ? null : line.categoryCode}
									valueKey='code'
									filter={EXPENSE_ACCOUNT_FILTER}
									placeholder={t('finance:settlements.account')}
									onChange={(account) => update(line.key, { categoryCode: account?.code ?? 'none' })}
								/>
								{errors[id('account')] && <FieldError>{errors[id('account')]}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor={id('description')} optional>
									{t('finance:settlements.lineDescription')}
								</FieldLabel>
								<Input id={id('description')} value={line.description} onChange={(event) => update(line.key, { description: event.target.value })} />
							</Field>
							<Field data-invalid={errors[id('amount')] ? true : undefined}>
								<FieldLabel htmlFor={id('amount')} required>
									{t('finance:common.amount')}
								</FieldLabel>
								<MoneyInput
									id={id('amount')}
									aria-invalid={Boolean(errors[id('amount')])}
									value={line.amount}
									onValueChange={(value) => update(line.key, { amount: value })}
								/>
								{errors[id('amount')] && <FieldError>{errors[id('amount')]}</FieldError>}
							</Field>
							<Field>
								<FieldLabel htmlFor={id('tax')} optional>
									{t('finance:settlements.tax')}
								</FieldLabel>
								<MoneyInput id={id('tax')} value={line.taxAmount} onValueChange={(value) => update(line.key, { taxAmount: value })} />
							</Field>
							<Button
								type='button'
								size='icon'
								variant='ghost'
								className='self-end'
								aria-label={t('finance:settlements.removeLine')}
								disabled={lines.length === 1}
								onClick={() => setLines(lines.filter((item) => item.key !== line.key))}
							>
								<Trash2 className='size-4' />
							</Button>
						</div>
					);
				})}
				<div className='flex items-center justify-between'>
					<Button
						type='button'
						size='sm'
						variant='outline'
						onClick={() => setLines([...lines, { key: Date.now(), expenseDate: today(), categoryCode: 'none', description: '', amount: '', taxAmount: '' }])}
					>
						<Plus className='size-4' data-icon='inline-start' />
						{t('finance:settlements.addLine')}
					</Button>
					<span className='text-sm'>
						{t('finance:settlements.total', { amount: money(total) })}
						{total > open ? ` · ${t('finance:settlements.excess', { amount: money(total - open) })}` : ''}
					</span>
				</div>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
