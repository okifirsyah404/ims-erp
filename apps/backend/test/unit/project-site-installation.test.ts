/**
 * ERP-0330 (WA-3-1 backend): project sites with a radius per project and an
 * optional override per site (DB-3-3, BE-3-3), and the installation period
 * of a project copied to its delivered product units (DB-3-5, BE-3-5).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import {
	MAX_ATTENDANCE_RADIUS_METERS,
	type TProjectSelect,
	type TProjectSiteSelect,
} from '@drizzle/schemas/project.schema';
import type { TProductUnitSelect as TUnitRow } from '@drizzle/schemas/product.schema';
import {
	createProjectSiteSchema,
	updateProjectSiteSchema,
} from '../../src/app/project/contracts/project-site.contract';
import { updateProjectSchema } from '../../src/app/project/contracts/project.contract';
import {
	ProjectInstallationPeriodError,
	ProjectNotActiveError,
	ProjectNotFoundError,
	ProjectRadiusError,
	ProjectSiteNotFoundError,
} from '../../src/app/project/errors/project.errors';
import { assertAttendanceRadius, ProjectSiteService } from '../../src/app/project/services/project-site.service';
import { installationPeriodAfter, ProjectService, type TProjectContext } from '../../src/app/project/services/project.service';
import { ExportedProductService } from '../../src/app/product/services/exported-product.service';


const pm: TProjectContext = { organizationId: 'org', actorUserId: 'pm', canViewAll: true, canSeeCost: true, canAssignTasks: true, canManage: true };
const tech: TProjectContext = { ...pm, actorUserId: 'tech', canViewAll: false };

/* ------------------------------------------------------------------------ *
 * Sites
 * ------------------------------------------------------------------------ */

type TAddress = { id: string; ownerId: string; tags: string[]; label: string | null; addressLine: string; latitude: string | null; longitude: string | null; deletedAt: Date | null };

let project: TProjectSelect;
let sites: TProjectSiteSelect[];
let addresses: TAddress[];
let sitesService: ProjectSiteService;

const siteBody = (overrides: Record<string, unknown> = {}) =>
	createProjectSiteSchema.parse({ label: 'Gedung A', addressLine: 'Jl. Merdeka 1', latitude: -6.2, longitude: 106.8, ...overrides });

beforeEach(() => {
	project = { id: 'proj-1', status: 'active', attendanceRadiusMeters: 50, picUserId: 'pm' } as TProjectSelect;
	sites = [];
	addresses = [];
	const view = (row: TAddress) => ({ ...row, isDefault: row.tags.includes('default'), villagePath: null });
	sitesService = new ProjectSiteService(
		{
			listByProject: async (projectId: string) => sites.filter((row) => row.projectId === projectId && !row.deletedAt),
			findByIds: async (ids: string[]) => sites.filter((row) => ids.includes(row.id) && !row.deletedAt),
			findInProject: async (projectId: string, siteId: string) =>
				sites.find((row) => row.id === siteId && row.projectId === projectId && !row.deletedAt) ?? null,
			create: async (data: Partial<TProjectSiteSelect>) => {
				const created = { ...data, id: `site-${sites.length + 1}`, createdAt: new Date(), updatedAt: new Date(), deletedAt: null } as TProjectSiteSelect;
				sites.push(created);
				return created;
			},
			update: async (id: string, patch: Partial<TProjectSiteSelect>) => {
				const found = sites.find((row) => row.id === id && !row.deletedAt);
				return found ? Object.assign(found, patch) : null;
			},
			softDelete: async (id: string) => {
				const found = sites.find((row) => row.id === id && !row.deletedAt);
				if (found) found.deletedAt = new Date();
				return !!found;
			},
		},
		{
			findById: async (id: string) => (id === project.id ? project : null),
		},
		{
			listByOwner: async (_type: string, ownerId: string) => addresses.filter((row) => row.ownerId === ownerId && !row.deletedAt).map(view) as never,
			create: async (input: { ownerId: string; tags?: string[]; label?: string | null; addressLine: string; latitude?: number | null; longitude?: number | null }) => {
				if (input.tags?.includes('default')) addresses.forEach((row) => (row.tags = row.tags.filter((tag) => tag !== 'default')));
				const created: TAddress = {
					id: `addr-${addresses.length + 1}`,
					ownerId: input.ownerId,
					tags: input.tags ?? [],
					label: input.label ?? null,
					addressLine: input.addressLine,
					latitude: input.latitude == null ? null : String(input.latitude),
					longitude: input.longitude == null ? null : String(input.longitude),
					deletedAt: null,
				};
				addresses.push(created);
				return view(created) as never;
			},
			update: async (id: string, patch: Record<string, unknown>) => {
				const found = addresses.find((row) => row.id === id)!;
				Object.assign(found, patch);
				return view(found) as never;
			},
			softDelete: async (id: string) => {
				const found = addresses.find((row) => row.id === id);
				if (found) found.deletedAt = new Date();
				return !!found;
			},
			setDefault: async (_type: string, _owner: string, id: string) => {
				addresses.forEach((row) => (row.tags = row.tags.filter((tag) => tag !== 'default')));
				const found = addresses.find((row) => row.id === id)!;
				found.tags = [...found.tags, 'default'];
				return view(found) as never;
			},
			measureDistances: async () => [],
		},
	);
});

