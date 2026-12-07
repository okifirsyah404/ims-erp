/**
 * Field attendance rules (employee portal Phase B).
 *
 * The phone cannot be trusted, so what matters here is that the server decides:
 *
 * 1. The radius verdict comes from the repository's PostGIS measurement (the
 *    fake returns one), and both the verdict and the distance are snapshotted.
 * 2. Outside the radius the visit is refused, at check-in (OG1) and at
 *    check-out (PK-1), and nothing is stored (PH-PORTAL).
 * 3. One visit per employee per project per day.
 * 4. A selfie is mandatory; without it the coordinates are just a claim.
 * 5. A project without site coordinates cannot be measured -> 422.
 * 6. Another employee's visit is a 404, and an uninvolved project is a 404
 *    (existence is not disclosed).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import { SiteAttendanceService, type TPortalActor } from '../../src/app/project/services/site-attendance.service';
import { siteAttendanceAdminListQuerySchema } from '../../src/app/project/contracts/site-attendance.contract';
import {
	SiteOutOfRangeError,
	ProjectNotFoundError,
	ProjectSiteCoordinatesError,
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

const project = {
	id: 'proj-1',
	title: 'Instalasi Gedung A',
	status: 'active',
	picUserId: 'pic-1',
} as never;

type TRow = TSiteAttendanceSelect;

function row(overrides: Partial<TRow> = {}): TRow {
	return {
		id: 'att-1',
		organizationId: 'org-1',
		projectId: 'proj-1',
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
		radiusMeters: 100,
		status: 'verified',
		selfieKey: 'key.jpg',
		selfieContentType: 'image/jpeg',
		note: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as TRow;
}

function service(options: {
	existing?: TRow | null;
	measured?: { distanceMeters: number; within: boolean } | null;
	involved?: boolean;
	picUserId?: string | null;
	openRow?: TRow | null;
	/** `null` = the project has no site address at all. */
	sitePoint?: null;
} = {}) {
	let created: Record<string, unknown> | null = null;
	let notified: unknown[] = [];
	const instance = new SiteAttendanceService(
		{
			radiusMeters: async () => 100,
			findDay: async () => options.existing ?? null,
			findById: async () => options.openRow ?? null,
			create: async (data: Record<string, unknown>) => {
				created = data;
				return row(data as Partial<TRow>);
			},
			checkOut: async () => row({ checkOutAt: new Date() }),
			paginateForEmployee: async () => ({ meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 0, totalPages: 0 }, data: [] }),
			paginateForProject: async () => ({ meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: 0, totalPages: 0 }, data: [] }),
		} as never,
		{
			findById: async () => ({ ...(project as object), picUserId: options.picUserId === undefined ? 'pic-1' : options.picUserId }),
			isInvolved: async () => options.involved ?? true,
		} as never,
		{ put: async () => undefined, presignGet: () => 'https://signed/selfie.jpg' } as never,
		{
			notify: async (input: unknown) => {
				notified = [...notified, input];
			},
		} as never,
		undefined,
		{
			listByOwner: async () =>
				options.sitePoint === null
					? []
					: [
							{
								id: 'site-1',
								ownerType: 'project',
								ownerId: 'proj-1',
								tags: ['default'],
								isDefault: true,
								label: 'Site',
								addressLine: 'Jl. Site',
								villageId: null,
								postalCode: null,
								contactName: null,
								contactPhone: null,
								rt: null,
								rw: null,
								latitude: '-6.2',
								longitude: '106.8',
								point: { x: 106.8, y: -6.2 },
								villagePath: null,
								createdAt: new Date(),
								updatedAt: new Date(),
								deletedAt: null,
							},
						],
			measureDistances: async () => {
				const measured =
					options.measured === undefined
						? { distanceMeters: 12, within: true }
						: options.measured;
				return [
					{
						addressId: 'site-1',
						distanceMeters: measured === null ? null : measured.distanceMeters,
					},
				];
			},
		} as never,
	);
	return { instance, created: () => created, notified: () => notified };
}

beforeEach(() => {
	// Each case builds its own service; nothing shared to reset.
});

