import { ExternalLink, MapPin } from 'lucide-react';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { EmptyState } from '@/components/empty-state';
import { formatBusinessDate } from '@/lib/format';
import { googleMapsUrl, type TSiteVisit } from '@/lib/project-api';

/** Clock time in Asia/Jakarta, "08.05". */
function jakartaTime(value: string, language: string): string {
	return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
	}).format(new Date(value));
}

/**
 * Site visits as a table (PK-9, KL 6.4): when, who, which project, the
 * distance against the radius, the selfie and the check-in point on a map.
 *
 * @remarks
 * The map is a Google Maps link for now (Dafrin 2026-12-01); a Leaflet map
 * embedded in the page is a planned follow-up.
 */
export function SiteVisitList({ visits, loading = false }: { visits: TSiteVisit[]; loading?: boolean }) {
	const { t, i18n } = useTranslation(['hr', 'projects', 'common']);
	const columns = useMemo<ColumnDef<DataTableFeatures, TSiteVisit, CellData>[]>(
		() => [
			{
				id: 'when',
				header: t('hr:siteVisits.when'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{formatBusinessDate(row.original.businessDate, i18n.language)}</div>
						<div className='text-muted-foreground text-xs'>
							{row.original.checkOutAt
								? t('hr:siteVisits.inOut', { in: jakartaTime(row.original.checkInAt, i18n.language), out: jakartaTime(row.original.checkOutAt, i18n.language) })
								: t('hr:siteVisits.inOnly', { in: jakartaTime(row.original.checkInAt, i18n.language) })}
						</div>
					</>
				),
			},
			{
				id: 'employee',
				header: t('hr:siteVisits.employee'),
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.employeeName ?? '—'}</div>
						{row.original.employeeCode ? <div className='text-muted-foreground text-xs'>{row.original.employeeCode}</div> : null}
					</>
				),
			},
			{
				id: 'project',
				header: t('hr:siteVisits.project'),
				meta: { cellClassName: 'max-w-xs whitespace-normal' },
				cell: ({ row }) => (
					<>
						<div className='font-medium'>{row.original.projectTitle ?? '—'}</div>
						{row.original.projectCode ? <div className='font-mono text-muted-foreground text-xs'>{row.original.projectCode}</div> : null}
					</>
				),
			},
			{
				id: 'distance',
				header: () => <span title={t('hr:siteVisits.distanceHint')}>{t('hr:siteVisits.distance')}</span>,
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) => (
					<>
						<div>{t('hr:siteVisits.meters', { distance: Math.round(row.original.distance), radius: row.original.radius })}</div>
						<Badge
							variant={row.original.status === 'verified' ? 'secondary' : 'destructive'}
							title={t(`hr:siteVisits.statusHint.${row.original.status}`)}
						>
							{t(`hr:siteVisits.status.${row.original.status}`)}
						</Badge>
					</>
				),
			},
			{
				// U-19: the meal-allowance zone (B-48) as its own column.
				id: 'meal',
				header: t('hr:siteVisits.meal'),
				meta: { cellClassName: 'whitespace-nowrap' },
				cell: ({ row }) =>
					row.original.mealZone === 'in_town'
						? t('projects:meal.zoneInTown')
						: row.original.mealZone === 'out_of_town'
							? t('projects:meal.zoneOutOfTown')
							: t('projects:meal.zoneNone'),
			},
			{
				// U-19: the note the employee wrote at check-in.
				id: 'note',
				header: t('hr:siteVisits.note'),
				meta: { cellClassName: 'max-w-56 whitespace-normal text-sm' },
				cell: ({ row }) => row.original.note || <span className='text-muted-foreground'>—</span>,
			},
			{
				id: 'selfie',
				header: t('hr:siteVisits.selfie'),
				cell: ({ row }) => (
					<a href={row.original.selfieUrl} target='_blank' rel='noreferrer' title={t('hr:siteVisits.selfieOpen')}>
						<img
							src={row.original.selfieUrl}
							alt={t('hr:siteVisits.selfieAlt', { name: row.original.employeeName ?? '' })}
							className='size-12 rounded-md border object-cover'
							loading='lazy'
						/>
					</a>
				),
			},
			{
				id: 'map',
				header: t('hr:siteVisits.map'),
				cell: ({ row }) => (
					<a
						href={googleMapsUrl(row.original.latitude, row.original.longitude)}
						target='_blank'
						rel='noreferrer'
						className='inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline'
					>
						<MapPin className='size-3.5' />
						{t('hr:siteVisits.openMap')}
						<ExternalLink className='size-3' />
					</a>
				),
			},
		],
		[t, i18n.language],
	);
	return (
		<DataTable
			columns={columns}
			data={visits}
			getRowId={(visit) => visit.id}
			loading={loading}
			empty={<EmptyState size='sm' title={t('hr:siteVisits.empty')} description={t('hr:siteVisits.emptyHint')} />}
		/>
	);
}
