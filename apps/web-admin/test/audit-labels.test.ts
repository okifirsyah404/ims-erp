import { describe, expect, test } from 'bun:test';

import {
	AUDIT_ACTION_CODES,
	AUDIT_TARGET_TYPES,
	hasActionLabel,
	jakartaDayEndUtc,
	jakartaDayStartUtc,
	readableMeta,
	roleLabels,
} from '../src/lib/audit-labels';

describe('Audit Log labels and filters (M12-12)', () => {
	test('a chosen day is the Asia/Jakarta day, sent as UTC', () => {
		expect(jakartaDayStartUtc('2026-12-01')).toBe('2026-11-30T17:00:00.000Z');
		expect(jakartaDayEndUtc('2026-12-01')).toBe('2026-12-01T16:59:59.999Z');
	});

	test('the action filter offers every labelled action, including other modules', () => {
		expect(AUDIT_ACTION_CODES).toContain('invitation.sent');
		expect(AUDIT_ACTION_CODES).toContain('asset.moved');
		expect(AUDIT_ACTION_CODES).toContain('journal.reversed');
		expect(hasActionLabel('stock_adjustment.posted')).toBe(true);
		expect(hasActionLabel('nope.nothing')).toBe(false);
		expect(AUDIT_TARGET_TYPES).toContain('asset');
	});

	test('metadata reads as key/value pairs; ids are shortened, badges and role lines left out', () => {
		const entries = readableMeta({
			reason: 'Salah input',
			itemId: '01930000-0000-7000-8000-0000000000aa',
			filters: { asOfDate: '2026-11-30', format: 'pdf', organizationId: '5oN2pUOL7xjn2ngn2Vn6VCJlqpbILEtS' },
			roles: ['finance', 'sales'],
			self_approved: true,
			oldRoles: ['sales'],
			newRoles: ['finance'],
		});
		expect(entries).toEqual([
			{ key: 'reason', value: 'Salah input' },
			{ key: 'itemId', value: '01930000…' },
			{ key: 'filters', value: 'asOfDate: 2026-11-30; format: pdf; organizationId: 5oN2pUOL…' },
			{ key: 'roles', value: 'finance, sales' },
		]);
		expect(readableMeta(null)).toEqual([]);
	});

	test('role lists read like the Users page: labels, without the base member role (M12-14-F14)', () => {
		expect(roleLabels(['member', 'warehouse', 'sales'], 'id')).toBe('Gudang, Penjualan');
		expect(roleLabels(['member'], 'id')).toBe('—');
		expect(roleLabels('sales', 'id')).toBeNull();
	});
});
