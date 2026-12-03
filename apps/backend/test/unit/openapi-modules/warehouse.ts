import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 7: warehouses, storages, persons in charge and organization links. */
export const warehouse: TOpenApiModule = {
	name: 'warehouse',
	load: async () => {
		const { WarehouseController } = await import('../../../src/app/warehouse/controllers/warehouse.controller');
		const { WarehouseCodeNumberingController } = await import('../../../src/app/warehouse/controllers/code-numbering.controller');
		return [
			WarehouseController.plugin(),
			WarehouseController.linkedPlugin(),
			WarehouseCodeNumberingController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
