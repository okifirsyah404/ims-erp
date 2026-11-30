import { describe, expect, test } from 'bun:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { username } from 'better-auth/plugins';
import {
	betterAuthPendingInvitationPlugin,
	signInEmail,
} from '../../src/providers/better-auth/plugins/pending-invitation.auth';

/**
 * PH-MASUK (OA14): a password sign-in for an invitation that was not claimed
 * yet answers `INVITATION_PENDING` with its own message instead of the generic
 * "invalid email or password". Runs the real Better Auth request pipeline with
 * an in-memory database; no network, database or Redis connection is used.
 */

const SLOW = 30_000;
const now = new Date('2026-12-01T03:00:00Z');

function user(id: string, email: string, status: string, deletedAt: Date | null = null) {
	return {
		id,
		name: id,
		email,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
		status,
		deletedAt,
		username: null,
		displayUsername: null,
	};
}

function makeAuth() {
	const auth = betterAuth({
		baseURL: 'http://localhost:3001',
		secret: 'pending-invitation-test-secret-at-least-32-chars',
		database: memoryAdapter({
			user: [
				user('u-pending', 'pending@example.test', 'pending'),
				user('u-active', 'active@example.test', 'active'),
				user('u-off', 'off@example.test', 'deactivated'),
				user('u-gone', 'gone@example.test', 'pending', now),
			],
			session: [],
			account: [],
			verification: [],
		}),
		emailAndPassword: { enabled: true },
		user: {
			additionalFields: {
				status: { type: 'string', required: false, input: false, defaultValue: 'active' },
				deletedAt: { type: 'date', required: false, input: false, defaultValue: null },
			},
		},
		plugins: [username(), betterAuthPendingInvitationPlugin],
		logger: { disabled: true },
	});
	const post = (path: string, body: Record<string, string>, lang = 'en') =>
		auth.handler(
			new Request(`http://localhost:3001/api/auth${path}`, {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					origin: 'http://localhost:3001',
					'accept-language': lang,
				},
				body: JSON.stringify(body),
			}),
		);
	return { post };
}

describe('signInEmail', () => {
	test('reads the email from either sign-in body, normalized', () => {
		expect(signInEmail({ email: ' Pending@Example.TEST ' })).toBe('pending@example.test');
		expect(signInEmail({ username: 'pending@example.test' })).toBe('pending@example.test');
	});

	test('a plain username or no identifier is not an email', () => {
		expect(signInEmail({ username: 'rina_uat' })).toBeNull();
		expect(signInEmail({})).toBeNull();
		expect(signInEmail(null)).toBeNull();
	});
});

describe('pending invitation sign-in (PH-MASUK)', () => {
	test(
		'an unclaimed invitation gets INVITATION_PENDING on /sign-in/email',
		async () => {
			const response = await makeAuth().post('/sign-in/email', {
				email: 'pending@example.test',
				password: 'whatever-123',
			});
			expect(response.status).toBe(403);
			const body = (await response.json()) as { code?: string; message?: string };
			expect(body.code).toBe('INVITATION_PENDING');
			expect(body.message).toContain('invitation');
		},
		SLOW,
	);

	test(
		'the same answer when the email goes through /sign-in/username',
		async () => {
			const response = await makeAuth().post('/sign-in/username', {
				username: 'PENDING@example.test',
				password: 'whatever-123',
			});
			expect(response.status).toBe(403);
			expect(((await response.json()) as { code?: string }).code).toBe('INVITATION_PENDING');
		},
		SLOW,
	);

	test.each([
		['an active account', 'active@example.test'],
		['a deactivated account (refused later, after the password)', 'off@example.test'],
		['a deleted invitation', 'gone@example.test'],
		['an unknown email', 'nobody@example.test'],
	])(
		'%s still gets the generic credential error',
		async (_label, email) => {
			const response = await makeAuth().post('/sign-in/email', { email, password: 'wrong-123456' });
			expect(response.status).toBe(401);
			expect(((await response.json()) as { code?: string }).code).toBe('INVALID_EMAIL_OR_PASSWORD');
		},
		SLOW,
	);
});
