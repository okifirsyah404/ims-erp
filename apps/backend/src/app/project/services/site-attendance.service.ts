import type { TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { businessDateOf } from '@utils/business-date.util';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import type { IObjectStorage } from '@providers/s3/object-storage';
import { OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import { PROJECT_REPOSITORY_TOKEN, SITE_ATTENDANCE_REPOSITORY_TOKEN } from '../constants/di';
import type { IProjectRepository } from '../contracts/project.repository.interface';
import type { ISiteAttendanceRepository } from '../contracts/site-attendance.repository.interface';
import type {
	TSiteAttendanceListQuery,
	TSiteCheckInBody,
	TSiteCheckOutBody,
} from '../contracts/site-attendance.contract';
import type { TSiteAttendanceAdminListQuery } from '../contracts/site-attendance.contract';
import { EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedEmployeeService } from '@app/human-resource/services/exported-employee.service';
import { ADDRESS_SERVICE_TOKEN } from '@app/location/constants/di';
import type { AddressService } from '@app/location/services/address.service';
import {
	ProjectForbiddenError,
	ProjectNotFoundError,
	ProjectNotActiveError,
	ProjectSiteCoordinatesError,
	SiteAttendanceStateError,
	SiteOutOfRangeError,
	SiteSelfieError,
} from '../errors/project.errors';

/** Selfie limits; the bytes are stored as sent, type detected from the content. */
export const SELFIE_MAX_BYTES = 5 * 1024 * 1024;
const SELFIE_URL_TTL_SECONDS = 600;

/** Who the portal resolved the employee as (guard-owned facts). */
export type TPortalActor = {
	employeeId: string;
	userId: string;
	fullName: string;
	organizationId: string;
};

function sniffImage(bytes: Uint8Array): { contentType: string; ext: string } | null {
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { contentType: 'image/jpeg', ext: 'jpg' };
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
		return { contentType: 'image/png', ext: 'png' };
	}
	const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
	if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { contentType: 'image/webp', ext: 'webp' };
	return null;
}

/** `HH:mm` in Jakarta for the notification copy. */
function jakartaClock(at: Date): string {
	return new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(11, 16);
}

/** One site attendance row as the portal renders it. */
export type TSiteAttendanceView = TSiteAttendanceSelect & {
	selfieUrl: string | null;
	distance: number;
	radius: number;
};

/** PK-9: a visit as the web-admin list shows it. */
export type TSiteAttendanceAdminView = TSiteAttendanceView & {
	employeeName: string | null;
	employeeCode: string | null;
	projectCode: string | null;
	projectTitle: string | null;
};

/**
 * Field attendance at a project site (employee portal Phase B).
 *
 * @remarks
 * The backend - never the phone - decides whether a check-in is inside the
 * radius: the coordinates from the request are measured against the project's
 * primary site address with PostGIS (`ST_Distance` / `ST_DWithin`), and the
 * result is snapshotted (`distance_meters`, `radius_meters`, `status`) so a
 * later settings change cannot rewrite history.
 *
 * Outside the radius the visit is **refused**, at check-in (OG1) and at
 * check-out (PK-1), with the distance and the limit in the message (KL 6.3);
 * nothing is stored for a refused attempt (PH-PORTAL, Dafrin 2026-12-01).
 * Rows stored as `out_of_range` before that decision stay as history. A
 * missing selfie is rejected, because without it the coordinates are only the
 * phone's claim.
 *
 * PIC management is `project.projects.pic_user_id = caller`, which is the same
 * fact the admin screen shows; organization permissions stay out of this path
 * (the portal guard already proved an employee record, and the PIC row is the
 * record-level rule).
 */
@injectable()
export class SiteAttendanceService {
	constructor(
		@inject(SITE_ATTENDANCE_REPOSITORY_TOKEN) private readonly repository: ISiteAttendanceRepository,
		@inject(PROJECT_REPOSITORY_TOKEN) private readonly projects: Pick<IProjectRepository, 'findById' | 'isInvolved'>,
		@inject(OBJECT_STORAGE_TOKEN) private readonly storage: Pick<IObjectStorage, 'put' | 'presignGet'>,
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
		/** PK-9: who checked in, through the HR module's exported contract. */
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees?: Pick<ExportedEmployeeService, 'names'>,
		/** Site point and distance come from the shared address service. */
		@inject(ADDRESS_SERVICE_TOKEN)
		private readonly addresses?: Pick<AddressService, 'listByOwner' | 'measureDistances'>,
	) {}

	/**
	 * Measures a point against the project's default site address.
	 *
	 * @returns `null` when the project has no site point (check-in refused)
	 */
	private async measureSite(
		projectId: string,
		point: { latitude: number; longitude: number },
		meters: number,
	): Promise<{ distanceMeters: number; within: boolean } | null> {
		if (!this.addresses) throw new ProjectSiteCoordinatesError();
		const sites = await this.addresses.listByOwner('project', projectId);
		const site = sites.find((row) => row.isDefault && row.point) ?? sites.find((row) => row.point);
		if (!site) return null;
		const [measured] = await this.addresses.measureDistances([site.id], point);
		const distanceMeters = measured?.distanceMeters;
		if (distanceMeters === null || distanceMeters === undefined) return null;
		return { distanceMeters, within: distanceMeters <= meters };
	}

	private view(row: TSiteAttendanceSelect): TSiteAttendanceView {
		return {
			...row,
			selfieUrl: this.storage.presignGet(row.selfieKey, {
				fileName: `${row.businessDate}.${row.selfieContentType === 'image/png' ? 'png' : row.selfieContentType === 'image/webp' ? 'webp' : 'jpg'}`,
				expiresIn: SELFIE_URL_TTL_SECONDS,
				inline: true,
			}),
			distance: Number(row.distanceMeters),
			radius: row.radiusMeters,
		};
	}

	/** The project, if this employee is involved in it (PIC or a live task). */
	private async requireVisible(actor: TPortalActor, projectId: string) {
		const project = await this.projects.findById(projectId);
		if (!project || !(await this.projects.isInvolved(projectId, actor.userId))) {
			throw new ProjectNotFoundError();
		}
		return project;
	}

	/** The project, if the caller is its PIC. */
	private async requirePic(actor: TPortalActor, projectId: string) {
		const project = await this.requireVisible(actor, projectId);
		if (project.picUserId !== actor.userId) throw new ProjectForbiddenError('pic');
		return project;
	}

	async checkIn(actor: TPortalActor, body: TSiteCheckInBody): Promise<TSiteAttendanceView> {
		const project = await this.requireVisible(actor, body.projectId);
		if (project.status !== 'active') throw new ProjectNotActiveError();
		const date = businessDateOf();
		if (await this.repository.findDay(project.id, actor.employeeId, date)) {
			throw new SiteAttendanceStateError('alreadyCheckedIn');
		}
		const radius = await this.repository.radiusMeters();
		// The shared address service measures against the project's site point.
		const measured = await this.measureSite(
			project.id,
			{ latitude: body.latitude, longitude: body.longitude },
			radius,
		);
		if (!measured) throw new ProjectSiteCoordinatesError();
		// OG1: refused before the selfie is stored, so a refusal leaves nothing behind.
		if (!measured.within) {
			throw new SiteOutOfRangeError('checkIn', measured.distanceMeters, radius, project.title);
		}
		const type = await this.checkSelfie(body.selfie);
		const storageKey = `projects/${project.id}/site-attendance/${crypto.randomUUID()}.${type.ext}`;
		await this.storage.put(storageKey, body.selfie, type.contentType);

		const now = new Date();
		const row = await this.repository.create({
			organizationId: actor.organizationId,
			projectId: project.id,
			employeeId: actor.employeeId,
			userId: actor.userId,
			businessDate: date,
			checkInAt: now,
			checkOutAt: null,
			latitude: String(body.latitude),
			longitude: String(body.longitude),
			accuracyMeters: body.accuracyMeters === null ? null : String(body.accuracyMeters),
			checkOutLatitude: null,
			checkOutLongitude: null,
			distanceMeters: String(measured.distanceMeters.toFixed(2)),
			radiusMeters: radius,
			status: measured.within ? 'verified' : 'out_of_range',
			selfieKey: storageKey,
			selfieContentType: type.contentType,
			note: body.note,
			mealZone: body.mealZone,
		});

		// PIC sees the visit; a failed enqueue never fails the check-in.
		if (project.picUserId && project.picUserId !== actor.userId) {
			await this.notifications?.notify({
				userIds: [project.picUserId],
				templateCode: 'project.attendance_recorded',
				variables: {
					projectName: project.title,
					employeeName: actor.fullName,
					checkedAt: jakartaClock(now),
				},
				sourceType: 'project_site_attendance',
				sourceId: row.id,
			});
		}
		return this.view(row);
	}

	private async checkSelfie(file: File | undefined): Promise<{ contentType: string; ext: string }> {
		if (!file) throw new SiteSelfieError('missing');
		if (file.size === 0) throw new SiteSelfieError('empty');
		if (file.size > SELFIE_MAX_BYTES) throw new SiteSelfieError('size');
		const type = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
		if (!type) throw new SiteSelfieError('type');
		return type;
	}

	async checkOut(actor: TPortalActor, id: string, body: TSiteCheckOutBody): Promise<TSiteAttendanceView> {
		const row = await this.repository.findById(id);
		if (!row || row.employeeId !== actor.employeeId) throw new ProjectNotFoundError();
		if (row.checkOutAt) throw new SiteAttendanceStateError('alreadyCheckedOut');
		// PK-1: the check-out point is measured against the same site, with the
		// radius in force now.
		const radius = await this.repository.radiusMeters();
		const measured = await this.measureSite(
			row.projectId,
			{ latitude: body.latitude, longitude: body.longitude },
			radius,
		);
		if (!measured) throw new ProjectSiteCoordinatesError();
		if (!measured.within) {
			const project = await this.projects.findById(row.projectId);
			throw new SiteOutOfRangeError('checkOut', measured.distanceMeters, radius, project?.title ?? '');
		}
		const updated = await this.repository.checkOut(id, {
			at: new Date(),
			latitude: body.latitude,
			longitude: body.longitude,
			accuracyMeters: body.accuracyMeters,
			note: body.note,
		});
		if (!updated) throw new SiteAttendanceStateError('alreadyCheckedOut');
		return this.view(updated);
	}

	async listMine(actor: TPortalActor, query: TSiteAttendanceListQuery): Promise<TPaginationResult<TSiteAttendanceView>> {
		const result = await this.repository.paginateForEmployee(actor.employeeId, query);
		return { meta: result.meta, data: result.data.map((row) => this.view(row)) };
	}

	/**
	 * Every site visit of the organization for the web-admin screen (PK-9,
	 * KL 6.4): office and field staff alike, filtered by business-date range,
	 * person, project and status, each with a signed selfie URL, the person's
	 * name and code (HR contract) and the project's code and title. The
	 * `attendance:read` guard on the route is the access rule (owner and HR).
	 */
	async listForOrganization(
		organizationId: string,
		query: TSiteAttendanceAdminListQuery,
	): Promise<TPaginationResult<TSiteAttendanceAdminView>> {
		const result = await this.repository.paginateForOrganization(organizationId, query);
		const names = (await this.employees?.names([...new Set(result.data.map((row) => row.employeeId))])) ?? new Map();
		const projectIds = [...new Set(result.data.map((row) => row.projectId))];
		const projects = new Map(
			(await Promise.all(projectIds.map((projectId) => this.projects.findById(projectId)))).flatMap((project) =>
				project ? [[project.id, project] as const] : [],
			),
		);
		return {
			meta: result.meta,
			data: result.data.map((row) => {
				const person = names.get(row.employeeId);
				const project = projects.get(row.projectId);
				return {
					...this.view(row),
					employeeName: person?.name ?? null,
					employeeCode: person?.code ?? null,
					projectCode: project?.code ?? null,
					projectTitle: project?.title ?? null,
				};
			}),
		};
	}

	/**
	 * U-19: the project filter of the site-visit screen. HR reads visits with
	 * `attendance:read` and may hold no `project:read`, so the options come
	 * from the visits themselves: every project that has one, by code.
	 */
	async visitedProjects(organizationId: string): Promise<{ id: string; code: string; title: string }[]> {
		const ids = await this.repository.visitedProjectIds(organizationId);
		const projects = await Promise.all(ids.map((projectId) => this.projects.findById(projectId)));
		return projects
			.flatMap((project) => (project ? [{ id: project.id, code: project.code, title: project.title }] : []))
			.sort((a, b) => a.code.localeCompare(b.code));
	}

	/** Everyone's visits on one project; PIC only. */
	async listProject(
		actor: TPortalActor,
		projectId: string,
		query: TSiteAttendanceListQuery,
	): Promise<TPaginationResult<TSiteAttendanceView>> {
		await this.requirePic(actor, projectId);
		const result = await this.repository.paginateForProject(projectId, { ...query, projectId });
		return { meta: result.meta, data: result.data.map((row) => this.view(row)) };
	}

	/** The radius in force (project settings), shown before a check-in (OG1). */
	radius(): Promise<number> {
		return this.repository.radiusMeters();
	}

	/** The PIC gate, exposed for the task/evidence routes of the same controller. */
	async assertPic(actor: TPortalActor, projectId: string): Promise<void> {
		await this.requirePic(actor, projectId);
	}

	/** The involvement gate for read routes. */
	async assertVisible(actor: TPortalActor, projectId: string): Promise<void> {
		await this.requireVisible(actor, projectId);
	}
}
