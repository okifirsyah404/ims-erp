/**
 * The `/docs` plugin: `@elysia/openapi` plus the one fix-up its output needs.
 *
 * @remarks
 * `@elysia/openapi` builds each operation's `parameters` from the route's
 * Elysia schemas and overwrites whatever `detail.parameters` held. Every
 * route here validates with an explicit zod `parse` in the handler (no Elysia
 * schema), so the path, query and header parameters the helpers in
 * `openapi.ts` describe would be lost on any route with a `:param`. The
 * helpers write them to {@link EXTRA_PARAMETERS_KEY} instead, and
 * {@link finalizeOpenApi} merges them into `parameters` before the document
 * is served.
 */
import openapi from '@elysia/openapi';
import { Elysia } from 'elysia';
import { componentSchemas, EXTRA_PARAMETERS_KEY, GUARD_RESPONSES_KEY, type TParameterDoc } from './openapi';

type TResponse = { description?: string } & Record<string, unknown>;
type TOperation = {
	parameters?: TParameterDoc[];
	responses?: Record<string, TResponse>;
	[EXTRA_PARAMETERS_KEY]?: TParameterDoc[];
	[GUARD_RESPONSES_KEY]?: Record<string, TResponse>;
} & Record<string, unknown>;

/** The route's own response for a status wins; a route-specific 403 keeps the guard's meaning as a note. */
function mergeGuardResponses(responses: Record<string, TResponse> = {}, guard: Record<string, TResponse>) {
	const merged = { ...guard, ...responses };
	const own = responses['403'];
	if (own?.description && guard['403']?.description && own.description !== guard['403'].description) {
		merged['403'] = { ...own, description: `${own.description}. Otherwise: ${guard['403'].description}.` };
	}
	return merged;
}
type TDocument = { paths?: Record<string, Record<string, TOperation>>; components?: unknown } & Record<string, unknown>;

/** Memo: the plugin returns the same object until a route is added. */
const finalized = new WeakMap<object, TDocument>();

/**
 * Merges every operation's extra parameters into its `parameters`.
 *
 * @remarks
 * A parameter present in both (the path param the plugin derived from the
 * URL) keeps the plugin's fields and gains the helper's (`format`,
 * `description`). Keyed by `in` + `name`. Returns a new document; the input is
 * not changed.
 */
export function finalizeOpenApi(document: TDocument): TDocument {
	const memo = finalized.get(document);
	if (memo) return memo;

	const paths = Object.fromEntries(
		Object.entries(document.paths ?? {}).map(([path, item]) => [
			path,
			Object.fromEntries(
				Object.entries(item).map(([method, operation]) => {
					const { [EXTRA_PARAMETERS_KEY]: extra, [GUARD_RESPONSES_KEY]: guard, ...rest } = operation;
					if (!extra && !guard) return [method, operation];
					const merged = new Map<string, TParameterDoc>();
					for (const parameter of [...(rest.parameters ?? []), ...(extra ?? [])]) {
						const key = `${parameter.in}:${parameter.name}`;
						merged.set(key, { ...merged.get(key), ...parameter });
					}
					return [
						method,
						{
							...rest,
							...(merged.size > 0 ? { parameters: [...merged.values()] } : {}),
							...(guard ? { responses: mergeGuardResponses(rest.responses, guard) } : {}),
						},
					];
				}),
			),
		]),
	);
	const components = (document.components ?? {}) as { schemas?: Record<string, unknown> } & Record<string, unknown>;
	const result = { ...document, components: { ...components, schemas: { ...components.schemas, ...componentSchemas() } }, paths };
	finalized.set(document, result);
	return result;
}

/** Documentation options of `@elysia/openapi` (`info`, `tags`, `components`, `paths`, …). */
type TDocumentation = NonNullable<NonNullable<Parameters<typeof openapi>[0]>['documentation']>;

/**
 * Mounts the API reference at `/docs` and the OpenAPI JSON at `/docs/json`.
 *
 * @param documentation - The static part of the document (`app.ts`)
 */
export function openApiPlugin(documentation: TDocumentation) {
	return new Elysia({ name: 'openapi-docs' })
		.onAfterHandle({ as: 'global' }, ({ path, response }) =>
			path === '/docs/json' && response && typeof response === 'object' ? (finalizeOpenApi(response as TDocument) as never) : undefined,
		)
		.use(openapi({ path: '/docs', documentation }));
}
