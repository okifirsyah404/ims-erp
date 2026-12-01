import { describe, expect, test } from 'bun:test';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { organization } from 'better-auth/plugins';
import {
	betterAuthRateLimitOptions,
	SIGN_IN_MAX_ATTEMPTS,
	SIGN_IN_WINDOW_SECONDS,
} from '../../src/providers/better-auth/options/rate-limit.auth';

/**
 * P7-7 (NM-6, L-11): Better Auth limits sign-in attempts per client IP and
 * keeps the counters in the secondary storage (Redis in the app).
 *
 * The behaviour test runs the real Better Auth request pipeline with the
 * project's rate-limit options, an in-memory database and an in-memory
 * secondary storage that mimics the Redis adapter (`INCR` + TTL on the first
 * hit). No network, database or Redis connection is used.
 */

type TEntry = { value: string; expiresAt: number | null };

function memorySecondaryStorage(now: () => number) {
	const store = new Map<string, TEntry>();
	const live = (key: string) => {
		const entry = store.get(key);
		if (entry && entry.expiresAt !== null && entry.expiresAt <= now()) {
			store.delete(key);
			return undefined;
		}
		return entry;
	};
	return {
		store,
		get: async (key: string) => live(key)?.value ?? null,
		getAndDelete: async (key: string) => {
			const value = live(key)?.value ?? null;
			store.delete(key);
			return value;
		},
		set: async (key: string, value: string, ttl?: number) => {
			store.set(key, { value, expiresAt: ttl ? now() + ttl * 1000 : null });
		},
		delete: async (key: string) => {
			store.delete(key);
		},
		increment: async (key: string, ttl: number) => {
			const entry = live(key);
			const count = Number(entry?.value ?? 0) + 1;
			store.set(key, { value: String(count), expiresAt: entry?.expiresAt ?? now() + ttl * 1000 });
			return count;
		},
	};
}

function makeAuth() {
	let clock = Date.now();
	const storage = memorySecondaryStorage(() => clock);
	const auth = betterAuth({
		baseURL: 'http://localhost:3001',
		secret: 'login-rate-limit-test-secret-at-least-32-chars',
		database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
		emailAndPassword: { enabled: true },
		secondaryStorage: storage,
		rateLimit: betterAuthRateLimitOptions,
		logger: { disabled: true },
	});
	const signIn = (ip: string) =>
		auth.handler(
			new Request('http://localhost:3001/api/auth/sign-in/email', {
				method: 'POST',
				headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, origin: 'http://localhost:3001' },
				body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password' }),
			}),
		);
	return { signIn, storage, advance: (seconds: number) => (clock += seconds * 1000) };
}

describe('login rate limit options', () => {
	test('enabled in every environment and stored in the secondary storage', () => {
		expect(betterAuthRateLimitOptions.enabled).toBe(true);
		expect(betterAuthRateLimitOptions.storage).toBe('secondary-storage');
	});

	test('covers every sign-in path with the agreed window', () => {
		expect(betterAuthRateLimitOptions.customRules['/sign-in/*']).toEqual({
			window: SIGN_IN_WINDOW_SECONDS,
			max: SIGN_IN_MAX_ATTEMPTS,
		});
		expect(SIGN_IN_WINDOW_SECONDS).toBe(300);
		expect(SIGN_IN_MAX_ATTEMPTS).toBe(10);
	});
});

// Every refused sign-in runs the password hash on purpose (timing safety), so
// a few seconds per test is expected.
const SLOW = 30_000;

describe('login rate limit behaviour', () => {
	test('wrong passwords are refused with 401 until the limit, then 429', async () => {
		const { signIn, storage } = makeAuth();
		for (let attempt = 1; attempt <= SIGN_IN_MAX_ATTEMPTS; attempt += 1) {
			const response = await signIn('203.0.113.10');
			expect(response.status).toBe(401);
		}
		const blocked = await signIn('203.0.113.10');
		expect(blocked.status).toBe(429);
		expect(Number(blocked.headers.get('X-Retry-After'))).toBeGreaterThan(0);
		// The counter is kept in the secondary storage, keyed by IP and path.
		expect([...storage.store.keys()].some((key) => key.includes('203.0.113.10') && key.includes('/sign-in/email'))).toBe(
			true,
		);
	}, SLOW);

	test('another client IP keeps its own counter', async () => {
		const { signIn } = makeAuth();
		for (let attempt = 0; attempt <= SIGN_IN_MAX_ATTEMPTS; attempt += 1) await signIn('203.0.113.11');
		expect((await signIn('203.0.113.11')).status).toBe(429);
		expect((await signIn('203.0.113.12')).status).toBe(401);
	}, SLOW);

	test('the client may try again once the window has passed', async () => {
		const { signIn, advance } = makeAuth();
		for (let attempt = 0; attempt <= SIGN_IN_MAX_ATTEMPTS; attempt += 1) await signIn('203.0.113.13');
		expect((await signIn('203.0.113.13')).status).toBe(429);
		advance(SIGN_IN_WINDOW_SECONDS + 1);
		expect((await signIn('203.0.113.13')).status).toBe(401);
	}, SLOW);
});

/**
 * M12-14-F13: the web-admin checks each permission it shows with its own
 * `has-permission` call (about 56 per page load), so that path must not share
 * the global limit, while other paths keep it.
 */
describe('permission checks are not rate limited', () => {
	function makeOrgAuth() {
		const auth = betterAuth({
			baseURL: 'http://localhost:3001',
			secret: 'login-rate-limit-test-secret-at-least-32-chars',
			database: memoryAdapter({
				user: [],
				session: [],
				account: [],
				verification: [],
				organization: [],
				member: [],
				invitation: [],
			}),
			emailAndPassword: { enabled: true },
			plugins: [organization()],
			secondaryStorage: memorySecondaryStorage(() => Date.now()),
			rateLimit: betterAuthRateLimitOptions,
			logger: { disabled: true },
		});
		const call = (path: string, init: RequestInit = {}) =>
			auth.handler(
				new Request(`http://localhost:3001/api/auth${path}`, {
					...init,
					headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.20', origin: 'http://localhost:3001' },
				}),
			);
		return { call };
	}

	test('three page loads of permission checks in a burst are never refused with 429', async () => {
		const { call } = makeOrgAuth();
		const statuses = new Set<number>();
		for (let request = 0; request < 3 * 56; request += 1) {
			const response = await call('/organization/has-permission', {
				method: 'POST',
				body: JSON.stringify({ permissions: { member: ['read'] } }),
			});
			statuses.add(response.status);
		}
		expect(statuses.has(429)).toBe(false);
	});

	test('other paths keep the global limit', async () => {
		const { call } = makeOrgAuth();
		const statuses = new Set<number>();
		for (let request = 0; request < 150; request += 1) {
			statuses.add((await call('/get-session')).status);
		}
		expect(statuses.has(429)).toBe(true);
	});

	test('the option says so', () => {
		expect(betterAuthRateLimitOptions.customRules['/organization/has-permission']).toBe(false);
	});
});
