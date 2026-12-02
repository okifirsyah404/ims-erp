import { container } from 'tsyringe';
import { z } from 'zod';
import type { ErpContext } from '@authorization/elysia-auth';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, noContent, ok, okPaginated } from '@http/response';
import {
	itemCategoryCreateSchema,
	itemCategoryListQuerySchema,
	itemCategoryUpdateSchema,
	itemIdParamSchema,
} from '../contracts/item.contract';
import { itemCategorySchema } from '../contracts/item-response.contract';
import { ITEM_CATEGORY_SERVICE_TOKEN } from '../constants/di';
import type { TItemCategorySelect } from '@drizzle/schemas/inventory.schema';
import type {
	ItemCategoryService,
} from '../services/item-category.service';
import type { TAuditActor } from '@shared/audit';

/** `/docs` must match what the category service returns. */
export type TItemCategoryDocs = [AssertDoc<DocFits<TItemCategorySelect, typeof itemCategorySchema>>];

const NOT_FOUND = 'Category not found or archived (`assets.categoryNotFound`)';
const noData = z.null().describe('No payload');

/**
 * Audit actor derived from the guard-resolved session and request headers,
 * never from client input (house pattern).
 */
function auditActor(erp: ErpContext, request: Request): TAuditActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * REST controller for item (asset) categories.
 *
 * @remarks
 * Categories are master data gating asset creation, so writes need
 * `asset:create`/`asset:update` — reads need only `asset:read` (D16, no
 * new grants).
 */
export class ItemCategoryController {
	/** Builds the Elysia plugin mounting `/inventory/item-categories`. */
	static plugin() {
		const categoryService = container.resolve<ItemCategoryService>(
			ITEM_CATEGORY_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'inventory-item-categories',
			prefix: '/inventory/item-categories',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await categoryService.paginate({
							...itemCategoryListQuerySchema.parse(query),
							organizationId: erp.organizationId,
						}),
					),
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'List asset categories',
						description: 'One page of the asset categories of the active organization. Archived categories are left out unless `includeArchived=true`.',
						permission: ['asset:read'],
						query: itemCategoryListQuerySchema,
						response: itemCategorySchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/:id',
				async ({ params }) =>
					ok(
						await categoryService.getCategory(
							itemIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'Get an asset category',
						description: 'One asset category with its default depreciation rule.',
						permission: ['asset:read'],
						params: itemIdParamSchema,
						response: itemCategorySchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const parsed = itemCategoryCreateSchema.parse(body);
					return status(
						201,
						created(
							await categoryService.createCategory(
								{
									...parsed,
									organizationId: erp.organizationId,
								},
								auditActor(erp, request),
							),
						),
					);
				},
				{
					erp: { permission: ['asset:create'] },
					detail: routeDoc({
						summary: 'Create an asset category',
						description:
							'Creates a category in the active organization (the `organizationId` of the body is ignored; the session decides). The code must be unused in the organization. Audited.',
						permission: ['asset:create'],
						body: itemCategoryCreateSchema,
						status: 201,
						response: itemCategorySchema,
						successDescription: 'The created category',
						errors: {
							404: 'The parent category does not exist (`assets.categoryNotFound`)',
							409: 'A category with this code already exists (`assets.categoryCodeTaken`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) =>
					ok(
						await categoryService.updateCategory(
							itemIdParamSchema.parse(params).id,
							itemCategoryUpdateSchema.parse(body),
							auditActor(erp, request),
						),
					),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Update an asset category',
						description:
							'Changes a category. A new parent must not be the category itself or one of its descendants and the tree stays at most 3 levels deep. At least one field is required. Audited with a before/after snapshot.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						body: itemCategoryUpdateSchema,
						response: itemCategorySchema,
						errors: {
							404: `${NOT_FOUND}; or the new parent does not exist (\`assets.categoryNotFound\`)`,
							422: 'The parent is the category itself, one of its descendants, or would make the tree deeper than 3 levels (`assets.ruleViolation`, rule `category_parent_self`, `category_parent_cycle` or `category_depth_exceeded`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) => {
					await categoryService.archiveCategory(
						itemIdParamSchema.parse(params).id,
						auditActor(erp, request),
					);
					return noContent();
				},
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Archive an asset category',
						description: 'Soft-deletes the category (rows are never hard-deleted). Assets that already use it keep the reference. Audited.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						response: noData,
						errors: { 404: NOT_FOUND },
					}),
				},
			);
	}
}
