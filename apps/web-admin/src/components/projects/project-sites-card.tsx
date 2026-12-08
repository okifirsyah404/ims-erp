import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { MapPin, MapPinned, Pencil, Plus, Power, PowerOff, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { useConfirm } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { SitesMapView } from '@/components/form/address-location-field';
import { ProjectSiteDialog } from '@/components/projects/project-site-dialog';
import { toast } from '@/components/toast';
import { formatRadius } from '@/lib/attendance-radius';
import {
	projectSitesQueryOptions,
	removeProjectSite,
	setDefaultProjectSite,
	type TProjectDetail,
	type TProjectSite,
	updateProjectSite,
} from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/** The point of a site as numbers, or null without one. */
function pointOf(site: TProjectSite): { latitude: number; longitude: number } | null {
	const latitude = Number(site.address?.latitude);
	const longitude = Number(site.address?.longitude);
	if (site.address?.latitude == null || site.address?.longitude == null) return null;
	return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

/** `Village, District, Regency, Province`, or null without a village. */
function villagePathText(site: TProjectSite): string | null {
	const path = site.address?.villagePath;
	if (!path) return null;
	return [path.villageName, path.districtName, path.regencyName, path.provinceName].filter(Boolean).join(', ');
}

/**
 * The sites of a project (WA-3-1, BE-3-3): an overview map with every site's
 * pin and effective-radius circle, then the site table. Sites without their
 * own radius follow the project radius; the list query sits under the
 * project detail key, so a project save (radius change) refreshes it.
 *
 * @remarks
 * `GET /projects/:id/sites` returns the whole list (a project has a handful
 * of sites), so the table is not paginated.
 */
export function ProjectSitesCard({ project }: { project: TProjectDetail }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const canUpdate = usePermission('project.update');
	const editable = canUpdate && project.status === 'active';
	const sites = useQuery(projectSitesQueryOptions(project.id));
	// `undefined` = closed, `null` = a new site.
	const [editing, setEditing] = useState<TProjectSite | null | undefined>(undefined);
	const [busy, setBusy] = useState(false);

	const run = async (work: () => Promise<unknown>, done: string) => {
		setBusy(true);
		try {
			await work();
			await queryClient.invalidateQueries({ queryKey: ['projects', 'detail', project.id, 'sites'] });
			toast.success(done);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	const columns: ColumnDef<DataTableFeatures, TProjectSite, CellData>[] = [
		{
			id: 'label',
			header: t('projects:sites.label'),
			meta: { cellClassName: 'min-w-40' },
			cell: ({ row }) => {
				const tags = row.original.address?.tags ?? [];
				return (
					<div className='flex flex-col gap-1'>
						<div className='flex flex-wrap items-center gap-2'>
							<span className='font-medium'>{row.original.label}</span>
							{row.original.isDefault && <Badge variant='secondary'>{t('projects:sites.default')}</Badge>}
							{!row.original.isActive && <Badge variant='outline'>{t('projects:sites.activeNo')}</Badge>}
						</div>
						{tags.length > 0 && (
							<div className='flex flex-wrap gap-1' aria-label={t('projects:sites.tags')}>
								{tags.map((tag) => (
									<Badge key={tag} variant='outline' className='font-mono text-xs'>
										{tag}
									</Badge>
								))}
							</div>
						)}
					</div>
				);
			},
		},
		{
			id: 'address',
			header: t('projects:sites.address'),
			meta: { cellClassName: 'min-w-52 max-w-80' },
			cell: ({ row }) => {
				const point = pointOf(row.original);
				return (
					<>
						<div className='whitespace-normal'>{row.original.address?.addressLine ?? '—'}</div>
						{villagePathText(row.original) && <div className='text-xs whitespace-normal text-muted-foreground'>{villagePathText(row.original)}</div>}
						<div className='font-mono text-xs text-muted-foreground' aria-label={t('projects:sites.coordinates')}>
							{point ? `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}` : t('projects:sites.noPoint')}
						</div>
					</>
				);
			},
		},
		{
			id: 'radius',
			header: t('projects:sites.radius'),
			meta: { cellClassName: 'whitespace-nowrap' },
			cell: ({ row }) => (
				<div className='flex flex-wrap items-center gap-2'>
					<span className='tabular-nums'>{formatRadius(row.original.effectiveRadiusMeters, i18n.language)}</span>
					{row.original.radiusMeters === null && <Badge variant='outline'>{t('projects:sites.followsProject')}</Badge>}
				</div>
			),
		},
		{
			id: 'actions',
			header: () => t('common:action.actions'),
			meta: { align: 'right', cellClassName: 'whitespace-nowrap' },
			cell: ({ row }) => {
				const site = row.original;
				return (
					<RowActions
						label={t('common:action.actions')}
						disabled={busy}
						actions={[
							{ key: 'edit', label: t('common:action.edit'), icon: Pencil, onSelect: () => setEditing(site) },
							{
								key: 'default',
								label: t('projects:sites.setDefault'),
								icon: Star,
								hidden: site.isDefault || !site.isActive,
								onSelect: () => void run(() => setDefaultProjectSite(project.id, site.id), t('projects:sites.defaultSet')),
							},
							{
								key: 'active',
								label: site.isActive ? t('projects:sites.deactivate') : t('projects:sites.activate'),
								icon: site.isActive ? PowerOff : Power,
								onSelect: () =>
									void run(
										() => updateProjectSite(project.id, site.id, { isActive: !site.isActive }),
										site.isActive ? t('projects:sites.deactivated') : t('projects:sites.activated'),
									),
							},
							{
								key: 'delete',
								label: t('common:action.delete'),
								icon: Trash2,
								destructive: true,
								onSelect: async () => {
									const ok = await confirm({
										title: t('projects:sites.deleteConfirm', { label: site.label }),
										description: t('projects:sites.deleteHint'),
										confirmLabel: t('common:action.delete'),
										destructive: true,
									});
									if (ok) await run(() => removeProjectSite(project.id, site.id), t('projects:sites.deleted'));
								},
							},
						]}
					/>
				);
			},
		},
	];

	const rows = sites.data ?? [];
	const mapped = rows.flatMap((site) => {
		const point = pointOf(site);
		return point ? [{ id: site.id, label: site.label, ...point, radiusMeters: site.effectiveRadiusMeters, isActive: site.isActive }] : [];
	});
	const addButton = (
		<Button size='sm' onClick={() => setEditing(null)}>
			<Plus data-icon='inline-start' />
			{t('projects:sites.add')}
		</Button>
	);
	// Without the update right (or on a closed project) the table has no actions column.
	const visibleColumns = editable ? columns : columns.filter((column) => column.id !== 'actions');

	return (
		<Card>
			<CardHeader>
				<CardTitle className='flex items-center gap-2'>
					<MapPinned className='size-4 text-muted-foreground' aria-hidden='true' />
					{t('projects:sites.title')}
				</CardTitle>
				<CardDescription>{t('projects:sites.hint')}</CardDescription>
				{editable && <CardAction>{addButton}</CardAction>}
			</CardHeader>
			<CardContent className='flex flex-col gap-4'>
				{sites.isError ? (
					<ErrorState error={sites.error} size='sm' />
				) : (
					<>
						{mapped.length > 0 && <SitesMapView sites={mapped} label={t('projects:sites.mapLabel')} height='22rem' />}
						<DataTable
							columns={visibleColumns}
							data={rows}
							loading={sites.isPending}
							skeletonRows={2}
							getRowId={(row) => row.id}
							empty={
								<EmptyState
									icon={MapPin}
									title={t('projects:sites.empty')}
									description={t('projects:sites.emptyHint')}
									size='sm'
									action={editable ? addButton : undefined}
								/>
							}
						/>
					</>
				)}
			</CardContent>
			{editing !== undefined && (
				<ProjectSiteDialog
					projectId={project.id}
					projectRadiusMeters={project.attendanceRadiusMeters}
					site={editing}
					onClose={() => setEditing(undefined)}
				/>
			)}
		</Card>
	);
}
