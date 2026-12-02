/**
 * ERP-0254 part B3: the investor portal.
 *
 * Covers the `investor-portal` guard (401 / 403 / device check / permission),
 * device verification (code, attempts, expiry, resend limit, trusted device,
 * revocation), revocation on a password change, portal requests over the B1
 * harness (withdrawal limit, proof, cancelling another investor's request),
 * dashboard visibility (unpublished periods never shown) and the audited
 * exports. No database, Redis, queue or Better Auth request is touched.
 */
import 'reflect-metadata';
import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { rupiah } from '@ims-erp/common/money';
import type {
	TAgreementSelect,
	TInvestorReportSelect,
	TProfitSharingLineSelect,
	TProfitSharingPeriodSelect,
	TProjectFundSettlementSelect,
	TTrustedDeviceSelect,
} from '@drizzle/schemas/investor.schema';
import {
	INVESTOR_DEVICE_COOKIE,
	hashDeviceToken,
	signDeviceToken,
	verifyDeviceCookie,
} from '../../src/authorization/investor-device-cookie';
import {
	appRolesAllow,
	type InvestorPortalContext,
	investorPortalGuard,
	resolveInvestorPortal,
} from '../../src/authorization/investor-portal-guard';
import { isInvestorPortalSignIn, requestOrigin } from '../../src/providers/better-auth/ac/login-gate';
import { notifyPasswordChanged, PASSWORD_CHANGE_LISTENER_TOKEN } from '../../src/providers/better-auth/password-change';
import { changedPasswordUserId } from '../../src/providers/better-auth/plugins/password-changed.auth';
import { investorCreateSchema } from '../../src/app/investor/contracts/investor.contract';
import { portalFundRequestSchema } from '../../src/app/investor/contracts/portal.contract';
import type { IInvestorPortalRepository, ITrustedDeviceRepository } from '../../src/app/investor/contracts/portal.repository.interface';
import { InvestorWithdrawalLimitError } from '../../src/app/investor/errors/investor.errors';
import { InvestorDeviceService } from '../../src/app/investor/services/investor-device.service';
import { InvestorPortalExportService } from '../../src/app/investor/services/investor-portal-export.service';
import { InvestorPortalService } from '../../src/app/investor/services/investor-portal.service';
import { cumulativeReturns, loanEntries, portalCards, yearlyPoints } from '../../src/app/investor/utils/portal-figures';
import { BANK, makeInvestorHarness, owner } from './investor.harness';

const SECRET = 'test-secret-of-the-device-cookie';

/* -------------------------------------------------------------- doubles */

function memoryCache() {
	const store = new Map<string, unknown>();
	return {
		store,
		get: async <T>(key: string) => store.get(key) as T | undefined,
		set: async <T>(key: string, value: T) => {
			store.set(key, structuredClone(value));
		},
		del: async (...keys: string[]) => {
			for (const key of keys) store.delete(key);
		},
	};
}

function memoryDevices() {
	const rows: TTrustedDeviceSelect[] = [];
	let seq = 0;
	const live = (row: TTrustedDeviceSelect, investorId: string, now: Date) =>
		row.investorId === investorId && !row.revokedAt && !row.deletedAt && row.expiresAt > now;
	const repo: ITrustedDeviceRepository = {
		insert: async (row) => {
			const created = {
				id: `0190a1b2-0000-7000-9000-${String(++seq).padStart(12, '0')}`,
				label: null,
				lastUsedAt: null,
				revokedAt: null,
				revokeReason: null,
				createdAt: new Date(),
				updatedAt: new Date(),
				deletedAt: null,
				...row,
			} as TTrustedDeviceSelect;
			rows.push(created);
			return created;
		},
		findLiveByHash: async (investorId, tokenHash, now) => rows.find((row) => live(row, investorId, now) && row.tokenHash === tokenHash) ?? null,
		touch: async (id, at) => {
			const row = rows.find((r) => r.id === id);
			if (row) row.lastUsedAt = at;
		},
		listLive: async (investorId, now) => rows.filter((row) => live(row, investorId, now)),
		revoke: async (investorId, id, reason) => {
			const row = rows.find((r) => r.id === id && live(r, investorId, new Date()));
			if (!row) return false;
			Object.assign(row, { revokedAt: new Date(), revokeReason: reason });
			return true;
		},
	};
	return { rows, repo };
}

