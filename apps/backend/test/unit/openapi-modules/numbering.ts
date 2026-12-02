import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** The shared numbering controller factory (OpenAPI phase 1); each module's thin wrapper is covered with its module. */
export const numbering: TOpenApiModule = {
	name: 'numbering',
	load: async () => {
		const { codeNumberingController } = await import('../../../src/shared/numbering/controller');
		return [
			codeNumberingController({ name: 'doc-sale-code-numbering', prefix: '/sales', tag: 'Sale', service: {} as never }),
			codeNumberingController({ name: 'doc-warehouse-code-numbering', prefix: '/warehouses', tag: 'Warehouse', service: {} as never, appAdminOnly: true }),
		] as Elysia[];
	},
};
