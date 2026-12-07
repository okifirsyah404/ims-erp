/**
 * BE-5-2 (ADR-0034): webhooks and deliveries.
 *
 * Registration (https, public target, readable topics, encrypted secret shown
 * once), fan-out to subscribed webhooks whose creator may read the topic,
 * attempts (2xx success, retry, the 8th failure, creator lost access → webhook
 * off), resend, test events, the signed HTTP call and the SSRF guard.
 * Repositories, queue and permission check are in-memory doubles.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import type { TEventSelect, TWebhookDeliverySelect, TWebhookSelect } from '@drizzle/schemas/automation.schema';
import { FetchWebhookHttpClient } from '../../src/app/automation/adapters/webhook-http';
import type { IEventRepository } from '../../src/app/automation/contracts/event.contract';
import type { IWebhookHttpClient, IWebhookRepository, TDeliveryAttemptResult } from '../../src/app/automation/contracts/webhook.contract';
import { WebhookSecretKeyMissingError, WebhookTopicError, WebhookUrlError } from '../../src/app/automation/errors/automation.errors';
import { WebhookService } from '../../src/app/automation/services/webhook.service';
import { isPrivateAddress, webhookUrlProblem } from '../../src/app/automation/utils/webhook-security';
import { openFromText, secretKey } from '../../src/shared/crypto/secret-cipher';

const KEY = '0'.repeat(64);
const NOW = new Date('2026-12-07T03:00:00Z');
let hooks: TWebhookSelect[];
let deliveries: TWebhookDeliverySelect[];
let events: TEventSelect[];
let queued: { id: string; round?: string }[];
let grants: Record<string, string[]>;
let nextResult: TDeliveryAttemptResult;
let posted: { url: string; secret: string; eventId: string; body: string }[];

const repository: IWebhookRepository = {
	paginate: async () => ({ meta: { page: 1, limit: 20, total: hooks.length, totalPages: 1 }, data: hooks }),
	findById: async (id) => hooks.find((h) => h.id === id && !h.deletedAt) ?? null,
	create: async (data) => {
		const row = { ...data, id: `wh-${hooks.length + 1}`, lastDeliveryAt: null, createdAt: NOW, updatedAt: NOW, deletedAt: null } as TWebhookSelect;
		hooks.push(row);
		return row;
	},
	update: async (id, patch) => {
		const row = hooks.find((h) => h.id === id);
		return row ? Object.assign(row, patch) : null;
	},
	softDelete: async (id) => {
		const row = hooks.find((h) => h.id === id);
		if (row) row.deletedAt = NOW;
		return !!row;
	},
	activeForTopic: async (topic) => hooks.filter((h) => h.isActive && !h.deletedAt && h.topics.includes(topic)),
	touchLastDelivery: async (id, at) => {
		hooks.find((h) => h.id === id)!.lastDeliveryAt = at;
	},
	createDeliveries: async (eventId, ids) =>
		ids.map((webhookId) => {
			const row = { id: `d-${deliveries.length + 1}`, eventId, webhookId, status: 'pending', attempts: 0, nextAttemptAt: null, lastAttemptAt: null, responseStatus: null, errorMessage: null, createdAt: NOW, updatedAt: NOW, deletedAt: null } as TWebhookDeliverySelect;
			deliveries.push(row);
			return row;
		}),
	findDelivery: async (id) => {
		const row = deliveries.find((d) => d.id === id);
		if (!row) return null;
		return { ...row, event: events.find((e) => e.id === row.eventId)!, webhook: hooks.find((h) => h.id === row.webhookId)! };
	},
	paginateDeliveries: async () => ({ meta: { page: 1, limit: 20, total: 0, totalPages: 0 }, data: [] }),
	recordAttempt: async (id, outcome) => {
		Object.assign(deliveries.find((d) => d.id === id)!, outcome);
	},
	resetDelivery: async (id) => {
		Object.assign(deliveries.find((d) => d.id === id)!, { status: 'pending', attempts: 0 });
	},
	purgeEventsBefore: async () => 0,
};
const eventRepo: IEventRepository = {
	create: async (data) => {
		const row = { ...data, id: `ev-${events.length + 1}`, createdAt: NOW, updatedAt: NOW, deletedAt: null } as TEventSelect;
		events.push(row);
		return row;
	},
	findById: async (id) => events.find((e) => e.id === id) ?? null,
	feed: async () => events,
};
const http: IWebhookHttpClient = {
	post: async (input) => {
		posted.push(input);
		return nextResult;
	},
};

function service(config = { secretKey: KEY as string | null, allowPrivateTargets: false }) {
	return new WebhookService(
		repository,
		eventRepo,
		{ enqueue: async (id, options) => void queued.push({ id, round: options?.round }) },
		{ holds: async (userId, permission) => (grants[userId] ?? []).includes(permission) },
		http,
		config,
	);
}
const OWNER = { userId: 'u-owner' };

beforeEach(() => {
	hooks = [];
	deliveries = [];
	events = [];
	queued = [];
	posted = [];
	grants = { 'u-owner': ['quotation:read', 'invoice:read'], 'u-sales': ['quotation:read'] };
	nextResult = { ok: true, status: 200 };
});

describe('registering a webhook', () => {
	test('https and public only; the secret is encrypted and returned once', async () => {
		await expect(service().create(OWNER, { name: 'x', url: 'http://example.com/hook', topics: ['quotation.sent'], isActive: true })).rejects.toBeInstanceOf(WebhookUrlError);
		await expect(service().create(OWNER, { name: 'x', url: 'https://localhost/hook', topics: ['quotation.sent'], isActive: true })).rejects.toBeInstanceOf(WebhookUrlError);
		await expect(service().create(OWNER, { name: 'x', url: 'https://10.0.0.5/hook', topics: ['quotation.sent'], isActive: true })).rejects.toBeInstanceOf(WebhookUrlError);
		const { webhook, secret } = await service().create(OWNER, { name: 'Flow', url: 'https://example.com/hook', topics: ['quotation.sent', 'quotation.sent'], isActive: true });
		expect(secret).toMatch(/^whsec_[0-9a-f]{64}$/);
		expect(webhook).toMatchObject({ name: 'Flow', topics: ['quotation.sent'], createdBy: 'u-owner' });
		expect(hooks[0]!.secretCiphertext).not.toContain(secret);
		expect(openFromText(hooks[0]!.secretCiphertext, secretKey(KEY, 'K'))).toBe(secret);
		expect(JSON.stringify(webhook)).not.toContain('whsec_');
	});

	test('topics must be readable by the creator', async () => {
		await expect(service().create({ userId: 'u-sales' }, { name: 'x', url: 'https://example.com', topics: ['invoice.issued'], isActive: true })).rejects.toBeInstanceOf(WebhookTopicError);
	});

	test('without WEBHOOK_SECRET_KEY nothing can be registered', async () => {
		await expect(service({ secretKey: null, allowPrivateTargets: false }).create(OWNER, { name: 'x', url: 'https://example.com', topics: ['quotation.sent'], isActive: true })).rejects.toBeInstanceOf(WebhookSecretKeyMissingError);
	});

	test('rotating replaces the secret and returns the new one once', async () => {
		const first = await service().create(OWNER, { name: 'Flow', url: 'https://example.com', topics: ['quotation.sent'], isActive: true });
		const rotated = await service().rotateSecret(first.webhook.id);
		expect(rotated.secret).not.toBe(first.secret);
		expect(openFromText(hooks[0]!.secretCiphertext, secretKey(KEY, 'K'))).toBe(rotated.secret);
	});
});

describe('fan-out and attempts', () => {
	async function setup() {
		await service().create(OWNER, { name: 'Owner flow', url: 'https://example.com/a', topics: ['quotation.submitted'], isActive: true });
		await service().create({ userId: 'u-sales' }, { name: 'Sales flow', url: 'https://example.com/b', topics: ['quotation.submitted'], isActive: true });
		await service().create(OWNER, { name: 'Invoices', url: 'https://example.com/c', topics: ['invoice.issued'], isActive: true });
		const event = await eventRepo.create({ topic: 'quotation.submitted', aggregateType: 'quotation', aggregateId: 'Q1', payload: { code: 'Q-1' }, dedupeKey: null });
		return event!;
	}

	test('one pending delivery per subscribed webhook whose creator may read the topic', async () => {
		const event = await setup();
		grants['u-sales'] = [];
		expect(await service().fanOut(event)).toBe(1);
		expect(deliveries.map((d) => d.webhookId)).toEqual(['wh-1']);
		expect(queued.map((q) => q.id)).toEqual(['d-1']);
	});

	test('a 2xx succeeds with the signed envelope; the event id is X-Webhook-Id', async () => {
		const event = await setup();
		await service().fanOut(event);
		expect(await service().attempt('d-1', 1, NOW)).toBe('succeeded');
		expect(deliveries[0]).toMatchObject({ status: 'succeeded', attempts: 1, responseStatus: 200 });
		expect(hooks[0]!.lastDeliveryAt).toEqual(NOW);
		expect(posted[0]!.eventId).toBe(event.id);
		expect(JSON.parse(posted[0]!.body)).toEqual({ id: event.id, topic: 'quotation.submitted', version: 1, occurredAt: NOW.toISOString(), aggregate: { type: 'quotation', id: 'Q1' }, data: { code: 'Q-1' } });
	});

	test('failures retry until the 8th attempt, then the delivery is failed', async () => {
		const event = await setup();
		await service().fanOut(event);
		nextResult = { ok: false, status: 503, error: 'busy' };
		expect(await service().attempt('d-1', 1, NOW)).toBe('retry');
		expect(deliveries[0]).toMatchObject({ status: 'pending', attempts: 1, responseStatus: 503 });
		expect(await service().attempt('d-1', 8, NOW)).toBe('failed');
		expect(deliveries[0]).toMatchObject({ status: 'failed', attempts: 8, nextAttemptAt: null });
	});

	test('a creator who lost the read permission fails the delivery and switches the webhook off', async () => {
		const event = await setup();
		await service().fanOut(event);
		grants['u-owner'] = [];
		expect(await service().attempt('d-1', 1, NOW)).toBe('failed');
		expect(hooks[0]!.isActive).toBe(false);
		expect(posted).toEqual([]);
	});

	test('resend starts a new round; test events reach only the chosen webhook', async () => {
		const event = await setup();
		await service().fanOut(event);
		nextResult = { ok: false, status: 500, error: 'x' };
		await service().attempt('d-1', 8, NOW);
		const resent = await service().resend('d-1');
		expect(resent).toMatchObject({ status: 'pending', attempts: 0 });
		expect(queued[queued.length - 1]!.round).toBeDefined();
		const tested = await service().test(OWNER, 'wh-3');
		expect(tested).toMatchObject({ topic: 'webhook.test', webhookId: 'wh-3' });
		nextResult = { ok: true, status: 204 };
		expect(await service().attempt(tested.id, 1, NOW)).toBe('succeeded');
	});
});

describe('signed HTTP call and SSRF guard', () => {
	test('signs timestamp.body with the secret and sends the headers; no redirects', async () => {
		let seen: { url: string; init: RequestInit } | null = null;
		const client = new FetchWebhookHttpClient(false, (async (url: string, init: RequestInit) => {
			seen = { url, init };
			return new Response('ok', { status: 200 });
		}) as unknown as typeof fetch, async () => ['93.184.216.34']);
		const result = await client.post({ url: 'https://example.com/hook', secret: 'whsec_x', eventId: 'ev-1', body: '{"a":1}' });
		expect(result).toEqual({ ok: true, status: 200 });
		const headers = seen!.init.headers as Record<string, string>;
		const expected = `sha256=${createHmac('sha256', 'whsec_x').update(`${headers['X-Webhook-Timestamp']}.{"a":1}`).digest('hex')}`;
		expect(headers['X-Webhook-Signature']).toBe(expected);
		expect(headers['X-Webhook-Id']).toBe('ev-1');
		expect(seen!.init.redirect).toBe('manual');
	});

	test('a host resolving to a private address is never called', async () => {
		let called = false;
		const client = new FetchWebhookHttpClient(false, (async () => {
			called = true;
			return new Response('');
		}) as unknown as typeof fetch, async () => ['127.0.0.1']);
		expect((await client.post({ url: 'https://evil.example/hook', secret: 's', eventId: 'e', body: '{}' })).ok).toBe(false);
		expect(called).toBe(false);
	});

	test('private ranges and URL rules', () => {
		for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '0.0.0.0']) expect(isPrivateAddress(ip)).toBe(true);
		for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1']) expect(isPrivateAddress(ip)).toBe(false);
		expect(webhookUrlProblem('https://user:pw@example.com', false)).toBe('invalid');
		expect(webhookUrlProblem('http://localhost:4000/hook', true)).toBeNull();
	});
});
