// The startup seed creates the first admin from INITIAL_ADMIN_* and must
// refuse the well-known defaults (database/startup/admin-credentials.ts).
import { describe, expect, test } from 'bun:test';

import {
	defaultAdminCredentials,
	InitialAdminCredentialsError,
} from '../../database/startup/admin-credentials';

describe('defaultAdminCredentials', () => {
	test('accepts explicit credentials', () => {
		expect(defaultAdminCredentials({ email: 'owner@entragate.com', password: 'a-long-unique-secret' })).toEqual([]);
	});

	test('flags the loader defaults', () => {
		expect(defaultAdminCredentials({ email: 'admin@example.com', password: 'admin123456' })).toEqual([
			'INITIAL_ADMIN_EMAIL',
			'INITIAL_ADMIN_PASSWORD',
		]);
	});

	test('flags the .env.example placeholder password and a case-variant email', () => {
		expect(defaultAdminCredentials({ email: 'Admin@Example.com', password: 'change-me-in-shared-envs' })).toEqual([
			'INITIAL_ADMIN_EMAIL',
			'INITIAL_ADMIN_PASSWORD',
		]);
	});

	test('flags empty values', () => {
		expect(defaultAdminCredentials({ email: '', password: '' })).toEqual(['INITIAL_ADMIN_EMAIL', 'INITIAL_ADMIN_PASSWORD']);
	});

	test('the error names what to set', () => {
		expect(new InitialAdminCredentialsError(['INITIAL_ADMIN_PASSWORD']).message).toContain('INITIAL_ADMIN_PASSWORD is unset');
	});
});