describe('project sites (BE-3-3)', () => {
	test('the first site is the default; its empty radius follows the project and is never copied', async () => {
		const first = await sitesService.create(pm, project.id, siteBody());
		expect(first).toMatchObject({ label: 'Gedung A', radiusMeters: null, attendanceRadiusMeters: null, effectiveRadiusMeters: 50, isDefault: true, isActive: true });
		expect(addresses[0]).toMatchObject({ tags: ['site', 'default'], label: 'Gedung A', latitude: '-6.2' });
		const second = await sitesService.create(pm, project.id, siteBody({ label: 'Gudang', radiusMeters: 250 }));
		expect(second).toMatchObject({ radiusMeters: 250, effectiveRadiusMeters: 250, isDefault: false });
		expect(addresses[1]?.tags).toEqual(['site']);
	});

	test('changing the project radius moves only the sites that follow it', async () => {
		await sitesService.create(pm, project.id, siteBody());
		await sitesService.create(pm, project.id, siteBody({ label: 'Gudang', radiusMeters: 250 }));
		project.attendanceRadiusMeters = 120;
		expect((await sitesService.list(pm, project.id)).map((row) => row.effectiveRadiusMeters)).toEqual([120, 250]);
	});

	test('an override is set and cleared (null follows the project again); omitted keeps it', async () => {
		const created = await sitesService.create(pm, project.id, siteBody());
		expect((await sitesService.update(pm, project.id, created.id, updateProjectSiteSchema.parse({ radiusMeters: 75 }))).effectiveRadiusMeters).toBe(75);
		expect((await sitesService.update(pm, project.id, created.id, updateProjectSiteSchema.parse({ label: 'Gedung B' })))).toMatchObject({ label: 'Gedung B', radiusMeters: 75 });
		expect(addresses[0]?.label).toBe('Gedung B');
		expect((await sitesService.update(pm, project.id, created.id, updateProjectSiteSchema.parse({ radiusMeters: null })))).toMatchObject({ radiusMeters: null, effectiveRadiusMeters: 50 });
	});

	test('deactivate, set default and soft delete with the address', async () => {
		const first = await sitesService.create(pm, project.id, siteBody());
		const second = await sitesService.create(pm, project.id, siteBody({ label: 'Gudang' }));
		expect((await sitesService.update(pm, project.id, first.id, updateProjectSiteSchema.parse({ isActive: false }))).isActive).toBe(false);
		expect((await sitesService.setDefault(pm, project.id, second.id)).isDefault).toBe(true);
		expect((await sitesService.list(pm, project.id)).map((row) => row.isDefault)).toEqual([false, true]);
		const removed = await sitesService.remove(pm, project.id, first.id);
		expect(removed.deletedAt).toBeInstanceOf(Date);
		expect(addresses[0]?.deletedAt).toBeInstanceOf(Date);
		expect((await sitesService.list(pm, project.id)).map((row) => row.id)).toEqual([second.id]);
		await expect(sitesService.update(pm, project.id, first.id, updateProjectSiteSchema.parse({ label: 'X' }))).rejects.toBeInstanceOf(ProjectSiteNotFoundError);
	});

	test('a closed project does not change; an invisible project is not found', async () => {
		project.status = 'closed';
		await expect(sitesService.create(pm, project.id, siteBody())).rejects.toBeInstanceOf(ProjectNotActiveError);
		await expect(sitesService.list(tech, project.id)).rejects.toBeInstanceOf(ProjectNotFoundError);
	});

	test('the site label names the project location on documents (default site first)', async () => {
		expect(await sitesService.siteName(project.id)).toBeNull();
		await sitesService.create(pm, project.id, siteBody());
		const second = await sitesService.create(pm, project.id, siteBody({ label: 'Gudang' }));
		expect(await sitesService.siteName(project.id)).toBe('Gedung A');
		await sitesService.setDefault(pm, project.id, second.id);
		expect(await sitesService.siteName(project.id)).toBe('Gudang');
	});
});

