import { container } from 'tsyringe';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { COMPONENT_CATEGORY_SERVICE_TOKEN } from '../constants/di';
import {
	catalogCategoryListQuerySchema,
	catalogCategorySchema,
	createCatalogCategorySchema,
	updateCatalogCategorySchema,
} from '../contracts/catalog-category.contract';
import type { TCatalogCategory } from '../contracts/catalog-category.repository.interface';
import { idParamSchema } from '../contracts/pagination.contract';
import type { ComponentCategoryService } from '../services/catalog-category.service';

/** `/docs` must match the category row the services return (both category controllers). */
export type TCatalogCategoryDocs = [AssertDoc<DocFits<TCatalogCategory, typeof catalogCategorySchema>>];

const NOT_FOUND = 'The category does not exist or is archived (`inventory.categoryNotFound`)';
const NAME_TAKEN = 'A live category of this catalog already has the name (`inventory.categoryNameTaken`)';

/**
 * REST controller of the component categories (`/inventory/component-categories`, BE-9-3).
 *
 * @remarks
 * HTTP only; the shape of `/product-categories` plus pagination. Guards follow
 * the catalog grants: `product:read|create|update|archive`.
 */
export class ComponentCategoryController {
	static plugin() {
		const service = container.resolve<ComponentCategoryService>(COMPONENT_CATEGORY_SERVICE_TOKEN);

		return domainPlugin({
			name: 'inventory-component-categories',
			prefix: '/inventory/component-categories',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get('', async ({ query }) => okPaginated(await service.paginate(catalogCategoryListQuerySchema.parse(query))), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'List component categories',
					description: 'One page of the live component categories (company-wide, one level). `search` matches the name, `isActive` filters, default order is `sortOrder` then name.',
					permission: ['product:read'],
					query: catalogCategoryListQuerySchema,
					response: catalogCategorySchema,
					paginated: true,
				}),
			})
			.post(
				'',
				async ({ body, status }) => status(201, created(await service.create(createCatalogCategorySchema.parse(body)))),
				{
					erp: { permission: ['product:create'] },
					detail: routeDoc({
						summary: 'Create a component category',
						description: 'Creates a company-wide component category; the name must be free among the live component categories (case-insensitive).',
						permission: ['product:create'],
						body: createCatalogCategorySchema,
						response: catalogCategorySchema,
						status: 201,
						successDescription: 'The new category',
						errors: { 409: NAME_TAKEN },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body }) =>
					ok(await service.update(idParamSchema.parse(params).id, updateCatalogCategorySchema.parse(body))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a component category',
						description: 'Changes the sent fields of a live component category (name, short name, sort order, description, active flag).',
						permission: ['product:update'],
						params: idParamSchema,
						body: updateCatalogCategorySchema,
						response: catalogCategorySchema,
						errors: { 404: NOT_FOUND, 409: NAME_TAKEN },
					}),
				},
			)
			.delete('/:id', async ({ params }) => ok(await service.archive(idParamSchema.parse(params).id)), {
				erp: { permission: ['product:archive'] },
				detail: routeDoc({
					summary: 'Archive a component category',
					description: 'Soft-deletes a live component category and answers the archived row. Refused while live components still use it: deactivate it instead.',
					permission: ['product:archive'],
					params: idParamSchema,
					response: catalogCategorySchema,
					successDescription: 'The archived category (`deletedAt` is set)',
					errors: {
						404: NOT_FOUND,
						409: 'Live components still use the category (`inventory.categoryInUse`; `errors[0].params.count` says how many)',
					},
				}),
			});
	}
}
