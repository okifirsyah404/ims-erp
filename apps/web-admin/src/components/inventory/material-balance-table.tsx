import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Layers, Search } from 'lucide-react';

import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Field, FieldLabel } from '@ims-erp/ui/components/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@ims-erp/ui/components/input-group';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { ServerSortHeader, type TServerSort } from '@/components/data-table/server-sort-header';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ItemThumb } from '@/components/item-thumb';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatDateTime, formatIdr, formatNumber } from '@/lib/format';
import { useListState } from '@/lib/list-state-store';
import { balancesQueryOptions, type TBalanceListParams, type TStockBalance } from '@/lib/stock-api';
import { useClampPage } from '@/lib/use-clamp-page';
import { usePermission } from '@/lib/use-permission';
import { linkedWarehousesQueryOptions } from '@/lib/warehouse-api';

type TBalanceSort = NonNullable<TBalanceListParams['sort']>;
const SORTS: readonly TBalanceSort[] = [
	'quantityOnHand',
	'quantityReserved',
	'quantityAvailable',
	'quantityDamaged',
	'averageCost',
	'totalValue',
	'lastMovementAt',
	'createdAt',
	'updatedAt',
];

/**
 * Material balances, one row per material, warehouse and bin (BE-8-2,
 * WA-8-7 / WA-7-2): the shared table of the Stock page and the warehouse
 * detail.
 *
 * @remarks
 * - `warehouseId` pins the list to one warehouse and hides the warehouse
 *   column and filter (warehouse detail); without it the list spans the
 *   warehouses the caller may see (the server applies the PIC scope).
 * - `quantityAvailable` is displayed rather than derived: it is a real
 *   Postgres `CHECK`, so the UI must not recompute it and risk disagreeing.
 * - Average cost and total value show only with `product.read_cost` (the
 *   server sends `null` without it anyway). List state lives under `listKey`.
 */
