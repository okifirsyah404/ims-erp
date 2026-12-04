import { describe, expect, test } from 'bun:test';
import {
	MEMBER_SEED_CONFIG,
	PERSON_SEED_CONFIG,
	type TMemberSeedEntry,
} from '../../database/seeders/seed/organization-members.seeder';
import { erpRoleNames } from '@ims-erp/common';
import { GLOBAL_ADMIN_ROLE } from '@providers/better-auth/ac/admin-ac';

describe('MEMBER_SEED_CONFIG', () => {
	test('every configured role exists in the shared ERP catalog', () => {
		for (const entry of MEMBER_SEED_CONFIG) {
			expect(erpRoleNames).toContain(entry.role);
		}
	});

	test('counts are non-negative integers', () => {
		for (const entry of MEMBER_SEED_CONFIG) {
			expect(Number.isInteger(entry.userCount)).toBe(true);
			expect(entry.userCount).toBeGreaterThanOrEqual(0);
		}
	});

	test('roles are unique', () => {
		const roles = MEMBER_SEED_CONFIG.map(
			(entry: TMemberSeedEntry) => entry.role,
		);
		expect(new Set(roles).size).toBe(roles.length);
	});

	test('seeds at least one account overall (pagination demo volume)', () => {
		const total = MEMBER_SEED_CONFIG.reduce(
			(sum, entry) => sum + entry.userCount,
			0,
		);
		expect(total).toBeGreaterThan(20);
	});
});

describe('PERSON_SEED_CONFIG', () => {
	test('every person role exists in the shared ERP catalog', () => {
		for (const person of PERSON_SEED_CONFIG) {
			for (const role of person.roles) expect(erpRoleNames).toContain(role);
		}
	});

	// ERP-0264 (rancangan-data-seeder.md section 3): Aqim is owner, HR and the
	// application admin; nobody else gets an application role.
	test('only Aqim carries the application admin role', () => {
		const withAppRole = PERSON_SEED_CONFIG.filter((person) => person.appRole);
		expect(withAppRole.map((person) => person.slug)).toEqual(['aqim']);
		expect(withAppRole[0]?.appRole).toBe(GLOBAL_ADMIN_ROLE);
		expect(withAppRole[0]?.roles).toEqual(['owner', 'hr']);
	});
});
