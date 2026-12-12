import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Cpu, Package, Search } from 'lucide-react';

import { Badge } from '@ims-erp/ui/components/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ItemThumb } from '@/components/item-thumb';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatDate, formatIdr } from '@/lib/format';
import { isStoredSerialStatus, SERIAL_STATUSES } from '@/lib/inventory-api';
import { catalogCategoriesQueryOptions } from '@/lib/item-category-api';
import { useListState } from '@/lib/list-state-store';
import { stockUnitsQueryOptions, type TStockUnit, type TStockUnitKind, type TStockUnitListParams } from '@/lib/stock-api';
import { useClampPage } from '@/lib/use-clamp-page';
import { usePermission } from '@/lib/use-permission';
import { linkedWarehousesQueryOptions } from '@/lib/warehouse-api';

type TUnitSort = NonNullable<TStockUnitListParams['sortBy']>;

/** The model detail page a unit row opens (the unit detail pages, WA-5-4 / WA-8-14, are not built yet). */
const MODEL_ROUTE = {
	product: '/products/$productId',
	component: '/inventory/components/$productId',
} as const;

/**
 * Units in stock, one row per unit (BE-8-2, WA-8-7 / WA-7-2): the shared table
 * of the Stock page and the warehouse detail.
 *
 * @remarks
 * - `warehouseId` pins the list to one warehouse and hides the warehouse
 *   column and filter (warehouse detail); without it the list spans the
 *   warehouses the caller may see (the server applies the PIC scope).
 * - Status defaults to `in_stock`; filters for category, bin (once a warehouse
 *   is known), search; server sorting and pagination. Only `in_stock` and
 *   `damaged` units keep a warehouse, so other statuses drop the warehouse
 *   and bin filters (the list says why), and a pinned warehouse offers only
 *   those two statuses (ERP-0331). List state lives under
 *   `listKey` (`stock.productUnits`, `warehouse.componentUnits`, ...).
 * - The unit cost column shows only with `product.read_cost` (the server sends
 *   `null` without it anyway).
 */
