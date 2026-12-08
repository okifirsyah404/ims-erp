/**
 * B-48 step 3 (BP-2): the daily meal allowance from verified site visits.
 *
 * Owner decisions 2026-12-03:
 * 1. The zone is picked per day (in town / out of town); an unmarked day
 *    counts nothing until it is marked.
 * 2. Every verified visit is one day on that project: two projects on the same
 *    day are two allowances (each project has its own budget).
 * 3. Display only: the figure is computed on read from Settings -> Travel.
 * 4. Freelancers count like everyone else.
 * The correction (owner / project manager) only touches a verified visit of
 * the same project.
 */
import { describe, expect, test } from 'bun:test';
import type { TSiteAttendanceSelect } from '@drizzle/schemas/project.schema';
import { ProjectNotFoundError } from '../../src/app/project/errors/project.errors';
import {
	computeMealAllowance,
	MealAllowanceService,
	type TMealDay,
} from '../../src/app/project/services/meal-allowance.service';
import { siteCheckInFieldsSchema, siteVisitMealZoneSchema } from '../../src/app/project/contracts/site-attendance.contract';

const names = new Map([
	['emp-a', { code: 'EMP-001', name: 'Adinata' }],
	['emp-b', { code: 'FRL-001', name: 'Budi Freelance' }],
]);
const rates = { inTown: 5_000_000, outOfTown: 10_000_000 }; // Rp 50.000 / Rp 100.000

const day = (id: string, employeeId: string, businessDate: string, mealZone: TMealDay['mealZone']): TMealDay => ({
	id,
	employeeId,
	businessDate,
	mealZone,
});

describe('computeMealAllowance', () => {
	test('3 out-of-town days = 3 x the out-of-town rate (UAT step 3)', () => {
		const result = computeMealAllowance(
			[
				day('v1', 'emp-a', '2026-12-01', 'out_of_town'),
				day('v2', 'emp-a', '2026-12-02', 'out_of_town'),
				day('v3', 'emp-a', '2026-12-03', 'out_of_town'),
			],
			rates,
			names,
		);
		expect(result.byPerson).toEqual([
			{
				employee: { id: 'emp-a', code: 'EMP-001', name: 'Adinata' },
				inTownDays: 0,
				outOfTownDays: 3,
				unmarkedDays: 0,
				amount: 30_000_000,
			},
		]);
		expect(result.total).toBe(30_000_000);
		expect(result.days).toHaveLength(3);
	});

	test('mixed zones per person, unmarked days earn nothing, freelancers count', () => {
		const result = computeMealAllowance(
			[
				day('v1', 'emp-a', '2026-12-01', 'in_town'),
				day('v2', 'emp-a', '2026-12-02', 'out_of_town'),
				day('v3', 'emp-a', '2026-12-03', null),
				day('v4', 'emp-b', '2026-12-01', 'in_town'),
			],
			rates,
			names,
		);
		expect(result.byPerson.map((person) => [person.employee.code, person.inTownDays, person.outOfTownDays, person.unmarkedDays, person.amount])).toEqual([
			['EMP-001', 1, 1, 1, 15_000_000],
			['FRL-001', 1, 0, 0, 5_000_000],
		]);
		expect(result.total).toBe(20_000_000);
		expect(result.days.find((entry) => entry.attendanceId === 'v3')?.mealZone).toBeNull();
	});

	test('an unset rate counts as 0 and is reported as null', () => {
		const result = computeMealAllowance(
			[day('v1', 'emp-a', '2026-12-01', 'in_town'), day('v2', 'emp-a', '2026-12-02', 'out_of_town')],
			{ inTown: null, outOfTown: 10_000_000 },
			names,
		);
		expect(result.rates.inTown).toBeNull();
		expect(result.total).toBe(10_000_000);
	});

	test('no visits: empty and zero', () => {
		expect(computeMealAllowance([], rates, names)).toEqual({ rates, total: 0, byPerson: [], days: [] });
	});
});

function visit(overrides: Partial<TSiteAttendanceSelect> = {}): TSiteAttendanceSelect {
	return {
		id: 'v1',
		organizationId: 'org-1',
		projectId: 'proj-1',
		siteId: null,
		employeeId: 'emp-a',
		userId: 'user-a',
		businessDate: '2026-12-01',
		checkInAt: new Date(),
		checkOutAt: null,
		latitude: '-6.2',
		longitude: '106.8',
		accuracyMeters: null,
		checkOutLatitude: null,
		checkOutLongitude: null,
		distanceMeters: '10.00',
		radiusMeters: 100,
		noSitePoint: false,
		status: 'verified',
		selfieKey: 'k',
		selfieContentType: 'image/jpeg',
		note: null,
		mealZone: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	};
}

function service(row: TSiteAttendanceSelect | null, days: TMealDay[] = []) {
	const writes: string[] = [];
	const instance = new MealAllowanceService(
		{
			mealDays: async () => days,
			findById: async () => row,
			setMealZone: async (id, mealZone) => {
				writes.push(`${id}:${mealZone}`);
				return row ? { ...row, mealZone } : null;
			},
		},
		{ travelMealAllowance: async () => rates },
		{ names: async () => names } as never,
	);
	return { instance, writes };
}

describe('MealAllowanceService', () => {
	test('forProject reads the visits, the travel rates and the HR names', async () => {
		const { instance } = service(null, [day('v1', 'emp-b', '2026-12-01', 'out_of_town')]);
		const result = await instance.forProject('org-1', 'proj-1');
		expect(result.byPerson[0]?.employee.name).toBe('Budi Freelance');
		expect(result.total).toBe(10_000_000);
	});

	test('setZone corrects a verified visit of the same project', async () => {
		const { instance, writes } = service(visit());
		const updated = await instance.setZone('proj-1', 'v1', 'out_of_town');
		expect(updated.mealZone).toBe('out_of_town');
		expect(writes).toEqual(['v1:out_of_town']);
	});

	test('setZone refuses a visit of another project, an out-of-range row and a missing one (404)', async () => {
		for (const row of [visit({ projectId: 'proj-2' }), visit({ status: 'out_of_range' }), null]) {
			const { instance, writes } = service(row);
			await expect(instance.setZone('proj-1', 'v1', 'in_town')).rejects.toBeInstanceOf(ProjectNotFoundError);
			expect(writes).toEqual([]);
		}
	});
});

describe('contracts', () => {
	test('check-in requires a meal zone and accepts only the two values', () => {
		const base = { projectId: '0193b3f0-0000-7000-8000-000000000001', latitude: -6.2, longitude: 106.8 };
		expect(siteCheckInFieldsSchema.safeParse(base).success).toBe(false);
		expect(siteCheckInFieldsSchema.safeParse({ ...base, mealZone: 'abroad' }).success).toBe(false);
		expect(siteCheckInFieldsSchema.parse({ ...base, mealZone: 'out_of_town' }).mealZone).toBe('out_of_town');
	});

	test('the correction body takes in_town or out_of_town only', () => {
		expect(siteVisitMealZoneSchema.safeParse({ mealZone: null }).success).toBe(false);
		expect(siteVisitMealZoneSchema.parse({ mealZone: 'in_town' }).mealZone).toBe('in_town');
	});
});
