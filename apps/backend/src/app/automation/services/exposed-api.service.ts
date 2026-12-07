import { internalFetch } from '@http/internal-handler';

/** One exposed operation, as the API docs page and the MCP server see it. */
export type TExposedOperation = {
	operationId: string;
	method: string;
	path: string;
	/** OpenAPI tag, e.g. `Sales`: the module group. */
	module: string;
	summary: string;
	description: string;
	permission: string[];
	kind: 'read' | 'write';
	parameters: { name: string; in: 'path' | 'query'; required: boolean; schema: unknown; description?: string }[];
	requestBody: unknown | null;
};

type TOpenApiOperation = {
	operationId?: string;
	summary?: string;
	description?: string;
	tags?: string[];
	'x-exposed'?: boolean;
	'x-permission'?: string[];
	parameters?: { name: string; in: string; required?: boolean; schema?: unknown; description?: string }[];
	requestBody?: { content?: Record<string, { schema?: unknown }> };
} & Record<string, unknown>;
type TOpenApiDocument = {
	info?: Record<string, unknown>;
	paths?: Record<string, Record<string, TOpenApiOperation>>;
	components?: { schemas?: Record<string, unknown> } & Record<string, unknown>;
} & Record<string, unknown>;

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** Text every exposed document and MCP session starts with (ADR-0034 Q25, Q30). */
export const EXPOSED_API_INSTRUCTIONS =
	"This API only serves the company's own business data and actions (quotations, invoices, customers, products, business events). Authenticate with a personal API key (`Authorization: Bearer epk_…`): it acts as its creator, with the creator's current permissions cut down to the key scope. Quotations change only through revisions; a submitted revision needs the owner's approval before it can be sent, and an approved or sent quotation is never edited by an API key. Invoices are final and cannot be created or issued through this API.";

/** Inlines `#/components/schemas/X` references, so MCP clients get self-contained schemas. */
export function dereference(schema: unknown, components: Record<string, unknown>, depth = 0): unknown {
	if (depth > 8 || schema === null || typeof schema !== 'object') return schema;
	if (Array.isArray(schema)) return schema.map((item) => dereference(item, components, depth + 1));
	const record = schema as Record<string, unknown>;
	const ref = record.$ref;
	if (typeof ref === 'string' && ref.startsWith('#/components/schemas/')) {
		return dereference(components[ref.slice('#/components/schemas/'.length)] ?? {}, components, depth + 1);
	}
	return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, dereference(value, components, depth + 1)]));
}

/**
 * The routes offered to outside programs (ADR-0034, BE-5-4): every operation
 * marked `exposed` in its route documentation. The full `/docs` stays the
 * internal reference.
 */
export class ExposedApiService {
	private cache: { document: TOpenApiDocument; operations: TExposedOperation[] } | null = null;

	constructor(private readonly fetchApp: (request: Request) => Promise<Response> = internalFetch) {}

	private async load(): Promise<{ document: TOpenApiDocument; operations: TExposedOperation[] }> {
		if (this.cache) return this.cache;
		const response = await this.fetchApp(new Request('http://internal/docs/json'));
		const full = (await response.json()) as TOpenApiDocument;
		const components = full.components?.schemas ?? {};
		const paths: Record<string, Record<string, TOpenApiOperation>> = {};
		const operations: TExposedOperation[] = [];
		for (const [path, item] of Object.entries(full.paths ?? {})) {
			for (const method of METHODS) {
				const operation = item[method];
				if (!operation?.['x-exposed'] || !operation.operationId) continue;
				(paths[path] ??= {})[method] = operation;
				const body = operation.requestBody?.content?.['application/json']?.schema;
				operations.push({
					operationId: operation.operationId,
					method: method.toUpperCase(),
					path,
					module: operation.tags?.[0] ?? 'General',
					summary: operation.summary ?? operation.operationId,
					description: operation.description ?? '',
					permission: operation['x-permission'] ?? [],
					kind: method === 'get' ? 'read' : 'write',
					parameters: (operation.parameters ?? [])
						.filter((parameter) => parameter.in === 'path' || parameter.in === 'query')
						.map((parameter) => ({
							name: parameter.name,
							in: parameter.in as 'path' | 'query',
							required: parameter.in === 'path' || !!parameter.required,
							schema: dereference(parameter.schema ?? { type: 'string' }, components),
							...(parameter.description ? { description: parameter.description } : {}),
						})),
					requestBody: body ? dereference(body, components) : null,
				});
			}
		}
		const document: TOpenApiDocument = {
			...full,
			info: { ...(full.info ?? {}), title: 'ERP API for integrations', description: EXPOSED_API_INSTRUCTIONS },
			paths,
		};
		this.cache = { document, operations };
		return this.cache;
	}

	/** The filtered OpenAPI document (`x-exposed` operations only). */
	async document(): Promise<Record<string, unknown>> {
		return (await this.load()).document;
	}

	async operations(): Promise<TExposedOperation[]> {
		return (await this.load()).operations;
	}

	/** JSON Schema of an MCP tool's arguments: path/query parameters plus `body`. */
	static inputSchema(operation: TExposedOperation): Record<string, unknown> {
		const properties: Record<string, unknown> = {};
		const required: string[] = [];
		for (const parameter of operation.parameters) {
			properties[parameter.name] = { ...(parameter.schema as object), ...(parameter.description ? { description: parameter.description } : {}) };
			if (parameter.required) required.push(parameter.name);
		}
		if (operation.requestBody) {
			properties.body = operation.requestBody;
			required.push('body');
		}
		return { type: 'object', properties, ...(required.length ? { required } : {}) };
	}

	/**
	 * Replays a tool call as the HTTP request of its route, with the caller's
	 * own headers: permission, key scope, ownership and audit apply unchanged.
	 */
	async call(operation: TExposedOperation, args: Record<string, unknown>, headers: Headers): Promise<{ status: number; body: unknown }> {
		let path = operation.path;
		const query = new URLSearchParams();
		for (const parameter of operation.parameters) {
			const value = args[parameter.name];
			if (value === undefined || value === null || value === '') continue;
			if (parameter.in === 'path') path = path.replace(`{${parameter.name}}`, encodeURIComponent(String(value)));
			else query.set(parameter.name, String(value));
		}
		const forwarded = new Headers({ accept: 'application/json' });
		for (const name of ['authorization', 'x-organization-id', 'accept-language', 'user-agent']) {
			const value = headers.get(name);
			if (value) forwarded.set(name, value);
		}
		const hasBody = operation.method !== 'GET' && args.body !== undefined;
		if (hasBody) forwarded.set('content-type', 'application/json');
		const response = await this.fetchApp(
			new Request(`http://internal${path}${query.size ? `?${query}` : ''}`, {
				method: operation.method,
				headers: forwarded,
				body: hasBody ? JSON.stringify(args.body) : undefined,
			}),
		);
		const text = await response.text();
		let body: unknown = text;
		try {
			body = JSON.parse(text);
		} catch {
			// Non-JSON answers (rare) are returned as text.
		}
		return { status: response.status, body };
	}
}