const INVESTOR_A = { id: '0190a1b2-0000-7000-8000-00000000aaaa', code: 'INV-A', name: 'Budi', email: 'budi@example.com', status: 'active' as const };
const INVESTOR_B = { id: '0190a1b2-0000-7000-8000-00000000bbbb', code: 'INV-B', name: 'Sari', email: 'sari@example.com', status: 'active' as const };

function makeDeviceService(rows: Array<typeof INVESTOR_A & { userId: string }> = []) {
	const cache = memoryCache();
	const devices = memoryDevices();
	const mails: Array<{ to: string; code: string }> = [];
	const revoked: Array<{ investorId: string; reason: string }> = [];
	const investors = {
		findByUserId: async (userId: string) => (rows.find((row) => row.userId === userId) as never) ?? null,
		revokeTrustedDevices: async (investorId: string, reason: 'investor' | 'password_changed' | 'deactivated') => {
			revoked.push({ investorId, reason });
			return 1;
		},
	};
	const audits: Array<{ action: string; targetId: string | null; meta?: Record<string, unknown> }> = [];
	const service = new InvestorDeviceService(
		devices.repo,
		investors,
		cache,
		async (input) => {
			mails.push({ to: input.to, code: input.code });
		},
		{
			record: async (input) => {
				audits.push({ action: input.action, targetId: input.targetId ?? null, meta: input.meta as Record<string, unknown> });
			},
		},
	);
	let clock = new Date('2026-12-01T03:00:00Z').getTime();
	service.now = () => new Date(clock);
	return {
		service,
		cache,
		devices,
		mails,
		revoked,
		audits,
		advance: (ms: number) => {
			clock += ms;
		},
	};
}

/* ---------------------------------------------------------------- guard */