describe('radius validation (DB-3-3)', () => {
	test('integers in metres from 1 to the maximum; no km, no decimals', () => {
		expect(MAX_ATTENDANCE_RADIUS_METERS).toBe(10_000);
		expect(siteBody({ radiusMeters: 10_000 }).radiusMeters).toBe(10_000);
		for (const bad of [0, -5, 10_001, 12.5, '50']) {
			expect(createProjectSiteSchema.safeParse({ label: 'A', addressLine: 'Jl', latitude: 0, longitude: 0, radiusMeters: bad }).success).toBe(false);
			expect(updateProjectSchema.safeParse({ stage: 'preparation', attendanceRadiusMeters: bad }).success).toBe(false);
		}
		expect(updateProjectSchema.parse({ stage: 'preparation', attendanceRadiusMeters: 75 }).attendanceRadiusMeters).toBe(75);
		expect(() => assertAttendanceRadius(0)).toThrow(ProjectRadiusError);
		expect(() => assertAttendanceRadius(10_001)).toThrow(ProjectRadiusError);
		expect(() => assertAttendanceRadius(1.5)).toThrow(ProjectRadiusError);
		expect(() => assertAttendanceRadius(50)).not.toThrow();
	});

	test('a site needs its point, and coordinates come as a pair', () => {
		expect(createProjectSiteSchema.safeParse({ label: 'A', addressLine: 'Jl' }).success).toBe(false);
		expect(updateProjectSiteSchema.safeParse({ latitude: -6.2 }).success).toBe(false);
		expect(updateProjectSiteSchema.safeParse({ latitude: -6.2, longitude: 106.8 }).success).toBe(true);
	});
});

/* ------------------------------------------------------------------------ *
 * Installation period
 * ------------------------------------------------------------------------ */

const at = (iso: string) => new Date(iso);