export function MaterialBalanceTable({
	warehouseId,
	listKey,
}: {
	/** Pins the list to one warehouse (warehouse detail). */
	warehouseId?: string;
	/** List state key in the shared store. */
	listKey: string;
}) {
	const { t, i18n } = useTranslation(['inventory', 'common']);
	const navigate = useNavigate();
	const canSeeCost = usePermission('product.read_cost');
	const list = useListState(listKey, { sort: 'updatedAt', order: 'desc', filters: { inStockOnly: true } });
	const filters = list.filters;
	const pickedWarehouse = warehouseId ?? (typeof filters.warehouseId === 'string' ? filters.warehouseId : undefined);
	const inStockOnly = filters.inStockOnly === true;
	const search = useDeferredValue(list.search.trim());
	const sort = { key: (SORTS.includes(list.sort as TBalanceSort) ? list.sort : 'updatedAt') as TBalanceSort, order: list.order };

	const { data, isPending, isError, error } = useQuery({
		...balancesQueryOptions({
			page: list.page,
			limit: list.limit,
			warehouseId: pickedWarehouse,
			inStockOnly,
			search: search || undefined,
			sort: sort.key,
			order: sort.order,
		}),
		placeholderData: (previous) => previous,
	});
	useClampPage(list.page, data?.meta?.totalPages, list.setPage);
	// Warehouse filter options and bin labels (the balance row carries the bin id only).
	const warehouses = useQuery(linkedWarehousesQueryOptions());
	const binNames = new Map(
		(warehouses.data ?? []).flatMap((row) => row.storages.map((storage) => [storage.id, `${storage.code} — ${storage.name}`] as const)),
	);

	const onSort = (next: TServerSort<TBalanceSort>) => list.setSort(next.key, next.order);
	const sortHeader = (title: string, key: TBalanceSort) => () => (
		<ServerSortHeader title={title} sortKey={key} sort={sort} onSortChange={onSort} />
	);

	const columns = useMemo<ColumnDef<DataTableFeatures, TStockBalance, CellData>[]>(
		() => [
			{
				id: 'material',
				header: t('inventory:materialBalances.material'),
				cell: ({ row }) => (
					<div className='flex items-center gap-2'>
						<ItemThumb src={row.original.imageUrl} name={row.original.itemName ?? row.original.materialId} icon={Layers} />
						<span className='font-medium'>
							{row.original.itemName ?? <span className='font-mono text-xs text-muted-foreground'>{row.original.materialId}</span>}
						</span>
					</div>
				),
			},
			...(warehouseId
				? []
				: [
						{
							id: 'warehouse',
							header: t('inventory:stock.warehouse'),
							cell: ({ row }) => row.original.warehouseName ?? <span className='text-muted-foreground'>—</span>,
						} satisfies ColumnDef<DataTableFeatures, TStockBalance, CellData>,
					]),
			{
				id: 'bin',
				header: t('inventory:stock.bin'),
				cell: ({ row }) =>
					row.original.binId === null ? (
						<span className='text-muted-foreground'>{t('inventory:stock.noBin')}</span>
					) : (
						<span className='text-xs'>{binNames.get(row.original.binId) ?? row.original.binId}</span>
					),
			},
			{
				accessorKey: 'quantityOnHand',
				header: sortHeader(t('inventory:stock.onHand'), 'quantityOnHand'),
				meta: { align: 'right', cellClassName: 'font-mono' },
				// The API sends 3-decimal strings ("100.000"); shown raw they read as 100 thousand in Indonesian (ERP-0331).
				cell: ({ row }) => formatNumber(row.original.quantityOnHand, i18n.language),
			},
			{
				accessorKey: 'quantityReserved',
				header: sortHeader(t('inventory:stock.reserved'), 'quantityReserved'),
				meta: { align: 'right', cellClassName: 'font-mono text-muted-foreground' },
				cell: ({ row }) => formatNumber(row.original.quantityReserved, i18n.language),
			},
			{
				// B-13: damaged returns stay on hand but are never available.
				accessorKey: 'quantityDamaged',
				header: sortHeader(t('inventory:stock.damaged'), 'quantityDamaged'),
				meta: { align: 'right', cellClassName: 'font-mono text-muted-foreground' },
				cell: ({ row }) => formatNumber(row.original.quantityDamaged, i18n.language),
			},
			{
				accessorKey: 'quantityAvailable',
				header: sortHeader(t('inventory:stock.available'), 'quantityAvailable'),
				meta: { align: 'right', cellClassName: 'font-mono font-medium' },
				cell: ({ row }) => formatNumber(row.original.quantityAvailable, i18n.language),
			},
			...(canSeeCost
				? [
						{
							id: 'averageCost',
							header: sortHeader(t('inventory:value.averageCost'), 'averageCost'),
							meta: { align: 'right' },
							cell: ({ row }) => (row.original.averageCost == null ? '—' : formatIdr(row.original.averageCost)),
						} satisfies ColumnDef<DataTableFeatures, TStockBalance, CellData>,
						{
							id: 'totalValue',
							header: sortHeader(t('inventory:value.totalValue'), 'totalValue'),
							meta: { align: 'right', cellClassName: 'font-medium' },
							cell: ({ row }) => (row.original.totalValue == null ? '—' : formatIdr(row.original.totalValue)),
						} satisfies ColumnDef<DataTableFeatures, TStockBalance, CellData>,
					]
				: []),
			{
				id: 'lastMovement',
				header: sortHeader(t('inventory:stock.lastMovement'), 'lastMovementAt'),
				meta: { cellClassName: 'text-xs text-muted-foreground' },
				cell: ({ row }) => (row.original.lastMovementAt === null ? '—' : formatDateTime(row.original.lastMovementAt, i18n.language)),
			},
		],
		// eslint-disable-next-line react-hooks/exhaustive-deps -- sortHeader and binNames close over the state listed here
		[t, i18n.language, warehouseId, canSeeCost, sort.key, sort.order, warehouses.data],
	);

	const rows = data?.data ?? [];

	return (
		<div className='flex flex-col gap-3'>
			<div className='flex flex-wrap items-center gap-2'>
				<InputGroup className='max-w-xs'>
					<InputGroupAddon align='inline-start'>
						<Search aria-hidden='true' />
					</InputGroupAddon>
					<InputGroupInput
						type='search'
						aria-label={t('inventory:materialBalances.search')}
						placeholder={t('inventory:materialBalances.search')}
						value={list.search}
						onChange={(event) => list.setSearch(event.target.value)}
					/>
				</InputGroup>
				{!warehouseId && (
					<NativeSelect
						aria-label={t('inventory:stock.warehouse')}
						value={pickedWarehouse ?? ''}
						onChange={(event) => list.setFilters({ ...filters, warehouseId: event.target.value || undefined })}
					>
						<NativeSelectOption value=''>{t('inventory:stockUnits.allWarehouses')}</NativeSelectOption>
						{(warehouses.data ?? []).map((row) => (
							<NativeSelectOption key={row.id} value={row.id}>
								{row.code} — {row.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				)}
				<Field orientation='horizontal' className='w-auto'>
					<Checkbox
						id={`${listKey}-in-stock-only`}
						checked={inStockOnly}
						onCheckedChange={(checked) => list.setFilters({ ...filters, inStockOnly: checked === true })}
					/>
					<FieldLabel htmlFor={`${listKey}-in-stock-only`}>{t('inventory:stock.inStockOnly')}</FieldLabel>
				</Field>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && rows.length === 0 ? (
					<EmptyState icon={Layers} title={t('inventory:materialBalances.empty')} />
				) : (
					<DataTable
						columns={columns}
						data={rows}
						getRowId={(row) => row.id}
						loading={isPending}
						onRowClick={(row) => void navigate({ to: '/inventory/materials/$productId', params: { productId: row.materialId } })}
					/>
				)}
				<PaginationControls meta={data?.meta} onPageChange={list.setPage} />
			</DataTableCard>
		</div>
	);
}