describe('investor-portal guard', () => {
	const users = {
		budi: { id: 'user-budi', email: 'budi@example.com', role: 'investor' },
		staff: { id: 'user-staff', email: 'staff@example.com', role: 'user' },
		sari: { id: 'user-sari', email: 'sari@example.com', role: 'investor' },
		ghost: { id: 'user-ghost', email: 'ghost@example.com', role: 'investor' },
	};
	let d: ReturnType<typeof makeDeviceService>;
	let cookieOfBudi: string;

	beforeEach(async () => {
		d = makeDeviceService([
			{ ...INVESTOR_A, userId: users.budi.id },
			{ ...INVESTOR_B, status: 'inactive' as never, userId: users.sari.id },
		]);
		d.service.now = () => new Date();
		const token = 'device-token-of-budi';
		await d.devices.repo.insert({
			investorId: INVESTOR_A.id,
			tokenHash: hashDeviceToken(token),
			label: 'Laptop',
			verifiedAt: new Date(),
			lastUsedAt: null,
			expiresAt: new Date(Date.now() + 86_400_000),
		});
		cookieOfBudi = `${INVESTOR_DEVICE_COOKIE}=${encodeURIComponent(signDeviceToken(token, SECRET))}`;
	});

	const session = (user: { id: string; email: string; role: string } | null) => async () => (user ? { user } : null);
	const app = (user: { id: string; email: string; role: string } | null) =>
		new Elysia()
			.use(investorPortalGuard({ getSession: session(user), resolver: d.service, secret: SECRET }))
			.get('/me/status', ({ investor }) => ({ deviceVerified: investor.deviceId !== null }), { investorPortal: { device: false } })
			.get('/me', ({ investor }) => ({ id: investor.id }), { investorPortal: { device: true } })
			.get('/needs-grant', () => ({ ok: true }), { investorPortal: { permission: { investor_portal: ['read_report'] } } });
	const call = async (user: Parameters<typeof app>[0], path: string, cookie?: string) => {
		const response = await app(user).handle(new Request(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
		return { status: response.status, body: (await response.json()) as Record<string, unknown> };
	};

	test('no session → 401', async () => {
		expect((await call(null, '/me/status')).status).toBe(401);
	});

	test('a login without the app role investor → 403', async () => {
		const { status, body } = await call(users.staff, '/me/status');
		expect(status).toBe(403);
		expect((body.errors as Array<{ key: string }>)[0]?.key).toBe('investor.portal.notInvestor');
	});

	test('an investor login linked to no investor row → 403', async () => {
		expect((await call(users.ghost, '/me/status')).status).toBe(403);
	});

	test('an inactive investor → 403', async () => {
		const { status, body } = await call(users.sari, '/me/status', cookieOfBudi);
		expect(status).toBe(403);
		expect((body.errors as Array<{ key: string }>)[0]?.key).toBe('investor.portal.inactive');
	});

	test('without a trusted device only the device-exempt routes answer', async () => {
		const status = await call(users.budi, '/me/status');
		expect(status).toEqual({ status: 200, body: { deviceVerified: false } });
		const me = await call(users.budi, '/me');
		expect(me.status).toBe(403);
		expect((me.body.errors as Array<{ key: string }>)[0]?.key).toBe('investor.portal.deviceUnverified');
	});

	test('a trusted device opens every route and is marked used', async () => {
		expect(await call(users.budi, '/me/status', cookieOfBudi)).toEqual({ status: 200, body: { deviceVerified: true } });
		expect(await call(users.budi, '/me', cookieOfBudi)).toEqual({ status: 200, body: { id: INVESTOR_A.id } });
		expect(d.devices.rows[0]!.lastUsedAt).not.toBeNull();
		expect((await call(users.budi, '/needs-grant', cookieOfBudi)).status).toBe(200);
	});

	test('a forged or foreign cookie is no trusted device', async () => {
		const forged = `${INVESTOR_DEVICE_COOKIE}=${encodeURIComponent(signDeviceToken('device-token-of-budi', 'another-secret'))}`;
		expect((await call(users.budi, '/me', forged)).status).toBe(403);
		// Budi's valid cookie does not open the portal for another investor.
		const other = makeDeviceService([{ ...INVESTOR_B, userId: users.sari.id }]);
		const context = await resolveInvestorPortal(new Headers({ cookie: cookieOfBudi }), { device: false }, {
			getSession: session(users.sari),
			resolver: other.service,
			secret: SECRET,
		});
		expect(context.deviceId).toBeNull();
	});

	test('app role grants decide the portal permissions', () => {
		expect(appRolesAllow('investor', { investor_portal: ['request_deposit', 'request_withdrawal'] })).toBe(true);
		expect(appRolesAllow('customer', { investor_portal: ['read_report'] })).toBe(false);
		expect(appRolesAllow('user,investor', { investor_portal: ['read_distribution'] })).toBe(true);
	});
});

/* ------------------------------------------------------ device service */

describe('device verification', () => {
	test('a code is emailed, hashed in the cache, and a second one waits a minute', async () => {
		const d = makeDeviceService();
		const { expiresAt } = await d.service.challenge(INVESTOR_A);
		expect(expiresAt.getTime() - d.service.now().getTime()).toBe(300_000);
		expect(d.mails).toHaveLength(1);
		expect(d.mails[0]!.code).toMatch(/^\d{8}$/);
		expect(JSON.stringify([...d.cache.store.values()])).not.toContain(d.mails[0]!.code);
		await expect(d.service.challenge(INVESTOR_A)).rejects.toMatchObject({ status: 429, key: 'investor.device.rateLimited' });
		d.advance(61_000);
		await d.service.challenge(INVESTOR_A);
		expect(d.mails).toHaveLength(2);
	});

	test('the right code trusts the device for 30 days with a signed cookie; only the hash is stored', async () => {
		const d = makeDeviceService();
		await d.service.challenge(INVESTOR_A);
		const { device, cookieValue } = await d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: 'Office laptop' });
		const token = verifyDeviceCookie(cookieValue);
		expect(token).not.toBeNull();
		expect(device.tokenHash).toBe(hashDeviceToken(token!));
		expect(device.tokenHash).not.toContain(token!);
		expect(device.expiresAt.getTime() - device.verifiedAt.getTime()).toBe(30 * 86_400_000);
		expect(device.label).toBe('Office laptop');
		// The code is spent.
		await expect(d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: null })).rejects.toMatchObject({
			key: 'investor.device.codeExpired',
		});
	});

	test('five wrong codes use the challenge up', async () => {
		const d = makeDeviceService();
		await d.service.challenge(INVESTOR_A);
		const wrong = d.mails[0]!.code === '00000000' ? '11111111' : '00000000';
		for (const left of [4, 3, 2, 1, 0]) {
			await expect(d.service.verify(INVESTOR_A.id, { code: wrong, label: null })).rejects.toMatchObject({
				status: 400,
				key: 'investor.device.codeInvalid',
				params: { attemptsLeft: left },
			});
		}
		await expect(d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: null })).rejects.toMatchObject({
			key: 'investor.device.codeExpired',
		});
	});

	test('a code older than five minutes has expired; a code of another investor never matches', async () => {
		const d = makeDeviceService();
		await d.service.challenge(INVESTOR_A);
		await expect(d.service.verify(INVESTOR_B.id, { code: d.mails[0]!.code, label: null })).rejects.toMatchObject({
			key: 'investor.device.codeExpired',
		});
		d.advance(301_000);
		await expect(d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: null })).rejects.toMatchObject({
			key: 'investor.device.codeExpired',
		});
	});

	test('devices list marks the current one; an investor revokes only its own devices', async () => {
		const d = makeDeviceService();
		await d.service.challenge(INVESTOR_A);
		const { device } = await d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: null });
		const list = await d.service.list(INVESTOR_A.id, device.id);
		expect(list).toEqual([expect.objectContaining({ id: device.id, current: true })]);
		await expect(d.service.revoke(INVESTOR_B.id, device.id, null)).rejects.toMatchObject({ status: 404 });
		expect(await d.service.revoke(INVESTOR_A.id, device.id, device.id)).toEqual({ revoked: true, current: true });
		expect(d.devices.rows[0]).toMatchObject({ revokeReason: 'investor' });
		expect(await d.service.list(INVESTOR_A.id, null)).toEqual([]);
	});

	test('verifying and revoking a device are audited when the request names the actor', async () => {
		const d = makeDeviceService();
		const actor = { userId: 'user-a', email: 'budi@example.com' };
		await d.service.challenge(INVESTOR_A);
		const { device } = await d.service.verify(INVESTOR_A.id, { code: d.mails[0]!.code, label: 'Phone' }, actor);
		await d.service.revoke(INVESTOR_A.id, device.id, null, actor);
		expect(d.audits).toEqual([
			{ action: 'investor_device.verified', targetId: INVESTOR_A.id, meta: { deviceId: device.id, label: 'Phone' } },
			{ action: 'investor_device.revoked', targetId: INVESTOR_A.id, meta: { deviceId: device.id, reason: 'investor' } },
		]);
	});
});

