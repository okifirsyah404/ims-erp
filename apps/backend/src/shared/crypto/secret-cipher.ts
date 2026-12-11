import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM helpers for stored secrets: the payment gateway secrets
 * (ADR-0024 Q18, `PAYMENT_GATEWAY_SECRET_KEY`) and the webhook signing secrets
 * (ADR-0034, `APP_KEY`).
 *
 * @remarks
 * Each key lives in the environment, never in the database.
 * Every encryption uses a fresh 12-byte IV; the GCM tag is stored beside the
 * ciphertext, so a tampered row fails to decrypt instead of yielding garbage.
 * Nothing here logs; callers pass the key in.
 */

export type TSealedSecret = {
	ciphertext: string;
	iv: string;
	tag: string;
};

const ALGORITHM = 'aes-256-gcm';

/** Parses a 32-byte key (64 hex chars or base64) and rejects anything else. */
export function secretKey(raw: string, name: string): Buffer {
	const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
	if (key.length !== 32) throw new Error(`${name} must decode to 32 bytes`);
	return key;
}

/** The payment gateway key (`PAYMENT_GATEWAY_SECRET_KEY`). */
export function paymentSecretKey(raw: string): Buffer {
	return secretKey(raw, 'PAYMENT_GATEWAY_SECRET_KEY');
}

/** Encrypts a secret with a fresh IV. */
export function sealSecret(plaintext: string, key: Buffer): TSealedSecret {
	const iv = randomBytes(12);
	const cipher = createCipheriv(ALGORITHM, key, iv);
	const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	return {
		ciphertext: ciphertext.toString('base64'),
		iv: iv.toString('base64'),
		tag: cipher.getAuthTag().toString('base64'),
	};
}

/**
 * Decrypts a sealed secret.
 *
 * @throws {Error} When the key changed or the row was tampered with
 */
export function openSecret(sealed: TSealedSecret, key: Buffer): string {
	const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(sealed.iv, 'base64'));
	decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
	return Buffer.concat([
		decipher.update(Buffer.from(sealed.ciphertext, 'base64')),
		decipher.final(),
	]).toString('utf8');
}

/** Last four characters, so staff can recognise which secret is loaded. */
export function last4(plaintext: string): string {
	return plaintext.slice(-4);
}

/** One text column: `iv.tag.ciphertext` (base64 parts). */
export function sealToText(plaintext: string, key: Buffer): string {
	const sealed = sealSecret(plaintext, key);
	return `${sealed.iv}.${sealed.tag}.${sealed.ciphertext}`;
}

/** Opens a value written by {@link sealToText}. */
export function openFromText(text: string, key: Buffer): string {
	const [iv, tag, ciphertext] = text.split('.');
	if (!iv || !tag || !ciphertext) throw new Error('Malformed sealed secret');
	return openSecret({ iv, tag, ciphertext }, key);
}
