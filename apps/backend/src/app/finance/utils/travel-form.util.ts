import type { z } from 'zod';

/**
 * Reads a travel form from the employee portal (M09-19). Pure.
 *
 * @remarks
 * The form arrives as multipart: the fields as JSON in `payload`, and the
 * receipt photo of line `n` (0-based) as `receipt_<n>`. A payload that is
 * not JSON fails the schema like an empty one (400); fields that are not a
 * file are ignored.
 */
export function parseTravelForm<T>(body: unknown, schema: z.ZodType<T>): { input: T; receipts: Map<number, File> } {
	const fields = (body ?? {}) as Record<string, unknown>;
	let payload: unknown = fields.payload;
	if (typeof payload === 'string') {
		try {
			payload = JSON.parse(payload);
		} catch {
			payload = null;
		}
	}
	const receipts = new Map<number, File>();
	for (const [key, value] of Object.entries(fields)) {
		const match = /^receipt_(\d{1,2})$/.exec(key);
		if (match && value instanceof File) receipts.set(Number(match[1]), value);
	}
	return { input: schema.parse(payload), receipts };
}
