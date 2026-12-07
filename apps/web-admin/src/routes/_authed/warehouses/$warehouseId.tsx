import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { createFileRoute, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardAction,
	CardContent,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { Archive, Cpu, Layers, Package, PackageOpen, Pencil, Plus, SearchX } from 'lucide-react';
import { RowActions } from '@/components/data-table/row-actions';
import { MaterialBalanceTable } from '@/components/inventory/material-balance-table';
import { UnitStockTable } from '@/components/inventory/unit-stock-table';
import { WarehouseAccessGate } from '@/components/inventory/warehouse-access-gate';
import { WarehouseEditDialog } from '@/components/inventory/warehouse-edit-dialog';
import { StorageDialog, useArchiveStorage } from '@/components/inventory/storage-dialog';
import { WarehouseAddressCard } from '@/components/inventory/warehouse-address-card';
import { WarehouseManagersSection } from '@/components/inventory/warehouse-managers-section';
import { PageSection } from '@/components/page-section';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { formatIdr } from '@/lib/format';
import { stockValuationQueryOptions } from '@/lib/stock-valuation-api';
import { usePermission } from '@/lib/use-permission';
import { useWarehouseAccess } from '@/lib/use-warehouse-access';
import { type TWarehouseStorage, warehouseQueryOptions } from '@/lib/warehouse-api';

/**
 * `/warehouses/$warehouseId` (WA-7-2) — one warehouse in four sections:
 * goods counts and goods value, the address card, the goods and storage tabs
 * (units, material balances, bins) and the persons in charge.
 */
export const Route = createFileRoute('/_authed/warehouses/$warehouseId')({
	component: WarehouseDetail,
});

function WarehouseDetail() {
	const { t } = useTranslation(['inventory', 'common', 'warehouse', 'product']);
	const { warehouseId } = useParams({ from: Route.id });
	const { isAppAdmin } = useWarehouseAccess();
	const [editOpen, setEditOpen] = useState(false);
	const { data: warehouse, isPending, isError, error } = useQuery(
		warehouseQueryOptions(warehouseId),
	);

	if (isPending) {
		return (
			<WarehouseAccessGate>
				<WarehouseDetailSkeleton showAdminParts={isAppAdmin} />
			</WarehouseAccessGate>
		);
	}

	if (isError) return <ErrorState error={error} bordered />;

	if (!warehouse) {
		return (
			<WarehouseAccessGate>
				<EmptyState icon={SearchX} title={t('warehouse:warehouses.notFound')} bordered />
			</WarehouseAccessGate>
		);
	}

	const stats: Array<[string, number]> = [
		[t('warehouse:warehouses.productUnits'), warehouse.productsCount],
		[t('warehouse:warehouses.componentUnits'), warehouse.componentsCount],
		[t('warehouse:warehouses.materials'), warehouse.materialsCount],
		[t('warehouse:warehouses.equipments'), warehouse.equipmentsCount],
		[t('warehouse:warehouses.storages'), warehouse.storagesCount],
	];

	return (
		<WarehouseAccessGate>
			<div className='flex flex-col gap-6'>
				<div className='flex flex-wrap items-start justify-between gap-4'>
					<div>
						<h1 className='text-2xl font-bold'>{warehouse.name}</h1>
						<p className='font-mono text-sm text-muted-foreground'>
							{warehouse.code}
						</p>
					</div>
					<div className='flex shrink-0 items-center gap-2'>
						{warehouse.organizationId === null ? (
							<Badge variant='outline'>
								{t('warehouse:warehouses.global')}
							</Badge>
						) : (
							<Badge variant='secondary'>
								{t('warehouse:warehouses.organization')}
							</Badge>
						)}
						{warehouse.isDefault ? (
							<Badge>{t('warehouse:warehouses.default')}</Badge>
						) : null}
						{!warehouse.isActive ? (
							<Badge variant='outline'>
								{t('warehouse:warehouses.inactive')}
							</Badge>
						) : null}
						<Button variant='outline' onClick={() => setEditOpen(true)}>
							<Pencil data-icon='inline-start' />
							{t('common:action.edit')}
						</Button>
					</div>
				</div>

				{/* Section 1: goods and goods value (no section title) ------- */}
				<div className='grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6'>
					{stats.map(([label, value]) => (
						<Card key={label}>
							<CardHeader>
								<CardTitle className='text-sm font-medium text-muted-foreground'>
									{label}
								</CardTitle>
							</CardHeader>
							<CardContent>
								<p className='text-2xl font-bold tabular-nums'>{value}</p>
							</CardContent>
						</Card>
					))}
					<GoodsValueCard warehouseId={warehouseId} />
				</div>

				{/* Section 2: address (title inside the card) ---------------- */}
				<WarehouseAddressCard
					address={warehouse.address}
					onEdit={() => setEditOpen(true)}
				/>

				{/* Section 3: goods and storage --------------------------------- */}
				{/* The unit and balance tabs stay app-admin only, as before: a PIC
				    grant confers no stock reads. A warehouse holds units, not
				    catalog items (owner, 2026-12-05). */}
				<PageSection
					title={t('warehouse:warehouses.goodsTitle')}
					description={t('warehouse:warehouses.goodsDescription')}
				>
					<Tabs defaultValue={isAppAdmin ? 'productUnits' : 'storage'}>
						<TabsList className='w-full'>
							{isAppAdmin ? (
								<>
									<TabsTrigger value='productUnits' className='flex-1'>
										<Package />
										{t('warehouse:warehouses.productUnits')}
									</TabsTrigger>
									<TabsTrigger value='componentUnits' className='flex-1'>
										<Cpu />
										{t('warehouse:warehouses.componentUnits')}
									</TabsTrigger>
									<TabsTrigger value='materials' className='flex-1'>
										<Layers />
										{t('warehouse:warehouses.materials')}
									</TabsTrigger>
								</>
							) : null}
							<TabsTrigger value='storage' className='flex-1'>
								<Archive />
								{t('warehouse:warehouses.storageTab')}
							</TabsTrigger>
						</TabsList>
						{isAppAdmin ? (
							<>
								<TabsContent value='productUnits'>
									<UnitStockTable
										kind='product'
										warehouseId={warehouseId}
										listKey='warehouse.productUnits'
									/>
								</TabsContent>
								<TabsContent value='componentUnits'>
									<UnitStockTable
										kind='component'
										warehouseId={warehouseId}
										listKey='warehouse.componentUnits'
									/>
								</TabsContent>
								<TabsContent value='materials'>
									<MaterialBalanceTable
										warehouseId={warehouseId}
										listKey='warehouse.materials'
									/>
								</TabsContent>
							</>
						) : null}
						<TabsContent value='storage'>
							<StorageTab
								warehouseId={warehouseId}
								warehouseIsActive={warehouse.isActive}
							/>
						</TabsContent>
					</Tabs>
				</PageSection>

				{/* Section 4: persons in charge, an application-admin fact ----- */}
				{isAppAdmin ? <WarehouseManagersSection warehouseId={warehouseId} /> : null}
			</div>
			<WarehouseEditDialog
				warehouseId={editOpen ? warehouseId : null}
				onOpenChange={setEditOpen}
			/>
		</WarehouseAccessGate>
	);
}

/**
 * The goods value stat card: the warehouse total at cost with its product
 * unit, component unit and material lines (BE-8-2).
 *
 * @remarks
 * Reads `warehouses[0]` of `GET /stock/valuation?warehouseId=`. Rendered only
 * with `stock.read` and `product.read_cost`; without them, or while the row is
 * missing, there is no card at all rather than an empty or zero one.
 */
function GoodsValueCard({ warehouseId }: { warehouseId: string }) {
	const { t } = useTranslation(['warehouse']);
	const canRead = usePermission('stock.read');
	const canSeeCost = usePermission('product.read_cost');
	const enabled = canRead && canSeeCost;
	const { data, isPending } = useQuery({
		...stockValuationQueryOptions({ warehouseId, page: 1, limit: 1 }),
		enabled,
	});
	if (!enabled) return null;
	if (isPending) {
		return (
			<Card>
				<CardHeader>
					<Skeleton className='h-3 w-20' />
				</CardHeader>
				<CardContent>
					<Skeleton className='h-7 w-28' />
				</CardContent>
			</Card>
		);
	}
	const row = data?.warehouses[0];
	if (!row) return null;
	const lines: Array<[string, number]> = [
		[t('warehouse:warehouses.productUnits'), row.productUnitsValue],
		[t('warehouse:warehouses.componentUnits'), row.componentUnitsValue],
		[t('warehouse:warehouses.materials'), row.materialsValue],
	];
	return (
		<Card>
			<CardHeader>
				<CardTitle className='text-sm font-medium text-muted-foreground'>
					{t('warehouse:warehouses.goodsValue')}
				</CardTitle>
			</CardHeader>
			<CardContent className='flex flex-col gap-1'>
				<p className='text-xl font-bold tabular-nums'>{formatIdr(row.totalValue)}</p>
				{lines.map(([label, value]) => (
					<p key={label} className='flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground'>
						<span>{label}</span>
						<span className='tabular-nums'>{formatIdr(value)}</span>
					</p>
				))}
			</CardContent>
		</Card>
	);
}

/**
 * The storage tab: bins table plus create/edit/archive actions.
 *
 * @remarks
 * The only managed tab — items are read-only here by design; their home is
 * the item master pages. Create is disabled when the warehouse is inactive
 * (the backend rejects it with `inventory.warehouseInactive`); archiving a
 * bin stays available for both active and inactive warehouses.
 */
function StorageTab({
	warehouseId,
	warehouseIsActive,
}: {
	warehouseId: string;
	warehouseIsActive: boolean;
}) {
	const { t } = useTranslation(['inventory', 'common', 'warehouse', 'product']);
	const archiveStorage = useArchiveStorage(warehouseId);
	const confirm = useConfirm();
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editing, setEditing] = useState<string | undefined>(undefined);
	const { data: warehouse } = useQuery(warehouseQueryOptions(warehouseId));
	const storages = warehouse?.storages ?? [];

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TWarehouseStorage, CellData>[]
	>(
		() => [
			{
				accessorKey: 'code',
				header: t('warehouse:warehouses.storageCode'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'name',
				header: t('warehouse:warehouses.storageName'),
				cell: ({ row }) => row.original.name ?? '—',
			},
			{
				id: 'binType',
				header: t('warehouse:warehouses.binType'),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => row.original.binType ?? '—',
			},
			{
				id: 'capacity',
				header: t('warehouse:warehouses.capacity'),
				meta: { cellClassName: 'tabular-nums' },
				cell: ({ row }) => row.original.capacity ?? '—',
			},
			{
				id: 'state',
				header: t('warehouse:warehouses.state'),
				cell: ({ row }) =>
					row.original.isActive ? (
						<Badge variant='secondary'>
							{t('warehouse:warehouses.active')}
						</Badge>
					) : (
						<Badge variant='outline'>
							{t('warehouse:warehouses.inactive')}
						</Badge>
					),
			},
			{
				id: 'actions',
				header: t('common:action.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('common:action.actions')}
						actions={[
							{
								key: 'edit',
								label: t('common:action.edit'),
								icon: Pencil,
								onSelect: () => {
									setEditing(row.original.id);
									setDialogOpen(true);
								},
							},
							{
								key: 'archive',
								label: t('product:detail.archive'),
								icon: Archive,
								destructive: true,
								disabled: archiveStorage.isPending,
								onSelect: async () => {
									if (
										await confirm({
											title: t('warehouse:warehouses.archiveConfirmTitle'),
											destructive: true,
										})
									) {
										archiveStorage.mutate(row.original.id);
									}
								},
							},
						]}
					/>
				),
			},
		],
		[archiveStorage, confirm, t],
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('warehouse:warehouses.storages')}</CardTitle>
				<CardAction>
					<Button
						size='sm'
						disabled={!warehouseIsActive}
						onClick={() => {
							setEditing(undefined);
							setDialogOpen(true);
						}}
					>
						<Plus data-icon='inline-start' />
						{t('warehouse:warehouses.addStorage')}
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent className='flex flex-col gap-3'>
				{storages.length === 0 ? (
					<EmptyState
						icon={PackageOpen}
						title={t('warehouse:warehouses.noStoragesTitle')}
						description={t('warehouse:warehouses.noStorages')}
						className='py-4'
					/>
				) : (
					<DataTable
						columns={columns}
						data={storages}
						getRowId={(storage) => storage.id}
						sortable
					/>
				)}
			</CardContent>
			<StorageDialog
				warehouseId={warehouseId}
				storage={
					editing
						? storages.find((storage) => storage.id === editing)
						: undefined
				}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
			/>
		</Card>
	);
}

