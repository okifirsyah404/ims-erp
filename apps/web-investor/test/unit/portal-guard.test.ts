/**
 * Investor portal guard rules (ERP-0254, decisions 13-14).
 *
 * `_authed` and `/verify-device` depend on this verdict, so the ways a session
 * is refused or detoured are pinned: a 401/403 from `GET /me/status` is a
 * denial with a revoked session, a server/network failure fails closed, and an
 * investor on an untrusted device is sent to device verification without
 * losing the session.
 */
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';

const signOutCalls: number[] = [];

mock.module('@/lib/auth-client', () => ({
	signOut: async () => {
		signOutCalls.push(1);
		return { data: null, error: null };
	},
}));

const { canEnterPortal } = await import('@/lib/portal-guard');
const { ApiError, DEVICE_UNVERIFIED_KEY, isDeviceUnverified } = await import('@/lib/portal-api');

function clientWith(probe: () => Promise<unknown>) {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	// The guard only reads the probe's payload, so the whole call is stubbed.
	queryClient.ensureQueryData = (() => probe()) as unknown as typeof queryClient.ensureQueryData;
	return queryClient;
}

const investor = { id: 'inv-1', code: 'INV-0001', name: 'Budi' };

beforeEach(() => {
	signOutCalls.length = 0;
});

describe('canEnterPortal', () => {
	test('an active investor on a trusted device enters', async () => {
		const entry = await canEnterPortal(clientWith(async () => ({ investor, deviceVerified: true })));
		expect(entry.kind).toBe('ok');
		expect(signOutCalls.length).toBe(0);
	});

	test('an untrusted device goes to verification and keeps the session', async () => {
		const entry = await canEnterPortal(clientWith(async () => ({ investor, deviceVerified: false })));
		expect(entry.kind).toBe('verify-device');
		expect(entry.kind === 'verify-device' && entry.status.investor.code).toBe('INV-0001');
		expect(signOutCalls.length).toBe(0);
	});

	test('403 (not an active investor) is a denial and revokes the session', async () => {
		const entry = await canEnterPortal(
			clientWith(async () => {
				throw new ApiError('Forbidden', 403);
			}),
		);
		expect(entry.kind).toBe('denied');
		expect(entry.kind === 'denied' && entry.reason.kind).toBe('not-investor');
		expect(signOutCalls.length).toBe(1);
	});

	test('401 is a denial too', async () => {
		const entry = await canEnterPortal(
			clientWith(async () => {
				throw new ApiError('Unauthorized', 401);
			}),
		);
		expect(entry.kind === 'denied' && entry.reason.kind).toBe('not-investor');
		expect(signOutCalls.length).toBe(1);
	});

	test('a failed probe fails closed', async () => {
		const entry = await canEnterPortal(
			clientWith(async () => {
				throw new ApiError('boom', 500);
			}),
		);
		expect(entry.kind).toBe('denied');
		expect(entry.kind === 'denied' && entry.reason.kind).toBe('probe-failed');
		expect(signOutCalls.length).toBe(1);
	});
});

describe('device trust lost on a data route', () => {
	test('only the guard key on a 403 sends the investor back to the code page', () => {
		expect(isDeviceUnverified(new ApiError('Verify this device', 403, DEVICE_UNVERIFIED_KEY))).toBe(true);
		expect(isDeviceUnverified(new ApiError('Not an investor', 403, 'investor.portal.notInvestor'))).toBe(false);
		expect(isDeviceUnverified(new ApiError('Forbidden', 403))).toBe(false);
		expect(isDeviceUnverified(new Error('boom'))).toBe(false);
	});
});
