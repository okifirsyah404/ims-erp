import { PROJECT_INVOLVEMENT_SERVICE_TOKEN } from '../constants/di';
import type { ProjectInvolvementService } from './project-involvement.service';
import { ADDRESS_SERVICE_TOKEN } from '@app/location/constants/di';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';
import type { AddressService } from '@app/location/services/address.service';
import type { TGeoPoint } from '@drizzle/datatypes/geo';
import {
	MAX_ATTENDANCE_RADIUS_METERS,
	type TProjectSelect,
	type TProjectSiteSelect,
} from '@drizzle/schemas/project.schema';
import type { TTx } from '@drizzle/types';
import { inTransaction, type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { inject, injectable } from 'tsyringe';
import { PROJECT_REPOSITORY_TOKEN, PROJECT_SITE_REPOSITORY_TOKEN } from '../constants/di';
import type { IProjectRepository } from '../contracts/project.repository.interface';
import type {
	TCreateProjectSiteRequest,
	TPortalProjectSite,
	TProjectSiteView,
	TUpdateProjectSiteRequest,
} from '../contracts/project-site.contract';
import type { IProjectSiteRepository } from '../contracts/project-site.repository.interface';
import {
	ProjectNotActiveError,
	ProjectNotFoundError,
	ProjectRadiusError,
	ProjectSiteAddressError,
	ProjectSiteNotFoundError,
} from '../errors/project.errors';
import type { TProjectContext } from './project.service';

/** One measured site of a check-in (BE-3-3). */
export type TMeasuredSite = {
	siteId: string;
	label: string;
	distanceMeters: number;
	/** Effective radius: the site override, else the project radius. */
	radiusMeters: number;
};

/**
 * Asserts a radius in metres: an integer from 1 to
 * {@link MAX_ATTENDANCE_RADIUS_METERS} (the service check behind the zod
 * schemas, DB-3-3).
 *
 * @throws {ProjectRadiusError} Not an integer, not positive or above the maximum
 */
export function assertAttendanceRadius(value: number): void {
	if (!Number.isInteger(value) || value < 1 || value > MAX_ATTENDANCE_RADIUS_METERS) {
		throw new ProjectRadiusError(MAX_ATTENDANCE_RADIUS_METERS);
	}
}

/** `coalesce(site radius, project radius)`. */
export function effectiveRadius(site: Pick<TProjectSiteSelect, 'attendanceRadiusMeters'>, project: Pick<TProjectSelect, 'attendanceRadiusMeters'>): number {
	return site.attendanceRadiusMeters ?? project.attendanceRadiusMeters;
}

/**
 * Project sites (DB-3-3, BE-3-3): the site locations of a project, each a
 * `project.project_sites` row plus a `location.addresses` row
 * (`owner_type = 'project'`, tag `site`; the default site also carries
 * `default`) written through the location contract in one transaction.
 *
 * @remarks
 * A site without its own radius follows the project radius; the effective
 * radius is never copied into the site. Reads follow the project visibility
 * rule of `ProjectService.require` (the project repository only, so the
 * document services can use it without a cycle); writes need an active project
 * (the route guards `project:update`). Check-in measures through
 * {@link measure}: only active sites whose address has a point.
 */
@injectable()
export class ProjectSiteService {
	constructor(
		@inject(PROJECT_SITE_REPOSITORY_TOKEN) private readonly sites: IProjectSiteRepository,
		@inject(PROJECT_REPOSITORY_TOKEN) private readonly projects: Pick<IProjectRepository, 'findById'>,
		@inject(ADDRESS_SERVICE_TOKEN)
		private readonly addresses: Pick<AddressService, 'listByOwner' | 'create' | 'update' | 'softDelete' | 'setDefault' | 'measureDistances'>,
		/** Optional so unit tests may build the service by hand (runs without a transaction then). */
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions?: ITransactionRunner,
		/** ADR-0035: PIC or a live task in the task module. */
		@inject(PROJECT_INVOLVEMENT_SERVICE_TOKEN)
		private readonly involvement?: Pick<ProjectInvolvementService, 'isInvolved'>,
	) {}

	private async addressMap(projectId: string, tx?: TTx): Promise<Map<string, TAddressView>> {
		const rows = await this.addresses.listByOwner('project', projectId, tx);
		return new Map(rows.map((row) => [row.id, row]));
	}

	private view(project: Pick<TProjectSelect, 'attendanceRadiusMeters'>, site: TProjectSiteSelect, addresses: Map<string, TAddressView>): TProjectSiteView {
		const address = site.addressId ? (addresses.get(site.addressId) ?? null) : null;
		return {
			...site,
			radiusMeters: site.attendanceRadiusMeters,
			effectiveRadiusMeters: effectiveRadius(site, project),
			isDefault: address?.isDefault ?? false,
			address,
		};
	}

	private isInvolved(project: TProjectSelect, userId: string): Promise<boolean> {
		return this.involvement ? this.involvement.isInvolved(project, userId) : Promise.resolve(project.picUserId === userId);
	}

	/** The visible project or 404 (same rule as `ProjectService.require`). */
	private async require(ctx: TProjectContext, projectId: string): Promise<TProjectSelect> {
		const project = await this.projects.findById(projectId);
		if (!project || (!ctx.canViewAll && !(await this.isInvolved(project, ctx.actorUserId)))) {
			throw new ProjectNotFoundError();
		}
		return project;
	}

	private async requireActive(ctx: TProjectContext, projectId: string): Promise<TProjectSelect> {
		const project = await this.require(ctx, projectId);
		if (project.status !== 'active') throw new ProjectNotActiveError();
		return project;
	}

	private async requireSite(projectId: string, siteId: string, tx?: TTx): Promise<TProjectSiteSelect> {
		const site = await this.sites.findInProject(projectId, siteId, tx);
		if (!site) throw new ProjectSiteNotFoundError();
		return site;
	}

	private async oneView(project: TProjectSelect, siteId: string): Promise<TProjectSiteView> {
		const site = await this.requireSite(project.id, siteId);
		return this.view(project, site, await this.addressMap(project.id));
	}

	/** Every live site of a visible project, oldest first (inactive ones included). */
	async list(ctx: TProjectContext, projectId: string): Promise<TProjectSiteView[]> {
		const project = await this.require(ctx, projectId);
		const [sites, addresses] = await Promise.all([this.sites.listByProject(project.id), this.addressMap(project.id)]);
		return sites.map((site) => this.view(project, site, addresses));
	}

	/**
	 * Adds a site with its address and point. The first site of a project is
	 * always the default; `isDefault` makes a later one the default.
	 *
	 * @throws {ProjectRadiusError} The own radius is out of bounds
	 */
	async create(ctx: TProjectContext, projectId: string, body: TCreateProjectSiteRequest): Promise<TProjectSiteView> {
		const project = await this.requireActive(ctx, projectId);
		if (body.radiusMeters !== null) assertAttendanceRadius(body.radiusMeters);
		const siteId = await inTransaction(this.transactions, async (tx) => {
			const existing = await this.sites.listByProject(project.id, tx);
			const isDefault = existing.length === 0 || body.isDefault === true;
			const address = await this.addresses.create(
				{
					ownerType: 'project',
					ownerId: project.id,
					addressLine: body.addressLine,
					tags: isDefault ? ['site', 'default'] : ['site'],
					label: body.label,
					villageId: body.villageId,
					postalCode: body.postalCode,
					rt: body.rt,
					rw: body.rw,
					contactName: body.contactName,
					contactPhone: body.contactPhone,
					latitude: body.latitude,
					longitude: body.longitude,
				},
				tx,
			);
			const site = await this.sites.create(
				{
					projectId: project.id,
					addressId: address.id,
					label: body.label,
					// Never the project radius: an empty override keeps following the project.
					attendanceRadiusMeters: body.radiusMeters,
					isActive: true,
				},
				tx,
			);
			return site.id;
		});
		return this.oneView(project, siteId);
	}

	/**
	 * Changes the fields sent. `radiusMeters: null` clears the override so
	 * the site follows the project radius again; coordinates come as a pair
	 * and cannot be removed (a site keeps its point).
	 */
	async update(ctx: TProjectContext, projectId: string, siteId: string, body: TUpdateProjectSiteRequest): Promise<TProjectSiteView> {
		const project = await this.requireActive(ctx, projectId);
		if (body.radiusMeters !== undefined && body.radiusMeters !== null) assertAttendanceRadius(body.radiusMeters);
		await inTransaction(this.transactions, async (tx) => {
			const site = await this.requireSite(project.id, siteId, tx);
			const addressPatch = {
				...(body.label !== undefined ? { label: body.label } : {}),
				...(body.addressLine !== undefined ? { addressLine: body.addressLine } : {}),
				...(body.villageId !== undefined ? { villageId: body.villageId } : {}),
				...(body.postalCode !== undefined ? { postalCode: body.postalCode } : {}),
				...(body.rt !== undefined ? { rt: body.rt } : {}),
				...(body.rw !== undefined ? { rw: body.rw } : {}),
				...(body.contactName !== undefined ? { contactName: body.contactName } : {}),
				...(body.contactPhone !== undefined ? { contactPhone: body.contactPhone } : {}),
				...(body.latitude !== undefined && body.longitude !== undefined ? { latitude: body.latitude, longitude: body.longitude } : {}),
			};
			let addressId = site.addressId;
			if (addressId && Object.keys(addressPatch).length > 0) {
				await this.addresses.update(addressId, addressPatch, tx);
			} else if (!addressId && body.addressLine && body.latitude !== undefined && body.longitude !== undefined) {
				// A site from the site_name backfill without an address gets one now.
				const created = await this.addresses.create(
					{ ownerType: 'project', ownerId: project.id, tags: ['site'], ...addressPatch, addressLine: body.addressLine },
					tx,
				);
				addressId = created.id;
			}
			await this.sites.update(
				site.id,
				{
					...(body.label !== undefined ? { label: body.label } : {}),
					...(body.radiusMeters !== undefined ? { attendanceRadiusMeters: body.radiusMeters } : {}),
					...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
					...(addressId !== site.addressId ? { addressId } : {}),
				},
				tx,
			);
		});
		return this.oneView(project, siteId);
	}

	/**
	 * Soft-deletes the site and its address and returns the removed site.
	 * Past visits keep their `site_id`.
	 */
	async remove(ctx: TProjectContext, projectId: string, siteId: string): Promise<TProjectSiteView> {
		const project = await this.requireActive(ctx, projectId);
		const addresses = await this.addressMap(project.id);
		const removed = await inTransaction(this.transactions, async (tx) => {
			const site = await this.requireSite(project.id, siteId, tx);
			await this.sites.softDelete(site.id, tx);
			if (site.addressId) await this.addresses.softDelete(site.addressId, tx);
			return { ...site, deletedAt: new Date() };
		});
		return this.view(project, removed, addresses);
	}

	/** Makes the site the project's default (its address gets the `default` tag). */
	async setDefault(ctx: TProjectContext, projectId: string, siteId: string): Promise<TProjectSiteView> {
		const project = await this.requireActive(ctx, projectId);
		const site = await this.requireSite(project.id, siteId);
		if (!site.addressId) throw new ProjectSiteAddressError();
		await this.addresses.setDefault('project', project.id, site.addressId);
		return this.oneView(project, siteId);
	}

	/**
	 * The active sites with a point, for the employee portal map
	 * (`GET /projects/me/:id/sites`). The caller checks involvement.
	 */
	async forPortal(project: TProjectSelect): Promise<TPortalProjectSite[]> {
		const [sites, addresses] = await Promise.all([this.sites.listByProject(project.id), this.addressMap(project.id)]);
		return sites.flatMap((site) => {
			const address = site.addressId ? addresses.get(site.addressId) : undefined;
			if (!site.isActive || !address || address.latitude === null || address.longitude === null) return [];
			return [
				{
					id: site.id,
					label: site.label,
					latitude: Number(address.latitude),
					longitude: Number(address.longitude),
					radiusMeters: effectiveRadius(site, project),
					isDefault: address.isDefault,
				},
			];
		});
	}

	/**
	 * Distances from `point` to every active site of the project that has a
	 * point, with each site's effective radius (BE-3-3). Empty when the
	 * project has no such site (a check-in is then accepted and flagged, B-49).
	 */
	async measure(project: TProjectSelect, point: TGeoPoint): Promise<TMeasuredSite[]> {
		const [sites, addresses] = await Promise.all([this.sites.listByProject(project.id), this.addressMap(project.id)]);
		const usable = sites.filter((site) => {
			const address = site.addressId ? addresses.get(site.addressId) : undefined;
			return site.isActive && !!address && address.latitude !== null && address.longitude !== null;
		});
		if (usable.length === 0) return [];
		const distances = await this.addresses.measureDistances(
			usable.map((site) => site.addressId!),
			point,
		);
		const byAddress = new Map(distances.map((row) => [row.addressId, row.distanceMeters]));
		return usable.flatMap((site) => {
			const distanceMeters = byAddress.get(site.addressId!);
			if (distanceMeters === null || distanceMeters === undefined) return [];
			return [{ siteId: site.id, label: site.label, distanceMeters, radiusMeters: effectiveRadius(site, project) }];
		});
	}

	/** Labels of the given sites (visit history); unknown or removed ids are left out. */
	async labels(siteIds: (string | null)[]): Promise<Map<string, string>> {
		const ids = [...new Set(siteIds.filter((id): id is string => !!id))];
		const rows = await this.sites.findByIds(ids);
		return new Map(rows.map((row) => [row.id, row.label]));
	}

	/**
	 * The name of the project's site for documents (BAST, warranty, customer
	 * portal): the default site, else the first live site; `null` without one.
	 * Replaces the dropped `projects.site_name` (DB-3-3).
	 */
	async siteName(projectId: string): Promise<string | null> {
		const [sites, addresses] = await Promise.all([this.sites.listByProject(projectId), this.addressMap(projectId)]);
		if (sites.length === 0) return null;
		const preferred = sites.find((site) => site.addressId && addresses.get(site.addressId)?.isDefault) ?? sites[0]!;
		return preferred.label;
	}
}
