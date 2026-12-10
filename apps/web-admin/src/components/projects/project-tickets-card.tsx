import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { LifeBuoy, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { TicketCreateDialog } from '@/components/projects/ticket-create-dialog';
import { formatDateTime } from '@/lib/format';
import type { TProjectDetail } from '@/lib/project-api';
import { TICKET_STATUS_VARIANT, ticketsQueryOptions, type TServiceTicket } from '@/lib/service-ticket-api';
import { usePermission } from '@/lib/use-permission';

/** A project rarely has many tickets; the card lists the latest ones. */
const TICKET_LIMIT = 50;

/**
 * WA-3-2: the service tickets of a project (`GET /tickets?projectId=`), with
 * the existing create-ticket dialog preselected to the project's customer and
 * the project.
 */
export function ProjectTicketsCard({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const canCreate = usePermission('service_ticket.create');
	const [createOpen, setCreateOpen] = useState(false);
	const tickets = useQuery(ticketsQueryOptions({ projectId: project.id, limit: TICKET_LIMIT, sort: 'reportedAt', order: 'desc' }));

	const columns = useMemo<ColumnDef<DataTableFeatures, TServiceTicket, CellData>[]>(
		() => [
			{
				id: 'code',
				header: t('projects:field.code'),
				cell: ({ row }) => (
					<Link to='/tickets/$ticketId' params={{ ticketId: row.original.id }} className='font-medium hover:underline'>
						{row.original.code}
					</Link>
				),
			},
			{
				id: 'type',
				header: t('projects:ticketsCard.type'),
				cell: ({ row }) => (
					<Badge variant='outline'>{row.original.inWarranty ? t('projects:ticket.inWarranty') : t('projects:ticketsCard.paid')}</Badge>
				),
			},
			{ id: 'reportedAt', header: t('projects:ticket.reportedAt'), cell: ({ row }) => formatDateTime(row.original.reportedAt, i18n.language) },
			{
				id: 'status',
				header: t('projects:field.status'),
				cell: ({ row }) => (
					<Badge variant={TICKET_STATUS_VARIANT[row.original.status]}>{t(`projects:ticketStatus.${row.original.status}`)}</Badge>
				),
			},
			{ id: 'assignee', header: t('projects:ticket.assignee'), cell: ({ row }) => row.original.assignee?.name ?? '—' },
		],
		[t, i18n.language],
	);

	const createButton = (
		<Button size='sm' onClick={() => setCreateOpen(true)}>
			<Plus data-icon='inline-start' />
			{t('projects:ticketsCard.create')}
		</Button>
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle className='flex items-center gap-2'>
					<LifeBuoy className='size-4 text-muted-foreground' aria-hidden='true' />
					{t('projects:ticketsCard.title')}
				</CardTitle>
				{canCreate && <CardAction>{createButton}</CardAction>}
			</CardHeader>
			<CardContent>
				{tickets.isError ? (
					<ErrorState error={tickets.error} size='sm' />
				) : (
					<div className='overflow-x-auto'>
						<DataTable
							columns={columns}
							data={tickets.data?.data ?? []}
							getRowId={(row) => row.id}
							loading={tickets.isPending}
							skeletonRows={2}
							empty={<EmptyState icon={LifeBuoy} title={t('projects:ticketsCard.empty')} size='sm' action={canCreate ? createButton : undefined} />}
						/>
					</div>
				)}
			</CardContent>
			{createOpen && (
				<TicketCreateDialog open onOpenChange={setCreateOpen} customerId={project.customerId ?? undefined} projectId={project.id} />
			)}
		</Card>
	);
}