/* ------------------------------------------------------- password change */

describe('password change revokes the trusted devices', () => {
	test('the investor listener revokes every device of the user with reason password_changed', async () => {
		const d = makeDeviceService([{ ...INVESTOR_A, userId: 'user-budi' }]);
		const scope = container.createChildContainer();
		scope.register(PASSWORD_CHANGE_LISTENER_TOKEN, { useValue: d.service });
		await notifyPasswordChanged('user-budi', scope);
		await notifyPasswordChanged('user-staff', scope);
		expect(d.revoked).toEqual([{ investorId: INVESTOR_A.id, reason: 'password_changed' }]);
	});

	test('a failing listener never breaks the password flow', async () => {
		const scope = container.createChildContainer();
		scope.register(PASSWORD_CHANGE_LISTENER_TOKEN, { useValue: { passwordChanged: async () => Promise.reject(new Error('down')) } });
		await expect(notifyPasswordChanged('user-budi', scope)).resolves.toBeUndefined();
	});

	test('only a successful change-password or admin set-password names a user', () => {
		expect(changedPasswordUserId('/change-password', {}, { token: null, user: { id: 'user-budi' } })).toBe('user-budi');
		expect(changedPasswordUserId('/admin/set-user-password', { userId: 'user-sari' }, { status: true })).toBe('user-sari');
		expect(changedPasswordUserId('/change-password', {}, new Error('INVALID_PASSWORD'))).toBeNull();
		expect(changedPasswordUserId('/sign-in/email', {}, { user: { id: 'user-budi' } })).toBeNull();
	});
});

/* ------------------------------------------------------------ sign-in */

