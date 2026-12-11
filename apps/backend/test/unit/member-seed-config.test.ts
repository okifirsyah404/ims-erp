import { describe, expect, test } from 'bun:test';
import { PERSON_SEED_CONFIG } from '../../database/seeders/seed/organization-members.seeder';
import { erpRoleNames } from '@ims-erp/common';
import { GLOBAL_ADMIN_ROLE } from '@providers/better-auth/ac/admin-ac';

describe('PERSON_SEED_CONFIG', () => {
	test('every person role exists in the shared ERP catalog', () => {
		for (const person of PERSON_SEED_CONFIG) {
			for (const role of person.roles) expect(erpRoleNames).toContain(role);
		}
	});

	test('slugs are unique (they are the email and username anchors)', () => {
		const slugs = PERSON_SEED_CONFIG.map((person) => person.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
	});

	// ERP-0264 (rancangan-data-seeder.md section 3): Aqim is owner, HR and the
	// application admin; nobody else gets an application role.
	test('only Aqim carries the application admin role', () => {
		const withAppRole = PERSON_SEED_CONFIG.filter((person) => person.appRole);
		expect(withAppRole.map((person) => person.slug)).toEqual(['aqim']);
		expect(withAppRole[0]?.appRole).toBe(GLOBAL_ADMIN_ROLE);
		expect(withAppRole[0]?.roles).toEqual(['owner', 'hr']);
	});

	// ERP-0332: per-person accounts only; Agus MD is an investor, not a
	// member; Jamil is project and operations manager.
	test('Agus MD is not seeded as a member', () => {
		expect(PERSON_SEED_CONFIG.map((person) => person.slug)).not.toContain('agus_md');
	});

	// K2c revised 2026-12-11: someone besides Aqim maintains items and POs.
	test('Bilal also holds purchasing', () => {
		const bilal = PERSON_SEED_CONFIG.find((person) => person.slug === 'bilal');
		expect(bilal?.roles).toContain('purchasing');
	});

	test('Jamil is project manager and operations manager', () => {
		const jamil = PERSON_SEED_CONFIG.find((person) => person.slug === 'jamil');
		expect(jamil?.roles).toEqual(['project_manager', 'operations_manager']);
	});
});
