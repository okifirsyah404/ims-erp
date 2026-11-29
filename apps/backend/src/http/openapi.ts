/**
 * OpenAPI documentation helper for routes that validate with an explicit zod
 * `.parse()` in the handler (api-conventions: "Elysia route schemas or
 * explicit zod parse").
 *
 * Such a route has no `body:` schema, so `@elysia/openapi` cannot see its
 * input. {@link requestBodyDoc} publishes the SAME zod schema the handler
 * parses as the operation's `requestBody`, so `/docs` shows the real contract
 * without changing how the request is validated. The schema is converted
 * once, when the route is declared (ERP-0094).
 */
import { z } from 'zod';
import { envelopeSchema, errorEnvelopeSchema, paginatedEnvelopeSchema } from './response';

type TJsonSchema = Record<string, unknown>;

/** The input-side JSON Schema of a zod schema (what a caller sends, before transforms). */
function inputJsonSchema(schema: z.ZodType): TJsonSchema {
	const { $schema: _ignored, ...json } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as TJsonSchema;
	return json;
}

/**
 * `detail` fields documenting a JSON request body.
 *
 * @param schema - The zod schema the handler parses the body with
 * @param options - `multipart: true` also lists `multipart/form-data` (the
 *   body then arrives as a JSON string in a `payload` field); `filesField`
 *   names the multipart field carrying the uploaded files
 */
export function requestBodyDoc(schema: z.ZodType, options: { multipart?: boolean; filesField?: string } = {}) {
	const json = inputJsonSchema(schema);
	const content: Record<string, { schema: TJsonSchema }> = { 'application/json': { schema: json } };
	if (options.multipart) {
		content['multipart/form-data'] = {
			schema: {
				type: 'object',
				properties: {
					payload: { type: 'string', description: 'The JSON body as a string' },
					...(options.filesField
						? { [options.filesField]: { type: 'array', items: { type: 'string', format: 'binary' }, description: 'Uploaded files' } }
						: {}),
				},
				required: ['payload'],
			},
		};
	}
	return { requestBody: { required: true, content } };
}

// ---------------------------------------------------------------------------
// Response bodies (L-18)
// ---------------------------------------------------------------------------

/** The output-side JSON Schema of a zod schema (what the API sends). */
function outputJsonSchema(schema: z.ZodType): TJsonSchema {
	const { $schema: _ignored, ...json } = z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as TJsonSchema;
	return json;
}

/** An OpenAPI response object, as the helpers below build it. */
type TResponseObject = {
	description: string;
	content?: Record<string, { schema: TJsonSchema }>;
	headers?: Record<string, { schema: TJsonSchema; description?: string }>;
};

/** What each documented error status means across the API. */
const ERROR_MEANING: Record<number, string> = {
	400: 'Validation failed: `errors[]` lists every wrong field with its translation key and values',
	401: 'Missing or invalid credentials',
	403: 'The caller may not do this',
	404: 'Not found (or not visible to the caller)',
	409: 'Conflicts with the current state of the record',
	413: 'A file is too large',
	423: 'Locked (too many failed attempts)',
	422: 'Refused by a business rule; `errors[0].key` names the rule',
	429: 'Too many requests; retry later',
	500: 'Unexpected error: `errors` is empty and `requestId` is the support reference',
};

const errorResponse = (status: number): TResponseObject => ({
	description: ERROR_MEANING[status] ?? 'Error',
	content: { 'application/json': { schema: outputJsonSchema(errorEnvelopeSchema) } },
});

/** Error statuses every route can answer (body validation, unexpected failure). */
const BASE_ERRORS = [400, 500] as const;

export type TResponseDocOptions = {
	/** The success status (default 200). */
	status?: 200 | 201;
	/** `okPaginated`: `data` is the row schema and the envelope adds `pagination`. */
	paginated?: boolean;
	/** What the success means, when more than "OK". */
	description?: string;
	/** Extra error statuses this route answers, besides 400 and 500. */
	errors?: readonly number[];
	/** Further success statuses with the same `data` (e.g. 200 for an idempotent replay of a 201). */
	alsoStatus?: readonly (200 | 201)[];
	/**
	 * Statuses answered with the same success envelope and `data` shape but a
	 * different meaning (e.g. a webhook's 401 `{ outcome: 'rejected' }`).
	 */
	sameBody?: Record<number, string>;
};

/**
 * `detail` fields documenting the JSON response: the standard envelope from
 * `src/http/response.ts` around `data`, and the error envelope for 400, 500
 * and the listed error statuses.
 *
 * @param data - Schema of `data` (of one row when `paginated`)
 */
export function responseDoc(data: z.ZodType, options: TResponseDocOptions = {}) {
	const envelope = options.paginated ? paginatedEnvelopeSchema(data) : envelopeSchema(data);
	const success: TResponseObject = {
		description: options.description ?? 'Success',
		content: { 'application/json': { schema: outputJsonSchema(envelope) } },
	};
	const responses: Record<string, TResponseObject> = {};
	for (const status of [options.status ?? 200, ...(options.alsoStatus ?? [])]) responses[String(status)] = success;
	for (const status of [...BASE_ERRORS, ...(options.errors ?? [])].sort()) responses[String(status)] = errorResponse(status);
	for (const [status, description] of Object.entries(options.sameBody ?? {})) responses[status] = { ...success, description };
	return { responses };
}

