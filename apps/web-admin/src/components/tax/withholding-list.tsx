import { MoneyInput } from '@/components/money-input';
import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Input } from '@ims-erp/ui/components/input';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import { RowActions } from '@/components/data-table/row-actions';
import { CoretaxDialog, CoretaxDownloads } from './coretax-panel';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Ban, Check, CircleCheck, Info, Pencil, ReceiptText, Plus, FileCode } from 'lucide-react';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import {
	formatAmount,
	formatBusinessDate,
	rupiahToMinor,
	todayBusinessDate,
} from '@/lib/format';
import {
	createWithholding,
	taxTypesQueryOptions,
	transitionWithholding,
	WITHHOLDING_DIRECTIONS,
	withholdingQueryOptions,
	type TWithholdingDirection,
	type TWithholdingRecord,
} from '@/lib/tax-api';
import { usePermission } from '@/lib/use-permission';
import {
	WithholdingEditDialog,
	WithholdingPeriodFields,
} from '@/components/tax/withholding-edit-dialog';
import {
	formatWithholdingPeriod,
	isValidPeriod,
	periodOfDate,
	type TPeriodValue,
} from '@/components/tax/withholding-period';
import {
	EMPTY_REFERENCE,
	WithholdingReferenceFields,
	referencePayload,
	type TReferenceValue,
} from '@/components/tax/withholding-reference-fields';

/** The route API for `/finance/tax/withholding` (validated search params). */

const PAGE_SIZE = 20;

/** Known withholding statuses, mirroring the backend state machine. */
const WITHHOLDING_STATUSES = ['recorded', 'verified', 'paid', 'reversed'] as const;
type TWithholdingStatus = (typeof WITHHOLDING_STATUSES)[number];

const asWithholdingStatus = (status: string): TWithholdingStatus =>
	(WITHHOLDING_STATUSES as readonly string[]).includes(status)
		? (status as TWithholdingStatus)
		: 'recorded';

const statusTone = (status: TWithholdingStatus) =>
	status === 'paid' ? 'default' : status === 'reversed' ? 'outline' : 'secondary';

/** A column header with an (i) hint read on hover (RF-30). */
function HintedHeader({ label, hint }: { label: string; hint: string }) {
	return (
		<span className='inline-flex items-center gap-1' title={hint}>
			{label}
			<Info className='size-3 text-muted-foreground' aria-hidden />
			<span className='sr-only'>{hint}</span>
		</span>
	);
}

/**
 * Withholding records (ERP-0016, D11): counterparty is plain text — no
 * cross-module validation. Rows are editable only while `recorded`.
 *
 * ERP-0258 (M09-17/M10-13): a direction filter separates our own bupot from
 * the PPh 23 customers withheld on receipts (our tax credit). Those rows show
 * the customer and slip number, and offer neither Coretax nor "paid".
 *
 * @remarks
 * M10-3 (OC3): the form sends a transaction date (default today, Asia/Jakarta)
 * and a bupot period that follows the date until the user corrects it, so a
 * row entered here reaches the Coretax export of its month.
 */
