import type { Elysia } from 'elysia';
import type { TOpenApiModule } from './types';

/** OpenAPI phase 8: products, categories, listings and the public catalog. */
export const product: TOpenApiModule = {
	name: 'product',
	load: async () => {
		const { ProductController } = await import('../../../src/app/product/controllers/product.controller');
		const { ProductCategoryController } = await import('../../../src/app/product/controllers/product-category.controller');
		const { ProductListingController } = await import('../../../src/app/product/controllers/product-listing.controller');
		const { PublicCatalogController } = await import('../../../src/app/product/controllers/public-catalog.controller');
		const { ProductCodeNumberingController } = await import('../../../src/app/product/controllers/code-numbering.controller');
		const { ProductUnitController } = await import('../../../src/app/product/controllers/product-unit.controller');
		const { ProductStockUnitController } = await import('../../../src/app/product/controllers/product-stock-unit.controller');
		return [
			ProductStockUnitController.plugin(),
			ProductController.plugin(),
			ProductCategoryController.plugin(),
			ProductListingController.plugin(),
			PublicCatalogController.plugin(),
			ProductCodeNumberingController.plugin(),
			ProductUnitController.plugin(),
		] as Elysia[];
	},
	/** `<method> <path>` of POST/PUT/PATCH routes that take no body. */
	noBody: [],
};
