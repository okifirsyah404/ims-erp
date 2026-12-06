import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';
import type { CellData, ColumnDef } from '@tanstack/react-table';

import { Button } from '@ims-erp/ui/components/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@ims-erp/ui/components/card';
import { UserMinus, Users } from 'lucide-react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { RowActions } from '@/components/data-table/row-actions';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { useConfirm } from '@/components/confirm-dialog';
import { toast } from '@/components/toast';
import {
	type TWarehouseManager,
	assignWarehouseManager,
	unassignWarehouseManager,
	warehouseManagerCandidatesQueryOptions,
	warehouseManagersQueryOptions,
} from '@/lib/warehouse-api';
import { SearchableSelect, type TSearchableOption } from './searchable-select';

/**
 * Persons in charge of one warehouse (ADR-0017).
 *
 * @remarks
 * Application-admin only: the parent detail page hides this tab for a person
 * in charge, and the backend refuses both endpoints to non-admins. The picker
 * searches **all** accounts, not one organization's members — a PIC needs no
 * membership at all, which is why it cannot reuse `GET /admin/users`.
 */
export function WarehouseManagersTab({ warehouseId }: { warehouseId: string }) {
	const { t, i18n } = useTranslation(['inventory', 'common', 'warehouse']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [term, setTerm] = useState('');
	const [selected, setSelected] = useState<TSearchableOption | null>(null);

	const managers = useQuery(warehouseManagersQueryOptions(warehouseId));
	const candidates = useQuery({
		...warehouseManagerCandidatesQueryOptions(term),
		placeholderData: (previous) => previous,
	});

	const invalidate = () => {
		void queryClient.invalidateQueries({
			queryKey: ['warehouses', warehouseId, 'managers'],
		});
	};

	const assign = useMutation({
		mutationFn: (userId: string) => assignWarehouseManager(warehouseId, userId),
		onSuccess: () => {
			toast.success(t('warehouse:warehouses.managerAssigned'));
			setSelected(null);
			setTerm('');
			invalidate();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const unassign = useMutation({
		mutationFn: (userId: string) =>
			unassignWarehouseManager(warehouseId, userId),
		onSuccess: () => {
			toast.success(t('warehouse:warehouses.managerUnassigned'));
			invalidate();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const columns = useMemo<
		ColumnDef<DataTableFeatures, TWarehouseManager, CellData>[]
	>(
		() => [
			{
				id: 'account',
				accessorFn: (row) => row.name ?? row.email ?? '',
				header: ({ column }) => (
					<DataTableColumnHeader
						column={column}
						title={t('warehouse:warehouses.managerAccount')}
					/>
				),
				meta: { cellClassName: 'font-medium' },
				cell: ({ row }) =>
					row.original.name ?? row.original.email ?? (
						<span className='text-muted-foreground'>
							{t('warehouse:warehouses.managerUnknownAccount')}
						</span>
					),
			},
			{
				id: 'assignedAt',
				accessorFn: (row) => row.assignedAt,
				header: ({ column }) => (
					<DataTableColumnHeader
						column={column}
						title={t('warehouse:warehouses.managerAssignedAt')}
					/>
				),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatDate(row.original.assignedAt, i18n.language),
			},
			{
				id: 'actions',
				header: () => (
					<span className='sr-only'>
						{t('warehouse:warehouses.unassignManagerAction')}
					</span>
				),
				meta: { align: 'right' },
				cell: ({ row }) => (
					<RowActions
						label={t('warehouse:warehouses.unassignManagerAction')}
						actions={[
							{
								key: 'unassign',
								label: t('warehouse:warehouses.unassignManagerAction'),
								icon: UserMinus,
								disabled: unassign.isPending,
								destructive: true,
								onSelect: async () => {
									if (
										await confirm({
											title: t('warehouse:warehouses.unassignManagerConfirm'),
											destructive: true,
										})
									) {
										unassign.mutate(row.original.userId);
									}
								},
							},
						]}
					/>
				),
			},
		],
		[confirm, i18n.language, t, unassign],
	);

	const assignedIds = new Set((managers.data ?? []).map((row) => row.userId));
	const available: TSearchableOption[] = (candidates.data ?? [])
		.filter((candidate) => !assignedIds.has(candidate.id))
		.map((candidate) => ({
			value: candidate.id,
			label: `${candidate.name} (${candidate.email})`,
		}));
	// The combobox resolves its label from the option list, so keep the chosen
	// account listed even after the search term moves away from it.
	const options =
		selected && !available.some((option) => option.value === selected.value)
			? [selected, ...available]
			: available;

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('warehouse:warehouses.managersTitle')}</CardTitle>
				<CardDescription>{t('warehouse:warehouses.managersHint')}</CardDescription>
			</CardHeader>
			<CardContent className='flex flex-col gap-4'>
				<div className='flex items-end gap-2'>
					<div className='flex w-80 flex-col gap-1'>
						<span className='text-xs text-muted-foreground'>
							{t('warehouse:warehouses.assignManager')}
						</span>
						<SearchableSelect
							value={selected?.value ?? null}
							options={options}
							loading={candidates.isFetching}
							placeholder={t('warehouse:warehouses.assignManagerPlaceholder')}
							emptyLabel={t('warehouse:warehouses.assignManagerEmpty')}
							onSearch={setTerm}
							onChange={(value) =>
								setSelected(
									value
										? (options.find((option) => option.value === value) ?? null)
										: null,
								)
							}
						/>
					</div>
					<Button
						size='sm'
						disabled={!selected || assign.isPending}
						onClick={() => selected && assign.mutate(selected.value)}
					>
						{t('warehouse:warehouses.assignManagerAction')}
					</Button>
				</div>

				{managers.isError ? (
					<ErrorState error={managers.error} size='sm' />
				) : !managers.isPending && (managers.data ?? []).length === 0 ? (
					<EmptyState icon={Users} title={t('warehouse:warehouses.noManagers')} size='sm' />
				) : (
					<DataTable
						columns={columns}
						data={managers.data ?? []}
						getRowId={(row) => row.userId}
						loading={managers.isPending}
						sortable
					/>
				)}
			</CardContent>
		</Card>
	);
}
