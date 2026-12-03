/**
 * OpenAPI coverage: every route of a documented module publishes, in `/docs`,
 * what a client needs to call it (summary, description, credentials and
 * headers, path/query/body, success and error responses).
 *
 * @remarks
 * Modules are documented one phase at a time; `MODULES` lists the finished
 * ones and only grows, so a documented module cannot regress. A route that is
 * added to a listed module without its `routeDoc` fails here.
 *
 * The controllers are mounted with empty service doubles: the document is
 * built from the route declarations, no handler runs.
 */
import { beforeAll, describe, expect, mock, spyOn, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { MODULES as ALL_MODULES } from './openapi-modules';

mock.module('@providers/better-auth/auth', () => ({ auth: { api: {}, handler: () => new Response(null) } }));

type TParameter = { name?: string; in?: string; $ref?: string };
type TOperation = {
	summary?: string;
	description?: string;
	tags?: string[];
	operationId?: string;
	security?: unknown[];
	parameters?: TParameter[];
	requestBody?: { content?: Record<string, unknown> };
	responses?: Record<string, { description?: string; content?: Record<string, { schema?: { $ref?: string } }> }>;
	'x-required-permissions'?: string[];
	'x-organization-scoped'?: boolean;
};
type TDocument = {
	paths: Record<string, Record<string, TOperation>>;
	components?: { schemas?: Record<string, unknown>; securitySchemes?: Record<string, unknown> };
};

/**
 * Documented modules (`openapi-modules/`). `OPENAPI_MODULES=tax,sale` limits a
 * run to the named modules while one phase is being worked on.
 */
const only = process.env.OPENAPI_MODULES?.split(',').map((name) => name.trim()).filter(Boolean);
const MODULES = ALL_MODULES.filter((module) => !only || only.includes(module.name));

let document: TDocument;
let operations: { key: string; path: string; method: string; operation: TOperation; noBody: boolean }[];
const resolveSpy = { current: null as ReturnType<typeof spyOn> | null };

beforeAll(async () => {
	// Controllers resolve their services inside `plugin()`; hand them empty doubles.
	resolveSpy.current = spyOn(container, 'resolve').mockImplementation((() => ({})) as never);
	const { SHARED_COMPONENTS } = await import('../../src/http/openapi');

	const { openApiPlugin } = await import('../../src/http/openapi-plugin');
	let app = new Elysia().use(openApiPlugin({ components: SHARED_COMPONENTS as never }));
	const noBody = new Set<string>();
	for (const module of MODULES) {
		for (const plugin of await module.load()) app = app.use(plugin) as never;
		for (const key of module.noBody ?? []) noBody.add(key);
	}
	document = (await (await app.handle(new Request('http://localhost/docs/json'))).json()) as TDocument;
	operations = Object.entries(document.paths)
		.filter(([path]) => !path.startsWith('/docs'))
		.flatMap(([path, methods]) =>
			Object.entries(methods).map(([method, operation]) => ({
				key: `${method} ${path}`,
				path,
				method,
				operation,
				noBody: noBody.has(`${method} ${path}`),
			})),
		);
	resolveSpy.current?.mockRestore();
}, 120_000);

describe('documented modules in /docs', () => {
	test('the document is not empty', () => {
		expect(operations.length).toBeGreaterThan(0);
	});

	test('every operation has a summary, a description and a tag', () => {
		for (const { key, operation } of operations) {
			expect({ key, summary: (operation.summary ?? '').length > 0 }).toEqual({ key, summary: true });
			expect({ key, description: (operation.description ?? '').length >= 40 }).toEqual({ key, description: true });
			expect({ key, tags: (operation.tags ?? []).length > 0 }).toEqual({ key, tags: true });
		}
	});

	test('every tag a route uses is described in the API reference', async () => {
		const { API_TAGS, API_TAG_GROUPS } = await import('../../src/http/openapi-tags');
		const known = new Set(API_TAGS.map((tag) => tag.name));
		const used = new Set(operations.flatMap(({ operation }) => operation.tags ?? []));
		expect({ undescribed: [...used].filter((name) => !known.has(name)) }).toEqual({ undescribed: [] });
		// Every described tag sits in exactly one sidebar group.
		const grouped = API_TAG_GROUPS.flatMap((group) => group.tags);
		expect({ ungrouped: [...known].filter((name) => !grouped.includes(name)) }).toEqual({ ungrouped: [] });
		expect(new Set(grouped).size).toBe(grouped.length);
		expect(known.size).toBe(API_TAGS.length);
	});

	test('operationIds are unique', () => {
		const ids = operations.map(({ operation }) => operation.operationId);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test('every operation answers a success and points its errors at the shared envelope', () => {
		const envelope = document.components?.schemas?.ErrorEnvelope as { properties?: Record<string, unknown> } | undefined;
		expect(Object.keys(envelope?.properties ?? {})).toEqual(expect.arrayContaining(['requestId', 'errors', 'data']));
		for (const { key, operation } of operations) {
			const statuses = Object.keys(operation.responses ?? {});
			expect({ key, success: statuses.some((status) => /^(2|3)\d\d$/.test(status)) }).toEqual({ key, success: true });
			for (const status of ['400', '500']) {
				const ref = operation.responses?.[status]?.content?.['application/json']?.schema?.$ref;
				expect({ key, status, ref }).toEqual({ key, status, ref: '#/components/schemas/ErrorEnvelope' });
			}
		}
	});

	test('every staff operation names its credential, headers, 401 and 403', () => {
		for (const { key, operation } of operations) {
			// External entry points (render token, API keys, portal cookie) have their own credentials.
			if (!operation.security?.some((requirement) => 'sessionCookie' in (requirement as object))) continue;
			const headers = (operation.parameters ?? []).filter((parameter) => parameter.in === 'header').map((parameter) => parameter.name);
			expect({ key, acceptLanguage: headers.includes('Accept-Language') }).toEqual({ key, acceptLanguage: true });
			for (const status of ['401', '403']) {
				expect({ key, status, documented: !!operation.responses?.[status] }).toEqual({ key, status, documented: true });
			}
		}
	});

	test('the permissions a route demands are printed in its description', () => {
		for (const { key, operation } of operations) {
			for (const permission of operation['x-required-permissions'] ?? []) {
				expect({ key, permission, printed: (operation.description ?? '').includes(`\`${permission}\``) }).toEqual({
					key,
					permission,
					printed: true,
				});
			}
		}
	});

	test('every path parameter is documented', () => {
		for (const { key, path, operation } of operations) {
			for (const [, name] of path.matchAll(/\{(\w+)\}/g)) {
				const found = (operation.parameters ?? []).some((parameter) => parameter.name === name && parameter.in === 'path');
				expect({ key, name, found }).toEqual({ key, name, found: true });
			}
		}
	});

	test('routes that take a body document it; GET and DELETE do not invent one', () => {
		for (const { key, method, operation, noBody } of operations) {
			const wantsBody = (method === 'post' || method === 'put' || method === 'patch') && !noBody;
			expect({ key, requestBody: !!operation.requestBody }).toEqual({ key, requestBody: wantsBody });
		}
	});

	test('organization-scoped routes document the organization header', () => {
		for (const { key, operation } of operations) {
			// A guard that acts without an organization (investor portal, session only) marks itself `x-organization-scoped: false`.
			if (!operation['x-required-permissions'] || operation['x-organization-scoped'] === false) continue;
			const headers = (operation.parameters ?? []).filter((parameter) => parameter.in === 'header').map((parameter) => parameter.name);
			expect({ key, organization: headers.includes('x-organization-id') }).toEqual({ key, organization: true });
		}
	});

	test('the plumbing keys are merged away and a route-specific 403 survives', () => {
		for (const { key, operation } of operations) {
			expect({ key, leaked: Object.keys(operation).filter((name) => name === 'x-parameters' || name === 'x-guard-responses') }).toEqual({ key, leaked: [] });
		}
		// Only routes that name their own 403 (a self-approval or ownership rule) are checked.
		const specific = operations.filter(({ operation }) => (operation.responses?.['403']?.description ?? '').includes('. Otherwise: '));
		for (const { key, operation } of specific) {
			expect({ key, keeps: operation.responses?.['403']?.description?.endsWith('.') }).toEqual({ key, keeps: true });
		}
	});

	test('the credential a route names is registered', () => {
		expect(Object.keys(document.components?.securitySchemes ?? {})).toContain('sessionCookie');
	});
});
