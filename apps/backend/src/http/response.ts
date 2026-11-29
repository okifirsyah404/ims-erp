/**
 * Response envelope builders - the single implementation for the whole API.
 *
 * @remarks
 * `TApiResponse<T>` / `TApiPaginatedResponse<T>` from `@ims-erp/common` are
 * built here and nowhere else (see `elysia-layered-architecture` rule 1.5:
 * the envelope is an HTTP-layer concern, so services and repositories never
 * construct `requestId`/`status`/`timestamp`).
 *
 * Before this module existed each controller carried its own copy of these
 * helpers, and they had drifted apart: two of them hand-rolled the 201
 * envelope because only one had a `created()` helper, and `okPaginated` had
 * two incompatible signatures.
 */
import type {
	TApiErrorMessage,
	TApiPaginatedResponse,
	TApiResponse,
	TPaginationResult,
} from '@ims-erp/common';
import { z } from 'zod';

/**
 * Builds the request-scoped envelope metadata.
 *
 * @param status - HTTP status mirrored into the body
 * @param message - Human-readable outcome, already translated by the caller
 * @param requestId - Caller-chosen id, when the caller already logged it
 *   (the RF-27 reference of a 500); a fresh UUID otherwise
 */
export function buildMeta(
	status: number,
	message: string,
	requestId: string = crypto.randomUUID(),
) {
	return {
		requestId,
		status,
		message,
		timestamp: Date.now(),
	};
}

/** Wraps a single row in the standard success envelope (`200`). */
export function ok<T>(data: T): TApiResponse<T> {
	return { ...buildMeta(200, 'OK'), data };
}

/** Wraps a newly created row in the standard envelope (`201`). */
export function created<T>(data: T): TApiResponse<T> {
	return { ...buildMeta(201, 'Created'), data };
}

/**
 * Wraps a `200` response carrying no payload.
 *
 * @remarks
 * For mutations that return nothing. Status stays `200` (not `204`) because
 * the existing clients parse the envelope on every success path.
 */
export function noContent(): TApiResponse<null> {
	return { ...buildMeta(200, 'OK'), data: null };
}

/**
 * Wraps a paginated result in the standard paginated envelope.
 *
 * @remarks
 * Takes the repository's `TPaginationResult<T>` directly and maps `meta` onto
 * `pagination`, so `total`/`totalPages` have exactly one source of truth.
 */
export function okPaginated<T>(
	result: TPaginationResult<T>,
): TApiPaginatedResponse<T> {
	return {
		...buildMeta(200, 'OK'),
		pagination: result.meta,
		data: result.data,
	};
}

/**
 * Builds the standard error envelope for a failed request.
 *
 * @remarks
 * `meta.requestId` is always filled; pass `requestId` when the same id was
 * already written to the log, so the client's reference (RF-27) matches it.
 */
export function errorEnvelope(
	status: number,
	message: string,
	errors: TApiErrorMessage[] = [],
	requestId?: string,
): TApiResponse<null> {
	return { ...buildMeta(status, message, requestId), data: null, errors };
}

// ---------------------------------------------------------------------------
// Envelope schemas for the OpenAPI document (L-18). They describe what the
// builders above produce; nothing here validates or changes a response.
// ---------------------------------------------------------------------------

/** One error of `errors[]` (P7-6): the field, the translation key and its values. */
export const apiErrorMessageSchema = z.object({
	field: z.string().nullable().optional().describe('Request field the error belongs to; absent for a request-level error'),
	message: z.string().describe('Message in the request language'),
	key: z.string().optional().describe('Translation key of the message (form error vocabulary)'),
	params: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe('Values interpolated into the message'),
});

const envelopeMeta = {
	requestId: z.string().describe('Request id; quote it to support for a 500'),
	status: z.number().int().describe('HTTP status, mirrored in the body'),
	message: z.string().describe('Outcome in the request language'),
	timestamp: z.number().int().describe('Unix milliseconds'),
};

/** The success envelope of `ok` / `created` / `noContent` around a `data` schema. */
export function envelopeSchema<T extends z.ZodType>(data: T) {
	return z.object({ ...envelopeMeta, data });
}

/** `pagination` of `okPaginated` (the shared `TPaginationMeta`). */
export const paginationMetaSchema = z.object({
	page: z.number().int(),
	limit: z.number().int(),
	total: z.number().int().describe('Rows across all pages'),
	totalPages: z.number().int(),
});

/** The paginated envelope of `okPaginated` around a row schema. */
export function paginatedEnvelopeSchema<T extends z.ZodType>(row: T) {
	return z.object({ ...envelopeMeta, pagination: paginationMetaSchema, data: z.array(row) });
}

/** The error envelope of `errorEnvelope`: `data` is null and `errors` is always present. */
export const errorEnvelopeSchema = z.object({ ...envelopeMeta, data: z.null(), errors: z.array(apiErrorMessageSchema) });
