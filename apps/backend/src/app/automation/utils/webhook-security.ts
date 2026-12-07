import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

/**
 * Webhook signing and target checks (ADR-0034, BE-5-2).
 *
 * @remarks
 * Pure helpers: no I/O except what the caller passes in.
 */

/** A new signing secret, shown to the user once. */
export function newWebhookSecret(): string {
	return `whsec_${randomBytes(32).toString('hex')}`;
}

/** `sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>`. */
export function webhookSignature(secret: string, timestamp: string, body: string): string {
	return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

/** Whether an IP literal is loopback, private, link-local, unique-local or unspecified. */
export function isPrivateAddress(address: string): boolean {
	const ip = address.replace(/^\[|\]$/g, '').toLowerCase();
	const version = isIP(ip);
	if (version === 4) {
		const [a, b] = ip.split('.').map(Number) as [number, number];
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168) ||
			a >= 224
		);
	}
	if (version === 6) {
		if (ip === '::' || ip === '::1') return true;
		const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
		if (mapped) return isPrivateAddress(mapped[1]!);
		return ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb');
	}
	return false;
}

/** Why a webhook URL is refused, or `null` when it may be registered. */
export function webhookUrlProblem(raw: string, allowPrivate: boolean): 'invalid' | 'notHttps' | 'privateTarget' | null {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return 'invalid';
	}
	if (url.username || url.password) return 'invalid';
	if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) return 'notHttps';
	const host = url.hostname.toLowerCase();
	if (!allowPrivate && (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || isPrivateAddress(host))) {
		return 'privateTarget';
	}
	return null;
}
