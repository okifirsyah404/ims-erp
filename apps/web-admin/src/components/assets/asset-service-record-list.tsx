import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Wrench } from 'lucide-react';
import { getRouteApi } from '@tanstack/react-router';

import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import {
	assetsQueryOptions,
	assetDetailQueryOptions,
	type TAssetMaintenance,
} from '@/lib/asset-api';
import { formatBusinessDate, formatIdr } from '@/lib/format';

/** The route API for `/assets/service-records` (validated search params). */
const routeApi = getRouteApi('/_authed/assets/service-records/');

/**
 * Service records page (Phase A-4): maintenance history. The operations API
 * exposes maintenances per asset, so this page walks the register and shows
 * the latest service trail per asset via the detail endpoint.
 */
export function AssetServiceRecordList() {
	const { t } = useTranslation(['assets', 'common']);
	const navigate = routeApi.useNavigate();
	const search = routeApi.useSearch();

	const page = search.page ?? 1;
	const { data, isPending, isError, error } = useQuery({
		...assetsQueryOptions({ page, limit: 10 }),
		placeholderData: (previous) => previous,
	});

	if (isError) {
		return <ErrorState error={error} bordered />;
	}

	return (
		<div className='space-y-4'>
			<div>
				<h1 className='text-xl font-semibold'>{t('assets:service.title')}</h1>
				<p className='text-sm text-muted-foreground'>
					{t('assets:service.description')}
				</p>
			</div>

			{isPending ? (
				<SectionSkeleton lines={6} />
			) : isError ? (
				<ErrorState error={error} bordered />
			) : !data || data.data.length === 0 ? (
				<EmptyState
					icon={Wrench}
					title={t('assets:service.emptyTitle')}
					description={t('assets:service.empty')}
					bordered
				/>
			) : (
				<div className='space-y-4'>
					{data.data.map((asset) => (
						<ServiceTrail
							key={asset.id}
							assetId={asset.id}
							assetCode={asset.code}
							assetName={asset.name}
						/>
					))}
				</div>
			)}

			<PaginationControls
				meta={data?.meta}
				onPageChange={(next) =>
					void navigate({ search: (prev) => ({ ...prev, page: next }) })
				}
			/>
		</div>
	);
}

/** One asset's maintenance trail (from the detail endpoint). */
function ServiceTrail({
	assetId,
	assetCode,
	assetName,
}: {
	assetId: string;
	assetCode: string;
	assetName: string;
}) {
	const { t, i18n } = useTranslation(['assets', 'common']);
	const { data } = useQuery({
		...assetDetailQueryOptions(assetId),
		placeholderData: (previous) => previous,
	});

	const rows = data?.history.maintenances ?? [];

	const columns = useMemo<ColumnDef<DataTableFeatures, TAssetMaintenance, CellData>[]>(
		() => [
			{
				accessorKey: 'code',
				header: t('assets:service.code'),
				meta: { cellClassName: 'font-mono text-xs' },
			},
			{
				id: 'maintenanceType',
				accessorFn: (row) => t(`maintenanceType.${row.maintenanceType}`),
				header: t('assets:service.type'),
				cell: ({ row }) => t(`maintenanceType.${row.original.maintenanceType}`),
			},
			{
				id: 'date',
				accessorFn: (row) => row.performedDate ?? row.scheduledDate ?? '',
				header: t('assets:service.date'),
				cell: ({ row }) =>
					formatBusinessDate(row.original.performedDate ?? row.original.scheduledDate, i18n.language),
			},
			{
				id: 'cost',
				accessorFn: (row) => row.cost,
				header: t('assets:service.cost'),
				meta: { align: 'right' },
				cell: ({ row }) => formatIdr(row.original.cost),
			},
			{
				id: 'status',
				accessorFn: (row) => row.status,
				header: t('assets:service.status'),
				cell: ({ row }) => (
					<Badge variant='secondary'>
						{t(
							`assets:maintenanceStatus.${row.original.status}` as 'assets:maintenanceStatus.scheduled',
						)}
					</Badge>
				),
			},
		],
		[i18n.language, t],
	);

	return (
		<DataTableCard title={assetName} description={assetCode}>
			<DataTable
				columns={columns}
				data={rows}
				getRowId={(row) => row.id}
				empty={<EmptyState size='sm' title={t('detail.noHistory')} />}
			/>
		</DataTableCard>
	);
}
