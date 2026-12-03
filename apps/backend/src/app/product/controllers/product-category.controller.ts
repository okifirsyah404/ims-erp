import { container } from 'tsyringe';
import type { TProductCategorySelect } from '@drizzle/schemas/product.schema';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok } from '@http/response';
import { PRODUCT_CATEGORY_SERVICE_TOKEN } from '../constants/di';
import {
	createProductCategorySchema,
	productCategoryListQuerySchema,
	updateProductCategorySchema,
} from '../contracts/product-category.contract';
import { productCategorySchema } from '../contracts/product-response.contract';
import { idParamSchema } from '../contracts/product.contract';

/** `/docs` must match the category row the service returns. */
export type TProductCategoryDocs = [AssertDoc<DocFits<TProductCategorySelect, typeof productCategorySchema>>];

const NOT_FOUND = 'The category does not exist or is archived (`product.categoryNotFound`)';

/**
 * REST controller for product categories (`/product-categories`).
 *
 * @remarks
 * HTTP concerns only. Categories ride the product master's permissions:
 * `product:read` to list, `product:create|update|archive` to manage.
 */
export class ProductCategoryController {
	static plugin() {
		const service = container.resolve(PRODUCT_CATEGORY_SERVICE_TOKEN);

		return domainPlugin({
			name: 'product-categories',
			prefix: '/product-categories',
			tags: ['Product'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query }) =>
					ok(await service.list(productCategoryListQuerySchema.parse(query).includeInactive)),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List product categories',
						description:
							'The live product categories ordered for pickers (not paginated); inactive ones are hidden unless `includeInactive` is `true`. Categories are one level and company-wide.',
						permission: ['product:read'],
						query: productCategoryListQuerySchema,
						response: productCategorySchema.array(),
					}),
				},
			)
			.post(
				'',
				async ({ body, status }) =>
					status(201, created(await service.create(createProductCategorySchema.parse(body)))),
				{
					erp: { permission: ['product:create'] },
					detail: routeDoc({
						summary: 'Create a product category',
						description:
							'Creates a company-wide category. The slug (lower-case kebab) must be free among live categories and cannot be changed afterwards, because the public website links to it.',
						permission: ['product:create'],
						body: createProductCategorySchema,
						response: productCategorySchema,
						status: 201,
						successDescription: 'The new category',
						errors: { 409: 'A live category already uses this slug (`product.categorySlugTaken`)' },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body }) =>
					ok(await service.update(idParamSchema.parse(params).id, updateProductCategorySchema.parse(body))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a product category',
						description:
							'Changes the sent fields of a live category (name, short name, sort order, description, active flag). The slug is fixed and rejected if sent.',
						permission: ['product:update'],
						params: idParamSchema,
						body: updateProductCategorySchema,
						response: productCategorySchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params }) => ok(await service.archive(idParamSchema.parse(params).id)),
				{
					erp: { permission: ['product:archive'] },
					detail: routeDoc({
						summary: 'Archive a product category',
						description:
							'Soft-deletes a live category and answers the archived row. Refused while live products still use it: deactivate it instead to stop offering it.',
						permission: ['product:archive'],
						params: idParamSchema,
						response: productCategorySchema,
						successDescription: 'The archived category (`deletedAt` is set)',
						errors: {
							404: NOT_FOUND,
							409: 'Live products still use the category (`product.categoryHasProducts`; `errors[0].params.count` says how many)',
						},
					}),
				},
			);
	}
}
