import { lookup } from 'node:dns/promises';
import { appConfig } from '@config/providers/config';
import type { IWebhookHttpClient, TDeliveryAttemptResult } from '../contracts/webhook.contract';
import { isPrivateAddress, webhookSignature, webhookUrlProblem } from '../utils/webhook-security';

const TIMEOUT_MS = 10_000;

/**
 * Signed POST to a webhook (ADR-0034, BE-5-2).
 *
 * @remarks
 * Headers: `X-Webhook-Id` (the event id, for deduping), `X-Webhook-Timestamp`
 * (unix ms) and `X-Webhook-Signature` (`sha256=` HMAC of `timestamp.body`).
 * SSRF guard: https only, the host must not resolve to a private, loopback or
 * link-local address, and redirects are not followed. Any 2xx is success;
 * 10 s timeout. The URL and the secret are never logged.
 */
export class FetchWebhookHttpClient implements IWebhookHttpClient {
	constructor(
		private readonly allowPrivate = appConfig.webhooks.allowPrivateTargets,
		private readonly fetcher: typeof fetch = fetch,
		private readonly resolve: (host: string) => Promise<string[]> = async (host) =>
			(await lookup(host, { all: true })).map((entry) => entry.address),
	) {}

	async post(input: { url: string; secret: string; eventId: string; body: string }): Promise<TDeliveryAttemptResult> {
		const problem = webhookUrlProblem(input.url, this.allowPrivate);
		if (problem) return { ok: false, status: null, error: `Target refused (${problem})` };
		if (!this.allowPrivate) {
			const host = new URL(input.url).hostname;
			const addresses = await this.resolve(host).catch(() => []);
			if (addresses.length === 0) return { ok: false, status: null, error: 'Target host does not resolve' };
			if (addresses.some(isPrivateAddress)) return { ok: false, status: null, error: 'Target refused (privateTarget)' };
		}
		const timestamp = String(Date.now());
		try {
			const response = await this.fetcher(input.url, {
				method: 'POST',
				redirect: 'manual',
				signal: AbortSignal.timeout(TIMEOUT_MS),
				headers: {
					'Content-Type': 'application/json',
					'User-Agent': 'ERP-Webhooks/1',
					'X-Webhook-Id': input.eventId,
					'X-Webhook-Timestamp': timestamp,
					'X-Webhook-Signature': webhookSignature(input.secret, timestamp, input.body),
				},
				body: input.body,
			});
			if (response.status >= 200 && response.status < 300) return { ok: true, status: response.status };
			const text = await response.text().catch(() => '');
			return { ok: false, status: response.status, error: text.slice(0, 300) || `HTTP ${response.status}` };
		} catch (error) {
			// Never echo the URL: only the error kind.
			const name = error instanceof Error ? error.name : 'Error';
			return { ok: false, status: null, error: name === 'TimeoutError' ? 'Timed out after 10 s' : `Unreachable (${name})` };
		}
	}
}
