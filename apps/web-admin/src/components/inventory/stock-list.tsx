import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Cpu, Layers, Package, PackageMinus, PackagePlus } from 'lucide-react';

import { Button } from '@ims-erp/ui/components/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@ims-erp/ui/components/tabs';
import { useConfirm } from '@/components/confirm-dialog';
import { MaterialBalanceTable } from '@/components/inventory/material-balance-table';
import { StockMovementDialog, type TStockMovementMode } from '@/components/inventory/stock-movement-dialog';
import { UnitStockTable } from '@/components/inventory/unit-stock-table';
import { useListState } from '@/lib/list-state-store';
import { recomputeBalances } from '@/lib/stock-api';
import { usePermission } from '@/lib/use-permission';

const TABS = ['productUnits', 'componentUnits', 'materials'] as const;
type TStockTab = (typeof TABS)[number];

/**
 * The Stock page (WA-8-7, BE-8-2): what is stored, shown as stored.
 *
 * @remarks
 * Three full-width tabs: product units and component units (one row per unit)
 * and material balances (quantity per warehouse and bin). The tables are the
 * shared ones of the warehouse detail, here without a warehouse: they add a
 * warehouse column and filter, and the server narrows them to the warehouses
 * the caller may see. The active tab lives in the list-state store
 * (`stock.tab`), each table under its own key (`stock.productUnits`, ...).
 *
 * The header opens the receive and issue dialogs (WA-8-8 / WA-8-9); stock
 * adjustment stays a page.
 */
export function StockList() {
	const { t } = useTranslation(['inventory', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	// Backend guards: `stock:receive`, `stock:issue`; raising an adjustment
	// needs `stock_adjustment:create`, recomputing balances `stock_adjustment:post`.
	const canReceive = usePermission('stock.receive');
	const canIssue = usePermission('stock.issue');
	const canAdjust = usePermission('stock_adjustment.create');
	const canRecompute = usePermission('stock_adjustment.post');
	const tabState = useListState('stock.tab', { filters: { tab: 'productUnits' } });
	const tab: TStockTab = TABS.includes(tabState.filters.tab as TStockTab) ? (tabState.filters.tab as TStockTab) : 'productUnits';
	const [dialog, setDialog] = useState<TStockMovementMode | null>(null);

	const recompute = useMutation({
		mutationFn: () => recomputeBalances(),
		onSuccess: () => {
			// Rebuilding rewrites every balance row, so the lists are stale.
			void queryClient.invalidateQueries({ queryKey: ['stock'] });
		},
	});

	const icons = { productUnits: Package, componentUnits: Cpu, materials: Layers } as const;

	return (
		<div className='space-y-4'>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-semibold'>{t('inventory:stock.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('inventory:stock.description')}</p>
				</div>
				<div className='flex shrink-0 flex-wrap items-center gap-2'>
					<Button variant='outline' render={<Link to='/inventory/stock/movements' />}>
						{t('inventory:stock.movements')}
					</Button>
					{canAdjust && (
						<Button variant='outline' render={<Link to='/inventory/stock/adjust' />}>
							{t('inventory:stock.adjust')}
						</Button>
					)}
					{canIssue && (
						<Button variant='outline' onClick={() => setDialog('issue')}>
							<PackageMinus data-icon='inline-start' />
							{t('inventory:manualStock.issueTitle')}
						</Button>
					)}
					{canReceive && (
						<Button onClick={() => setDialog('receive')}>
							<PackagePlus data-icon='inline-start' />
							{t('inventory:manualStock.receiveTitle')}
						</Button>
					)}
				</div>
			</div>

			<Tabs value={tab} onValueChange={(next) => tabState.setFilters({ tab: String(next) })}>
				<TabsList className='w-full'>
					{TABS.map((value) => {
						const Icon = icons[value];
						return (
							<TabsTrigger key={value} value={value} className='flex-1'>
								<Icon aria-hidden='true' />
								{t(`inventory:stock.tab.${value}`)}
							</TabsTrigger>
						);
					})}
				</TabsList>
				<TabsContent value='productUnits' className='pt-3'>
					<UnitStockTable kind='product' listKey='stock.productUnits' />
				</TabsContent>
				<TabsContent value='componentUnits' className='pt-3'>
					<UnitStockTable kind='component' listKey='stock.componentUnits' />
				</TabsContent>
				<TabsContent value='materials' className='space-y-3 pt-3'>
					<MaterialBalanceTable listKey='stock.materials' />
					{/* A repair tool, not a routine call: the running balance is already
					    correct, so this is offered but not advertised. */}
					<div className='flex items-center gap-3'>
						{canRecompute && (
							<Button
								variant='ghost'
								size='sm'
								disabled={recompute.isPending}
								onClick={async () => {
									if (
										await confirm({
											title: t('inventory:stock.recomputeConfirm'),
											description: t('inventory:stock.recomputeConfirmBody'),
											destructive: true,
										})
									) {
										recompute.mutate(undefined);
									}
								}}
							>
								{t('inventory:stock.recompute')}
							</Button>
						)}
						{recompute.isSuccess && recompute.data ? (
							<span className='text-xs text-muted-foreground'>
								{t('inventory:stock.recomputed', {
									written: recompute.data.written,
									removed: recompute.data.removed,
								})}
							</span>
						) : null}
						{recompute.isError ? <span className='text-xs text-destructive'>{recompute.error.message}</span> : null}
					</div>
				</TabsContent>
			</Tabs>

			{dialog && (
				<StockMovementDialog mode={dialog} open onOpenChange={(open) => !open && setDialog(null)} />
			)}
		</div>
	);
}