/**
 * Loading state shaped like the page: header, stat cards, the address card
 * with its map block, the tab bar with table rows and, for an application
 * admin, the persons-in-charge table.
 */
function WarehouseDetailSkeleton({ showAdminParts }: { showAdminParts: boolean }) {
	return (
		<div className='flex flex-col gap-6' aria-busy='true'>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div className='flex flex-col gap-2'>
					<Skeleton className='h-8 w-64' />
					<Skeleton className='h-4 w-24' />
				</div>
				<Skeleton className='h-9 w-20' />
			</div>
			<div className='grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6'>
				{Array.from({ length: 6 }, (_, index) => (
					<Card key={index}>
						<CardHeader>
							<Skeleton className='h-3 w-16' />
						</CardHeader>
						<CardContent>
							<Skeleton className='h-7 w-10' />
						</CardContent>
					</Card>
				))}
			</div>
			<Card>
				<CardHeader>
					<Skeleton className='h-5 w-32' />
				</CardHeader>
				<CardContent className='grid gap-6 md:grid-cols-2'>
					<div className='flex flex-col gap-2'>
						{Array.from({ length: 8 }, (_, index) => (
							<Skeleton key={index} className='h-4 w-full max-w-sm' />
						))}
					</div>
					<Skeleton className='h-64 w-full rounded-lg' />
				</CardContent>
			</Card>
			<div className='flex flex-col gap-4'>
				<div className='flex flex-col gap-2'>
					<Skeleton className='h-6 w-56' />
					<Skeleton className='h-4 w-80' />
				</div>
				<div className='flex gap-2'>
					{Array.from({ length: 4 }, (_, index) => (
						<Skeleton key={index} className='h-8 flex-1' />
					))}
				</div>
				<SkeletonRows />
			</div>
			{showAdminParts ? (
				<div className='flex flex-col gap-3'>
					<Skeleton className='h-6 w-48' />
					<Skeleton className='h-4 w-72' />
					<SkeletonRows />
				</div>
			) : null}
		</div>
	);
}

function SkeletonRows() {
	return (
		<Card>
			<CardContent className='flex flex-col gap-3 py-6'>
				{Array.from({ length: 4 }, (_, index) => (
					<Skeleton key={index} className='h-4 w-full' />
				))}
			</CardContent>
		</Card>
	);
}
