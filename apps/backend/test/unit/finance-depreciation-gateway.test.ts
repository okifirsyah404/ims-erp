/**
 * Finance (ADR-0024 P5): depreciation entries (read only since M06-14: the
 * monthly run in `FixedAssetService` is the one writer, see
 * test/finance/fixed-assets.test.ts) and the
 * payment gateway configuration (secrets sealed with AES-256-GCM, never
 * returned; only the last four characters are visible).
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TAssetDepreciationSelect } from '@drizzle/schemas/finance.schema';
import type { TGatewaySelect as TPaymentGatewaySelect } from '@drizzle/schemas/payment.schema';
import { DepreciationService } from '../../src/app/finance/services/depreciation.service';
import { GatewayNotFoundError, GatewaySecretKeyMissingError } from '../../src/app/payment/errors/payment-gateway.errors';
import { GatewayConfigService } from '../../src/app/payment/services/gateway-config.service';
import { openSecret, paymentSecretKey, sealSecret } from '../../src/shared/crypto/secret-cipher';

const ORG = 'org-1';
const ITEM = '0190a1b2-0000-7000-8000-0000000000a1';
const KEY = 'a'.repeat(64);

/* ------------------------------- depreciation ------------------------------ */

describe('DepreciationService (M06-14: read only, one path)', () => {
	test('there is no manual entry: the service only lists', () => {
		expect(Object.getOwnPropertyNames(DepreciationService.prototype).sort()).toEqual(['constructor', 'list']);
	});

	test('the controller mounts no POST on /finance/depreciations', async () => {
		const source = await Bun.file(new URL('../../src/app/finance/controllers/depreciation.controller.ts', import.meta.url)).text();
		expect(source).not.toMatch(/\.post\(/);
		expect(source).toMatch(/\.get\(/);
	});

	test('list passes the tenant, the item filter and the page through', async () => {
		const entries = [{ id: 'dep-1', itemId: ITEM, journalEntryId: 'je-1' }] as unknown as TAssetDepreciationSelect[];
		let seen: unknown;
		const service = new DepreciationService({
			paginate: async (request: unknown) => {
				seen = request;
				return { meta: { page: 1, limit: 20, total: 1, totalPages: 1 }, data: entries } as never;
			},
		});
		const page = await service.list({ organizationId: ORG, itemId: ITEM, page: 1, limit: 20 });
		expect(seen).toEqual({ organizationId: ORG, itemId: ITEM, page: 1, limit: 20 });
		expect(page.data).toBe(entries);
	});
});

/* ----------------------------- gateway secrets ---------------------------- */

let gateways: TPaymentGatewaySelect[];
let config: GatewayConfigService;

const row = (patch: Partial<TPaymentGatewaySelect> = {}): TPaymentGatewaySelect =>
	({
		id: 'gw-1',
		organizationId: ORG,
		provider: 'xendit',
		code: 'XND',
		name: 'Xendit',
		mode: 'sandbox',
		config: null,
		secretCiphertext: null,
		secretIv: null,
		secretTag: null,
		secretLast4: null,
		keyVersion: 1,
		webhookTokenCiphertext: null,
		webhookTokenIv: null,
		webhookTokenTag: null,
		isActive: true,
		isDefault: false,
		rotatedAt: null,
		createdBy: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...patch,
	}) as TPaymentGatewaySelect;

beforeEach(() => {
	process.env.PAYMENT_GATEWAY_SECRET_KEY = KEY;
	gateways = [];
	config = new GatewayConfigService({
		list: async () => gateways,
		findById: async (_org: string, id: string) => gateways.find((g) => g.id === id) ?? null,
		findByCode: async () => null,
		findDefault: async () => gateways.find((g) => g.isDefault) ?? null,
		findActiveByProvider: async (_org: string | null, provider: string) =>
			gateways.find((g) => g.provider === provider && g.isActive) ?? null,
		create: async (data: never) => {
			const created = row({ id: `gw-${gateways.length + 1}`, ...(data as object) } as Partial<TPaymentGatewaySelect>);
			gateways.push(created);
			return created;
		},
		update: async (_org: string, id: string, patch: never) => {
			const found = gateways.find((g) => g.id === id);
			return found ? Object.assign(found, patch) : null;
		},
		setDefault: async (_org: string, id: string) => {
			for (const g of gateways) g.isDefault = g.id === id;
			return gateways.find((g) => g.id === id) ?? null;
		},
	} as never);
});

describe('GatewayConfigService', () => {
	test('the secret is sealed and never returned; only the last four characters are', async () => {
		const view = await config.create(
			ORG,
			{ provider: 'xendit', code: 'XND', name: 'Xendit', mode: 'sandbox', secret: 'xnd_secret_abcd', webhookToken: 'cb-token-1234' },
			'user-1',
		);
		expect(view).toMatchObject({ hasSecret: true, hasWebhookToken: true, secretLast4: 'abcd', isDefault: true });
		expect(view).not.toHaveProperty('secretCiphertext');
		expect(view).not.toHaveProperty('secretIv');
		expect(view).not.toHaveProperty('secretTag');
		expect(view).not.toHaveProperty('webhookTokenCiphertext');
		expect(JSON.stringify(view)).not.toContain('xnd_secret_abcd');
		// The row keeps ciphertext only, and it round-trips with the key.
		const stored = gateways[0]!;
		expect(stored.secretCiphertext).not.toContain('xnd_secret_abcd');
		expect(
			openSecret(
				{ ciphertext: stored.secretCiphertext!, iv: stored.secretIv!, tag: stored.secretTag! },
				paymentSecretKey(KEY),
			),
		).toBe('xnd_secret_abcd');
	});

	test('a new secret rotates and updates the last four; omitting it keeps the old one', async () => {
		const created = await config.create(ORG, { provider: 'xendit', code: 'XND', name: 'Xendit', mode: 'sandbox', secret: 'old-secret-1111' }, 'u');
		const before = gateways[0]!.secretCiphertext;
		await config.update(ORG, created.id, { name: 'Xendit live' });
		expect(gateways[0]!.secretCiphertext).toBe(before);
		const rotated = await config.update(ORG, created.id, { secret: 'new-secret-2222' });
		expect(rotated.secretLast4).toBe('2222');
		expect(gateways[0]!.secretCiphertext).not.toBe(before);
		expect(gateways[0]!.rotatedAt).not.toBeNull();
	});

	test('an unknown gateway and a missing key are refused', async () => {
		await expect(config.update(ORG, 'missing', { name: 'x' })).rejects.toBeInstanceOf(GatewayNotFoundError);
		await expect(config.get(ORG, 'missing')).rejects.toBeInstanceOf(GatewayNotFoundError);
		delete process.env.PAYMENT_GATEWAY_SECRET_KEY;
		await expect(
			config.create(ORG, { provider: 'xendit', code: 'X', name: 'X', mode: 'sandbox', secret: 'secret-1234' }, 'u'),
		).rejects.toBeInstanceOf(GatewaySecretKeyMissingError);
	});

	test('the adapter is built from the row and decrypts its own secret', async () => {
		const sealed = sealSecret('local-secret-0123456789', paymentSecretKey(KEY));
		const fakeRow = row({
			provider: 'fake',
			secretCiphertext: sealed.ciphertext,
			secretIv: sealed.iv,
			secretTag: sealed.tag,
		});
		const adapter = config.adapterOf(fakeRow);
		expect(adapter.provider).toBe('fake');
		// A tampered tag fails the GCM check instead of yielding a wrong secret.
		await expect(async () => config.adapterOf(row({ secretCiphertext: sealed.ciphertext, secretIv: sealed.iv, secretTag: 'AAAA' }))).toThrow();
	});
});
