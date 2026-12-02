/**
 * The trusted-device cookie of the investor portal (ERP-0254, IV-9,
 * decision 14).
 *
 * @remarks
 * The cookie holds a random device token signed with the app secret:
 * `<token>.<hex hmac>`. Only the SHA-256 of the token is stored
 * (`investor.trusted_devices.token_hash`), so a database leak never yields a
 * usable cookie, and the signature lets the guard drop a forged value without
 * a query. httpOnly, `SameSite=Lax`, `Secure` when the API is served over
 * HTTPS, 30 days.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { appConfig } from '@config/providers/config';

export const INVESTOR_DEVICE_COOKIE = 'ims_investor_device';

/** How long a verified device stays trusted (decision 14). */
export const TRUSTED_DEVICE_DAYS = 30;
export const TRUSTED_DEVICE_TTL_MS = TRUSTED_DEVICE_DAYS * 24 * 60 * 60 * 1000;

const sign = (token: string, secret: string) =>
	createHmac('sha256', secret).update(`investor-device:${token}`).digest('hex');

/** A fresh random device token (256 bits, URL-safe). */
export function newDeviceToken(): string {
	return randomBytes(32).toString('base64url');
}

/** SHA-256 (hex) of a raw device token: what `trusted_devices.token_hash` stores. */
export function hashDeviceToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/** The signed cookie value of a raw token. */
export function signDeviceToken(token: string, secret: string = appConfig.app.secret): string {
	return `${token}.${sign(token, secret)}`;
}

/** The raw token of a signed cookie value, or null when the signature does not match. */
export function verifyDeviceCookie(value: string | null | undefined, secret: string = appConfig.app.secret): string | null {
	if (!value) return null;
	const dot = value.lastIndexOf('.');
	if (dot <= 0) return null;
	const token = value.slice(0, dot);
	const given = value.slice(dot + 1);
	const expected = sign(token, secret);
	if (given.length !== expected.length) return null;
	return timingSafeEqual(Buffer.from(given), Buffer.from(expected)) ? token : null;
}

/** Reads one cookie out of a `Cookie` request header. */
export function readCookie(header: string | null | undefined, name: string): string | null {
	if (!header) return null;
	for (const part of header.split(';')) {
		const eq = part.indexOf('=');
		if (eq < 0) continue;
		if (part.slice(0, eq).trim() !== name) continue;
		const raw = part.slice(eq + 1).trim();
		try {
			return decodeURIComponent(raw);
		} catch {
			return raw;
		}
	}
	return null;
}

/** Whether cookies must carry `Secure` (the API is served over HTTPS). */
function secureCookies(): boolean {
	return (appConfig.app.url ?? '').startsWith('https://');
}

/** `Set-Cookie` value that stores a signed device token for {@link TRUSTED_DEVICE_DAYS}. */
export function deviceCookieHeader(signedValue: string, secure: boolean = secureCookies()): string {
	const maxAge = Math.floor(TRUSTED_DEVICE_TTL_MS / 1000);
	return [
		`${INVESTOR_DEVICE_COOKIE}=${encodeURIComponent(signedValue)}`,
		'Path=/',
		`Max-Age=${maxAge}`,
		'HttpOnly',
		'SameSite=Lax',
		...(secure ? ['Secure'] : []),
	].join('; ');
}

/** `Set-Cookie` value that removes the device cookie (the device was revoked). */
export function clearDeviceCookieHeader(secure: boolean = secureCookies()): string {
	return [`${INVESTOR_DEVICE_COOKIE}=`, 'Path=/', 'Max-Age=0', 'HttpOnly', 'SameSite=Lax', ...(secure ? ['Secure'] : [])].join(
		'; ',
	);
}

/** The SHA-256 token hash of the request's device cookie, or null when absent or forged. */
export function deviceTokenHashOf(headers: Headers, secret: string = appConfig.app.secret): string | null {
	const token = verifyDeviceCookie(readCookie(headers.get('cookie'), INVESTOR_DEVICE_COOKIE), secret);
	return token ? hashDeviceToken(token) : null;
}