export function UnitStockTable({
	kind,
	warehouseId,
	listKey,
}: {
	kind: TStockUnitKind;
	/** Pins the list to one warehouse (warehouse detail). */
	warehouseId?: string;
	/** List state key in the shared store. */
	listKey: string;
}) {
	const { t, i18n } = useTranslation(['inventory', 'product', 'common']);
	const navigate = useNavigate();
	const canSeeCost = usePermission('product.read_cost');
	const list = useListState(listKey, { sort: 'serialNumber', order: 'asc', filters: { status: 'in_stock' } });
	const filters = list.filters;
	const pickedStatus = typeof filters.status === 'string' ? filters.status : 'in_stock';
	// A pinned warehouse only holds stored units; a status kept from the Stock page must not empty it.
	const status = warehouseId && !isStoredSerialStatus(pickedStatus) ? 'in_stock' : pickedStatus;
	// Units out of every warehouse (issued, sold, ...) have none to filter on.
	const stored = isStoredSerialStatus(status);
	const pickedWarehouse = warehouseId ?? (stored && typeof filters.warehouseId === 'string' ? filters.warehouseId : undefined);
	const categoryId = typeof filters.categoryId === 'string' ? filters.categoryId : undefined;
	const binId = stored && typeof filters.binId === 'string' ? filters.binId : undefined;
	const search = useDeferredValue(list.search.trim());
	const sort = { key: (list.sort === 'itemName' || list.sort === 'acquiredOn' ? list.sort : 'serialNumber') as TUnitSort, order: list.order };

	const { data, isPending, isError, error } = useQuery({
		...stockUnitsQueryOptions(kind, {
			page: list.page,
			limit: list.limit,
			status,
			storageWarehouseId: pickedWarehouse,
			categoryId,
			binId,
			search: search || undefined,
			sortBy: sort.key,
			sortDir: sort.order,
		}),
		placeholderData: (previous) => previous,
	});
	useClampPage(list.page, data?.meta?.totalPages, list.setPage);

	const warehouses = useQuery(linkedWarehousesQueryOptions());
	const categories = useQuery(catalogCategoriesQueryOptions(kind));
	const bins = (warehouses.data ?? [])
		.find((row) => row.id === pickedWarehouse)
		?.storages.filter((storage) => storage.deletedAt === null) ?? [];
	const statuses = SERIAL_STATUSES.filter(
		(value) => (kind === 'component' || value !== 'installed') && (!warehouseId || isStoredSerialStatus(value)),
	);

	const setFilter = (key: string, value: string | undefined) => {
		const next = { ...filters, [key]: value };
		// A different warehouse has different bins.
		if (key === 'warehouseId') next.binId = undefined;
		list.setFilters(next);
	};
	const onSort = (next: TServerSort<TUnitSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TUnitSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TStockUnit, CellData>[]>(
		() => [
			{
				id: 'serialNumber',
				header: sortHeader(t('inventory:stockUnits.serialNumber'), 'serialNumber'),
				meta: { cellClassName: 'font-mono text-xs' },
				cell: ({ row }) => row.original.serialNumber,
			},
			{
				id: 'item',
				header: sortHeader(t('inventory:stockUnits.item'), 'itemName'),
				cell: ({ row }) => (
					<div className='flex items-center gap-2'>
						<ItemThumb src={row.original.imageUrl} name={row.original.itemName} icon={kind === 'component' ? Cpu : Package} />
						<div>
							<div className='font-medium'>{row.original.itemName}</div>
							<div className='text-xs text-muted-foreground'>{row.original.itemSku}</div>
						</div>
					</div>
				),
			},
			...(warehouseId
				? []
				: [
						{
							id: 'warehouse',
							header: t('inventory:stockUnits.warehouse'),
							cell: ({ row }) => row.original.storageWarehouseName ?? <span className='text-muted-foreground'>—</span>,
						} satisfies ColumnDef<DataTableFeatures, TStockUnit, CellData>,
					]),
			{
				id: 'bin',
				header: t('inventory:stockUnits.bin'),
				cell: ({ row }) => row.original.binName ?? <span className='text-muted-foreground'>{t('inventory:stock.noBin')}</span>,
			},
			{
				id: 'status',
				header: t('inventory:stockUnits.status'),
				cell: ({ row }) => (
					<Badge variant={row.original.status === 'in_stock' ? 'secondary' : 'outline'}>
						{t(`product:status.${row.original.status as (typeof SERIAL_STATUSES)[number]}`)}
					</Badge>
				),
			},
			{
				id: 'acquiredOn',
				header: sortHeader(t('inventory:stockUnits.acquiredOn'), 'acquiredOn'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) => (row.original.acquiredOn ? formatDate(row.original.acquiredOn, i18n.language) : '—'),
			},
			{
				id: 'warranty',
				header: t('inventory:stockUnits.warrantyEnd'),
				meta: { cellClassName: 'text-xs' },
				cell: ({ row }) =>
					row.original.supplierWarrantyExpiresOn ? formatDate(row.original.supplierWarrantyExpiresOn, i18n.language) : '—',
			},
			...(canSeeCost
				? [
						{
							id: 'unitCost',
							header: t('inventory:stockUnits.unitCost'),
							meta: { align: 'right' },
							cell: ({ row }) => (row.original.unitCost === null ? '—' : formatIdr(row.original.unitCost)),
						} satisfies ColumnDef<DataTableFeatures, TStockUnit, CellData>,
					]
				: []),
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps -- sortHeader closes over the sort state listed here
		[t, i18n.language, kind, warehouseId, canSeeCost, sort.key, sort.order],
	);

	const rows = data?.data ?? [];
	const EmptyIcon = kind === 'component' ? Cpu : Package;

	return (
		<div className='flex flex-col gap-3'>
			<div className='flex flex-wrap gap-2'>
				<InputGroup className='max-w-xs'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('inventory:stockUnits.search')}
						placeholder={t('inventory:stockUnits.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
				<NativeSelect
					aria-label={t('inventory:stockUnits.status')}
					value={status}
					onChange={(event) => setFilter('status', event.target.value)}
				>
					{statuses.map((value) => (
						<NativeSelectOption key={value} value={value}>
							{t(`product:status.${value}`)}
						</NativeSelectOption>
					))}
				</NativeSelect>
				{!warehouseId && (
					<NativeSelect
						aria-label={t('inventory:stockUnits.warehouse')}
						disabled={!stored}
						value={pickedWarehouse ?? ''}
						onChange={(event) => setFilter('warehouseId', event.target.value || undefined)}
					>
						<NativeSelectOption value=''>{t('inventory:stockUnits.allWarehouses')}</NativeSelectOption>
						{(warehouses.data ?? []).map((row) => (
							<NativeSelectOption key={row.id} value={row.id}>
								{row.code} — {row.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				)}
				{stored && bins.length > 0 && (
					<NativeSelect
						aria-label={t('inventory:stockUnits.bin')}
						value={binId ?? ''}
						onChange={(event) => setFilter('binId', event.target.value || undefined)}
					>
						<NativeSelectOption value=''>{t('inventory:stockUnits.allBins')}</NativeSelectOption>
						{bins.map((storage) => (
							<NativeSelectOption key={storage.id} value={storage.id}>
								{storage.code} — {storage.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				)}
				<NativeSelect
					aria-label={t('inventory:stockUnits.category')}
					value={categoryId ?? ''}
					onChange={(event) => setFilter('categoryId', event.target.value || undefined)}
				>
					<NativeSelectOption value=''>{t('inventory:stockUnits.allCategories')}</NativeSelectOption>
					{(categories.data ?? []).map((category) => (
						<NativeSelectOption key={category.id} value={category.id}>
							{category.name}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			{!warehouseId && !stored && <p className='text-xs text-muted-foreground'>{t('inventory:stockUnits.notInWarehouseHint')}</p>}
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState
						icon={EmptyIcon}
						title={kind === 'component' ? t('inventory:stockUnits.emptyComponent') : t('inventory:stockUnits.emptyProduct')}
					/>
				) : (
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.id}
						loading={isPending}
						onRowClick={(row) => void navigate({ to: MODEL_ROUTE[kind], params: { productId: row.itemId } })}
					/>
				)}
				<PaginationControls meta={data?.meta} onPageChange={list.setPage} />
			</DataTableCard>
		</div>
	);
}
