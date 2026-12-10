import { PROJECT_INVOLVEMENT_SERVICE_TOKEN } from '../constants/di';
import type { ProjectInvolvementService } from './project-involvement.service';
import type { TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { businessDateOf } from '@utils/business-date.util';
import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import type { IObjectStorage } from '@providers/s3/object-storage';
import { OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import { PROJECT_REPOSITORY_TOKEN, PROJECT_SITE_SERVICE_TOKEN, SITE_ATTENDANCE_REPOSITORY_TOKEN } from '../constants/di';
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
import type { TProjectSelect } from '@drizzle/schemas/project.schema';
import type { TPortalProjectSite } from '../contracts/project-site.contract';
import type { ProjectSiteService, TMeasuredSite } from './project-site.service';
import {
	ProjectForbiddenError,
	ProjectNotFoundError,
	ProjectNotActiveError,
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
	distance: number | null;
	radius: number | null;
	/** DB-3-3: label of the site of the visit (`null` without a site). */
	siteLabel: string | null;
};

/**
 * BE-3-3: the site a point is accepted at: the nearest active site whose
 * distance is within its effective radius; otherwise the nearest site (for
 * the refusal message). `null` when no active site has a point.
 */
export function pickSite(measured: TMeasuredSite[]): { accepted: TMeasuredSite | null; nearest: TMeasuredSite } | null {
	if (measured.length === 0) return null;
	const byDistance = [...measured].sort((a, b) => a.distanceMeters - b.distanceMeters);
	return {
		accepted: byDistance.find((site) => site.distanceMeters <= site.radiusMeters) ?? null,
		nearest: byDistance[0]!,
	};
}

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
 * radius (BE-3-3): the coordinates from the request are measured with PostGIS
 * (location contract) against every active site of the project that has a
 * point, each with its effective radius (the site radius, else the project
 * radius). The nearest accepted site is recorded as `site_id` and its
 * distance and radius are snapshotted, so a later radius change cannot
 * rewrite history.
 *
 * Outside every radius the visit is **refused**, at check-in (OG1) and at
 * check-out (PK-1, against the check-in site), with the nearest site, the
 * distance and the limit in the message (KL 6.3); nothing is stored for a
 * refused attempt (PH-PORTAL, Dafrin 2026-12-01). A project without any active
 * site point does not refuse (B-49, Dafrin 2026-12-04): the visit is stored
 * with `no_site_point` and no site, distance or radius, for review.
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
		@inject(PROJECT_REPOSITORY_TOKEN) private readonly projects: Pick<IProjectRepository, 'findById'>,
		/** BE-3-3: the project's sites, their points and effective radii. */
		@inject(PROJECT_SITE_SERVICE_TOKEN)
		private readonly sites: Pick<ProjectSiteService, 'measure' | 'labels' | 'forPortal'>,
		@inject(OBJECT_STORAGE_TOKEN) private readonly storage: Pick<IObjectStorage, 'put' | 'presignGet'>,
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
		/** PK-9: who checked in, through the HR module's exported contract. */
		@inject(EXPORTED_HUMAN_RESOURCE_SERVICE_TOKEN)
		private readonly employees?: Pick<ExportedEmployeeService, 'names'>,
		/** ADR-0035: PIC or a live task in the task module. */
		@inject(PROJECT_INVOLVEMENT_SERVICE_TOKEN)
		private readonly involvement?: Pick<ProjectInvolvementService, 'isInvolved'>,
	) {}

	private view(row: TSiteAttendanceSelect, labels: Map<string, string> = new Map()): TSiteAttendanceView {
		return {
			...row,
			selfieUrl: this.storage.presignGet(row.selfieKey, {
				fileName: `${row.businessDate}.${row.selfieContentType === 'image/png' ? 'png' : row.selfieContentType === 'image/webp' ? 'webp' : 'jpg'}`,
				expiresIn: SELFIE_URL_TTL_SECONDS,
				inline: true,
			}),
			distance: row.distanceMeters === null ? null : Number(row.distanceMeters),
			radius: row.radiusMeters,
			siteLabel: row.siteId ? (labels.get(row.siteId) ?? null) : null,
		};
	}

	private async views(rows: TSiteAttendanceSelect[]): Promise<TSiteAttendanceView[]> {
		const labels = await this.sites.labels(rows.map((row) => row.siteId));
		return rows.map((row) => this.view(row, labels));
	}

	/** The project, if this employee is involved in it (PIC or a live task). */
	private async requireVisible(actor: TPortalActor, projectId: string) {
		const project = await this.projects.findById(projectId);
		if (!project || !(project.picUserId === actor.userId || (await this.involvement?.isInvolved(project, actor.userId)))) {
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
		// BE-3-3: every active site with a point, each with its effective radius.
		const picked = pickSite(await this.sites.measure(project, { latitude: body.latitude, longitude: body.longitude }));
		// OG1: refused before the selfie is stored, so a refusal leaves nothing behind.
		if (picked && !picked.accepted) {
			const { nearest } = picked;
			throw new SiteOutOfRangeError('checkIn', nearest.distanceMeters, nearest.radiusMeters, project.title, nearest.label);
		}
		// B-49: no active site point = accepted and flagged for review.
		const site = picked?.accepted ?? null;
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
			siteId: site?.siteId ?? null,
			distanceMeters: site ? String(site.distanceMeters.toFixed(2)) : null,
			radiusMeters: site?.radiusMeters ?? null,
			noSitePoint: site === null,
			status: 'verified',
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
		return this.view(row, new Map(site ? [[site.siteId, site.label]] : []));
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
		// PK-1, BE-3-3: the check-out point is measured against the check-in
		// site with its radius in force now (any active site when that site is
		// gone or has no point any more); a visit without a site point is not measured.
		if (!row.noSitePoint) {
			const project = await this.projects.findById(row.projectId);
			if (project) await this.assertCheckOutInRange(project, row, { latitude: body.latitude, longitude: body.longitude });
		}
		const updated = await this.repository.checkOut(id, {
			at: new Date(),
			latitude: body.latitude,
			longitude: body.longitude,
			accuracyMeters: body.accuracyMeters,
			note: body.note,
		});
		if (!updated) throw new SiteAttendanceStateError('alreadyCheckedOut');
		return (await this.views([updated]))[0]!;
	}

	private async assertCheckOutInRange(
		project: TProjectSelect,
		row: TSiteAttendanceSelect,
		point: { latitude: number; longitude: number },
	): Promise<void> {
		const measured = await this.sites.measure(project, point);
		const own = row.siteId ? measured.find((site) => site.siteId === row.siteId) : undefined;
		if (own) {
			if (own.distanceMeters > own.radiusMeters) {
				throw new SiteOutOfRangeError('checkOut', own.distanceMeters, own.radiusMeters, project.title, own.label);
			}
			return;
		}
		const picked = pickSite(measured);
		if (picked && !picked.accepted) {
			throw new SiteOutOfRangeError('checkOut', picked.nearest.distanceMeters, picked.nearest.radiusMeters, project.title, picked.nearest.label);
		}
	}

	async listMine(actor: TPortalActor, query: TSiteAttendanceListQuery): Promise<TPaginationResult<TSiteAttendanceView>> {
		const result = await this.repository.paginateForEmployee(actor.employeeId, query);
		return { meta: result.meta, data: await this.views(result.data) };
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
		const labels = await this.sites.labels(result.data.map((row) => row.siteId));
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
					...this.view(row, labels),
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
		return { meta: result.meta, data: await this.views(result.data) };
	}

	/**
	 * BE-3-3: the active sites with a point of a project the caller is
	 * involved in, each with its effective radius, shown on the phone's map
	 * before a check-in (the server still decides).
	 */
	async sitesFor(actor: TPortalActor, projectId: string): Promise<TPortalProjectSite[]> {
		const project = await this.requireVisible(actor, projectId);
		return this.sites.forPortal(project);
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
