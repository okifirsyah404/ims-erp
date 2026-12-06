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
import { Field, FieldDescription } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { PaymentsTable } from '@/components/finance/payments-table';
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
					onSelect: () => act.mutate({ kind: 'advance', id: row.id, action: 'cancel' }),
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
	}, [act, can, employeeName, me, selfApproval, t]);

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

			{creating ? <AdvanceDialog employees={employees.data ?? []} onClose={() => setCreating(false)} onSaved={refresh} /> : null}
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

function AdvanceDialog({
	employees,
	onClose,
	onSaved,
}: {
	employees: Array<{ id: string; fullName: string; employeeCode: string }>;
	onClose: () => void;
	onSaved: () => void;
}) {
	const { t } = useTranslation(['finance', 'common']);
	const [employeeId, setEmployeeId] = useState('none');
	const [amount, setAmount] = useState('');
	const [date, setDate] = useState(today());
	const [purpose, setPurpose] = useState('');
	const save = useMutation({
		mutationFn: () => createAdvance({ employeeId, amount: toMinor(amount), requestDate: date, purpose: purpose.trim() }),
		onSuccess: () => {
			toast.success(t('finance:advances.created'));
			onSaved();
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});
	const valid = employeeId !== 'none' && toMinor(amount) > 0 && purpose.trim() !== '';
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-md'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:advances.create')}</DialogTitle>
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor='adv-employee'>{t('finance:advances.employee')}</FieldLabel>
						<Select value={employeeId} onValueChange={(value: string | null) => setEmployeeId(value ?? 'none')}>
							<SelectTrigger id='adv-employee'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='none'>{t('finance:common.none')}</SelectItem>
								{employees.map((row) => (
									<SelectItem key={row.id} value={row.id}>
										{row.employeeCode} — {row.fullName}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<FieldDescription>{t('finance:advances.employeeHint')}</FieldDescription>
					</Field>
					<div className='grid gap-3 sm:grid-cols-2'>
						<Field>
							<FieldLabel htmlFor='adv-date'>{t('finance:common.date')}</FieldLabel>
							<DatePicker value={date} onChange={setDate} />
						</Field>
						<Field>
							<FieldLabel htmlFor='adv-amount'>{t('finance:common.amount')}</FieldLabel>
							<MoneyInput value={amount} onValueChange={setAmount} />
							<FieldDescription>{t('finance:advances.amountHint')}</FieldDescription>
						</Field>
					</div>
					<Field>
						<FieldLabel htmlFor='adv-purpose'>{t('finance:advances.purpose')}</FieldLabel>
						<Input id='adv-purpose' value={purpose} maxLength={500} onChange={(event) => setPurpose(event.target.value)} />
					</Field>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={!valid || save.isPending}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

type TLine = { key: number; expenseDate: string; categoryCode: string; description: string; amount: string; taxAmount: string };

function SettlementDialog({ advance, onClose, onSaved }: { advance: TEmployeeAdvance; onClose: () => void; onSaved: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const [date, setDate] = useState(today());
	const [lines, setLines] = useState<TLine[]>([{ key: 1, expenseDate: today(), categoryCode: 'none', description: '', amount: '', taxAmount: '' }]);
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
		onError: (error: Error) => toast.error(error.message),
	});
	const valid = lines.every((line) => line.categoryCode !== 'none' && toMinor(line.amount) >= 0) && total > 0;
	const update = (key: number, patch: Partial<TLine>) => setLines(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
	const open = advance.amount - advance.settledAmount;
	return (
		<Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
			<ScrollDialogContent className='sm:max-w-3xl'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{t('finance:advances.settle')} — {advance.code}
						</DialogTitle>
					</DialogHeader>
					<p className='text-muted-foreground text-sm'>
						{t('finance:settlements.openBalance', { amount: money(open) })}
					</p>
					<Field className='w-48'>
						<FieldLabel htmlFor='set-date'>{t('finance:common.date')}</FieldLabel>
						<DatePicker value={date} onChange={setDate} />
					</Field>
					<p className='text-muted-foreground text-xs'>{t('finance:settlements.formHint')}</p>
					<p className='text-muted-foreground text-xs'>{t('finance:accountPicker.hintExpense')}</p>
					{lines.map((line) => (
						<div key={line.key} className='grid items-end gap-2 sm:grid-cols-[9rem_1fr_1fr_8rem_7rem_auto]'>
							<DatePicker value={line.expenseDate} onChange={(value) => update(line.key, { expenseDate: value })} />
							<AccountCombobox
								value={line.categoryCode === 'none' ? null : line.categoryCode}
								valueKey='code'
								filter={EXPENSE_ACCOUNT_FILTER}
								placeholder={t('finance:settlements.account')}
								ariaLabel={t('finance:settlements.account')}
								onChange={(account) => update(line.key, { categoryCode: account?.code ?? 'none' })}
							/>
							<Input
								placeholder={t('finance:settlements.lineDescription')}
								value={line.description}
								onChange={(event) => update(line.key, { description: event.target.value })}
							/>
							<MoneyInput placeholder={t('finance:common.amount')} value={line.amount} onValueChange={(value) => update(line.key, { amount: value })} />
							<MoneyInput placeholder={t('finance:settlements.tax')} value={line.taxAmount} onValueChange={(value) => update(line.key, { taxAmount: value })} />
							<Button
								type='button'
								size='icon'
								variant='ghost'
								aria-label={t('finance:settlements.removeLine')}
								disabled={lines.length === 1}
								onClick={() => setLines(lines.filter((item) => item.key !== line.key))}
							>
								<Trash2 className='size-4' />
							</Button>
						</div>
					))}
					<div className='flex items-center justify-between'>
						<Button
							type='button'
							size='sm'
							variant='outline'
							onClick={() =>
								setLines([...lines, { key: Date.now(), expenseDate: today(), categoryCode: 'none', description: '', amount: '', taxAmount: '' }])
							}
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
						<Button type='submit' disabled={!valid || save.isPending}>
							{t('common:action.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
