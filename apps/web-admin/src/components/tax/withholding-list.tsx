import {
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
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
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { toast } from '@/components/toast';
import { formatAmount, formatBusinessDate } from '@/lib/format';
import {
	taxTypesQueryOptions,
	transitionWithholding,
	WITHHOLDING_DIRECTIONS,
	withholdingQueryOptions,
	type TWithholdingDirection,
	type TWithholdingRecord,
} from '@/lib/tax-api';
import { usePermission } from '@/lib/use-permission';
import { WithholdingCreateDialog } from '@/components/tax/withholding-create-dialog';
import { WithholdingEditDialog } from '@/components/tax/withholding-edit-dialog';
import { formatWithholdingPeriod } from '@/components/tax/withholding-period';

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
 * U-10 D6/D1: title, description and the primary "New withholding" button on
 * top, the direction filter below; the create form is a labelled dialog
 * ({@link WithholdingCreateDialog}) that keeps the M10-3 date/period rules.
 */
export function WithholdingList() {
	const { t, i18n } = useTranslation(['tax', 'common']);
	const queryClient = useQueryClient();
	const canUpdate = usePermission('tax.update');
	const canVerify = usePermission('tax.verify');

	const [creating, setCreating] = useState(false);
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

	const transition = useMutation({
		mutationFn: (row: { id: string; to: string }) =>
			transitionWithholding(row.id, row.to),
		onSuccess: async () => {
			toast.success(t('tax:withholding.transitioned'));
			await invalidate();
		},
		onError: (mutationError: Error) => toast.error(mutationError.message),
	});

	const typeRows = types.data?.data;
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
				header: t('common:action.actions'),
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
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('tax:withholding.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('tax:withholding.description')}</p>
					<p className='text-sm text-muted-foreground'>{t('tax:withholding.directionHelp')}</p>
				</div>
				{canUpdate ? (
					<Button onClick={() => setCreating(true)}>
						<Plus data-icon='inline-start' />
						{t('tax:withholding.create')}
					</Button>
				) : null}
			</div>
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

			<CoretaxDownloads />
			{coretaxRecord ? <CoretaxDialog record={coretaxRecord} onClose={() => setCoretaxRecord(null)} /> : null}

			<DataTableCard>
				{!isPending && (!data || data.data.length === 0) ? (
					<EmptyState
						icon={ReceiptText}
						title={t('tax:withholding.title')}
						description={t('tax:withholding.empty')}
					/>
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.data ?? []}
							loading={isPending}
							getRowId={(row) => row.id}
						/>
						{data ? (
							<PaginationControls
								meta={data.meta}
								onPageChange={setPage}
							/>
						) : null}
					</>
				)}
			</DataTableCard>

			{creating ? <WithholdingCreateDialog types={types.data?.data ?? []} onClose={() => setCreating(false)} /> : null}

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