describe('investor sign-in from web-investor', () => {
	const origins = ['http://localhost:5175', 'https://investor.example.com'];
	test('only from the investor origin, with the app role investor, on an active account', () => {
		const base = { investorOrigins: origins, userRole: 'investor', status: 'active', deletedAt: null };
		expect(isInvestorPortalSignIn({ ...base, origin: 'https://investor.example.com' })).toBe(true);
		expect(isInvestorPortalSignIn({ ...base, origin: 'http://localhost:5173' })).toBe(false);
		expect(isInvestorPortalSignIn({ ...base, origin: null })).toBe(false);
		expect(isInvestorPortalSignIn({ ...base, origin: 'http://localhost:5175', userRole: 'user' })).toBe(false);
		expect(isInvestorPortalSignIn({ ...base, origin: 'http://localhost:5175', status: 'deactivated' })).toBe(false);
	});

	test('the request origin comes from Origin, else Referer', () => {
		expect(requestOrigin(new Headers({ origin: 'http://localhost:5175' }))).toBe('http://localhost:5175');
		expect(requestOrigin(new Headers({ referer: 'https://investor.example.com/login?x=1' }))).toBe('https://investor.example.com');
		expect(requestOrigin(new Headers())).toBeNull();
	});
});

/* ------------------------------------------------------ portal service */

type THarness = ReturnType<typeof makeInvestorHarness>;

function makePortal(h: THarness) {
	const periods: TProfitSharingPeriodSelect[] = [];
	const lines: TProfitSharingLineSelect[] = [];
	const settlements: TProjectFundSettlementSelect[] = [];
	const reports: TInvestorReportSelect[] = [];
	const withKind = (fund: (typeof h.funds extends Map<string, infer F> ? F : never)) => ({
		...fund,
		agreementKind: h.agreements.get(fund.agreementId)!.kind,
	});
	const repo: IInvestorPortalRepository = {
		listFunds: async (investorId) => [...h.funds.values()].filter((f) => f.investorId === investorId).map(withKind),
		paginateFunds: async (request) => {
			const rows = [...h.funds.values()].filter((f) => f.investorId === request.investorId).map(withKind);
			return { meta: { page: request.page, limit: request.limit, total: rows.length, totalPages: 1 }, data: rows } as never;
		},
		listAgreements: async (investorId) => [...h.agreements.values()].filter((a) => a.investorId === investorId),
		listInstallments: async (ids) => [...h.installments.values()].filter((row) => ids.includes(row.agreementId)),
		// Deliberately returns everything: the service must still hide unpublished periods.
		listPublishedPeriods: async () => periods,
		listLines: async (investorId, ids) => lines.filter((line) => line.investorId === investorId && ids.includes(line.periodId)),
		listSettlements: async (investorId) => settlements.filter((row) => row.investorId === investorId),
		listPublishedReports: async (year) => reports.filter((row) => year === undefined || row.periodYear === year),
	};
	const documents = {
		issueForSource: mock(async () => ({ id: '0190a1b2-0000-7000-8000-0000000d0c01' }) as never),
		attachGeneratedFileTo: mock(async () => ({ id: '0190a1b2-0000-7000-8000-0000000d0c01', fileName: 'proof.png' })),
		void: mock(async () => ({}) as never),
	};
	const service = new InvestorPortalService(
		repo,
		{ findById: async (id) => h.investors.get(id) ?? null, positions: async (ids) => (ids ?? []).map(h.positionOf) },
		h.fundService,
		{ getProject: async () => null },
		documents,
	);
	service.today = () => '2026-12-01';
	return { service, periods, lines, settlements, reports, documents };
}

const ctxOf = (investorId: string, userId = 'user-budi'): InvestorPortalContext => ({
	id: investorId,
	code: 'INV',
	name: 'Budi',
	email: 'budi@example.com',
	status: 'active',
	userId,
	userEmail: 'budi@example.com',
	userRole: 'investor',
	deviceId: 'device-1',
});

const registerInvestor = (h: THarness, email: string) =>
	h.investorService.create(
		owner,
		investorCreateSchema.parse({
			name: email,
			email,
			initialCapital: { amount: rupiah(100_000_000), effectiveDate: '2026-11-04', cashBankAccountId: BANK },
		}),
	);

const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'proof.png', { type: 'image/png' });

