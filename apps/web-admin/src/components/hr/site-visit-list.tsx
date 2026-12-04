import { ExternalLink, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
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
export function SiteVisitList({ visits }: { visits: TSiteVisit[] }) {
	const { t, i18n } = useTranslation(['hr', 'projects', 'common']);
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>{t('hr:siteVisits.when')}</TableHead>
					<TableHead>{t('hr:siteVisits.employee')}</TableHead>
					<TableHead>{t('hr:siteVisits.project')}</TableHead>
					<TableHead title={t('hr:siteVisits.distanceHint')}>{t('hr:siteVisits.distance')}</TableHead>
					<TableHead>{t('hr:siteVisits.selfie')}</TableHead>
					<TableHead>{t('hr:siteVisits.map')}</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{visits.map((visit) => (
					<TableRow key={visit.id}>
						<TableCell className='whitespace-nowrap'>
							<div className='font-medium'>{formatBusinessDate(visit.businessDate, i18n.language)}</div>
							<div className='text-muted-foreground text-xs'>
								{t('hr:siteVisits.inOut', {
									in: jakartaTime(visit.checkInAt, i18n.language),
									out: visit.checkOutAt ? jakartaTime(visit.checkOutAt, i18n.language) : t('hr:siteVisits.stillThere'),
								})}
							</div>
						</TableCell>
						<TableCell>
							<div className='font-medium'>{visit.employeeName ?? '—'}</div>
							{visit.employeeCode ? <div className='text-muted-foreground text-xs'>{visit.employeeCode}</div> : null}
						</TableCell>
						<TableCell className='max-w-xs whitespace-normal'>
							<div className='font-medium'>{visit.projectTitle ?? '—'}</div>
							{visit.projectCode ? <div className='font-mono text-muted-foreground text-xs'>{visit.projectCode}</div> : null}
						</TableCell>
						<TableCell className='whitespace-nowrap'>
							<div>{t('hr:siteVisits.meters', { distance: Math.round(visit.distance), radius: visit.radius })}</div>
							<Badge
								variant={visit.status === 'verified' ? 'secondary' : 'destructive'}
								title={t(`hr:siteVisits.statusHint.${visit.status}`)}
							>
								{t(`hr:siteVisits.status.${visit.status}`)}
							</Badge>
							{/* B-48 (BP-2): the meal-allowance zone the employee picked. */}
							<div className='text-muted-foreground text-xs'>
								{visit.mealZone === 'in_town'
									? t('projects:meal.zoneInTown')
									: visit.mealZone === 'out_of_town'
										? t('projects:meal.zoneOutOfTown')
										: t('projects:meal.zoneNone')}
							</div>
						</TableCell>
						<TableCell>
							<a href={visit.selfieUrl} target='_blank' rel='noreferrer' title={t('hr:siteVisits.selfieOpen')}>
								<img
									src={visit.selfieUrl}
									alt={t('hr:siteVisits.selfieAlt', { name: visit.employeeName ?? '' })}
									className='size-12 rounded-md border object-cover'
									loading='lazy'
								/>
							</a>
						</TableCell>
						<TableCell>
							<a
								href={googleMapsUrl(visit.latitude, visit.longitude)}
								target='_blank'
								rel='noreferrer'
								className='inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline'
							>
								<MapPin className='size-3.5' />
								{t('hr:siteVisits.openMap')}
								<ExternalLink className='size-3' />
							</a>
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
