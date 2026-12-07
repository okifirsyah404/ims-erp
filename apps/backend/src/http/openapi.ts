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

/**
 * Named schemas (`.meta({ id: 'Invoice' })`) shared by many operations,
 * published once in `components.schemas` and referenced with `$ref`.
 */
const COMPONENT_SCHEMAS = new Map<string, TJsonSchema>();

/** `components.schemas` entries registered by the route documentation so far (merged in by `finalizeOpenApi`). */
export function componentSchemas(): Record<string, TJsonSchema> {
	return Object.fromEntries(COMPONENT_SCHEMAS);
}

/**
 * Points every `#/$defs/X` reference at `#/components/schemas/X`, and drops the
 * `-2^53+1 … 2^53-1` bounds zod puts on every `.int()`: they carry no
 * information, and the API reference showed them as the example value
 * (`"status": -9007199254740991`).
 */
function rewriteRefs<T>(node: T): T {
	if (Array.isArray(node)) return node.map(rewriteRefs) as T;
	if (node && typeof node === 'object') {
		const rewritten = Object.fromEntries(
			Object.entries(node).map(([key, value]) => [
				key,
				key === '$ref' && typeof value === 'string' ? value.replace('#/$defs/', '#/components/schemas/') : rewriteRefs(value),
			]),
		) as Record<string, unknown>;
		// Each side on its own: `.int().max(100)` still carries the lower safe bound.
		if (rewritten.minimum === -Number.MAX_SAFE_INTEGER) delete rewritten.minimum;
		if (rewritten.maximum === Number.MAX_SAFE_INTEGER) delete rewritten.maximum;
		return rewritten as T;
	}
	return node;
}

/**
 * Moves the `$defs` zod emits for schemas with an `id` into the shared
 * components, so a row schema used by eight routes is written once.
 *
 * @throws Error when one id names two different shapes (an `id` must be unique)
 */
function hoistDefs(json: TJsonSchema): TJsonSchema {
	const { $defs, ...rest } = json as TJsonSchema & { $defs?: Record<string, TJsonSchema> };
	for (const [name, definition] of Object.entries($defs ?? {})) {
		const rewritten = rewriteRefs(definition);
		const known = COMPONENT_SCHEMAS.get(name);
		if (known && JSON.stringify(known) !== JSON.stringify(rewritten)) {
			throw new Error(`OpenAPI schema id "${name}" is used for two different shapes; ids must be unique`);
		}
		COMPONENT_SCHEMAS.set(name, rewritten);
	}
	return rewriteRefs(rest);
}

/** The input-side JSON Schema of a zod schema (what a caller sends, before transforms). */
function inputJsonSchema(schema: z.ZodType): TJsonSchema {
	const { $schema: _ignored, ...json } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as TJsonSchema;
	return hoistDefs(json);
}

/**
 * `detail` fields documenting a JSON request body.
 *
 * @param schema - The zod schema the handler parses the body with
 * @param options - `multipart: true` also lists `multipart/form-data` (the
 *   body then arrives as a JSON string in a `payload` field); `filesField`
 *   names the multipart field carrying the uploaded files
 */
