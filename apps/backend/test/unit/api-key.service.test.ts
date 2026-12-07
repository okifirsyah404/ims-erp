/**
 * BE-5-3 (ADR-0034): personal API keys at `/integrations/api-keys`.
 *
 * The scope must be a subset of the caller's current permissions (default:
 * their read permissions), expiry is Never or future, at most 10 active
 * personal keys, staff see their own keys and `integration:manage` holders
 * see and revoke every key; licence keys go through the licensing route.
 * Repository and Better Auth gateway are in-memory doubles.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { IApiKeyGateway, IApiKeyRepository, TApiKeyRow } from '../../src/app/user/contracts/api-key.contract';
import {
	ApiKeyExpiryError,
	ApiKeyLicensingRouteError,
	ApiKeyLimitError,
	ApiKeyNotFoundError,
	ApiKeyRevokedError,
	ApiKeyScopeError,
} from '../../src/app/user/errors/api-key.errors';
import { ApiKeyService, defaultScope, grantedPermissions } from '../../src/app/user/services/api-key.service';

const NOW = new Date('2026-12-07T03:00:00Z');
let rows: TApiKeyRow[];
let created: Parameters<IApiKeyGateway['createPersonal']>[0][];
let disabled: { apiKeyId: string; configId: string; actorUserId: string }[];

function row(partial: Partial<TApiKeyRow> & Pick<TApiKeyRow, 'id' | 'configId' | 'referenceId'>): TApiKeyRow {
	return {
		name: partial.id,
		start: 'epk_ab',
		enabled: true,
		lastRequest: null,
		expiresAt: null,
		createdAt: NOW,
		permissions: null,
		metadata: null,
		ownerName: null,
		...partial,
	};
}

const repository: IApiKeyRepository = {
	paginate: async (query) => {
		const data = rows.filter((r) => (!query.type || r.configId === query.type) && (!query.referenceId || r.referenceId === query.referenceId));
		return { meta: { page: 1, limit: 20, total: data.length, totalPages: 1 }, data };
	},
	findById: async (id) => rows.find((r) => r.id === id) ?? null,
	countActivePersonal: async (userId) => rows.filter((r) => r.configId === 'personal' && r.referenceId === userId && r.enabled).length,
};
const gateway: IApiKeyGateway = {
	createPersonal: async (input) => {
		created.push(input);
		const id = `k${rows.length + 1}`;
		rows.push(
			row({
				id,
				configId: 'personal',
				referenceId: input.userId,
				permissions: JSON.stringify(input.scope),
				metadata: JSON.stringify(input.metadata),
				expiresAt: input.expiresInSeconds === null ? null : new Date(NOW.getTime() + input.expiresInSeconds * 1000),
			}),
		);
		return { id, key: `epk_secret_${id}` };
	},
	disable: async (input) => {
		disabled.push(input);
		const target = rows.find((r) => r.id === input.apiKeyId);
		if (target) target.enabled = false;
	},
};
const service = new ApiKeyService(repository, gateway);
const SALES = { userId: 'u-sales', roles: 'member,sales', canManage: false };
const OWNER = { userId: 'u-owner', roles: 'member,owner', canManage: true };
const base = { name: 'Report script', context: 'integration' as const, contextLabel: null };

beforeEach(() => {
	rows = [];
	created = [];
	disabled = [];
});

describe('scope', () => {
	test('the default scope is every read action the roles grant', () => {
		const scope = defaultScope(grantedPermissions('member,sales'));
		expect(scope.quotation).toEqual(['read']);
		expect(Object.values(scope).flat().every((action) => action === 'read' || action.startsWith('read_'))).toBe(true);
	});

	test('a key without a scope gets the default; the plaintext is returned once', async () => {
		const result = await service.createPersonal(SALES, { ...base, expiresAt: null }, NOW);
		expect(result.secret).toBe('epk_secret_k1');
		expect(created[0]!.scope).toEqual(defaultScope(grantedPermissions('member,sales')));
		expect(created[0]!.expiresInSeconds).toBeNull();
		expect(result.apiKey).toMatchObject({ type: 'personal', ownerUserId: 'u-sales', context: 'integration', expiresAt: null, enabled: true });
	});

	test('a scope action the caller does not hold is refused', async () => {
		await expect(service.createPersonal(SALES, { ...base, scope: { payroll_run: ['approve'] }, expiresAt: null }, NOW)).rejects.toBeInstanceOf(ApiKeyScopeError);
		await expect(service.createPersonal(SALES, { ...base, scope: {}, expiresAt: null }, NOW)).rejects.toBeInstanceOf(ApiKeyScopeError);
	});
});

describe('expiry and limit', () => {
	test('a past expiry is refused; a future date becomes seconds from now', async () => {
		await expect(service.createPersonal(SALES, { ...base, expiresAt: NOW.getTime() - 1 }, NOW)).rejects.toBeInstanceOf(ApiKeyExpiryError);
		await service.createPersonal(SALES, { ...base, expiresAt: NOW.getTime() + 86_400_000 }, NOW);
		expect(created[0]!.expiresInSeconds).toBe(86_400);
	});

	test('at most 10 active personal keys', async () => {
		for (let i = 0; i < 10; i += 1) rows.push(row({ id: `p${i}`, configId: 'personal', referenceId: 'u-sales' }));
		await expect(service.createPersonal(SALES, { ...base, expiresAt: null }, NOW)).rejects.toBeInstanceOf(ApiKeyLimitError);
	});
});

describe('list and revoke', () => {
	beforeEach(() => {
		rows.push(
			row({ id: 'mine', configId: 'personal', referenceId: 'u-sales' }),
			row({ id: 'theirs', configId: 'personal', referenceId: 'u-other' }),
			row({ id: 'site', configId: 'website', referenceId: 'org-1' }),
			row({ id: 'lic', configId: 'licensing', referenceId: 'org-1', metadata: JSON.stringify({ applicationId: 'app-1' }) }),
		);
	});

	test('staff see only their own personal keys; managers see every key', async () => {
		expect((await service.list(SALES, { page: 1, limit: 20 })).data.map((k) => k.id)).toEqual(['mine']);
		expect((await service.list(SALES, { page: 1, limit: 20, type: 'website' })).data).toEqual([]);
		const all = await service.list(OWNER, { page: 1, limit: 20 });
		expect(all.data.map((k) => k.id)).toEqual(['mine', 'theirs', 'site', 'lic']);
		expect(all.data.find((k) => k.id === 'lic')).toMatchObject({ type: 'licensing', applicationId: 'app-1', scope: null, ownerUserId: null });
	});

	test('staff revoke their own key only; someone else\'s is 404', async () => {
		await service.revoke(SALES, 'mine');
		expect(disabled).toEqual([{ apiKeyId: 'mine', configId: 'personal', actorUserId: 'u-sales' }]);
		await expect(service.revoke(SALES, 'theirs')).rejects.toBeInstanceOf(ApiKeyNotFoundError);
		await expect(service.revoke(SALES, 'mine')).rejects.toBeInstanceOf(ApiKeyRevokedError);
	});

	test('a manager revokes any personal or website key; licence keys use the licensing route', async () => {
		await service.revoke(OWNER, 'theirs');
		await service.revoke(OWNER, 'site');
		expect(disabled).toEqual([
			{ apiKeyId: 'theirs', configId: 'personal', actorUserId: 'u-other' },
			{ apiKeyId: 'site', configId: 'website', actorUserId: 'u-owner' },
		]);
		await expect(service.revoke(OWNER, 'lic')).rejects.toBeInstanceOf(ApiKeyLicensingRouteError);
	});
});