describe('portal requests', () => {
	let h: THarness;
	beforeEach(() => {
		h = makeInvestorHarness();
	});

	test('a withdrawal above balance − pending withdrawals is refused', async () => {
		const budi = await registerInvestor(h, 'budi@example.com');
		const { service } = makePortal(h);
		const ctx = ctxOf(budi.id);
		await service.requestFund(ctx, portalFundRequestSchema.parse({ direction: 'out', amount: String(rupiah(60_000_000)) }));
		const error = await service
			.requestFund(ctx, portalFundRequestSchema.parse({ direction: 'out', amount: String(rupiah(50_000_000)) }))
			.catch((cause: unknown) => cause);
		expect(error).toBeInstanceOf(InvestorWithdrawalLimitError);
		expect(error).toMatchObject({ status: 422, params: { available: rupiah(40_000_000) } });
		const me = await service.me(budi.id);
		expect(me.withdrawable).toBe(rupiah(40_000_000));
		expect(h.notifications.requestSubmitted).toHaveBeenCalledTimes(1);
	});

	test('a deposit needs the proof file; the proof becomes a document of the investor', async () => {
		const budi = await registerInvestor(h, 'budi@example.com');
		const { service, documents } = makePortal(h);
		const ctx = ctxOf(budi.id);
		await expect(
			service.requestFund(ctx, portalFundRequestSchema.parse({ direction: 'in', amount: '1000000' })),
		).rejects.toMatchObject({ status: 422, key: 'investor.fund.proofRequired' });
		const fund = await service.requestFund(
			ctx,
			portalFundRequestSchema.parse({ direction: 'in', amount: '1000000', transferDate: '2026-11-30', proof: png() }),
		);
		expect(fund).toMatchObject({ direction: 'in', status: 'submitted', source: 'portal_request', transferDate: '2026-11-30' });
		expect(fund.proofDocumentId).toBe('0190a1b2-0000-7000-8000-0000000d0c01');
		expect(documents.issueForSource).toHaveBeenCalledWith(
			expect.objectContaining({ module: 'investor', sourceType: 'investor', sourceId: budi.id, organizationId: null }),
			'user-budi',
		);
		expect(documents.attachGeneratedFileTo).toHaveBeenCalledTimes(1);
	});

	test('a refused deposit voids its uploaded proof', async () => {
		const budi = await registerInvestor(h, 'budi@example.com');
		h.investors.get(budi.id)!.status = 'inactive';
		const { service, documents } = makePortal(h);
		await expect(
			service.requestFund(ctxOf(budi.id), portalFundRequestSchema.parse({ direction: 'in', amount: '1000', proof: png() })),
		).rejects.toMatchObject({ key: 'investor.state.inactive' });
		expect(documents.void).toHaveBeenCalledTimes(1);
	});

	test("another investor's request cannot be cancelled (404); the own one can while submitted", async () => {
		const budi = await registerInvestor(h, 'budi@example.com');
		const sari = await registerInvestor(h, 'sari@example.com');
		const { service } = makePortal(h);
		const request = await service.requestFund(ctxOf(sari.id, 'user-sari'), portalFundRequestSchema.parse({ direction: 'out', amount: '1000' }));
		await expect(service.cancelFund(ctxOf(budi.id), request.id)).rejects.toMatchObject({ status: 404, key: 'investor.fund.notOwnRequest' });
		const cancelled = await service.cancelFund(ctxOf(sari.id, 'user-sari'), request.id);
		expect(cancelled.status).toBe('cancelled');
		await expect(service.cancelFund(ctxOf(sari.id, 'user-sari'), request.id)).rejects.toMatchObject({ status: 409 });
	});

	test('the fund list is scoped to the caller', async () => {
		const budi = await registerInvestor(h, 'budi@example.com');
		await registerInvestor(h, 'sari@example.com');
		const { service } = makePortal(h);
		const page = await service.fundList(budi.id, { page: 1, limit: 20 });
		expect(page.data).toHaveLength(1);
		expect(page.data[0]).toMatchObject({ source: 'initial', agreementKind: 'capital', amount: rupiah(100_000_000) });
		expect(Object.keys(page.data[0]!)).not.toContain('investorId');
	});
});

/* -------------------------------------------------------------- dashboard */

const period = (id: string, overrides: Partial<TProfitSharingPeriodSelect>): TProfitSharingPeriodSelect =>
	({
		id,
		code: `PS-${id}`,
		settingsId: 'settings-1',
		frequency: 'quarterly',
		periodStart: '2026-01-01',
		periodEnd: '2026-03-31',
		investorShareBps: 3000,
		reserveBps: 1000,
		minCashBalance: 0,
		profitBeforeTax: rupiah(110_000_000),
		incomeTax: rupiah(10_000_000),
		profitAfterTax: rupiah(100_000_000),
		lossCarriedIn: 0,
		projectFundShare: 0,
		reserveAmount: rupiah(10_000_000),
		distributableAmount: rupiah(90_000_000),
		investorPoolAmount: rupiah(27_000_000),
		totalAverageCapital: rupiah(100_000_000),
		cashBalance: rupiah(500_000_000),
		deferredCarriedIn: 0,
		cashCapAmount: 0,
		payableAmount: rupiah(27_000_000),
		lossCarriedOut: 0,
		status: 'approved',
		calculatedAt: new Date(),
		approvedBy: 'user-aqim',
		approvedAt: new Date(),
		journalEntryId: null,
		publishedAt: new Date(),
		paidAt: null,
		cancelledAt: null,
		cancelReason: null,
		createdBy: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	}) as TProfitSharingPeriodSelect;

