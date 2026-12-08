import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate } from '@/lib/format';
import { cancelBast, projectBastsQueryOptions } from '@/lib/handover-api';
import type { TProjectDetail } from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';
import { BastCreateDialog } from '@/components/projects/bast-create-dialog';

/**
 * Hand-over documents of a project: its BASTs (several allowed, owner
 * decision 2026-11-06) with print links. The warranty certificate has its
 * own card (WA-3-1).
 */
export function ProjectDocumentsCard({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const canUpdate = usePermission('project.update');
	const [bastOpen, setBastOpen] = useState(false);
	const basts = useQuery(projectBastsQueryOptions(project.id));
	const active = project.status === 'active';

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('projects:documents.title')}</CardTitle>
				{active && canUpdate && (
					<CardAction>
						<Button size='sm' onClick={() => setBastOpen(true)}>
							<Plus data-icon='inline-start' />
							{t('projects:bast.new')}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='flex flex-col gap-4 text-sm'>
				{basts.isPending ? (
					<SectionSkeleton />
				) : basts.isError ? (
					<ErrorState error={basts.error} size='sm' />
				) : (basts.data ?? []).length === 0 ? (
					<EmptyState title={t('projects:bast.none')} size='sm' />
				) : (
					<ul className='flex flex-col divide-y'>
						{(basts.data ?? []).map((bast) => (
							<li key={bast.id} className='flex flex-wrap items-center gap-3 py-2'>
								<div className='min-w-48 flex-1'>
									<div className='font-medium'>{bast.code}</div>
									<div className='text-xs text-muted-foreground'>
										{formatBusinessDate(bast.bastDate, i18n.language)}
										{bast.contractNumber ? ` · ${bast.contractNumber}` : ''}
									</div>
								</div>
								{bast.status === 'cancelled' && <Badge variant='outline'>{t('projects:bast.cancelled')}</Badge>}
								{bast.status === 'issued' && (
									<>
										<Link to='/projects/$projectId/bast/$bastId/print' params={{ projectId: project.id, bastId: bast.id }} className='hover:underline'>
											{t('projects:documents.print')}
										</Link>
										{active && canUpdate && (
											<>
												<Link to='/projects/$projectId/bast/$bastId' params={{ projectId: project.id, bastId: bast.id }} className='hover:underline'>
													{t('projects:detail.edit')}
												</Link>
												<Button
													variant='ghost'
													size='sm'
													onClick={async () => {
														if (!(await confirm({ title: t('projects:bast.cancelConfirm', { code: bast.code }), destructive: true }))) return;
														try {
															await cancelBast(project.id, bast.id);
															await queryClient.invalidateQueries({ queryKey: ['projects'] });
															toast.success(t('projects:bast.cancelledToast'));
														} catch (cause) {
															toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
														}
													}}
												>
													{t('projects:bast.cancel')}
												</Button>
											</>
										)}
									</>
								)}
							</li>
						))}
					</ul>
				)}
			</CardContent>
			<BastCreateDialog
				open={bastOpen}
				onOpenChange={setBastOpen}
				projectId={project.id}
			/>
		</Card>
	);
}
