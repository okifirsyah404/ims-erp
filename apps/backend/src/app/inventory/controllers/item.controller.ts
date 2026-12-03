import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import { ASSET_IMPORT_SERVICE_TOKEN } from '../constants/di';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, noContent, ok, okPaginated } from '@http/response';
import {
	createItemSchema,
	itemDeactivateSchema,
	itemIdParamSchema,
	itemListQuerySchema,
	updateItemSchema,
} from '../contracts/item.contract';
import { documentImageFrom } from '@providers/s3/document-image';
import {
	galleryCaptionFrom,
	galleryCaptionSchema,
	galleryImageParamSchema,
	galleryOrderSchema,
	type TGalleryImage,
} from '@shared/media';
import { z } from 'zod';
import { ITEM_IMAGE_SERVICE_TOKEN, ITEM_SERVICE_TOKEN } from '../constants/di';
import {
	itemGalleryImageSchema,
	itemImportResultSchema,
	itemKindsSchema,
	itemListRowSchema,
	itemRecordSchema,
	itemWithImagesSchema,
} from '../contracts/item-response.contract';
import type { ItemKind, TItemSelect } from '@drizzle/schemas/inventory.schema';
import type { TWithItemImage } from '../services/item-image.service';
import type { ItemService, TItemActor, TItemWithLocation } from '../services/item.service';

/** `/docs` must match what the item services return. */
export type TItemDocs = [
	AssertDoc<DocFits<TWithItemImage<TItemWithLocation>, typeof itemListRowSchema>>,
	AssertDoc<DocFits<TWithItemImage<TItemSelect>, typeof itemRecordSchema>>,
	AssertDoc<DocFits<ItemKind[], typeof itemKindsSchema>>,
	AssertDoc<DocFits<TImportResult, typeof itemImportResultSchema>>,
	AssertDoc<DocFits<TWithItemImage<TItemSelect> & { images: TGalleryImage[] }, typeof itemWithImagesSchema>>,
	AssertDoc<DocFits<TGalleryImage, typeof itemGalleryImageSchema>>,
];

const NOT_FOUND = 'Asset not found, archived or in another organization (`assets.assetNotFound`)';
const CATEGORY_NOT_FOUND = 'The category does not exist (`assets.categoryNotFound`)';
const IMAGE_INVALID = 'The file is missing, empty, larger than 2 MB or not an image the server can decode (`common.imageInvalid`)';
const noData = z.null().describe('No payload');

/**
 * Audit actor derived from the guard-resolved session and request headers,
 * never from client input (house pattern — mirrors user-admin.controller).
 */
function auditActor(erp: ErpContext, request: Request): TItemActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * REST controller for items - physical tool/asset units (M06, ADR-0024 Q14).
 *
 * @remarks
 * HTTP concerns only. Authorization rides the existing `asset:*` permission
 * matrix (D16) — no new grants. Delete is soft-only; deactivation carries a
 * mandatory reason (D18).
 */
