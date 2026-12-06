/**
 * Business event log (M04): publish records the event, a repeated dedupe key
 * is recorded once, and a storage failure never fails the caller. Delivery to
 * n8n was removed by ADR-0034 (BE-5-1).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TOutboxSelect } from '@drizzle/schemas/automation.schema';
import { OutboxService } from '../../src/app/automation/services/outbox.service';

let rows: TOutboxSelect[];
let storageDown: boolean;

function service() {
	return new OutboxService({
		create: async (data) => {
			if (storageDown) throw new Error('database down');
			if (data.dedupeKey && rows.some((row) => row.dedupeKey === data.dedupeKey)) return null;
			const row = { ...data, id: crypto.randomUUID(), attempts: 0, createdAt: new Date('2026-11-07T01:00:00Z') } as TOutboxSelect;
			rows.push(row);
			return row;
		},
		findById: async (id) => rows.find((row) => row.id === id) ?? null,
		paginate: async () => ({ meta: { page: 1, limit: 20, total: rows.length, totalPages: 1 }, data: rows }),
		countByStatus: async () => ({ pending: rows.length }),
	});
}

beforeEach(() => {
	rows = [];
	storageDown = false;
});

describe('outbox', () => {
	test('publish records the event', async () => {
		const message = await service().publish('lead.created', { type: 'lead', id: 'L1' }, { name: 'Budi' });
		expect(message).toMatchObject({ topic: 'lead.created', status: 'pending', aggregateId: 'L1', payload: { name: 'Budi' } });
		expect(rows).toHaveLength(1);
	});

	test('a repeated dedupe key is recorded once', async () => {
		const first = await service().publish('license.due', { type: 'license_contract', id: 'C1' }, {}, { dedupeKey: 'license.due:C1:2026-12-20:30' });
		const again = await service().publish('license.due', { type: 'license_contract', id: 'C1' }, {}, { dedupeKey: 'license.due:C1:2026-12-20:30' });
		expect(first?.dedupeKey).toBe('license.due:C1:2026-12-20:30');
		expect(again).toBeNull();
		expect(rows).toHaveLength(1);
	});

	test('a storage failure never fails the caller', async () => {
		storageDown = true;
		expect(await service().publish('lead.created', { type: 'lead', id: 'L1' }, {})).toBeNull();
	});

	test('summary counts events per status', async () => {
		await service().publish('lead.created', { type: 'lead', id: 'L1' }, {});
		expect(await service().summary()).toEqual({ counts: { pending: 1 } });
	});
});
