/**
 * Investor portal guard rules (ERP-0254, decision 13; no device step since
 * ERP-0256).
 *
 * `_authed` depends on this verdict, so the ways a session is refused are
 * pinned: a 401/403 from `GET /me/status` is a denial with a revoked session,
 * and a server/network failure fails closed.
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
const { ApiError } = await import('@/lib/portal-api');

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
	test('an active investor enters without any device step', async () => {
		const entry = await canEnterPortal(clientWith(async () => ({ investor })));
		expect(entry.kind).toBe('ok');
		expect(entry.kind === 'ok' && entry.status.investor.code).toBe('INV-0001');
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