describe('installation period on stage changes (BE-3-5)', () => {
	const base = { stage: 'delivery' as const, installationStartedAt: null, installationFinishedAt: null };
	const now = at('2026-12-08T03:00:00Z');

	test('entering installation sets the start; leaving it for a later stage sets the finish', () => {
		expect(installationPeriodAfter(base, 'installation', {}, now)).toEqual({ startedAt: now, finishedAt: null });
		const started = { stage: 'installation' as const, installationStartedAt: at('2026-12-01T01:00:00Z'), installationFinishedAt: null };
		expect(installationPeriodAfter(started, 'testing', {}, now)).toEqual({ startedAt: at('2026-12-01T01:00:00Z'), finishedAt: now });
	});

	test('values already set are kept; moving back does not touch the period', () => {
		const set = { stage: 'delivery' as const, installationStartedAt: at('2026-11-01T00:00:00Z'), installationFinishedAt: null };
		expect(installationPeriodAfter(set, 'installation', {}, now).startedAt).toEqual(at('2026-11-01T00:00:00Z'));
		const done = { stage: 'installation' as const, installationStartedAt: at('2026-11-01T00:00:00Z'), installationFinishedAt: at('2026-11-05T00:00:00Z') };
		expect(installationPeriodAfter(done, 'delivery', {}, now)).toEqual({ startedAt: at('2026-11-01T00:00:00Z'), finishedAt: at('2026-11-05T00:00:00Z') });
		expect(installationPeriodAfter({ ...done, stage: 'testing' }, 'installation', {}, now).finishedAt).toEqual(at('2026-11-05T00:00:00Z'));
	});

	test('edited by hand: sent values win, null clears, end before start is refused', () => {
		expect(installationPeriodAfter(base, 'delivery', { installationStartedAt: at('2026-12-01T00:00:00Z'), installationFinishedAt: at('2026-12-03T00:00:00Z') }, now)).toEqual({
			startedAt: at('2026-12-01T00:00:00Z'),
			finishedAt: at('2026-12-03T00:00:00Z'),
		});
		const set = { stage: 'testing' as const, installationStartedAt: at('2026-12-01T00:00:00Z'), installationFinishedAt: at('2026-12-03T00:00:00Z') };
		expect(installationPeriodAfter(set, 'testing', { installationFinishedAt: null }, now).finishedAt).toBeNull();
		expect(() =>
			installationPeriodAfter(base, 'delivery', { installationStartedAt: at('2026-12-05T00:00:00Z'), installationFinishedAt: at('2026-12-03T00:00:00Z') }, now),
		).toThrow(ProjectInstallationPeriodError);
		expect(updateProjectSchema.parse({ stage: 'delivery', installationStartedAt: '2026-12-01T08:00:00+07:00' }).installationStartedAt).toEqual(at('2026-12-01T01:00:00Z'));
	});
});