export class ItemController {
	/** Builds the Elysia plugin mounting `/inventory/items`. */
	static plugin() {
		const itemService = container.resolve<ItemService>(ITEM_SERVICE_TOKEN);
		const itemImages = container.resolve(ITEM_IMAGE_SERVICE_TOKEN);

		return domainPlugin({
			name: 'inventory-items',
			prefix: '/inventory/items',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query, erp }) => {
					const page = await itemService.paginate({
						...itemListQuerySchema.parse(query),
						organizationId: erp.organizationId,
					});
					return okPaginated({ ...page, data: page.data.map((row) => itemImages.withImageUrl(row)) });
				},
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'List the asset register',
						description:
							'One page of the asset register of the active organization, each row with the name of the warehouse holding it and a short-lived cover photo URL. Archived assets are left out unless `includeArchived=true`.',
						permission: ['asset:read'],
						query: itemListQuerySchema,
						response: itemListRowSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/kinds',
				async () => ok(await itemService.listKinds()),
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'List the asset kinds',
						description: 'The closed vocabulary of asset kinds (`equipment`, `vehicle`, `tool`, `furniture`, `it`, `intangible`), for forms and filters.',
						permission: ['asset:read'],
						response: itemKindsSchema,
					}),
				},
			)
			// PH-IMPOR (NM-2): the asset register from a template, all rows or none.
			.get('/import/template', async () => xlsxResponse(await container.resolve(ASSET_IMPORT_SERVICE_TOKEN).template(), 'template-aset.xlsx'), {
				erp: { permission: ['asset:create'] },
				detail: routeDoc({
					summary: 'Download the asset import template',
					description: 'An Excel template with the columns of the asset register import and one example row. Fill it and upload it to `POST /inventory/items/import`.',
					permission: ['asset:create'],
					response: {
						raw: {
							status: 200,
							description: 'The template workbook (`template-aset.xlsx`)',
							contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
						},
					},
				}),
			})
			.post(
				'/import',
				async ({ body, erp, request }) =>
					ok(
						await container
							.resolve(ASSET_IMPORT_SERVICE_TOKEN)
							.import({ organizationId: erp.organizationId, actor: auditActor(erp, request) }, fileOf(body)),
					),
				{
					erp: { permission: ['asset:create'] },
					detail: routeDoc({
						summary: 'Import assets from a spreadsheet',
						description:
							'Registers assets from the import template (`.xlsx` or `.csv`, at most 2 MB and 2000 rows), all rows or none: when any row has a problem nothing is written and the answer is 200 with `imported: 0` and every problem in `errors` (row, code, value). Each asset gets its code from the `AST-` numbering like one registered by hand, starts `ready` with its acquisition cost as book value and is audited; no journal is posted (an asset with a cost is capitalized by the monthly depreciation run).',
						permission: ['asset:create'],
						upload: { field: 'file', description: 'The filled template, `.xlsx` or `.csv`' },
						response: itemImportResultSchema,
						errors: { 422: 'The file is not `.xlsx`/`.csv`, is larger than 2 MB, has no data rows or more than 2000 rows (`import.type`, `import.size`, `import.empty`, `import.tooMany`)' },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, request, status }) =>
					status(
						201,
						created(
							itemImages.withImageUrl(
								await itemService.registerItem(
									{
										...createItemSchema.parse(body),
										organizationId: erp.organizationId,
									},
									auditActor(erp, request),
								),
							),
						),
					),
				{
					erp: { permission: ['asset:create'] },
					detail: routeDoc({
						summary: 'Register an asset',
						description:
							'Registers one physical unit in the asset register with status `ready`. The code comes from the `AST-` numbering (one company-wide sequence) inside the creating transaction, the book value starts at the acquisition cost and the registration is audited. Placing it in a warehouse is a separate step (`POST /inventory/items/{id}/place`).',
						permission: ['asset:create'],
						body: createItemSchema,
						status: 201,
						response: itemRecordSchema,
						successDescription: 'The registered asset',
						errors: { 404: CATEGORY_NOT_FOUND },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) =>
					ok(
						itemImages.withImageUrl(
							await itemService.updateItem(
								itemIdParamSchema.parse(params).id,
								updateItemSchema.parse(body),
								auditActor(erp, request),
							),
						),
					),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Update an asset',
						description:
							'Changes the master data of an asset. The code, status, valuation (book value, accumulated depreciation) and custody are not editable here: status moves through the dedicated operations, valuation through the finance depreciation run and the disposal. At least one field is required. Audited with a before/after snapshot.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						body: updateItemSchema,
						response: itemRecordSchema,
						errors: {
							404: `${NOT_FOUND}; or the new category does not exist (\`assets.categoryNotFound\`)`,
							422: 'The asset is disposed and can no longer be edited (`assets.illegalTransition`)',
						},
					}),
				},
			)
			.put(
				'/:id/image',
				async ({ params, body, erp }) =>
					ok(await itemImages.setImage(itemIdParamSchema.parse(params).id, erp.organizationId, documentImageFrom(body))),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Replace the cover photo',
						description:
							'Replaces the cover photo of the asset (the first image of its gallery) with the uploaded image, normalised to WebP. Answers the asset with its whole gallery.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						upload: { field: 'file', description: 'An image (PNG, JPG, WebP, HEIC, ...) of at most 2 MB' },
						response: itemWithImagesSchema,
						errors: { 404: NOT_FOUND, 422: IMAGE_INVALID },
					}),
				},
			)
			.delete(
				'/:id/image',
				async ({ params, erp }) =>
					ok(await itemImages.setImage(itemIdParamSchema.parse(params).id, erp.organizationId, null)),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Remove the cover photo',
						description: 'Removes the cover photo of the asset; the next gallery image becomes the cover. Answers the asset with its remaining gallery.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						response: itemWithImagesSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.get(
				'/:id/images',
				async ({ params, erp }) =>
					ok(await itemImages.list(itemIdParamSchema.parse(params).id, erp.organizationId)),
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'List the asset images',
						description: 'The photo gallery of the asset, cover first, each image with a short-lived signed URL.',
						permission: ['asset:read'],
						params: itemIdParamSchema,
						response: z.array(itemGalleryImageSchema),
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/images',
				async ({ params, body, erp, status }) =>
					status(
						201,
						created(
							await itemImages.addImage(
								itemIdParamSchema.parse(params).id,
								erp.organizationId,
								documentImageFrom(body),
								galleryCaptionFrom(body),
							),
						),
					),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Add a gallery image',
						description:
							'Appends an image to the gallery of the asset (WebP, at most 10 images). It becomes the cover when the gallery was empty.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						upload: {
							field: 'file',
							description: 'An image of at most 2 MB',
							fields: z.object({ caption: z.string().max(200).optional().describe('Optional caption (max 200 characters)') }),
						},
						status: 201,
						response: itemGalleryImageSchema,
						successDescription: 'The added image',
						errors: { 404: NOT_FOUND, 422: `${IMAGE_INVALID}; or the gallery already holds 10 images (\`common.imageLimit\`)` },
					}),
				},
			)
			// Static before `/:imageId`.
			.put(
				'/:id/images/order',
				async ({ params, body, erp }) =>
					ok(
						await itemImages.reorder(
							itemIdParamSchema.parse(params).id,
							erp.organizationId,
							galleryOrderSchema.parse(body).imageIds,
						),
					),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Reorder the gallery',
						description: 'Applies a new order to the gallery: the body lists every current image id exactly once and the first becomes the cover.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						body: galleryOrderSchema,
						response: z.array(itemGalleryImageSchema),
						errors: { 404: NOT_FOUND, 422: 'The list does not name every current image exactly once (`common.imageOrderInvalid`)' },
					}),
				},
			)
			.patch(
				'/:id/images/:imageId',
				async ({ params, body, erp }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					return ok(
						await itemImages.updateCaption(id, erp.organizationId, imageId, galleryCaptionSchema.parse(body).caption),
					);
				},
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Edit an image caption',
						description: 'Sets or clears (null or empty) the caption of one gallery image.',
						permission: ['asset:update'],
						params: galleryImageParamSchema,
						body: galleryCaptionSchema,
						response: itemGalleryImageSchema,
						errors: { 404: `${NOT_FOUND}; or the image is not on this asset (\`common.imageNotFound\`)` },
					}),
				},
			)
			.delete(
				'/:id/images/:imageId',
				async ({ params, erp }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					await itemImages.removeImage(id, erp.organizationId, imageId);
					return noContent();
				},
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Remove a gallery image',
						description: 'Soft-deletes one gallery image; when it was the cover the next image becomes the cover.',
						permission: ['asset:update'],
						params: galleryImageParamSchema,
						response: noData,
						errors: { 404: `${NOT_FOUND}; or the image is not on this asset (\`common.imageNotFound\`)` },
					}),
				},
			)
			.post(
				'/:id/deactivate',
				async ({ params, body, erp, request }) => {
					const { reason } = itemDeactivateSchema.parse(body);
					return ok(
						await itemService.deactivateItem(
							itemIdParamSchema.parse(params).id,
							reason,
							auditActor(erp, request),
						),
					);
				},
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Deactivate an asset',
						description:
							'Parks an asset (`ready` or `maintenance` -> `inactive`) with a mandatory reason, so it is no longer lent or placed. Bring it back with `POST /inventory/items/{id}/reactivate`. Audited.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						body: itemDeactivateSchema,
						response: itemRecordSchema,
						errors: {
							404: NOT_FOUND,
							422: 'The asset is out on a borrowing (`assets.assetBorrowed`), or its status cannot move to `inactive` (`assets.illegalTransition`)',
						},
					}),
				},
			)
			.post(
				'/:id/reactivate',
				async ({ params, erp, request }) =>
					ok(
						await itemService.reactivateItem(
							itemIdParamSchema.parse(params).id,
							auditActor(erp, request),
						),
					),
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Reactivate an asset',
						description: 'Brings a parked asset (`inactive`) back to `ready` and clears the deactivation reason. Audited.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						response: itemRecordSchema,
						errors: { 404: NOT_FOUND, 422: 'The asset is not `inactive` (`assets.illegalTransition`)' },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) => {
					await itemService.archiveItem(
						itemIdParamSchema.parse(params).id,
						auditActor(erp, request),
					);
					return noContent();
				},
				{
					erp: { permission: ['asset:update'] },
					detail: routeDoc({
						summary: 'Archive an asset',
						description:
							'Soft-deletes the asset (the only delete path). It is refused while the asset has borrowing or maintenance history; a disposal archives its asset itself. Audited.',
						permission: ['asset:update'],
						params: itemIdParamSchema,
						response: noData,
						errors: { 404: NOT_FOUND, 422: 'The asset has borrowing or maintenance history (`assets.assetHasHistory`)' },
					}),
				},
			);
	}
}
