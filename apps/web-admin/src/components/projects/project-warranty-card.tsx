import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Pencil, Plus, Printer, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Skeleton } from '@ims-erp/ui/components/skeleton';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { formatBusinessDate, todayBusinessDate } from '@/lib/format';
import { projectBastsQueryOptions, warrantyQueryOptions } from '@/lib/handover-api';
import type { TProjectDetail } from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div>{children}</div>
		</div>
	);
}

/**
 * The warranty certificate of a project (WA-3-1; replaces the `/warranties`
 * list): number, issue date, expiry and links to the certificate page and
 * its print. Issuing needs `project.update`, a project that is not cancelled
 * and an issued BAST (the warranty starts at its date), as before.
 */
export function ProjectWarrantyCard({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const canUpdate = usePermission('project.update');
	const warranty = useQuery(warrantyQueryOptions(project.id));
	const basts = useQuery(projectBastsQueryOptions(project.id));
	const hasIssued = (basts.data ?? []).some((bast) => bast.status === 'issued');
	const canIssue = project.status !== 'cancelled' && canUpdate && hasIssued;
	const certificateLink = (label: string, icon: ReactNode, variant: 'outline' | 'default' = 'outline') => (
		<Button size='sm' variant={variant} render={<Link to='/projects/$projectId/warranty' params={{ projectId: project.id }} />} nativeButton={false}>
			{icon}
			{label}
		</Button>
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle className='flex items-center gap-2'>
					<ShieldCheck className='size-4 text-muted-foreground' aria-hidden='true' />
					{t('projects:warranty.title')}
				</CardTitle>
				{warranty.data && (
					<CardAction className='flex flex-wrap gap-2'>
						<Button
							size='sm'
							variant='outline'
							render={<Link to='/projects/$projectId/warranty/print' params={{ projectId: project.id }} />}
							nativeButton={false}
						>
							<Printer data-icon='inline-start' />
							{t('projects:documents.print')}
						</Button>
						{canIssue && certificateLink(t('projects:detail.edit'), <Pencil data-icon='inline-start' />)}
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='text-sm'>
				{warranty.isPending ? (
					<div className='grid gap-3 sm:grid-cols-3' aria-busy='true'>
						<span className='sr-only'>{t('common:state.loading')}</span>
						<Skeleton className='h-10 w-full' />
						<Skeleton className='h-10 w-full' />
						<Skeleton className='h-10 w-full' />
					</div>
				) : warranty.isError ? (
					<ErrorState error={warranty.error} size='sm' />
				) : warranty.data ? (
					<div className='grid gap-3 sm:grid-cols-3'>
						<Detail label={t('projects:warranty.number')}>
							<Link to='/projects/$projectId/warranty' params={{ projectId: project.id }} className='font-medium hover:underline'>
								{warranty.data.code}
							</Link>
						</Detail>
						<Detail label={t('projects:warranty.issueDate')}>{formatBusinessDate(warranty.data.issueDate, i18n.language)}</Detail>
						<Detail label={t('projects:warranty.expiry')}>
							<span className='flex flex-wrap items-center gap-2'>
								{formatBusinessDate(warranty.data.endDate, i18n.language)}
								<Badge variant={todayBusinessDate() <= warranty.data.endDate ? 'default' : 'outline'}>
									{todayBusinessDate() <= warranty.data.endDate ? t('projects:ticket.inWarranty') : t('projects:ticket.outOfWarranty')}
								</Badge>
							</span>
						</Detail>
					</div>
				) : (
					<EmptyState
						icon={ShieldCheck}
						size='sm'
						title={t('projects:warranty.none')}
						description={basts.isPending ? undefined : hasIssued ? t('projects:warranty.notYet') : t('projects:warranty.needsBast')}
						action={canIssue ? certificateLink(t('projects:warranty.new'), <Plus data-icon='inline-start' />, 'default') : undefined}
					/>
				)}
			</CardContent>
		</Card>
	);
}