describe('SiteAttendanceService check-in', () => {
	test('inside the radius is verified and snapshots distance + radius', async () => {
		const { instance, created } = service();
		const view = await instance.checkIn(actor, {
			projectId: 'proj-1',
			latitude: -6.2,
			longitude: 106.8,
			accuracyMeters: 8,
			note: null,
			mealZone: 'out_of_town',
			selfie: selfie(),
		});
		expect(view.status).toBe('verified');
		// B-48 (BP-2): the zone the employee picked is stored on the row.
		expect(created()?.mealZone).toBe('out_of_town');
		expect(view.distance).toBe(12);
		expect(view.radius).toBe(100);
		expect(view.selfieUrl).toBe('https://signed/selfie.jpg');
		expect(created()?.selfieContentType).toBe('image/jpeg');
		expect(String(created()?.distanceMeters)).toBe('12.00');
	});

	test('outside the radius the check-in is refused with distance and limit, and nothing is stored (OG1)', async () => {
		const { instance, created } = service({ measured: { distanceMeters: 300.4, within: false } });
		const error = await instance
			.checkIn(actor, {
				projectId: 'proj-1',
				latitude: -6.3,
				longitude: 106.9,
				accuracyMeters: null,
				note: null,
				mealZone: 'in_town',
				selfie: selfie(),
			})
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(SiteOutOfRangeError);
		expect((error as SiteOutOfRangeError).status).toBe(422);
		expect((error as SiteOutOfRangeError).key).toBe('projects.siteAttendance.outOfRange.checkIn');
		expect((error as SiteOutOfRangeError).params).toMatchObject({ distance: 300, radius: 100 });
		expect(created()).toBeNull();
	});

	test('the PIC is notified, but never a check-in by the PIC themself', async () => {
		const first = service();
		await first.instance.checkIn(actor, { projectId: 'proj-1', latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null, mealZone: 'in_town', selfie: selfie() });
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
		await expect(
			instance.checkIn(actor, { projectId: 'proj-1', latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null, mealZone: 'in_town', selfie: selfie() }),
		).rejects.toBeInstanceOf(SiteAttendanceStateError);
	});

	test('a project without site coordinates cannot be measured', async () => {
		const { instance } = service({ measured: null });
		await expect(
			instance.checkIn(actor, { projectId: 'proj-1', latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null, mealZone: 'in_town', selfie: selfie() }),
		).rejects.toBeInstanceOf(ProjectSiteCoordinatesError);
	});

	test('a selfie is mandatory', async () => {
		const { instance } = service();
		await expect(
			instance.checkIn(actor, {
				projectId: 'proj-1',
				latitude: -6.2,
				longitude: 106.8,
				accuracyMeters: null,
				note: null,
				mealZone: 'in_town',
				selfie: undefined as unknown as File,
			}),
		).rejects.toBeInstanceOf(SiteSelfieError);
	});

	test('a non-image selfie is refused', async () => {
		const { instance } = service();
		await expect(
			instance.checkIn(actor, {
				projectId: 'proj-1',
				latitude: -6.2,
				longitude: 106.8,
				accuracyMeters: null,
				note: null,
				mealZone: 'in_town',
				selfie: new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'x.pdf', { type: 'application/pdf' }),
			}),
		).rejects.toBeInstanceOf(SiteSelfieError);
	});

	test('an uninvolved project is not found', async () => {
		const { instance } = service({ involved: false });
		await expect(
			instance.checkIn(actor, { projectId: 'proj-1', latitude: -6.2, longitude: 106.8, accuracyMeters: null, note: null, mealZone: 'in_town', selfie: selfie() }),
		).rejects.toBeInstanceOf(ProjectNotFoundError);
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

	test('outside the radius the check-out is refused too (PK-1)', async () => {
		const { instance } = service({ openRow: row(), measured: { distanceMeters: 520, within: false } });
		const error = await instance
			.checkOut(actor, 'att-1', { latitude: -6.3, longitude: 106.9, accuracyMeters: null, note: null })
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(SiteOutOfRangeError);
		expect((error as SiteOutOfRangeError).key).toBe('projects.siteAttendance.outOfRange.checkOut');
		expect((error as SiteOutOfRangeError).params).toMatchObject({ distance: 520, radius: 100 });
	});

	test('the open visit is stamped', async () => {
		const { instance } = service({ openRow: row() });
		const view = await instance.checkOut(actor, 'att-1', {
			latitude: -6.2,
			longitude: 106.8,
			accuracyMeters: 5,
			note: null,
		});
		expect(view.checkOutAt).toBeInstanceOf(Date);
	});

	test("a project's visits are PIC-only", async () => {
		const { instance } = service({ picUserId: 'someone-else' });
		await expect(
			instance.listProject(actor, 'proj-1', { page: 1, limit: 20, projectId: undefined, period: undefined, status: undefined }),
		).rejects.toBeInstanceOf(Error);
	});
});

/**
 * PK-9 (KL 6.4): the web-admin list of every visit. The route guard
 * (`attendance:read`, owner and HR) is the access rule; the service scopes
 * to the organization, forwards the filters, and names the person (HR
 * contract) and the project.
 */
describe('SiteAttendanceService admin list (PK-9)', () => {
	function adminService(rows: TRow[]) {
		const queries: Array<{ organizationId: string; query: Record<string, unknown> }> = [];
		const instance = new SiteAttendanceService(
			{
				paginateForOrganization: async (organizationId: string, query: Record<string, unknown>) => {
					queries.push({ organizationId, query });
					return { meta: { page: 1, limit: 20, sort: 'createdAt', order: 'desc', total: rows.length, totalPages: 1 }, data: rows };
				},
			} as never,
			{
				findById: async (id: string) =>
					id === 'proj-1' ? { id: 'proj-1', code: 'PRJ-001', title: 'Instalasi Gedung A' } : { id, code: 'PRJ-002', title: 'Kantor Cabang' },
			} as never,
			{ put: async () => undefined, presignGet: () => 'https://signed/selfie.jpg' } as never,
			undefined,
			{
				names: async (ids: string[]) =>
					new Map(ids.filter((id) => id !== 'emp-gone').map((id) => [id, { code: `EMP-${id}`, name: id === 'emp-1' ? 'Fahri' : 'Sari' }])),
			} as never,
		);
		return { instance, queries };
	}

	test('every visit carries the person, the project, the distance and a signed selfie', async () => {
		const { instance, queries } = adminService([
			row({ id: 'a1', employeeId: 'emp-1', projectId: 'proj-1' }),
			row({ id: 'a2', employeeId: 'emp-2', projectId: 'proj-2', distanceMeters: '48.50' }),
		]);
		const query = { page: 1, limit: 20, sort: 'createdAt' as const, order: 'desc' as const, from: '2026-12-01', to: '2026-12-01', projectId: undefined, employeeId: undefined, status: undefined };
		const result = await instance.listForOrganization('org-1', query);
		expect(queries).toEqual([{ organizationId: 'org-1', query }]);
		expect(result.data.map((v) => [v.employeeName, v.employeeCode, v.projectCode, v.projectTitle, v.distance])).toEqual([
			['Fahri', 'EMP-emp-1', 'PRJ-001', 'Instalasi Gedung A', 12],
			['Sari', 'EMP-emp-2', 'PRJ-002', 'Kantor Cabang', 48.5],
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