export function WithholdingList() {
	const { t, i18n } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const canUpdate = usePermission('tax.update');
	const canVerify = usePermission('tax.verify');

	const [code, setCode] = useState('');
	const [taxTypeId, setTaxTypeId] = useState('');
	const [counterparty, setCounterparty] = useState('');
	const [baseAmount, setBaseAmount] = useState('');
	const [taxAmount, setTaxAmount] = useState('');
	const [transactionDate, setTransactionDate] = useState(todayBusinessDate);
	const [period, setPeriod] = useState<TPeriodValue>(() => periodOfDate(todayBusinessDate()));
	const [periodFollowsDate, setPeriodFollowsDate] = useState(true);
	const [reference, setReference] = useState<TReferenceValue>(EMPTY_REFERENCE);
	const [editing, setEditing] = useState<TWithholdingRecord | null>(null);
	const [coretaxRecord, setCoretaxRecord] = useState<TWithholdingRecord | null>(null);

	const [page, setPage] = useState(1);
	const [direction, setDirection] = useState<TWithholdingDirection | 'all'>('all');
	const { data, isPending, isError, error } = useQuery({
		...withholdingQueryOptions({ page, limit: PAGE_SIZE, direction: direction === 'all' ? undefined : direction }),
		placeholderData: (previous) => previous,
	});
	const types = useQuery(taxTypesQueryOptions({ page: 1, limit: 100 }));

	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: ['tax-withholding'] });

	const create = useMutation({
		mutationFn: () =>
			createWithholding({
				code,
				taxTypeId,
				counterpartyType: counterparty || null,
				baseAmount: rupiahToMinor(baseAmount),
				taxAmount: rupiahToMinor(taxAmount),
				transactionDate,
				periodYear: Number(period.year),
				periodMonth: Number(period.month),
				...referencePayload(reference),
			}),
		onSuccess: async () => {
			toast.success(t('tax:withholding.created'));
			setCode('');
			setCounterparty('');
			setBaseAmount('');
			setTaxAmount('');
			setReference(EMPTY_REFERENCE);
			// The date is kept for the next entry; the period follows it again.
			setPeriod(periodOfDate(transactionDate));
			setPeriodFollowsDate(true);
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const transition = useMutation({
		mutationFn: (row: { id: string; to: string }) =>
			transitionWithholding(row.id, row.to),
		onSuccess: async () => {
			toast.success(t('tax:withholding.transitioned'));
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const typeRows = types.data?.rows;
	const columns = useMemo<
		ColumnDef<DataTableFeatures, TWithholdingRecord, CellData>[]
	>(() => {
		const nameOf = (id: string) => typeRows?.find((row) => row.id === id)?.name ?? id;
		const base: ColumnDef<DataTableFeatures, TWithholdingRecord, CellData>[] = [
			{
				accessorKey: 'code',
				header: t('tax:withholding.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'taxType',
				header: t('tax:records.taxType'),
				cell: ({ row }) => nameOf(row.original.taxTypeId),
			},
			{
				id: 'counterparty',
				header: () => (
					<HintedHeader
						label={t('tax:withholding.customerColumn')}
						hint={t('tax:withholding.customerColumnHint')}
					/>
				),
				cell: ({ row }) => {
					const { direction: rowDirection, counterpartyName, counterpartyType, withholdingSlipNumber } = row.original;
					if (rowDirection !== 'withheld_from_us') return counterpartyName ?? counterpartyType ?? '—';
					// ERP-0258: a customer's bukti potong, our PPh 23 credit.
					return (
						<div className='flex flex-col gap-0.5'>
							<span>{counterpartyName ?? '—'}</span>
							<Badge variant='outline' className='w-fit'>
								{t('tax:withholding.fromCustomerBadge')}
							</Badge>
							{withholdingSlipNumber ? (
								<span className='font-mono text-xs text-muted-foreground'>
									{t('tax:withholding.slipNumber')} {withholdingSlipNumber}
								</span>
							) : null}
						</div>
					);
				},
			},
			{
				id: 'transactionDate',
				header: t('tax:withholding.transactionDate'),
				cell: ({ row }) => formatBusinessDate(row.original.transactionDate, i18n.language),
			},
			{
				id: 'period',
				header: () => (
					<HintedHeader
						label={t('tax:withholding.period')}
						hint={t('tax:withholding.periodColumnHint')}
					/>
				),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) =>
					formatWithholdingPeriod(row.original.periodYear, row.original.periodMonth),
			},
			{
				id: 'baseAmount',
				header: t('tax:withholding.baseAmount'),
				meta: { align: 'right', cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => formatAmount(row.original.baseAmount),
			},
			{
				id: 'taxAmount',
				header: t('tax:withholding.taxAmount'),
				meta: { align: 'right', cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => formatAmount(row.original.taxAmount),
			},
			{
				id: 'reference',
				header: () => (
					<HintedHeader
						label={t('tax:withholding.reference')}
						hint={t('tax:withholding.referenceColumnHint')}
					/>
				),
				cell: ({ row }) => {
					const { referenceDocumentType: type, referenceDocumentNumber: number, referenceDocumentDate: date } = row.original;
					if (!type && !number) return <span className='text-muted-foreground'>—</span>;
					return (
						<div className='flex flex-col'>
							<span className='text-xs text-muted-foreground'>
								{type ? t(`tax:withholding.referenceTypeValue.${type}`) : t('tax:withholding.referenceTypeNone')}
							</span>
							<span className='font-mono text-xs'>{number ?? '—'}</span>
							{date ? <span className='text-xs text-muted-foreground'>{formatBusinessDate(date, i18n.language)}</span> : null}
						</div>
					);
				},
			},
			{
				id: 'status',
				header: t('tax:withholding.status'),
				cell: ({ row }) => (
					<Badge variant={statusTone(asWithholdingStatus(row.original.status))}>
						{t(`tax:status.${asWithholdingStatus(row.original.status)}`)}
					</Badge>
				),
			},
		];
		if (!(canVerify || canUpdate)) return base;
		return [
			...base,
			{
				id: 'actions',
				header: () => <span className='sr-only'>{t('common:action.actions')}</span>,
				meta: { align: 'right' },
				cell: ({ row }) => {
					const { id, status } = row.original;
					// ERP-0258: a customer's bukti potong is never exported nor paid by us.
					const isCredit = row.original.direction === 'withheld_from_us';
					const move = (to: string) => void transition.mutateAsync({ id, to });
					return (
						<RowActions
							label={t('common:action.actions')}
							actions={[
								{
									key: 'edit',
									label: t('common:action.edit'),
									icon: Pencil,
									hidden: !(canUpdate && status === 'recorded'),
									onSelect: () => setEditing(row.original),
								},
								{
									key: 'coretax',
									label: t('tax:coretax.dialogTitle'),
									icon: FileCode,
									hidden: !canUpdate || status === 'reversed' || isCredit,
									onSelect: () => setCoretaxRecord(row.original),
								},
								{
									key: 'verify',
									label: t('tax:withholding.verify'),
									icon: Check,
									disabled: transition.isPending,
									hidden: !(canVerify && status === 'recorded'),
									onSelect: () => move('verified'),
								},
								{
									key: 'pay',
									label: t('tax:withholding.pay'),
									icon: CircleCheck,
									disabled: transition.isPending,
									hidden: !(canVerify && status === 'verified') || isCredit,
									onSelect: () => move('paid'),
								},
								{
									key: 'reverse',
									label: t('tax:withholding.reverse'),
									icon: Ban,
									destructive: true,
									disabled: transition.isPending,
									hidden: !(canVerify && status === 'verified'),
									onSelect: () => move('reversed'),
								},
							]}
						/>
					);
				},
			},
		];
	}, [canUpdate, canVerify, i18n.language, t, transition, typeRows]);

	if (isError) {
		return <ErrorState error={error} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('tax:withholding.title')}</h1>
				<p className='text-sm text-muted-foreground'>
					{t('tax:withholding.description')}
				</p>
				<p className='text-sm text-muted-foreground'>
					{t('tax:withholding.directionHelp')}
				</p>
			</div>
			<CoretaxDownloads />
			{coretaxRecord ? <CoretaxDialog record={coretaxRecord} onClose={() => setCoretaxRecord(null)} /> : null}

			{canUpdate ? (
				<div className='flex flex-wrap items-center gap-2'>
					<Input
						className='w-36'
						placeholder={t('tax:withholding.code')}
						value={code}
						onChange={(event) => setCode(event.target.value)}
					/>
					<Select
						value={taxTypeId === '' ? 'none' : taxTypeId}
						onValueChange={(value: string | null) => setTaxTypeId(value == null || value === 'none' ? '' : value)}
					>
						<SelectTrigger aria-label={t('tax:records.taxType')}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='none'>{t('tax:records.taxType')}</SelectItem>
							{(types.data?.rows ?? [])
								.filter((row) => row.isActive)
								.map((row) => (
									<SelectItem key={row.id} value={row.id}>
										{row.code} — {row.name}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
					<Input
						className='w-56'
						placeholder={t('tax:withholding.counterparty')}
						value={counterparty}
						onChange={(event) => setCounterparty(event.target.value)}
					/>
					<MoneyInput
						className='w-40'
						placeholder={t('tax:withholding.baseAmount')}
						value={baseAmount}
						onValueChange={setBaseAmount}
					/>
					<MoneyInput
						className='w-40'
						placeholder={t('tax:withholding.taxAmount')}
						value={taxAmount}
						onValueChange={setTaxAmount}
					/>
					<DatePicker
						className='w-40'
						aria-label={t('tax:withholding.transactionDate')}
						value={transactionDate}
						required
						onChange={(next) => {
							setTransactionDate(next);
							if (periodFollowsDate && next !== '') setPeriod(periodOfDate(next));
						}}
					/>
					<WithholdingPeriodFields
						idPrefix='withholding-new-period'
						value={period}
						onChange={(next) => {
							setPeriod(next);
							setPeriodFollowsDate(false);
						}}
					/>
					<WithholdingReferenceFields
						idPrefix='withholding-new-reference'
						value={reference}
						onChange={setReference}
					/>
					<Button
						disabled={
							!code ||
							!taxTypeId ||
							!baseAmount ||
							!taxAmount ||
							!transactionDate ||
							!isValidPeriod(period) ||
							create.isPending
						}
						onClick={() => void create.mutateAsync()}
					>
						<Plus className='size-4' data-icon='inline-start' />
						{create.isPending
							? t('tax:withholding.creating')
							: t('tax:withholding.create')}
					</Button>
					<p className='basis-full text-xs text-muted-foreground'>
						{t('tax:withholding.transactionDateHint')} {t('tax:withholding.periodHint')}{' '}
						{t('tax:withholding.referenceHint')}
					</p>
				</div>
			) : null}

			<div className='flex flex-wrap items-center gap-2'>
				<Select
					value={direction}
					onValueChange={(value: string | null) => {
						setDirection((value ?? 'all') as TWithholdingDirection | 'all');
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('tax:withholding.direction')} className='w-72'>
						<SelectValue>
							{direction === 'all'
								? `${t('tax:withholding.direction')}: ${t('tax:withholding.directionAll')}`
								: t(`tax:withholding.directionValue.${direction}`)}
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('tax:withholding.directionAll')}</SelectItem>
						{WITHHOLDING_DIRECTIONS.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`tax:withholding.directionValue.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<p className='basis-full text-xs text-muted-foreground'>
					{t('tax:withholding.directionFilterHint')}
				</p>
			</div>

			<DataTableCard>
				{!isPending && (!data || data.rows.length === 0) ? (
					<EmptyState
						icon={ReceiptText}
						title={t('tax:withholding.title')}
						description={t('tax:withholding.empty')}
					/>
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.rows ?? []}
							loading={isPending}
							getRowId={(row) => row.id}
						/>
						{data ? (
							<PaginationControls
								page={page}
								totalPages={data.pagination.totalPages}
								onPageChange={setPage}
							/>
						) : null}
					</>
				)}
			</DataTableCard>

			{editing ? (
				<WithholdingEditDialog
					key={editing.id}
					withholding={editing}
					open
					onOpenChange={(open) => {
						if (!open) setEditing(null);
					}}
				/>
			) : null}
		</div>
	);
}
