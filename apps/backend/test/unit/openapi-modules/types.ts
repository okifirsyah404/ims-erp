import type { Elysia } from 'elysia';

/**
 * One documented module of the OpenAPI coverage test
 * (`test/unit/openapi-coverage.test.ts`).
 *
 * @remarks
 * Each module has its own file in this folder so phases can be worked on side
 * by side. The coverage test patches `container.resolve` to hand every
 * controller an empty service double, so `load` only mounts plugins.
 */
export type TOpenApiModule = {
	/** Module name; `OPENAPI_MODULES=tax,sale` limits a run to these. */
	name: string;
	/** Mounts every controller of the module (`Controller.plugin()`). */
	load: () => Promise<Elysia[]>;
	/** `<method> <path>` (path as `/x/{id}`) of POST/PUT/PATCH routes that take no body. */
	noBody?: readonly string[];
};
