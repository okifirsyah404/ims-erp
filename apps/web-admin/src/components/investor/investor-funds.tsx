import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { MoneyInput } from '@/components/money-input';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import {
	approveFund,
	createOwnerFund,
	FUND_DIRECTIONS,
	fundsQueryOptions,
	INVESTOR_KEY,
	type TFundDirection,
	type TFundTransaction,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { moneyMinor } from './investor-form';
import { CashBankSelect, StatusBadge, useActionError, useInvestorLabels } from './investor-shared';

const PAGE_SIZE = 20;

/** "X is required." with the field label (message pattern 4.5). */
function useRequired() {
	const { t } = useTranslation(['common']);
	return (label: string) => t('common:formError.required', { label });
}

/** Columns shared by the fund history and the request list. */
export function useFundColumns({ withInvestor }: { withInvestor: boolean }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	return useMemo<ColumnDef<DataTableFeatures, TFundTransaction, CellData>[]>(() => {
		const columns: ColumnDef<DataTableFeatures, TFundTransaction, CellData>[] = [
			{ accessorKey: 'code', header: t('finance:common.code'), meta: { cellClassName: 'font-mono text-xs' } },
		];
		if (withInvestor) {
			columns.push({
				id: 'investor',
				header: t('finance:investor.common.investor'),
				cell: ({ row }) => (
					<Link
						to='/finance/investors/registry/$investorId'
						params={{ investorId: row.original.investorId }}
						className='hover:underline'
					>
						{row.original.investorCode} · {row.original.investorName}
					</Link>
				),
			});
		}
		columns.push(
			{
				id: 'direction',
				header: t('finance:investor.funds.direction'),
				cell: ({ row }) => (
					<span className='inline-flex items-center gap-1'>
						{row.original.direction === 'in' ? <ArrowDownLeft className='size-4' /> : <ArrowUpRight className='size-4' />}
						{labels.direction(row.original.direction)}
					</span>
				),
			},
			{ id: 'kind', header: t('finance:investor.agreements.kind'), cell: ({ row }) => labels.kind(row.original.agreementKind) },
			{ id: 'source', header: t('finance:investor.funds.source'), cell: ({ row }) => labels.source(row.original.source) },
			{
				id: 'amount',
				header: t('finance:common.amount'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => formatIdr(row.original.amount),
			},
			{
				id: 'date',
				header: t('finance:investor.funds.date'),
				cell: ({ row }) =>
					formatBusinessDate(row.original.effectiveDate ?? row.original.transferDate ?? row.original.createdAt.slice(0, 10), i18n.language),
			},
			{
				id: 'proof',
				header: t('finance:investor.funds.proof'),
				cell: ({ row }) =>
					row.original.proofDocumentId ? (
						<Link to='/documents/files/$documentId' params={{ documentId: row.original.proofDocumentId }} className='text-sm underline'>
							{t('finance:investor.funds.viewProof')}
						</Link>
					) : (
						<span className='text-muted-foreground text-xs'>—</span>
					),
			},
			{
				id: 'status',
				header: t('finance:common.status'),
				cell: ({ row }) => (
					<StatusBadge
						value={row.original.status}
						label={labels.fundStatus(row.original.status)}
						hint={row.original.rejectionReason ?? labels.fundStatusHint(row.original.status)}
					/>
				),
			},
		);
		return columns;
	}, [i18n.language, labels, t, withInvestor]);
}

/** Fund history tab of the investor detail, with the owner's own entries. */
export function InvestorFundsTab({ investorId, investorActive }: { investorId: string; investorActive: boolean }) {
	const { t } = useTranslation(['finance', 'common']);
	const canCreate = usePermission('capital_deposit.create');
	const [page, setPage] = useState(1);
	const [entry, setEntry] = useState<TFundDirection | null>(null);
	const { data, isPending, isError, error } = useQuery({
		...fundsQueryOptions({ page, limit: PAGE_SIZE, investorId }),
		placeholderData: (previous) => previous,
	});
	const columns = useFundColumns({ withInvestor: false });
	const rows = data?.rows ?? [];

	return (
		<div className='space-y-3'>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<p className='text-muted-foreground text-sm'>{t('finance:investor.funds.description')}</p>
				{canCreate && investorActive ? (
					<div className='flex gap-2'>
						<Button size='sm' variant='outline' onClick={() => setEntry('in')}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.ownerEntry.deposit')}
						</Button>
						<Button size='sm' variant='outline' onClick={() => setEntry('out')}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('finance:investor.ownerEntry.withdrawal')}
						</Button>
					</div>
				) : null}
			</div>
			{isError ? (
				<ErrorState error={error} />
			) : !isPending && rows.length === 0 ? (
				<EmptyState size='sm' title={t('finance:investor.funds.empty')} />
			) : (
				<DataTable columns={columns} data={rows} loading={isPending} getRowId={(row) => row.id} />
			)}
			<PaginationControls page={page} totalPages={data?.pagination.totalPages ?? 1} onPageChange={setPage} />
			{entry ? <OwnerFundDialog investorId={investorId} direction={entry} onClose={() => setEntry(null)} /> : null}
		</div>
	);
}

/**
 * The owner records a capital deposit (received at once, journal posted) or
 * a withdrawal (approved at once; finance pays it from "Investor payments").
 */
function OwnerFundDialog({ investorId, direction: initial, onClose }: { investorId: string; direction: TFundDirection; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const required = useRequired();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const [direction, setDirection] = useState<TFundDirection>(initial);
	const [amount, setAmount] = useState('');
	const [date, setDate] = useState(todayBusinessDate());
	const [accountId, setAccountId] = useState('');
	const [note, setNote] = useState('');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const minor = moneyMinor(amount);
	const deposit = direction === 'in';
	const errors = {
		amount: minor > 0 ? null : required(t('finance:common.amount')),
		date: !deposit || date ? null : required(t('finance:investor.activate.date')),
		account: !deposit || accountId ? null : required(t('finance:investor.form.cashBank')),
	};
	const valid = Object.values(errors).every((error) => error === null);
	const shown = (error: string | null) => (touched ? error : null);

	const save = useMutation({
		mutationFn: () =>
			createOwnerFund(
				deposit
					? { investorId, direction: 'in', amount: minor, effectiveDate: date, cashBankAccountId: accountId, note: note.trim() || null }
					: { investorId, direction: 'out', amount: minor, note: note.trim() || null },
			),
		onSuccess: (fund) => {
			toast.success(t('finance:investor.ownerEntry.saved', { code: fund.code, amount: formatIdr(fund.amount) }));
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
						<DialogTitle>{t('finance:investor.ownerEntry.title')}</DialogTitle>
						<DialogDescription>{t('finance:investor.ownerEntry.description')}</DialogDescription>
						<RequiredLegend />
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					<FormField id='owner-direction' label={t('finance:investor.funds.direction')} required>
						<Select value={direction} onValueChange={(value: string | null) => setDirection((value ?? 'in') as TFundDirection)}>
							<SelectTrigger id='owner-direction' className='w-full'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{FUND_DIRECTIONS.map((value) => (
									<SelectItem key={value} value={value}>
										{labels.direction(value)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
					<FormField
						id='owner-amount'
						label={t('finance:common.amount')}
						required
						description={deposit ? undefined : t('finance:investor.ownerEntry.withdrawalHelp')}
						error={shown(errors.amount)}
					>
						<MoneyInput id='owner-amount' value={amount} onValueChange={setAmount} aria-invalid={Boolean(shown(errors.amount)) || undefined} />
					</FormField>
					{deposit ? (
						<>
							<FormField id='owner-date' label={t('finance:investor.activate.date')} required description={t('finance:investor.activate.dateHelp')} error={shown(errors.date)}>
								<DatePicker id='owner-date' value={date} max={todayBusinessDate()} onChange={setDate} />
							</FormField>
							<FormField id='owner-account' label={t('finance:investor.form.cashBank')} required description={t('finance:investor.form.cashBankHelp')} error={shown(errors.account)}>
								<CashBankSelect id='owner-account' value={accountId} onChange={setAccountId} invalid={Boolean(shown(errors.account))} />
							</FormField>
						</>
					) : null}
					<FormField id='owner-note' label={t('finance:investor.form.capitalNote')} optional>
						<Textarea id='owner-note' rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
					</FormField>
					<p className='text-muted-foreground text-xs'>
						{deposit ? t('finance:investor.ownerEntry.effectDeposit') : t('finance:investor.ownerEntry.effectWithdrawal')}
					</p>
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

/**
 * Approve one portal request. A deposit names the date the money arrived
 * and the cash/bank account (received + journal in one step, G3); a
 * withdrawal is approved against the capital balance and waits for finance.
 */
export function ApproveFundDialog({ fund, onClose }: { fund: TFundTransaction; onClose: () => void }) {
	const { t } = useTranslation(['finance', 'common']);
	const required = useRequired();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const deposit = fund.direction === 'in';
	const [date, setDate] = useState(fund.transferDate ?? todayBusinessDate());
	const [accountId, setAccountId] = useState('');
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const errors = {
		date: !deposit || date ? null : required(t('finance:investor.activate.date')),
		account: !deposit || accountId ? null : required(t('finance:investor.form.cashBank')),
	};
	const valid = errors.date === null && errors.account === null;
	const shown = (error: string | null) => (touched ? error : null);

	const save = useMutation({
		mutationFn: () => approveFund(fund.id, deposit ? { effectiveDate: date, cashBankAccountId: accountId } : {}),
		onSuccess: () => {
			toast.success(t('finance:investor.requests.approved', { code: fund.code }));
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
						<DialogTitle>{t('finance:investor.requests.approveTitle', { code: fund.code })}</DialogTitle>
						<DialogDescription>
							{t(deposit ? 'finance:investor.requests.approveDeposit' : 'finance:investor.requests.approveWithdrawal', {
								name: fund.investorName,
								amount: formatIdr(fund.amount),
							})}
						</DialogDescription>
						{deposit ? <RequiredLegend /> : null}
					</DialogHeader>
					<FormErrorSummary items={[]} formMessage={message} />
					{deposit ? (
						<>
							<FormField id='approve-date' label={t('finance:investor.activate.date')} required description={t('finance:investor.requests.dateHelp')} error={shown(errors.date)}>
								<DatePicker id='approve-date' value={date} max={todayBusinessDate()} onChange={setDate} />
							</FormField>
							<FormField id='approve-account' label={t('finance:investor.form.cashBank')} required description={t('finance:investor.form.cashBankHelp')} error={shown(errors.account)}>
								<CashBankSelect id='approve-account' value={accountId} onChange={setAccountId} invalid={Boolean(shown(errors.account))} />
							</FormField>
						</>
					) : null}
					<p className='text-muted-foreground text-xs'>
						{deposit ? t('finance:investor.requests.effectDeposit') : t('finance:investor.requests.effectWithdrawal')}
					</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('finance:investor.requests.approve')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