/**
 * `detail` fields for a non-JSON success (a file or a redirect) plus the
 * error envelope for the listed statuses.
 */
export function rawResponseDoc(
	success: { status: 200 | 302; description: string; contentType?: string },
	errors: readonly number[] = [404],
) {
	const responses: Record<string, TResponseObject> = {
		[String(success.status)]:
			success.status === 302
				? { description: success.description, headers: { Location: { schema: { type: 'string' }, description: 'Where to go' } } }
				: { description: success.description, content: { [success.contentType ?? 'application/octet-stream']: { schema: { type: 'string', format: 'binary' } } } },
	};
	for (const status of [...errors, 500].sort()) responses[String(status)] = errorResponse(status);
	return { responses };
}

/**
 * The JSON form of a type: dates become ISO strings, as `JSON.stringify`
 * sends them. Used with {@link DocMatches} so a documented response schema
 * fails the type check when the service's return type drifts from it.
 */
export type TJsonOf<T> = T extends Date
	? string
	: T extends (infer U)[]
		? TJsonOf<U>[]
		: T extends object
			? { [K in keyof T]: TJsonOf<T[K]> }
			: T;

/**
 * Whether what a service returns (as JSON) and a documented schema are the
 * same shape (both directions, so a missing or extra field fails too).
 * Wrap it in {@link AssertDoc} at the use site:
 * `export type TValidationDoc = AssertDoc<DocFits<TValidation, typeof validationSchema>>;`
 * so the type check fails when the service's return type drifts from `/docs`.
 */
export type DocFits<TActual, TSchema extends z.ZodType> = [TJsonOf<TActual>] extends [z.output<TSchema>]
	? [z.output<TSchema>] extends [TJsonOf<TActual>]
		? true
		: false
	: false;

/** Fails the type check unless the argument is `true` (see {@link DocFits}). */
export type AssertDoc<T extends true> = T;

/**
 * Credentials of the external entry points, registered once in the document
 * (`app.ts`) and referenced per route with {@link securityDoc}.
 */
export const EXTERNAL_SECURITY_SCHEMES = {
	websiteApiKey: {
		type: 'http',
		scheme: 'bearer',
		description: 'Website API key (`Authorization: Bearer …`), issued in Settings → Integrations',
	},
	licenseApiKey: {
		type: 'http',
		scheme: 'bearer',
		description: "An own application's license API key (`Authorization: Bearer elk_…`)",
	},
	portalSession: {
		type: 'apiKey',
		in: 'cookie',
		name: 'better-auth.session_token',
		description: 'Session cookie set by the portal sign-in (`__Secure-` prefixed over HTTPS); the portal server forwards it',
	},
	renderToken: {
		type: 'apiKey',
		in: 'query',
		name: 'token',
		description: 'Short-lived signed render token the PDF renderer receives with the URL',
	},
} as const;

/** `detail.security` for a route protected by one of {@link EXTERNAL_SECURITY_SCHEMES}. */
export function securityDoc(scheme: keyof typeof EXTERNAL_SECURITY_SCHEMES) {
	return { security: [{ [scheme]: [] as string[] }] };
}

/**
 * `detail.parameters` for query parameters a handler parses with zod
 * (one parameter per property of the object schema; repeatable arrays are
 * `?key=a&key=b`).
 */
export function queryDoc(schema: z.ZodObject) {
	const json = inputJsonSchema(schema) as { properties?: Record<string, TJsonSchema>; required?: string[] };
	return {
		parameters: Object.entries(json.properties ?? {}).map(([name, property]) => ({
			name,
			in: 'query' as const,
			required: json.required?.includes(name) ?? false,
			schema: property,
			...(typeof property.description === 'string' ? { description: property.description } : {}),
		})),
	};
}

/**
 * `detail` of a print-view data route (`…/public/v1/render/…`): opened only by
 * the ERP's own PDF renderer with a short-lived `token`. `parts` names the
 * objects of `data` and what each holds (a key ending in `?` may be null);
 * they are the same shapes the staff screens read, so they are not repeated here.
 */
export function renderDoc(description: string, parts: Record<string, string>, extraQuery?: z.ZodObject) {
	const data = z.object(
		Object.fromEntries(
			Object.entries(parts).map(([key, text]) => {
				const object = z.record(z.string(), z.unknown());
				// A trailing `?` marks a part that may be null.
				return key.endsWith('?') ? [key.slice(0, -1), object.nullable().describe(text)] : [key, object.describe(text)];
			}),
		),
	);
	return {
		description,
		...securityDoc('renderToken'),
		...(extraQuery ? queryDoc(extraQuery) : {}),
		...responseDoc(data, { errors: [404] }),
	};
}
