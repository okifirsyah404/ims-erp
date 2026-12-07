/**
 * Business events (ADR-0034, BE-5-2): publish records the event, a repeated
 * dedupe key is recorded once, a storage failure never fails the caller, and
 * every topic maps to a read permission the catalog knows.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TEventSelect } from '@drizzle/schemas/automation.schema';
import { assertTopicPermissions, EVENT_TOPICS, TOPIC_PERMISSIONS } from '../../src/app/automation/contracts/event.contract';
import { EventService } from '../../src/app/automation/services/event.service';

let rows: TEventSelect[];
let storageDown: boolean;

function service() {
	return new EventService({
		create: async (data) => {
			if (storageDown) throw new Error('database down');
			if (data.dedupeKey && rows.some((row) => row.dedupeKey === data.dedupeKey)) return null;
			const row = { ...data, id: crypto.randomUUID(), createdAt: new Date('2026-12-07T01:00:00Z') } as TEventSelect;
			rows.push(row);
			return row;
		},
		findById: async (id) => rows.find((row) => row.id === id) ?? null,
		feed: async () => rows,
	});
}

beforeEach(() => {
	rows = [];
	storageDown = false;
});

describe('event service', () => {
	test('publish records the event', async () => {
		const event = await service().publish('lead.created', { type: 'lead', id: 'L1' }, { name: 'Budi' });
		expect(event).toMatchObject({ topic: 'lead.created', aggregateId: 'L1', payload: { name: 'Budi' } });
		expect(rows).toHaveLength(1);
	});

	test('a repeated dedupe key is recorded once', async () => {
		const first = await service().publish('license.due', { type: 'license_contract', id: 'C1' }, {}, { dedupeKey: 'license.due:C1:2026-12-20:30' });
		const again = await service().publish('license.due', { type: 'license_contract', id: 'C1' }, {}, { dedupeKey: 'license.due:C1:2026-12-20:30' });
		expect(first?.dedupeKey).toBe('license.due:C1:2026-12-20:30');
		expect(again).toBeNull();
	});

	test('a storage failure never fails the caller', async () => {
		storageDown = true;
		expect(await service().publish('lead.created', { type: 'lead', id: 'L1' }, {})).toBeNull();
	});
});

describe('topic permissions', () => {
	test('every topic maps to a known read permission', () => {
		expect(() => assertTopicPermissions()).not.toThrow();
		for (const topic of EVENT_TOPICS) expect(TOPIC_PERMISSIONS[topic]).toMatch(/:read$/);
	});
});
