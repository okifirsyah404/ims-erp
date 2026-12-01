import { describe, expect, test } from 'bun:test';
import { USERNAME_ERROR_CODES } from 'better-auth/plugins/username';

import { AUTH_TRANSLATIONS } from '../../src/providers/better-auth/plugins/i18n.auth';

describe('Better Auth username errors in Indonesian (M12-11)', () => {
	test('every username plugin error code has an Indonesian message', () => {
		for (const code of Object.keys(USERNAME_ERROR_CODES)) {
			expect(AUTH_TRANSLATIONS.id[code as keyof typeof AUTH_TRANSLATIONS.id]).toBeTruthy();
		}
	});

	test('a wrong username or password reads Indonesian under id and stays English under en', () => {
		expect(AUTH_TRANSLATIONS.id.INVALID_USERNAME_OR_PASSWORD).toBe('Nama pengguna atau kata sandi salah');
		expect(AUTH_TRANSLATIONS.en.INVALID_USERNAME_OR_PASSWORD).toBe('Invalid username or password');
	});

	test('the English messages keep the plugin wording', () => {
		for (const [code, error] of Object.entries(USERNAME_ERROR_CODES)) {
			expect(AUTH_TRANSLATIONS.en[code as keyof typeof AUTH_TRANSLATIONS.en]).toBe(error.message);
		}
	});
});
