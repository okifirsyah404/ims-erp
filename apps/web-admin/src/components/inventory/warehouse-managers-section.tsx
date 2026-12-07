import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { Plus, UserMinus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';

import { Avatar, AvatarFallback } from '@ims-erp/ui/components/avatar';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader } from '@ims-erp/ui/components/card';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { Field } from '@ims-erp/ui/components/field';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { PageSection } from '@/components/page-section';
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
 * Section 4 of the warehouse detail (WA-7-2): persons in charge (ADR-0017).
 *
 * @remarks
 * Application-admin only: the detail page hides it for a person in charge,
 * and the backend refuses both endpoints to non-admins. The list is short
 * and not paginated by the backend, so the table sorts client-side. The
 * picker searches **all** accounts: a PIC needs no organization membership.
 */
export function WarehouseManagersSection({ warehouseId }: { warehouseId: string }) {
	const { t, i18n } = useTranslation(['warehouse', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [assignOpen, setAssignOpen] = useState(false);

	const managers = useQuery(warehouseManagersQueryOptions(warehouseId));

	const unassign = useMutation({
		mutationFn: (userId: string) => unassignWarehouseManager(warehouseId, userId),
		onSuccess: () => {
			toast.success(t('warehouse:warehouses.managerUnassigned'));
			void queryClient.invalidateQueries({ queryKey: ['warehouses', warehouseId, 'managers'] });
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const columns = useMemo<ColumnDef<DataTableFeatures, TWarehouseManager, CellData>[]>(
		() => [
			{
				id: 'account',
				accessorFn: (row) => row.name ?? row.email ?? '',
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('warehouse:warehouses.managerAccount')} />
				),
				cell: ({ row }) => <ManagerIdentity manager={row.original} />,
			},
			{
				id: 'assignedAt',
				accessorFn: (row) => row.assignedAt,
				header: ({ column }) => (
					<DataTableColumnHeader column={column} title={t('warehouse:warehouses.managerAssignedAt')} />
				),
				meta: { cellClassName: 'text-muted-foreground' },
				cell: ({ row }) => formatDate(row.original.assignedAt, i18n.language),
			},
			{
				id: 'actions',
				header: () => t('common:action.actions'),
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

	const rows = managers.data ?? [];

	return (
		<PageSection
			title={t('warehouse:warehouses.managersTitle')}
			description={t('warehouse:warehouses.managersHint')}
		>
			<Card>
				<CardHeader>
					<CardAction>
						<Button size='sm' onClick={() => setAssignOpen(true)}>
							<Plus data-icon='inline-start' />
							{t('warehouse:warehouses.assignManagerAction')}
						</Button>
					</CardAction>
				</CardHeader>
				<CardContent>
					{managers.isError ? (
						<ErrorState error={managers.error} size='sm' />
					) : !managers.isPending && rows.length === 0 ? (
						<EmptyState icon={Users} title={t('warehouse:warehouses.noManagers')} size='sm' />
					) : (
						<DataTable
							columns={columns}
							data={rows}
							getRowId={(row) => row.userId}
							loading={managers.isPending}
							sortable
						/>
					)}
				</CardContent>
			</Card>
			<AssignManagerDialog
				open={assignOpen}
				onOpenChange={setAssignOpen}
				warehouseId={warehouseId}
				assignedIds={new Set(rows.map((row) => row.userId))}
			/>
		</PageSection>
	);
}

/** Avatar initials + name + email in one cell (the `/hr/employees` style). */
function ManagerIdentity({ manager }: { manager: TWarehouseManager }) {
	const { t } = useTranslation(['warehouse']);
	const display = manager.name ?? manager.email;
	const initials = (display ?? '')
		.split(/[\s@.]+/)
		.filter(Boolean)
		.map((part) => part[0])
		.slice(0, 2)
		.join('')
		.toUpperCase();
	return (
		<div className='flex items-center gap-3'>
			<Avatar className='size-9'>
				<AvatarFallback>{initials || '—'}</AvatarFallback>
			</Avatar>
			<div className='flex min-w-0 flex-col'>
				{display ? (
					<span className='font-medium'>{manager.name ?? manager.email}</span>
				) : (
					<span className='text-muted-foreground'>
						{t('warehouse:warehouses.managerUnknownAccount')}
					</span>
				)}
				{manager.name && manager.email ? (
					<span className='truncate text-xs text-muted-foreground'>{manager.email}</span>
				) : null}
			</div>
		</div>
	);
}

/** The candidate search and Assign action, opened from the section header. */
function AssignManagerDialog({
	open,
	onOpenChange,
	warehouseId,
	assignedIds,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	warehouseId: string;
	assignedIds: Set<string>;
}) {
	const { t } = useTranslation(['warehouse', 'common']);
	const queryClient = useQueryClient();
	const [term, setTerm] = useState('');
	const [selected, setSelected] = useState<TSearchableOption | null>(null);

	const candidates = useQuery({
		...warehouseManagerCandidatesQueryOptions(term),
		enabled: open,
		placeholderData: (previous) => previous,
	});

	function close(next: boolean) {
		if (!next) {
			setSelected(null);
			setTerm('');
		}
		onOpenChange(next);
	}

	const assign = useMutation({
		mutationFn: (userId: string) => assignWarehouseManager(warehouseId, userId),
		onSuccess: () => {
			toast.success(t('warehouse:warehouses.managerAssigned'));
			void queryClient.invalidateQueries({ queryKey: ['warehouses', warehouseId, 'managers'] });
			close(false);
		},
		onError: (error: Error) => toast.error(error.message),
	});

	const available: TSearchableOption[] = (candidates.data ?? [])
		.filter((candidate) => !assignedIds.has(candidate.id))
		.map((candidate) => ({ value: candidate.id, label: `${candidate.name} (${candidate.email})` }));
	// The combobox resolves its label from the option list, so keep the chosen
	// account listed even after the search term moves away from it.
	const options =
		selected && !available.some((option) => option.value === selected.value)
			? [selected, ...available]
			: available;

	return (
		<Dialog open={open} onOpenChange={close}>
			<DialogContent className='sm:max-w-md'>
				<DialogHeader>
					<DialogTitle>{t('warehouse:warehouses.assignManager')}</DialogTitle>
					<DialogDescription>{t('warehouse:warehouses.managersHint')}</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel>{t('warehouse:warehouses.managerAccount')}</FieldLabel>
					<SearchableSelect
						value={selected?.value ?? null}
						options={options}
						loading={candidates.isFetching}
						placeholder={t('warehouse:warehouses.assignManagerPlaceholder')}
						emptyLabel={t('warehouse:warehouses.assignManagerEmpty')}
						onSearch={setTerm}
						onChange={(value) =>
							setSelected(value ? (options.find((option) => option.value === value) ?? null) : null)
						}
					/>
				</Field>
				<DialogFooter>
					<Button variant='outline' onClick={() => close(false)}>
						{t('common:action.cancel')}
					</Button>
					<Button
						disabled={!selected || assign.isPending}
						onClick={() => selected && assign.mutate(selected.value)}
					>
						<Plus data-icon='inline-start' />
						{t('warehouse:warehouses.assignManagerAction')}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