const line = (periodId: string, investorId: string, shareAmount: number): TProfitSharingLineSelect =>
	({
		id: `line-${periodId}`,
		periodId,
		investorId,
		agreementId: 'agr',
		averageCapital: rupiah(100_000_000),
		shareAmount,
		deferredIn: 0,
		deferredOut: 0,
		payableAmount: shareAmount,
		status: 'pending',
		paidOn: null,
		paymentId: null,
		journalEntryId: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
	}) as TProfitSharingLineSelect;

describe('dashboard', () => {
	test('only published, approved or paid periods are visible; returns follow them', async () => {
		const h = makeInvestorHarness();
		const budi = await registerInvestor(h, 'budi@example.com');
		const p = makePortal(h);
		p.periods.push(
			period('q1', { periodStart: '2026-01-01', periodEnd: '2026-03-31' }),
			period('q2', { periodStart: '2026-04-01', periodEnd: '2026-06-30', publishedAt: null }),
			period('q3', { periodStart: '2026-07-01', periodEnd: '2026-09-30', status: 'draft', publishedAt: new Date() }),
		);
		p.lines.push(line('q1', budi.id, rupiah(5_000_000)), line('q2', budi.id, rupiah(7_000_000)), line('q3', budi.id, rupiah(9_000_000)));
		p.reports.push({
			id: 'rep-1',
			code: 'RPT-1',
			title: '2026',
			periodYear: 2026,
			revenue: 1,
			profitAfterTax: 1,
			profitShared: 1,
			summary: null,
			status: 'published',
			publishedBy: 'user-aqim',
			publishedAt: new Date(),
			createdBy: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			deletedAt: null,
		});
		const dashboard = await p.service.dashboard(budi.id, 2026);
		expect(dashboard.profitSharing.map((entry) => entry.periodId)).toEqual(['q1']);
		expect(dashboard.profitSharing[0]!.line).toMatchObject({ shareAmount: rupiah(5_000_000) });
		expect(dashboard.cards.profitShareThisYear).toBe(rupiah(5_000_000));
		expect(dashboard.cards.profitShareTotal).toBe(rupiah(5_000_000));
		expect(dashboard.cards.totalInvested).toBe(rupiah(100_000_000));
		expect(dashboard.cards.returnPct).toBe(5);
		expect(dashboard.cards.changeVsLastYearPct).toBeNull();
		expect(dashboard.cumulative).toEqual([{ periodEnd: '2026-03-31', cumulativeReturn: rupiah(5_000_000) }]);
		expect(dashboard.composition).toEqual({ capital: rupiah(100_000_000), loan: 0, projectFund: 0 });
		expect(dashboard.reports.map((report) => report.id)).toEqual(['rep-1']);
		expect(dashboard.history).toHaveLength(1);
	});

	test('figures: yearly points, change vs last year and overdue installments', () => {
		const loan = { id: 'loan-1', kind: 'loan', status: 'active', code: 'AGR-1', startsOn: '2025-01-01', principalAmount: 1000, returnType: 'fixed_amount', returnAmount: 100, installmentCount: 2 } as TAgreementSelect;
		const input = {
			today: '2026-06-15',
			funds: [
				{ direction: 'in', status: 'received', amount: 10_000, effectiveDate: '2025-02-01', transferDate: null, createdAt: new Date('2025-02-01') },
				{ direction: 'out', status: 'paid', amount: 2_000, effectiveDate: '2026-03-01', transferDate: null, createdAt: new Date('2026-02-20') },
			] as never,
			agreements: [loan],
			installments: [
				{ agreementId: 'loan-1', sequence: 1, dueDate: '2025-06-01', principalAmount: 500, returnAmount: 400, totalAmount: 900, status: 'paid', paidOn: '2025-06-01' },
				{ agreementId: 'loan-1', sequence: 2, dueDate: '2026-06-01', principalAmount: 500, returnAmount: 600, totalAmount: 1100, status: 'scheduled', paidOn: null },
			] as never,
			periods: [period('p26', { periodStart: '2026-01-01', periodEnd: '2026-03-31' })],
			lines: [line('p26', 'inv', 800)],
			settlements: [],
			position: { investorId: 'inv', capitalBalance: 8_000, pendingWithdrawals: 0, loanOutstanding: 500, projectFundActive: 0 },
		};
		const cards = portalCards(input, 2026);
		expect(cards.changeVsLastYearPct).toBe(100);
		expect(cards.returnPct).toBe(12);
		expect(yearlyPoints(input, 2026)).toEqual([
			{ year: 2025, deposits: 10_000, withdrawals: 0, profitShare: 0, loanReturn: 400, projectShare: 0 },
			{ year: 2026, deposits: 0, withdrawals: 2_000, profitShare: 800, loanReturn: 0, projectShare: 0 },
		]);
		expect(cumulativeReturns(input, 2025)).toEqual([{ periodEnd: '2025-06-01', cumulativeReturn: 400 }]);
		const [entry] = loanEntries(input);
		expect(entry!.agreement.outstanding).toBe(500);
		expect(entry!.installments.map((row) => row.overdue)).toEqual([false, true]);
	});
});

