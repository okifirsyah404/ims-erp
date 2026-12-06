import { describe, expect, test } from 'bun:test';
import { AuditQueryService } from '../../src/app/audit/services/audit-query.service';
import type { IAuditRepository } from '../../src/app/audit/contracts/audit.repository.interface';
import { ReceivableAgingService } from '../../src/app/finance/services/receivable-aging.service';

/**
 * U-3: lists show names instead of ids. The receivables aging resolves the
 * customer through the customer module contract and the audit log resolves
 * the actor through the user module contract; a record that is gone gives a
 * `null` name. Repositories and contracts are fakes.
 */

describe('receivables aging carries the customer name (U-3)', () => {
	const item = (customerId: string | null, dueDate: string, outstandingAmount: number) =>
		({ id: `oi-${customerId}-${dueDate}`, customerId, dueDate, outstandingAmount }) as never;

	function serviceWith(items: never[]) {
		const asked: string[][] = [];
		const service = new ReceivableAgingService(
			{ listArOpenItemsForAging: async () => items },
			{
				labelsByIds: async (ids: string[]) => {
					asked.push(ids);
					return new Map([['c-live', { code: 'CUS-001', name: 'PT Satu' }]]);
				},
			},
		);
		return { service, asked };
	}

	test('rows are summed per customer and labelled; a deleted customer gives null', async () => {
		const { service, asked } = serviceWith([
			item('c-live', '2026-11-20', 100_00),
			item('c-live', '2026-12-10', 50_00),
			item('c-gone', '2026-10-15', 70_00),
			item(null, '2026-12-10', 5_00),
		]);
		const aging = await service.aging('org-1', { asOfDate: '2026-12-01' });
		expect(asked).toEqual([['c-live', 'c-gone']]);
		const live = aging.rows.find((row) => row.customerId === 'c-live')!;
		expect(live).toMatchObject({ customerCode: 'CUS-001', customerName: 'PT Satu', total: 150_00 });
		expect(live.buckets).toMatchObject({ current: 50_00, d1_30: 100_00 });
		expect(aging.rows.find((row) => row.customerId === 'c-gone')).toMatchObject({ customerCode: null, customerName: null, total: 70_00 });
		expect(aging.rows.find((row) => row.customerId === null)).toMatchObject({ customerName: null, total: 5_00 });
		expect(aging.grandTotal).toBe(225_00);
		expect(aging.asOfDate).toBe('2026-12-01');
	});
});

describe('audit log carries the actor name (U-3)', () => {
	const row = (n: number, actorUserId: string | null) => ({
		id: `a-${n}`,
		actorUserId,
		actorEmail: null,
		action: 'member.roleChanged',
		targetType: 'member',
		targetId: `m-${n}`,
		organizationId: 'org-1',
		meta: null,
		ipAddress: null,
		userAgent: null,
		createdAt: new Date('2026-12-01T03:00:00Z'),
	});
	const repo = {
		paginate: async () => ({
			data: [row(1, 'u-live'), row(2, 'u-gone'), row(3, null)],
			meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
		}),
	} as unknown as IAuditRepository;

	test('a known actor is named; a missing user and a system entry give null', async () => {
		const service = new AuditQueryService(repo, undefined, undefined, {
			summaries: async (ids: string[]) =>
				new Map(ids.filter((id) => id === 'u-live').map((id) => [id, { id, name: 'Bella' }] as never)),
		});
		const page = await service.list({ page: 1, limit: 20 } as never);
		expect(page.data.map((entry) => entry.actorName)).toEqual(['Bella', null, null]);
	});
});
