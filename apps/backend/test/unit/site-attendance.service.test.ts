/**
 * Field attendance rules (employee portal Phase B, BE-3-3 sites).
 *
 * The phone cannot be trusted, so what matters here is that the server decides:
 *
 * 1. Every active site of the project with a point is measured (the location
 *    contract fake returns the distances); the nearest site whose effective
 *    radius (site override, else project radius) contains the phone is
 *    recorded with its distance and radius as the snapshot.
 * 2. Outside every radius the visit is refused, at check-in (OG1) and at
 *    check-out (PK-1, against the check-in site), naming the nearest site,
 *    and nothing is stored (PH-PORTAL).
 * 3. A project without any active site point accepts the visit, flagged
 *    `noSitePoint` with no site, distance or radius (B-49).
 * 4. One visit per employee per project per day; the selfie is mandatory.
 * 5. Another employee's visit is a 404, and an uninvolved project is a 404
 *    (existence is not disclosed).
 */
import { describe, expect, test } from 'bun:test';
import type { TProjectSiteSelect, TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import { SiteAttendanceService, pickSite, type TPortalActor } from '../../src/app/project/services/site-attendance.service';
import { ProjectSiteService } from '../../src/app/project/services/project-site.service';
import { siteAttendanceAdminListQuerySchema } from '../../src/app/project/contracts/site-attendance.contract';
import {
	SiteOutOfRangeError,
	ProjectNotFoundError,
	SiteAttendanceStateError,
	SiteSelfieError,
} from '../../src/app/project/errors/project.errors';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const selfie = () => new File([JPEG], 'selfie.jpg', { type: 'image/jpeg' });

const actor: TPortalActor = {
	employeeId: 'emp-1',
	userId: 'user-1',
	fullName: 'Budi',
	organizationId: 'org-1',
};

type TRow = TSiteAttendanceSelect;

function row(overrides: Partial<TRow> = {}): TRow {
	return {
		id: 'att-1',
		organizationId: 'org-1',
		projectId: 'proj-1',
		siteId: 'site-a',
		employeeId: 'emp-1',
		userId: 'user-1',
		businessDate: '2026-11-26',
		checkInAt: new Date(),
		checkOutAt: null,
		latitude: '-6.2',
		longitude: '106.8',
		accuracyMeters: null,
		checkOutLatitude: null,
		checkOutLongitude: null,
		distanceMeters: '12.00',
		radiusMeters: 50,
		noSitePoint: false,
		status: 'verified',
		selfieKey: 'key.jpg',
		selfieContentType: 'image/jpeg',
		note: null,
		mealZone: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TRow;
}

/** A site of the fake project; its address is `addr-<id>`. */
function site(id: string, label: string, overrides: Partial<TProjectSiteSelect> = {}): TProjectSiteSelect {
	return {
		id,
		projectId: 'proj-1',
		addressId: `addr-${id}`,
		label,
		attendanceRadiusMeters: null,
		isActive: true,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	};
}

/** Office (follows the project) and warehouse (own 200 m), both with points. */
const TWO_SITES = () => [site('site-a', 'Kantor'), site('site-b', 'Gudang', { attendanceRadiusMeters: 200 })];

function service(
	options: {
		existing?: TRow | null;
		involved?: boolean;
		picUserId?: string | null;
		openRow?: TRow | null;
		/** Project radius (default 50 m). */
		projectRadius?: number;
		sites?: TProjectSiteSelect[];
		/** Address ids without a point. */
		noPoint?: string[];
		/** Metres per address id. */
		distances?: Record<string, number>;
	} = {},
) {
	let created: Record<string, unknown> | null = null;
	let notified: unknown[] = [];
	const measuredIds: string[][] = [];
	const sites = options.sites ?? TWO_SITES();
	const project = {
		id: 'proj-1',
		title: 'Instalasi Gedung A',
		status: 'active',
		attendanceRadiusMeters: options.projectRadius ?? 50,
		picUserId: options.picUserId === undefined ? 'pic-1' : options.picUserId,
	};
	const projects = {
		findById: async () => project,
	};
	// ADR-0035: involvement (PIC or a live task in the task module).
	const involvement = { isInvolved: async () => options.involved ?? true };
	const siteService = new ProjectSiteService(
		{
			listByProject: async () => sites,
			findByIds: async (ids: string[]) => sites.filter((item) => ids.includes(item.id)),
		} as never,
		projects as never,
		{
			listByOwner: async () =>
				sites.map((item) => {
					const withPoint = !(options.noPoint ?? []).includes(item.addressId!);
					return {
						id: item.addressId,
						isDefault: item.id === 'site-a',
						latitude: withPoint ? '-6.2' : null,
						longitude: withPoint ? '106.8' : null,
					};
				}),
			measureDistances: async (ids: string[]) => {
				measuredIds.push(ids);
				return ids.map((addressId) => ({ addressId, distanceMeters: options.distances?.[addressId] ?? 12 }));
			},
		} as never,
	);
	const instance = new SiteAttendanceService(
		{
			findDay: async () => options.existing ?? null,
			findById: async () => options.openRow ?? null,
			create: async (data: Record<string, unknown>) => {
				created = data;
				return row(data as Partial<TRow>);
			},
			checkOut: async () => row({ ...options.openRow, checkOutAt: new Date() }),
			paginateForEmployee: async () => ({
				meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
				data: [row({ radiusMeters: 100, siteId: 'site-a' })],
			}),
			paginateForProject: async () => ({ meta: { page: 1, limit: 20, total: 0, totalPages: 0 }, data: [] }),
		} as never,
		projects as never,
		siteService,
		{ put: async () => undefined, presignGet: () => 'https://signed/selfie.jpg' } as never,
		{
			notify: async (input: unknown) => {
				notified = [...notified, input];
			},
		} as never,
		undefined,
		involvement,
	);
	return { instance, created: () => created, notified: () => notified, measuredIds: () => measuredIds };
}

const checkIn = (instance: SiteAttendanceService, overrides: Record<string, unknown> = {}) =>
	instance.checkIn(actor, {
		projectId: 'proj-1',
		latitude: -6.2,
		longitude: 106.8,
		accuracyMeters: 8,
		note: null,
		mealZone: 'out_of_town',
		selfie: selfie(),
		...overrides,
	} as never);

describe('SiteAttendanceService check-in against the project sites (BE-3-3)', () => {
	test('the nearest accepted site is recorded with its distance and effective radius', async () => {
		const { instance, created } = service({ distances: { 'addr-site-a': 30, 'addr-site-b': 100 } });
		const view = await checkIn(instance);
		expect(view.status).toBe('verified');
		expect(created()).toMatchObject({ siteId: 'site-a', distanceMeters: '30.00', radiusMeters: 50, noSitePoint: false, mealZone: 'out_of_town' });
		expect(view).toMatchObject({ distance: 30, radius: 50, siteLabel: 'Kantor', selfieUrl: 'https://signed/selfie.jpg' });
	});

	test('a site override wins over the project radius', async () => {
		// 80 m is outside the office (follows 50 m) but inside the warehouse's own 200 m.
		const { created } = await (async () => {
			const built = service({ distances: { 'addr-site-a': 80, 'addr-site-b': 150 } });
			await checkIn(built.instance);
			return built;
		})();
		expect(created()).toMatchObject({ siteId: 'site-b', distanceMeters: '150.00', radiusMeters: 200 });
	});

	test('a site without its own radius follows the project radius', async () => {
		const built = service({ projectRadius: 100, distances: { 'addr-site-a': 80, 'addr-site-b': 900 } });
		await checkIn(built.instance);
		expect(built.created()).toMatchObject({ siteId: 'site-a', radiusMeters: 100 });
	});

	test('outside every radius the check-in is refused naming the nearest site, and nothing is stored (OG1)', async () => {
		const { instance, created } = service({ distances: { 'addr-site-a': 80.4, 'addr-site-b': 300 } });
		const error = await checkIn(instance).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(SiteOutOfRangeError);
		expect((error as SiteOutOfRangeError).status).toBe(422);
		expect((error as SiteOutOfRangeError).key).toBe('projects.siteAttendance.outOfRange.checkIn');
		expect((error as SiteOutOfRangeError).params).toMatchObject({ distance: 80, radius: 50, site: 'Kantor', project: 'Instalasi Gedung A' });
		expect(created()).toBeNull();
	});

	test('inactive sites and sites without a point are not measured', async () => {
		const built = service({
			sites: [site('site-a', 'Kantor'), site('site-b', 'Gudang', { attendanceRadiusMeters: 200, isActive: false }), site('site-c', 'Lobi')],
			noPoint: ['addr-site-c'],
			distances: { 'addr-site-a': 80 },
		});
		await expect(checkIn(built.instance)).rejects.toBeInstanceOf(SiteOutOfRangeError);
		expect(built.measuredIds()).toEqual([['addr-site-a']]);
	});

	test('B-49: a project with no active site point accepts the visit, flagged for review', async () => {
		const built = service({ sites: [site('site-a', 'Kantor')], noPoint: ['addr-site-a'] });
		const view = await checkIn(built.instance);
		expect(built.created()).toMatchObject({ siteId: null, distanceMeters: null, radiusMeters: null, noSitePoint: true, status: 'verified' });
		expect(view).toMatchObject({ distance: null, radius: null, siteLabel: null });
		expect(built.measuredIds()).toEqual([]);
	});

	test('the PIC is notified, but never a check-in by the PIC themself', async () => {
		const first = service();
		await checkIn(first.instance);
		expect(first.notified()).toHaveLength(1);

		const own = service();
		await own.instance.checkIn(
			{ ...actor, userId: 'pic-1' },
			{ projectId: 'proj-1', latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null, mealZone: 'in_town', selfie: selfie() },
		);
		expect(own.notified()).toHaveLength(0);
	});

	test('a second check-in on the same project and day is refused', async () => {
		const { instance } = service({ existing: row() });
		await expect(checkIn(instance)).rejects.toBeInstanceOf(SiteAttendanceStateError);
	});

	test('a selfie is mandatory and must be an image', async () => {
		const { instance } = service();
		await expect(checkIn(instance, { selfie: undefined })).rejects.toBeInstanceOf(SiteSelfieError);
		await expect(
			checkIn(instance, { selfie: new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'x.pdf', { type: 'application/pdf' }) }),
		).rejects.toBeInstanceOf(SiteSelfieError);
	});

	test('an uninvolved project is not found', async () => {
		const { instance } = service({ involved: false });
		await expect(checkIn(instance)).rejects.toBeInstanceOf(ProjectNotFoundError);
	});

	test('pickSite: nearest accepted, else the nearest for the refusal, null without sites', () => {
		expect(pickSite([])).toBeNull();
		const picked = pickSite([
			{ siteId: 'b', label: 'B', distanceMeters: 40, radiusMeters: 50 },
			{ siteId: 'a', label: 'A', distanceMeters: 10, radiusMeters: 50 },
		]);
		expect(picked?.accepted?.siteId).toBe('a');
		const refused = pickSite([{ siteId: 'a', label: 'A', distanceMeters: 60, radiusMeters: 50 }]);
		expect(refused).toMatchObject({ accepted: null, nearest: { siteId: 'a' } });
	});
});

describe('SiteAttendanceService check-out', () => {
	test("another employee's visit is not found", async () => {
		const { instance } = service({ openRow: row({ employeeId: 'emp-2' }) });
		await expect(
			instance.checkOut(actor, 'att-1', { latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null }),
		).rejects.toBeInstanceOf(ProjectNotFoundError);
	});

	test('a closed visit cannot be checked out again', async () => {
		const { instance } = service({ openRow: row({ checkOutAt: new Date() }) });
		await expect(
			instance.checkOut(actor, 'att-1', { latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null }),
		).rejects.toBeInstanceOf(SiteAttendanceStateError);
	});

	test('the check-out is measured against the check-in site (PK-1)', async () => {
		// Inside the office, but the visit was at the warehouse (own 200 m) and the phone is 250 m from it.
		const { instance } = service({ openRow: row({ siteId: 'site-b' }), distances: { 'addr-site-a': 10, 'addr-site-b': 250 } });
		const error = await instance
			.checkOut(actor, 'att-1', { latitude: -6.3, longitude: 106.9, accuracyMeters: null, note: null })
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(SiteOutOfRangeError);
		expect((error as SiteOutOfRangeError).key).toBe('projects.siteAttendance.outOfRange.checkOut');
		expect((error as SiteOutOfRangeError).params).toMatchObject({ distance: 250, radius: 200, site: 'Gudang' });
	});

	test('the open visit is stamped and carries its site label', async () => {
		const { instance } = service({ openRow: row(), distances: { 'addr-site-a': 20 } });
		const view = await instance.checkOut(actor, 'att-1', { latitude: -6.2, longitude: 106.8, accuracyMeters: 5, note: null });
		expect(view.checkOutAt).toBeInstanceOf(Date);
		expect(view.siteLabel).toBe('Kantor');
	});

	test('a visit without a site point is not measured at check-out', async () => {
		const built = service({ openRow: row({ siteId: null, noSitePoint: true, distanceMeters: null, radiusMeters: null }) });
		await built.instance.checkOut(actor, 'att-1', { latitude: -7, longitude: 110, accuracyMeters: null, note: null });
		expect(built.measuredIds()).toEqual([]);
	});

	test("a project's visits are PIC-only", async () => {
		const { instance } = service({ picUserId: 'someone-else' });
		await expect(
			instance.listProject(actor, 'proj-1', { page: 1, limit: 20, projectId: undefined, period: undefined, status: undefined }),
		).rejects.toBeInstanceOf(Error);
	});
});

describe('SiteAttendanceService history and the portal sites', () => {
	test('the snapshot keeps the radius used at check-in, whatever the project radius is now', async () => {
		const { instance } = service({ projectRadius: 50 });
		const page = await instance.listMine(actor, { page: 1, limit: 20, projectId: undefined, period: undefined, status: undefined });
		expect(page.data[0]).toMatchObject({ radius: 100, siteLabel: 'Kantor' });
	});

	test('the portal lists the active sites with a point and their effective radius', async () => {
		const { instance } = service({
			projectRadius: 75,
			sites: [...TWO_SITES(), site('site-c', 'Lobi', { isActive: false }), site('site-d', 'Atap')],
			noPoint: ['addr-site-d'],
		});
		expect(await instance.sitesFor(actor, 'proj-1')).toEqual([
			{ id: 'site-a', label: 'Kantor', latitude: -6.2, longitude: 106.8, radiusMeters: 75, isDefault: true },
			{ id: 'site-b', label: 'Gudang', latitude: -6.2, longitude: 106.8, radiusMeters: 200, isDefault: false },
		]);
	});

	test('the portal sites of an uninvolved project are not found', async () => {
		const { instance } = service({ involved: false });
		await expect(instance.sitesFor(actor, 'proj-1')).rejects.toBeInstanceOf(ProjectNotFoundError);
	});
});

/**
 * PK-9 (KL 6.4): the web-admin list of every visit. The route guard
 * (`attendance:read`, owner and HR) is the access rule; the service scopes
 * to the organization, forwards the filters, and names the person (HR
 * contract), the project and the site.
 */
describe('SiteAttendanceService admin list (PK-9)', () => {
	function adminService(rows: TRow[]) {
		const queries: Array<{ organizationId: string; query: Record<string, unknown> }> = [];
		const instance = new SiteAttendanceService(
			{
				paginateForOrganization: async (organizationId: string, query: Record<string, unknown>) => {
					queries.push({ organizationId, query });
					return { meta: { page: 1, limit: 20, total: rows.length, totalPages: 1 }, data: rows };
				},
			} as never,
			{
				findById: async (id: string) =>
					id === 'proj-1' ? { id: 'proj-1', code: 'PRJ-001', title: 'Instalasi Gedung A' } : { id, code: 'PRJ-002', title: 'Kantor Cabang' },
			} as never,
			{ labels: async (ids: (string | null)[]) => new Map(ids.flatMap((id) => (id ? [[id, `Lokasi ${id}`] as const] : []))) } as never,
			{ put: async () => undefined, presignGet: () => 'https://signed/selfie.jpg' } as never,
			undefined,
			{
				names: async (ids: string[]) =>
					new Map(ids.filter((id) => id !== 'emp-gone').map((id) => [id, { code: `EMP-${id}`, name: id === 'emp-1' ? 'Fahri' : 'Sari' }])),
			} as never,
		);
		return { instance, queries };
	}

	test('every visit carries the person, the project, the site, the distance and a signed selfie', async () => {
		const { instance, queries } = adminService([
			row({ id: 'a1', employeeId: 'emp-1', projectId: 'proj-1' }),
			row({ id: 'a2', employeeId: 'emp-2', projectId: 'proj-2', distanceMeters: '48.50', siteId: null, noSitePoint: true }),
		]);
		const query = { page: 1, limit: 20, sort: 'createdAt' as const, order: 'desc' as const, from: '2026-12-01', to: '2026-12-01', projectId: undefined, employeeId: undefined, status: undefined };
		const result = await instance.listForOrganization('org-1', query);
		expect(queries).toEqual([{ organizationId: 'org-1', query }]);
		expect(result.data.map((v) => [v.employeeName, v.employeeCode, v.projectCode, v.projectTitle, v.siteLabel, v.distance])).toEqual([
			['Fahri', 'EMP-emp-1', 'PRJ-001', 'Instalasi Gedung A', 'Lokasi site-a', 12],
			['Sari', 'EMP-emp-2', 'PRJ-002', 'Kantor Cabang', null, 48.5],
		]);
		expect(result.data[0]?.selfieUrl).toBe('https://signed/selfie.jpg');
	});

	test('a person the HR module no longer knows still lists, without a name', async () => {
		const { instance } = adminService([row({ employeeId: 'emp-gone' })]);
		const result = await instance.listForOrganization('org-1', { page: 1, limit: 20 } as never);
		expect(result.data[0]).toMatchObject({ employeeName: null, employeeCode: null, projectCode: 'PRJ-001' });
	});

	test('the query refuses a range that ends before it starts', () => {
		expect(siteAttendanceAdminListQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(false);
		expect(siteAttendanceAdminListQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01' })).toMatchObject({ page: 1, limit: 20 });
	});
});
