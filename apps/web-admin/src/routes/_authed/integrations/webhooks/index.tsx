import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableCard } from '@/components/data-table/data-table-card';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { PaginationControls } from '@/components/pagination/pagination-controls';
import {
	OUTBOX_STATUS_VARIANT,
	OUTBOX_STATUSES,
	OUTBOX_TOPICS,
	outboxQueryOptions,
	type TOutboxMessage,
	type TOutboxStatus,
	type TOutboxTopic,
} from '@/lib/automation-api';
import { formatDateTime } from '@/lib/format';

/** `/integrations/webhooks` — the business event log (M04); webhooks arrive with WA-4-4. */
export const Route = createFileRoute('/_authed/integrations/webhooks/')({
	component: WebhooksPage,
});

function WebhooksPage() {
	const { t, i18n } = useTranslation(['integrations', 'common']);
	const [page, setPage] = useState(1);
	const [status, setStatus] = useState<TOutboxStatus | ''>('');
	const [topic, setTopic] = useState<TOutboxTopic | ''>('');
	const { data, isPending, isError, error } = useQuery(outboxQueryOptions({ page, status: status || undefined, topic: topic || undefined }));

	const columns = useMemo<ColumnDef<DataTableFeatures, TOutboxMessage, CellData>[]>(
		() => [
			{
				id: 'at',
				header: t('integrations:outbox.at'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => formatDateTime(row.original.createdAt, i18n.language),
			},
			{
				id: 'event',
				header: t('integrations:outbox.event'),
				// U-4: the topic label only; the message UUID is internal.
				cell: ({ row }) => t(`integrations:outbox.topic.${row.original.topic}`),
			},
			{
				id: 'record',
				header: t('integrations:outbox.record'),
				meta: { cellClassName: 'max-w-64 truncate text-sm' },
				cell: ({ row }) =>
					// U-4: the aggregate id is a UUID, so it is not a fallback label.
					String(row.original.payload.reference ?? row.original.payload.name ?? '—'),
			},
			{
				accessorKey: 'attempts',
				header: t('integrations:outbox.attempts'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
			},
			{
				id: 'result',
				header: t('integrations:outbox.result'),
				cell: ({ row }) => (
					<>
						<Badge variant={OUTBOX_STATUS_VARIANT[row.original.status]}>
							{t(`integrations:outbox.status.${row.original.status}`)}
						</Badge>
						{(row.original.responseStatus || row.original.errorMessage) && (
							<div className='max-w-72 truncate text-xs text-muted-foreground'>
								{row.original.responseStatus ? `HTTP ${row.original.responseStatus} ` : ''}
								{row.original.errorMessage ?? ''}
							</div>
						)}
					</>
				),
			},
		],
		[t, i18n.language],
	);

	return (
		<div className='flex flex-col gap-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('integrations:outbox.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('integrations:outbox.description')}</p>
			</div>
			<div className='flex flex-wrap gap-2'>
				<Select
					value={topic || 'all'}
					onValueChange={(value: string | null) => {
						setTopic(value === 'all' || value == null ? '' : (value as TOutboxTopic));
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('integrations:outbox.event')} className='w-44'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('integrations:outbox.allTopics')}</SelectItem>
						{OUTBOX_TOPICS.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`integrations:outbox.topic.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					value={status || 'all'}
					onValueChange={(value: string | null) => {
						setStatus(value === 'all' || value == null ? '' : (value as TOutboxStatus));
						setPage(1);
					}}
				>
					<SelectTrigger aria-label={t('integrations:outbox.result')} className='w-44'>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value='all'>{t('integrations:outbox.allStatuses')}</SelectItem>
						{OUTBOX_STATUSES.map((value) => (
							<SelectItem key={value} value={value}>
								{t(`integrations:outbox.status.${value}`)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<DataTableCard>
				{isError ? (
					<ErrorState error={error} />
				) : !isPending && data.data.length === 0 ? (
					<EmptyState title={t('integrations:outbox.empty')} />
				) : (
					<>
						<DataTable columns={columns} data={data?.data ?? []} getRowId={(row) => row.id} loading={isPending} />
						{data && data.meta.totalPages > 1 && (
							<PaginationControls meta={data.meta} onPageChange={setPage} />
						)}
					</>
				)}
			</DataTableCard>
		</div>
	);
}
