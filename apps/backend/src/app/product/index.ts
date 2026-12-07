import Elysia from 'elysia';

import { ProductCodeNumberingController } from './controllers/code-numbering.controller';
import { ProductCategoryController } from './controllers/product-category.controller';
import { ProductController } from './controllers/product.controller';
import { ProductUnitController } from './controllers/product-unit.controller';
import { ProductStockUnitController } from './controllers/product-stock-unit.controller';
import { ProductListingController } from './controllers/product-listing.controller';
import { PublicCatalogController } from './controllers/public-catalog.controller';

export { registerProduct } from './container';

/**
 * Elysia instance mounting every product controller.
 *
 * @remarks
 * Route order matters: `ProductController` owns `/products` and the static
 * `/products/public/...` server-to-server catalog path must be mounted before
 * any `/products/:id` handler can shadow it, so the public catalog comes
 * before the admin listing and CRUD routes.
 */
export function productModule() {
	return new Elysia({ name: 'product' })
		// Static `/code-numberings` routes: settings of this module's series.
		.use(ProductCodeNumberingController.plugin())
		// Server-to-server website API (API-key guard, no session): the primary
		// URL at `/products/public/v1/catalog`.
		.use(PublicCatalogController.plugin())
		.use(ProductListingController.plugin())
		.use(ProductCategoryController.plugin())
		// BE-8-2: static `/products/units` before `ProductController`'s `/products/:id`.
		.use(ProductStockUnitController.plugin())
		.use(ProductController.plugin())
		// ADR-0036: the units of a product model are this module's table.
		.use(ProductUnitController.plugin());
}