/* ---------------------------------------------------------------- exports */

describe('exports', () => {
	const statement = {
		investor: { id: INVESTOR_A.id, code: 'INV-A' },
		me: { id: INVESTOR_A.id, code: 'INV-A', name: 'Budi <Santoso>' },
		dashboard: {
			year: 2026,
			cards: { totalInvested: 100, capitalBalance: 100, loanOutstanding: 0, projectFundActive: 0, profitShareThisYear: 5, profitShareTotal: 5, returnPct: 5, changeVsLastYearPct: null },
			yearly: [],
			cumulative: [],
			composition: { capital: 100, loan: 0, projectFund: 0 },
			profitSharing: [],
			loans: [],
			projects: [],
			reports: [],
			history: [],
		},
	} as never;

	const make = (configured: boolean) => {
		const audits: Array<{ action: string; targetId: string; meta?: Record<string, unknown> }> = [];
		const rendered: string[] = [];
		const service = new InvestorPortalExportService(
			{ statement: async () => statement },
			{ getLetterhead: async () => null, getLetterheadForPrint: async () => null },
			{
				configured,
				render: async (url: string) => {
					rendered.push(url);
					return new Uint8Array([37, 80, 68, 70]);
				},
			},
			{ recordInTx: async (entry) => void audits.push(entry) },
			{ run: (work) => work(undefined as never) },
		);
		return { service, audits, rendered };
	};
	const actor = { userId: 'user-budi', email: 'budi@example.com' };

	test('the Excel workbook is audited as investor_export.performed', async () => {
		const { service, audits } = make(false);
		const file = await service.export(actor, INVESTOR_A.id, 'xlsx', 2026);
		expect(String.fromCharCode(file.bytes[0]!, file.bytes[1]!)).toBe('PK');
		expect(file.fileName).toBe('investor-INV-A-2026.xlsx');
		expect(audits).toEqual([
			expect.objectContaining({ action: 'investor_export.performed', targetId: INVESTOR_A.id, meta: { format: 'xlsx', year: 2026, code: 'INV-A' } }),
		]);
	});

	test('the PDF prints the escaped statement through the renderer and is audited', async () => {
		const { service, audits, rendered } = make(true);
		const file = await service.export(actor, INVESTOR_A.id, 'pdf', 2026);
		expect(file.contentType).toBe('application/pdf');
		const html = decodeURIComponent(rendered[0]!.replace(/^data:text\/html;charset=utf-8,/, ''));
		expect(html).toContain('data-render-ready="true"');
		expect(html).toContain('Budi &lt;Santoso&gt;');
		expect(audits[0]).toMatchObject({ action: 'investor_export.performed', meta: { format: 'pdf' } });
	});

	test('without Chromium the PDF is refused (503) and nothing is audited', async () => {
		const { service, audits } = make(false);
		await expect(service.export(actor, INVESTOR_A.id, 'pdf', 2026)).rejects.toMatchObject({ status: 503 });
		expect(audits).toEqual([]);
	});
});
