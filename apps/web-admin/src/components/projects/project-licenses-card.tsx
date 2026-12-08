import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { ContractBadges } from '@/components/licensing/contract-badges';
import { ContractCreateDialog } from '@/components/licensing/contract-form';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { formatBusinessDate } from '@/lib/format';
import { contractQueryOptions, contractsQueryOptions, type TLicenseContract } from '@/lib/license-api';
import type { TProjectDetail } from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/** Rows per page of the card (a project usually has a few contracts). */
const PAGE_SIZE = 10;

/**
 * The licence contracts of a project (WA-3-1, BE-3-4): code, application,
 * status, period and seats, each linking to its detail under the project.
 * "New contract" opens the contract dialog with the project, its customer
 * and its sales order filled in. Shown with `license.read`; creating needs
 * `license.create` on a project that is not cancelled.
 *
 * @remarks
 * The list rows carry no key data, so the seats column reads each visible
 * contract's detail (one request per row on the current page).
 */
export function ProjectLicensesCard({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['licensing', 'projects', 'common']);
	const canRead = usePermission('license.read');
	const canCreate = usePermission('license.create');
	const [page, setPage] = useState(1);
	const [createOpen, setCreateOpen] = useState(false);
	const list = useQuery({ ...contractsQueryOptions({ projectId: project.id, page, limit: PAGE_SIZE }), enabled: canRead });
	const rows = list.data?.data ?? [];
	const details = useQueries({
		queries: rows.map((row) => ({ ...contractQueryOptions(row.id), enabled: canRead })),
	});
	const seats = new Map(
		details.flatMap((detail) => {
			if (!detail.data) return [];
			const live = detail.data.keys.filter((key) => key.status === 'active');
			const used = live.reduce((sum, key) => sum + key.activations.filter((seat) => seat.status === 'active').length, 0);
			const max = live.reduce((sum, key) => sum + key.maxActivations, 0);
			return [[detail.data.id, { used, max }] as const];
		}),
	);

	// Rebuilt every render: the seats column reads the detail queries above.
	const columns: ColumnDef<DataTableFeatures, TLicenseContract, CellData>[] = [
		{
			id: 'code',
			header: t('licensing:field.code'),
			cell: ({ row }) => (
				<Link
					to='/projects/$projectId/licenses/$contractId'
					params={{ projectId: project.id, contractId: row.original.id }}
					className='font-medium hover:underline'
				>
					{row.original.code}
				</Link>
			),
		},
		{
			id: 'application',
			header: t('licensing:field.application'),
			cell: ({ row }) => (
				<>
					{row.original.applicationName}
					{row.original.packageName && <div className='text-xs text-muted-foreground'>{row.original.packageName}</div>}
				</>
			),
		},
		{
			id: 'status',
			header: t('licensing:field.status'),
			cell: ({ row }) => <ContractBadges contract={row.original} />,
		},
		{
			id: 'period',
			header: t('licensing:field.period'),
			meta: { cellClassName: 'whitespace-nowrap' },
			cell: ({ row }) => (
				<>
					{formatBusinessDate(row.original.startDate, i18n.language)} –{' '}
					{row.original.endDate ? formatBusinessDate(row.original.endDate, i18n.language) : t('licensing:timing.perpetual')}
				</>
			),
		},
		{
			id: 'seats',
			header: t('licensing:field.seats'),
			meta: { align: 'right', cellClassName: 'whitespace-nowrap tabular-nums' },
			cell: ({ row }) => {
				const value = seats.get(row.original.id);
				return value ? t('licensing:field.seatsValue', { used: value.used, max: value.max }) : <Skeleton className='ml-auto h-4 w-10' />;
			},
		},
	];

	if (!canRead) return null;

	const contractProject = { id: project.id, customerName: project.customerName, orderId: project.orderId, orderCode: project.orderCode };
	const addButton = (
		<Button size='sm' onClick={() => setCreateOpen(true)}>
			<Plus data-icon='inline-start' />
			{t('licensing:contracts.new')}
		</Button>
	);
	const showCreate = canCreate && project.status !== 'cancelled';

	return (
		<Card>
			<CardHeader>
				<CardTitle className='flex items-center gap-2'>
					<KeyRound className='size-4 text-muted-foreground' aria-hidden='true' />
					{t('projects:licenses.title')}
				</CardTitle>
				{showCreate && <CardAction>{addButton}</CardAction>}
			</CardHeader>
			<CardContent>
				{list.isError ? (
					<ErrorState error={list.error} size='sm' />
				) : (
					<DataTable
						columns={columns}
						data={rows}
						loading={list.isPending}
						skeletonRows={2}
						getRowId={(row) => row.id}
						empty={
							<EmptyState
								icon={KeyRound}
								size='sm'
								title={t('projects:licenses.empty')}
								description={t('projects:licenses.emptyHint')}
								action={showCreate ? addButton : undefined}
							/>
						}
					/>
				)}
			</CardContent>
			{list.data && list.data.meta.totalPages > 1 && (
				<CardFooter>
					<PaginationControls meta={list.data.meta} onPageChange={setPage} />
				</CardFooter>
			)}
			{createOpen && <ContractCreateDialog open onOpenChange={setCreateOpen} project={contractProject} />}
		</Card>
	);
}