/** The product contract's copy: hand edits are kept, late deliveries only fill empty values. */
describe('ExportedProductService.setInstallationPeriod (BE-3-5)', () => {
	let units: TUnitRow[];
	let product: ExportedProductService;
	const unit = (id: string, startedAt: Date | null, finishedAt: Date | null) =>
		({ id, installationStartedAt: startedAt, installationFinishedAt: finishedAt }) as TUnitRow;

	beforeEach(() => {
		units = [];
		product = new ExportedProductService(
			{} as never,
			{} as never,
			{} as never,
			{
				findByIds: async (ids: string[]) => units.filter((row) => ids.includes(row.id)),
				update: async (id: string, data: Partial<TUnitRow>) => Object.assign(units.find((row) => row.id === id)!, data),
			} as never,
		);
	});

	test('a project change moves untouched units and keeps hand-edited ones', async () => {
		const old = { startedAt: at('2026-12-01T00:00:00Z'), finishedAt: at('2026-12-03T00:00:00Z') };
		units = [unit('u-follow', old.startedAt, old.finishedAt), unit('u-empty', null, null), unit('u-edited', at('2026-12-02T00:00:00Z'), old.finishedAt)];
		const next = { startedAt: at('2026-12-04T00:00:00Z'), finishedAt: at('2026-12-06T00:00:00Z') };
		expect(await product.setInstallationPeriod(['u-follow', 'u-empty', 'u-edited'], next, old)).toBe(3);
		expect(units.map((row) => [row.installationStartedAt?.toISOString(), row.installationFinishedAt?.toISOString()])).toEqual([
			['2026-12-04T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
			['2026-12-04T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
			// The start was edited by hand: kept; the finish still followed the project.
			['2026-12-02T00:00:00.000Z', '2026-12-06T00:00:00.000Z'],
		]);
	});

	test('a late delivery fills empty values only, and a result ending before it starts is skipped', async () => {
		units = [unit('u-new', null, null), unit('u-own', at('2026-12-10T00:00:00Z'), null), unit('u-bad', null, at('2026-11-01T00:00:00Z'))];
		const period = { startedAt: at('2026-12-04T00:00:00Z'), finishedAt: at('2026-12-06T00:00:00Z') };
		expect(await product.setInstallationPeriod(['u-new', 'u-own', 'u-bad', 'u-gone'], period, null)).toBe(1);
		expect(units[0]).toMatchObject({ installationStartedAt: period.startedAt, installationFinishedAt: period.finishedAt });
		expect(units[1]?.installationFinishedAt).toBeNull();
		expect(units[2]?.installationStartedAt).toBeNull();
	});
});

/** The project update writes the period and hands it to the product contract with the previous value. */
describe('ProjectService.update installation period and radius (BE-3-3, BE-3-5)', () => {
	let row: TProjectSelect;
	let copies: Array<{ unitIds: string[]; period: unknown; previous: unknown }>;
	let projectService: ProjectService;

	beforeEach(() => {
		row = {
			id: 'proj-1',
			status: 'active',
			kind: 'with_installation',
			stage: 'delivery',
			orderId: 'so-1',
			attendanceRadiusMeters: 50,
			installationStartedAt: null,
			installationFinishedAt: null,
			picUserId: 'pm',
		} as TProjectSelect;
		copies = [];
		const none = undefined;
		projectService = new ProjectService(
			{
				findById: async () => row,
				isInvolved: async () => true,
				update: async (_id: string, data: Partial<TProjectSelect>) =>
					Object.assign(row, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))),
			} as never,
			{
				shippedMaterials: async () => [],
				orderIdsOfProject: async () => ['so-1', 'so-2'],
				deliveredProductUnitIds: async (orderIds: string[]) => (orderIds.includes('so-2') ? ['unit-1', 'unit-2'] : []),
			},
			{ getMemberRole: async () => 'project_manager', listMembers: async () => ({}) as never },
			{ hasPermission: async () => true } as never,
			{ getUser: async () => null },
			{ next: async () => 'X' },
			{ put: async () => undefined, presignGet: () => '' },
			{ run: <T,>(work: (tx: never) => Promise<T>) => work({} as never) } as never,
			none,
			none,
			none,
			none,
			none,
			none,
			none,
			none,
			none,
			none,
			{
				setInstallationPeriod: async (unitIds: string[], period: unknown, previous: unknown) => {
					copies.push({ unitIds, period, previous });
					return unitIds.length;
				},
			},
		);
	});

	const header = { picUserId: 'pm', targetStartDate: null, targetEndDate: null, notes: null };

	test('entering installation stamps the start and copies it to the units of every order of the project', async () => {
		const updated = await projectService.update(pm, row.id, { ...header, stage: 'installation' });
		expect(updated.installationStartedAt).toBeInstanceOf(Date);
		expect(copies).toHaveLength(1);
		expect(copies[0]).toMatchObject({ unitIds: ['unit-1', 'unit-2'], previous: { startedAt: null, finishedAt: null } });
	});

	test('leaving installation stamps the finish; an unchanged period copies nothing', async () => {
		await projectService.update(pm, row.id, { ...header, stage: 'installation' });
		await projectService.update(pm, row.id, { ...header, stage: 'installation', notes: 'x' });
		expect(copies).toHaveLength(1);
		const started = row.installationStartedAt;
		await projectService.update(pm, row.id, { ...header, stage: 'testing' });
		expect(row.installationFinishedAt).toBeInstanceOf(Date);
		expect(copies[1]).toMatchObject({ previous: { startedAt: started, finishedAt: null } });
	});

	test('end before start is refused; the radius is validated and omitted keeps it', async () => {
		await expect(
			projectService.update(pm, row.id, { ...header, stage: 'delivery', installationStartedAt: at('2026-12-05T00:00:00Z'), installationFinishedAt: at('2026-12-01T00:00:00Z') }),
		).rejects.toBeInstanceOf(ProjectInstallationPeriodError);
		await expect(projectService.update(pm, row.id, { ...header, stage: 'delivery', attendanceRadiusMeters: 0 })).rejects.toBeInstanceOf(ProjectRadiusError);
		expect((await projectService.update(pm, row.id, { ...header, stage: 'delivery', attendanceRadiusMeters: 120 })).attendanceRadiusMeters).toBe(120);
		expect((await projectService.update(pm, row.id, { ...header, stage: 'delivery' })).attendanceRadiusMeters).toBe(120);
	});
});
