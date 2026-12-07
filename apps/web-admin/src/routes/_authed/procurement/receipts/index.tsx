import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PackageCheck, Plus, Search } from 'lucide-react';

import { Button } from '@ims-erp/ui/components/button';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from '@ims-erp/ui/components/input-group';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatBusinessDate } from '@/lib/format';
import { goodsReceiptsQueryOptions, receivingWarehousesQueryOptions, type TGoodsReceipt } from '@/lib/goods-receipt-api';
import { usePermission } from '@/lib/use-permission';
import { GoodsReceiptCreateDialog } from '@/components/procurement/goods-receipt-create-dialog';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';

const PAGE_SIZE = 20;

/** Server-side sort keys the goods-receipt list whitelists (BE-1). */
type TGoodsReceiptSort = 'code' | 'receiptDate' | 'createdAt';

/** `/procurement/receipts` — goods receipts (ADR-0011 step 4b). */
export const Route = createFileRoute('/_authed/procurement/receipts/')({
	component: GoodsReceiptListPage,
});

function GoodsReceiptListPage() {
	const { t, i18n } = useTranslation(['procurement', 'common']);
	const canReceive = usePermission('stock.receive');
	const [createOpen, setCreateOpen] = useState(false);
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<TServerSort<TGoodsReceiptSort>>({ key: 'createdAt', order: 'desc' });
	const [search, setSearch] = useState('');
	const deferredSearch = useDeferredValue(search.trim());
	const onSort = (next: TServerSort<TGoodsReceiptSort>) => {
		setSort(next);
		setPage(1);
	};
	const sortHeader = (title: string, key: TGoodsReceiptSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);
	const { data, isPending, isError, error } = useQuery(
		goodsReceiptsQueryOptions({
			page,
			limit: PAGE_SIZE,
			search: deferredSearch || undefined,
			sort: sort.key,
			order: sort.order,
		}),
	);

	// U-10 D8: the list carries only the warehouse id; name it from the
	// receiving warehouses (an archived one shows "—").
	const warehouses = useQuery(receivingWarehousesQueryOptions());
	const warehouseNames = useMemo(
		() => new Map((warehouses.data ?? []).map((warehouse) => [warehouse.id, warehouse.name])),
		[warehouses.data],
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TGoodsReceipt, CellData>[]>(
		() => [
			{
				id: 'code',
				header: sortHeader(t('procurement:receipt.code'), 'code'),
				cell: ({ row }) => (
					<Link
						to='/procurement/receipts/$receiptId'
						params={{ receiptId: row.original.id }}
						className='font-medium hover:underline'
					>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'purchaseOrderCode',
				header: t('procurement:po.code'),
				cell: ({ row }) => row.original.purchaseOrderCode ?? '—',
			},
			{ accessorKey: 'supplierName', header: t('procurement:po.supplier') },
			{
				id: 'receiptDate',
				header: sortHeader(t('procurement:receipt.date'), 'receiptDate'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatBusinessDate(row.original.receiptDate, i18n.language),
			},
			{
				id: 'warehouse',
				header: t('procurement:receipt.warehouse'),
				cell: ({ row }) => (row.original.warehouseId ? (warehouseNames.get(row.original.warehouseId) ?? '—') : '—'),
			},
			{
				id: 'supplierDeliveryRef',
				header: t('procurement:receipt.supplierDeliveryRef'),
				cell: ({ row }) => row.original.supplierDeliveryRef ?? '—',
			},
		],
		[t, i18n.language, sort, warehouseNames],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div className='flex flex-wrap items-start justify-between gap-2'>
				<div>
					<h1 className='text-2xl font-bold'>{t('procurement:receipts.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('procurement:receipts.description')}</p>
				</div>
				{canReceive && (
					<Button onClick={() => setCreateOpen(true)}>
						<Plus data-icon='inline-start' />
						{t('procurement:receipts.new')}
					</Button>
				)}
			</div>
			<InputGroup className='max-w-sm'>
				<InputGroupAddon align='inline-start'>
					<Search aria-hidden='true' />
				</InputGroupAddon>
				<InputGroupInput
					type='search'
					aria-label={t('procurement:receipts.search')}
					placeholder={t('procurement:receipts.search')}
					value={search}
					onChange={(e) => {
						setSearch(e.target.value);
						setPage(1);
					}}
				/>
			</InputGroup>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState icon={PackageCheck} title={t('procurement:receipts.empty')} />
				) : (
					<>
						<DataTable
							columns={columns}
							data={data?.data ?? []}
							getRowId={(row) => row.id}
							loading={isPending}
						/>
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={setPage} />
						)}
					</>
				)}
			</DataTableCard>
			<GoodsReceiptCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
		</div>
	);
}