export function requestBodyDoc(
	schema: z.ZodType,
	options: {
		multipart?: boolean;
		filesField?: string;
		/** Help text of the file field(s). */
		filesDescription?: string;
		/** The body is accepted as `multipart/form-data` ONLY (the JSON content type is not listed). */
		multipartOnly?: boolean;
	} = {},
) {
	const json = inputJsonSchema(schema);
	const content: Record<string, { schema: TJsonSchema }> = options.multipartOnly ? {} : { 'application/json': { schema: json } };
	if (options.multipart || options.multipartOnly) {
		// A field name with `<n>` (`receipt_<n>`) stands for one file field per row; otherwise the field carries a list of files.
		const file: TJsonSchema = { type: 'string', format: 'binary', ...(options.filesDescription ? { description: options.filesDescription } : {}) };
		const filesSchema: TJsonSchema = options.filesField?.includes('<n>')
			? file
			: { type: 'array', items: { type: 'string', format: 'binary' }, description: options.filesDescription ?? 'Uploaded files' };
		content['multipart/form-data'] = {
			schema: {
				type: 'object',
				properties: {
					payload: {
						type: 'string',
						description: 'The JSON body as text; its shape is `contentSchema`',
						contentMediaType: 'application/json',
						contentSchema: json,
					},
					...(options.filesField ? { [options.filesField]: filesSchema } : {}),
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
	return hoistDefs(json);
}

/** An OpenAPI response object, as the helpers below build it. */
type TResponseObject = {
	description: string;
	content?: Record<string, { schema: TJsonSchema }>;
	headers?: Record<string, { schema: TJsonSchema; description?: string }>;
};

/** `components.schemas` name of the error envelope every error response points at. */
export const ERROR_ENVELOPE_REF = '#/components/schemas/ErrorEnvelope';

/**
 * Error statuses of a route: a list (the generic meaning of each status) or a
 * map of status to what it means for THIS route (`{ 422: 'The payment is not a draft' }`).
 */
export type TErrorStatuses = readonly number[] | Readonly<Record<number, string>>;

/** The `[status, description?]` pairs of {@link TErrorStatuses}. */
function errorEntries(errors: TErrorStatuses): [number, string | undefined][] {
	return Array.isArray(errors)
		? (errors as readonly number[]).map((status) => [status, undefined] as [number, string | undefined])
		: Object.entries(errors).map(([status, description]) => [Number(status), description as string] as [number, string | undefined]);
}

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

/**
 * One error response. The body is a `$ref` to `components.schemas.ErrorEnvelope`
 * (see {@link SHARED_COMPONENTS}) so ~900 routes do not each carry a copy.
 *
 * @param status - HTTP status
 * @param detail - What the status means for THIS route; replaces the generic meaning of the status
 */
export const errorResponse = (status: number, detail?: string): TResponseObject => ({
	description: detail ?? ERROR_MEANING[status] ?? 'Error',
	content: { 'application/json': { schema: { $ref: ERROR_ENVELOPE_REF } } },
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
	/** Extra error statuses this route answers, besides 400 and 500 (a list, or a map of status to its meaning here). */
	errors?: TErrorStatuses;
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
	Object.assign(responses, errorResponses(options.errors));
	for (const [status, description] of Object.entries(options.sameBody ?? {})) responses[status] = { ...success, description };
	return { responses };
}

/** The error responses of a route: 400 and 500 always, plus the listed statuses. */
function errorResponses(errors: TErrorStatuses = []): Record<string, TResponseObject> {
	const described = new Map<number, string | undefined>(BASE_ERRORS.map((status) => [status, undefined] as [number, string | undefined]));
	for (const [status, description] of errorEntries(errors)) described.set(status, description);
	const responses: Record<string, TResponseObject> = {};
	for (const status of [...described.keys()].sort((a, b) => a - b)) responses[String(status)] = errorResponse(status, described.get(status));
	return responses;
}

/**
 * `detail` fields for a non-JSON success (a file or a redirect) plus the
 * error envelope for the listed statuses.
 */
export function rawResponseDoc(
	success: { status: 200 | 302; description: string; contentType?: string },
	errors: TErrorStatuses = [404],
) {
	const responses: Record<string, TResponseObject> = {
		[String(success.status)]:
			success.status === 302
				? { description: success.description, headers: { Location: { schema: { type: 'string' }, description: 'Where to go' } } }
				: { description: success.description, content: { [success.contentType ?? 'application/octet-stream']: { schema: { type: 'string', format: 'binary' } } } },
	};
	Object.assign(responses, errorResponses(errors));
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

/** Credentials of the staff (web-admin) surfaces; the guards in `src/authorization` enforce them. */
export const STAFF_SECURITY_SCHEMES = {
	sessionCookie: {
		type: 'apiKey',
		in: 'cookie',
		name: 'better-auth.session_token',
		description:
			'Better Auth session cookie from the staff sign-in (`__Secure-` prefixed over HTTPS). The web app sends it automatically (`credentials: include`).',
	},
} as const;

/** Every scheme registered in the document: staff and external. */
export const API_SECURITY_SCHEMES = { ...STAFF_SECURITY_SCHEMES, ...EXTERNAL_SECURITY_SCHEMES } as const;

/**
 * `components` shared by every operation: the credentials and the error
 * envelope (referenced, not repeated). `app.ts` merges it into the document;
 * tests that build a partial document use it too.
 *
 * @remarks
 * The request headers are NOT components: `@elysia/openapi` drops a
 * parameter that is only a `$ref`, so {@link staffAccessDoc} writes them inline.
 */
export const SHARED_COMPONENTS = {
	securitySchemes: API_SECURITY_SCHEMES,
	schemas: { ErrorEnvelope: outputJsonSchema(errorEnvelopeSchema) },
} as const;

/** Where a guard's 401/403 responses live in a route's `detail` until the document is served. */
export const GUARD_RESPONSES_KEY = 'x-guard-responses';

/** What a staff guard's 403 means when the route says nothing more specific. */
export const GUARD_403 = 'The caller lacks the required permission or membership';
export const GUARD_403_APP_ADMIN = 'Only an application admin may call this';

/** The `Accept-Language` header every localised route reads. */
const ACCEPT_LANGUAGE_PARAMETER = {
	name: 'Accept-Language',
	in: 'header' as const,
	required: false,
	description: 'Language of `message` and `errors[].message`: `id` (Indonesian) or `en`.',
	schema: { type: 'string', enum: ['id', 'en'] },
};

/** The `x-organization-id` header of organization-scoped staff routes. */
const ORGANIZATION_PARAMETER = {
	name: 'x-organization-id',
	in: 'header' as const,
	required: false,
	description: 'Organization the request acts in. Optional when the session has an active organization; the caller must be a member of it.',
	schema: { type: 'string', format: 'uuid' },
};

/**
 * `detail` fields a guard contributes to every route that opts in to it
 * (the `erp`, `erpSession` and `adminOrErp` macros in `src/authorization`):
 * the credential, the shared request headers, the 401/403 responses and the
 * permissions the route demands (`x-required-permissions`, machine-readable;
 * {@link routeDoc} prints the same list in the description).
 *
 * @remarks
 * Never sets `description`: Elysia lets a macro's `description` overwrite the
 * route's own. `responses` merge with the route's; the headers go through
 * {@link EXTRA_PARAMETERS_KEY} like every other hand-written parameter.
 */
export function staffAccessDoc(
	options: {
		permissions?: readonly string[];
		organization?: boolean;
		appAdminOnly?: boolean;
		/** What 403 means for this guard when it is not the permission check. */
		forbidden?: string;
	} = {},
) {
	const { permissions = [], organization = true, appAdminOnly = false } = options;
	return {
		security: [{ sessionCookie: [] as string[] }],
		[EXTRA_PARAMETERS_KEY]: [ACCEPT_LANGUAGE_PARAMETER, ...(organization ? [ORGANIZATION_PARAMETER] : [])],
		// Not `responses`: a macro's entry for a status overwrites the route's own
		// (a route's specific 403 would be lost). `finalizeOpenApi` merges these.
		[GUARD_RESPONSES_KEY]: {
			401: errorResponse(401),
			403: errorResponse(403, options.forbidden ?? (appAdminOnly ? GUARD_403_APP_ADMIN : GUARD_403)),
		},
		...(permissions.length > 0 ? { 'x-required-permissions': [...permissions] } : {}),
		// A guard that acts without an organization (investor portal, person in charge, session only) says so.
		...(organization ? {} : { 'x-organization-scoped': false }),
	};
}

/** `detail.security` for a route protected by one of {@link EXTERNAL_SECURITY_SCHEMES}. */
export function securityDoc(scheme: keyof typeof EXTERNAL_SECURITY_SCHEMES) {
	return { security: [{ [scheme]: [] as string[] }] };
}

/**
 * Where hand-written parameters live in a route's `detail`.
 *
 * @remarks
 * `@elysia/openapi` REPLACES `detail.parameters` with the parameters it builds
 * from the route's Elysia schemas whenever there is at least one (every
 * `/:id` route has one), so parameters written there vanish. This extension
 * key survives; `openApiPlugin` (`openapi-plugin.ts`) merges it into
 * `parameters` when the document is served.
 */
export const EXTRA_PARAMETERS_KEY = 'x-parameters';

/** A parameter as the helpers below write it. */
export type TParameterDoc = {
	name: string;
	in: 'path' | 'query' | 'header';
	required: boolean;
	schema: TJsonSchema;
	description?: string;
};

/**
 * `detail` fields for query parameters a handler parses with zod
 * (one parameter per property of the object schema; repeatable arrays are
 * `?key=a&key=b`).
 */
export function queryDoc(schema: z.ZodObject) {
	const json = inputJsonSchema(schema) as { properties?: Record<string, TJsonSchema>; required?: string[] };
	return {
		[EXTRA_PARAMETERS_KEY]: Object.entries(json.properties ?? {}).map(([name, property]): TParameterDoc => ({
			name,
			in: 'query' as const,
			required: json.required?.includes(name) ?? false,
			schema: property,
			...(typeof property.description === 'string' ? { description: property.description } : {}),
		})),
	};
}

/** `detail` fields for the path parameters (`/payments/:id`) a handler parses with zod. */
export function paramsDoc(schema: z.ZodObject) {
	const json = inputJsonSchema(schema) as { properties?: Record<string, TJsonSchema> };
	return {
		[EXTRA_PARAMETERS_KEY]: Object.entries(json.properties ?? {}).map(([name, property]): TParameterDoc => ({
			name,
			in: 'path',
			required: true,
			schema: property,
			...(typeof property.description === 'string' ? { description: property.description } : {}),
		})),
	};
}

/** A success that is a file or a redirect rather than the JSON envelope. */
export type TRawSuccess = { raw: { status: 200 | 302; description: string; contentType?: string } };

/** What {@link routeDoc} documents about one route. */
export type TRouteDocOptions = {
	/**
	 * ADR-0034 (BE-5-4): offer this route to outside programs. The value is the
	 * operation id; the route appears in `/integrations/api-docs/openapi.json`
	 * (with `x-exposed: true` and its permission) and can become an MCP tool.
	 */
	exposed?: string;
	/** One line, imperative: "Create a draft payment". Shown in the operation list. */
	summary: string;
	/**
	 * What the route does beyond the summary: status transitions, side effects,
	 * who may call it, rules that make it fail. Markdown.
	 */
	description: string;
	/** The `erp.permission` list of the route; printed in the description (a test keeps it equal to the guard's). */
	permission?: readonly string[];
	/** Path parameters, the schema the handler `parse`s `params` with. */
	params?: z.ZodObject;
	/** Query parameters, the schema the handler `parse`s `query` with. */
	query?: z.ZodObject;
	/** JSON body, the schema the handler `parse`s `body` with. */
	body?: z.ZodType;
	/**
	 * Also lists `multipart/form-data` for `body` (the JSON as text in `payload`);
	 * `filesField` names the file field (`receipt_<n>` = one field per row);
	 * `only: true` when the route accepts the form and NOT plain JSON.
	 */
	multipart?: { filesField?: string; filesDescription?: string; only?: boolean };
	/** The handler accepts a missing body (`body ?? {}`): the request body is documented as not required. */
	bodyOptional?: boolean;
	/**
	 * A file upload (`multipart/form-data`, no JSON body): the file field, and
	 * optionally the other form fields (a zod object the handler parses).
	 */
	upload?: { field: string; multiple?: boolean; description?: string; fields?: z.ZodObject; /** The file may be left out (the other form fields are enough). */ optional?: boolean };
	/** Schema of `data` (of one row when `paginated`), or a file/redirect success. */
	response: z.ZodType | TRawSuccess;
	/** `data` is a list wrapped with `pagination` (`okPaginated`). */
	paginated?: boolean;
	/** Success status when not 200 (`created`). */
	status?: 200 | 201;
	/** What the success means, when more than "Success". */
	successDescription?: string;
	/** Error statuses besides 400 and 500: a list, or a map of status to what it means here. */
	errors?: TErrorStatuses;
};

/**
 * Everything `/docs` shows about one route, in one spread:
 * `detail: routeDoc({ summary, description, params, query, body, response, errors })`.
 *
 * @remarks
 * Request: `params`, `query` and `body` are the SAME zod schemas the handler
 * parses with, so the document cannot drift from the validation. Response:
 * the standard envelope around `data`, plus the error envelope for 400, 500
 * and `errors`; a route with path params also answers 404 unless `errors` says
 * otherwise. Guard-derived parts (credential, headers, 401, 403) come from the
 * macro, not from here.
 */
export function routeDoc(options: TRouteDocOptions) {
	const { summary, params, query, body, response, permission = [] } = options;
	const description = permission.length
		? `${options.description}\n\nRequires permission: ${permission.map((p) => `\`${p}\``).join(', ')}.`
		: options.description;
	const parameters = [...(params ? paramsDoc(params)[EXTRA_PARAMETERS_KEY] : []), ...(query ? queryDoc(query)[EXTRA_PARAMETERS_KEY] : [])];
	const errors: TErrorStatuses = options.errors ?? (params ? [404] : []);

	const responses =
		'raw' in response
			? rawResponseDoc(response.raw, errors).responses
			: responseDoc(response, {
					status: options.status,
					paginated: options.paginated,
					description: options.successDescription,
					errors,
				}).responses;

	return {
		summary,
		description,
		...(options.exposed ? { operationId: options.exposed, 'x-exposed': true, 'x-permission': [...permission] } : {}),
		...(parameters.length > 0 ? { [EXTRA_PARAMETERS_KEY]: parameters } : {}),
		...(body
			? {
					requestBody: {
						...requestBodyDoc(
							body,
							options.multipart
								? {
										multipart: true,
										filesField: options.multipart.filesField,
										filesDescription: options.multipart.filesDescription,
										multipartOnly: options.multipart.only,
									}
								: {},
						).requestBody,
						required: !options.bodyOptional,
					},
				}
			: {}),
		...(options.upload ? uploadBodyDoc(options.upload) : {}),
		responses,
	};
}

/** `requestBody` of a file upload: `multipart/form-data` with the file field and any other form fields. */
function uploadBodyDoc(upload: NonNullable<TRouteDocOptions['upload']>): {
	requestBody: { required: boolean; content: Record<string, { schema: TJsonSchema }> };
} {
	const file: TJsonSchema = { type: 'string', format: 'binary', ...(upload.description ? { description: upload.description } : {}) };
	const fields = upload.fields ? (inputJsonSchema(upload.fields) as { properties?: Record<string, TJsonSchema>; required?: string[] }) : {};
	return {
		requestBody: {
			required: true,
			content: {
				'multipart/form-data': {
					schema: {
						type: 'object',
						properties: { [upload.field]: upload.multiple ? { type: 'array', items: file } : file, ...(fields.properties ?? {}) },
						required: [...(upload.optional ? [] : [upload.field]), ...(fields.required ?? [])],
					},
				},
			},
		},
	};
}

/**
 * `detail` of a print-view data route (`…/public/v1/render/…`): opened only by
 * the ERP's own PDF renderer with a short-lived `token`. `parts` names the
 * objects of `data` and what each holds (a key ending in `?` may be null);
 * they are the same shapes the staff screens read, so they are not repeated here.
 */
export function renderDoc(description: string, parts: Record<string, string>, extraQuery?: z.ZodObject, summary?: string) {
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
		// The first sentence of the description unless a summary is given.
		summary: summary ?? (description.split(/(?<=\.)\s|:\s/)[0] ?? description).replace(/\.$/, '').slice(0, 90),
		description,
		...securityDoc('renderToken'),
		...(extraQuery ? queryDoc(extraQuery) : {}),
		...responseDoc(data, { errors: [404] }),
	};
}
