import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import { type IWarehousePicResolver, WAREHOUSE_PIC_RESOLVER_TOKEN } from '@authorization/warehouse-pic-resolver';
import { narrowWarehouses, readableWarehouseIds } from '@authorization/warehouse-read-scope';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { okPaginated } from '@http/response';
import { productStockUnitQuerySchema, stockUnitRowSchema, type TStockUnitView } from '@shared/units/stock-unit.contract';
import { PRODUCT_UNIT_SERVICE_TOKEN } from '../constants/di';
import type { ProductUnitService } from '../services/product-unit.service';

/** `/docs` must match what the unit service returns. */
export type TProductStockUnitDocs = [AssertDoc<DocFits<TStockUnitView, typeof stockUnitRowSchema>>];

/**
 * `GET /products/units` (BE-8-2, ERP-0297): product units across models.
 *
 * @remarks
 * HTTP only. Mounted before `ProductController` so the static `/units`
 * segment is never read as a product id. The caller's warehouse scope and
 * the cost flag are decided here from the guard-resolved context.
 */
export class ProductStockUnitController {
	static plugin() {
		const units = container.resolve<ProductUnitService>(PRODUCT_UNIT_SERVICE_TOKEN);
		const resolver = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const pic = container.resolve<IWarehousePicResolver>(WAREHOUSE_PIC_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			resolver.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), { product: ['read_cost'] });

		return domainPlugin({ name: 'product-stock-units', prefix: '/products', tags: ['Product'], guards: 'erp' }).get(
			'/units',
			async ({ query, erp }) => {
				const { storageWarehouseId, productModelId, ...filter } = productStockUnitQuerySchema.parse(query);
				return okPaginated(
					await units.listStock(
						{
							...filter,
							modelId: productModelId,
							warehouseIds: narrowWarehouses(await readableWarehouseIds(erp, pic), storageWarehouseId),
						},
						await canSeeCost(erp),
					),
				);
			},
			{
				erp: { permission: ['stock:read'] },
				detail: routeDoc({
					summary: 'List product units across products',
					description:
						'One page of product units (one row per unit) across every product model, for the Stock page and the warehouse detail: serial number, model name, SKU and cover, status, storage warehouse and bin with names, procurement date, supplier warranty end and own cost. `status` defaults to `in_stock`. Filter by `storageWarehouseId`, `productModelId`, `categoryId`, `binId`, `search` (serial number, model name, SKU); sortable by serial number, model name or `acquiredOn`. A person in charge of warehouses sees only the units in those warehouses (an application admin, or a `stock:read` holder in charge of none, sees every warehouse). `unitCost` is `null` without `product:read_cost`.',
					permission: ['stock:read'],
					query: productStockUnitQuerySchema,
					response: stockUnitRowSchema,
					paginated: true,
					errors: { 422: 'Unknown `status` (`product.ruleViolation`)' },
				}),
			},
		);
	}
}
