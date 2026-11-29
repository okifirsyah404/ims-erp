/**
 * Freelance pay recap (B-45, KL-4): valid working days per freelance
 * employee = accepted site check-in days (one per day however many sites)
 * that also have a daily work report (B-44); the amount for a daily
 * freelancer, none for a lump-sum one, and the period rules of the query.
 */
import { describe, expect, test } from 'bun:test';
import type { TEmployeeSelect } from '@drizzle/schemas/human-resource.schema';
import { freelancePayQuerySchema } from '../../src/app/human-resource/contracts/hr-records.contract';
import { FreelancePayService } from '../../src/app/human-resource/services/freelance-pay.service';
import { ProjectLookupService } from '../../src/app/project/services/project-lookup.service';

const DAILY = '0190a1b2-0000-7000-8000-0000000000f1';
const LUMP = '0190a1b2-0000-7000-8000-0000000000f2';
const scope = { organizationId: 'org-1', all: false };

const freelancer = (id: string, code: string, extra: Partial<TEmployeeSelect>) =>
	({ id, employeeCode: code, fullName: `Freelance ${code}`, employmentStatus: 'active', employmentType: 'freelance', ...extra }) as TEmployeeSelect;

describe('freelance pay recap (B-45, KL-4)', () => {
	test('daily: 3 check-in days, 2 with a daily report → 2 valid days × rate; lump sum has no amount', async () => {
		const asked: unknown[] = [];
		const service = new FreelancePayService(
			{
				listFreelance: async () => [
					freelancer(DAILY, 'EMP-0101', { freelanceRateType: 'daily', freelanceDailyRate: 200_000_00 }),
					freelancer(LUMP, 'EMP-0102', { freelanceRateType: 'lump_sum', freelanceDailyRate: null }),
				],
			},
			{
				verifiedSiteDays: async (ids, from, to) => {
					asked.push({ ids, from, to });
					return [
						{ employeeId: DAILY, businessDate: '2026-11-03', projectId: 'p1', projectCode: '0001/PRJ' },
						{ employeeId: DAILY, businessDate: '2026-11-03', projectId: 'p2', projectCode: '0002/PRJ' },
						{ employeeId: DAILY, businessDate: '2026-11-04', projectId: 'p1', projectCode: '0001/PRJ' },
						{ employeeId: DAILY, businessDate: '2026-11-05', projectId: 'p1', projectCode: '0001/PRJ' },
						{ employeeId: LUMP, businessDate: '2026-11-04', projectId: 'p1', projectCode: '0001/PRJ' },
					];
				},
			},
			{
				// B-44: daily reports on 3 and 5 November only (the 4th has none).
				listBetween: async () =>
					[
						{ employeeId: DAILY, reportDate: '2026-11-03' },
						{ employeeId: DAILY, reportDate: '2026-11-05' },
						{ employeeId: LUMP, reportDate: '2026-11-04' },
					] as never,
			},
		);
		const recap = await service.summary(scope, '2026-11-01', '2026-11-30');
		expect(asked).toEqual([{ ids: [DAILY, LUMP], from: '2026-11-01', to: '2026-11-30' }]);
		expect(recap.reportsRequired).toBe(true);
		expect(recap.rows[0]).toMatchObject({
			employeeCode: 'EMP-0101',
			rateType: 'daily',
			checkInDays: 3,
			validDays: 2,
			amount: 400_000_00,
			days: [
				{ date: '2026-11-03', projects: ['0001/PRJ', '0002/PRJ'], reported: true },
				{ date: '2026-11-04', projects: ['0001/PRJ'], reported: false },
				{ date: '2026-11-05', projects: ['0001/PRJ'], reported: true },
			],
		});
		expect(recap.rows[1]).toMatchObject({ employeeCode: 'EMP-0102', rateType: 'lump_sum', validDays: 1, amount: null });
		expect(recap.totalAmount).toBe(400_000_00);
	});

	test('no freelance employee: an empty recap', async () => {
		const service = new FreelancePayService({ listFreelance: async () => [] }, { verifiedSiteDays: async () => [] }, { listBetween: async () => [] });
		expect(await service.summary(scope, '2026-11-01', '2026-11-07')).toMatchObject({ rows: [], totalAmount: 0 });
	});

	test('the project lookup passes the accepted check-ins through; without the repository it answers none', async () => {
		const rows = [{ employeeId: DAILY, businessDate: '2026-11-03', projectId: 'p1', projectCode: '0001/PRJ' }];
		const lookup = new ProjectLookupService({} as never, undefined, { verifiedDays: async () => rows });
		expect(await lookup.verifiedSiteDays([DAILY], '2026-11-01', '2026-11-30')).toEqual(rows);
		expect(await new ProjectLookupService({} as never).verifiedSiteDays([DAILY], '2026-11-01', '2026-11-30')).toEqual([]);
	});

	test('the period: from not after to, at most 62 days', () => {
		expect(freelancePayQuerySchema.safeParse({ from: '2026-11-01', to: '2026-11-30' }).success).toBe(true);
		expect(freelancePayQuerySchema.safeParse({ from: '2026-11-30', to: '2026-11-01' }).success).toBe(false);
		expect(freelancePayQuerySchema.safeParse({ from: '2026-09-01', to: '2026-11-30' }).success).toBe(false);
	});
});
