import { describe, expect, test } from 'bun:test';
import { loginErrorKey } from '../../src/lib/login-error';

describe('loginErrorKey', () => {
	test('maps every refusal the login gate and admin plugin send', () => {
		expect(loginErrorKey('ACCOUNT_DEACTIVATED')).toBe('login.accountDeactivated');
		expect(loginErrorKey('INVITATION_PENDING')).toBe('login.invitationPending');
		expect(loginErrorKey('WEB_ADMIN_ACCESS_DENIED')).toBe('login.noAccess');
		expect(loginErrorKey('BANNED_USER')).toBe('login.banned');
	});

	test('unknown codes, the old Google codes and no code show nothing', () => {
		expect(loginErrorKey('ACCOUNT_NOT_ACTIVE')).toBeNull();
		expect(loginErrorKey('signup_disabled')).toBeNull();
		expect(loginErrorKey('state_mismatch')).toBeNull();
		expect(loginErrorKey(undefined)).toBeNull();
		expect(loginErrorKey('')).toBeNull();
	});
});
