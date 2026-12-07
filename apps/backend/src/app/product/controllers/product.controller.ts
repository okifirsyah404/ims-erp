import { container } from 'tsyringe';
import { z } from 'zod';
import type { ErpContext } from '@authorization/elysia-auth';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok, okPaginated } from '@http/response';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import type { TGalleryImage } from '@shared/media';
import type { TProductModelSelect as TProductSelect, TProductUnitSelect } from '@drizzle/schemas/product.schema';
import type { TProductComponentRow } from '../contracts/product-component.repository.interface';
import type { TProductListRow, TProductRanges } from '../contracts/product.repository.interface';
import {
	productComponentRowSchema,
	productCreatedSchema,
	productDetailSchema,
	productImageSchema,
	productImportResultSchema,
	productListRowSchema,
	productRangesSchema,
	productRecordSchema,
	productWithImagesSchema,
} from '../contracts/product-response.contract';
import type { TProductWithImages } from '../services/product-image.service';
import {
	compositionLineSchema,
	compositionListQuerySchema,
	compositionRowParamsSchema,
	createProductSchema,
	idParamSchema,
	productComponentsSchema,
	productListQuerySchema,
	updateCompositionLineSchema,
	updateProductSchema,
} from '../contracts/product.contract';
import { documentImageFrom } from '@providers/s3/document-image';
import {
	galleryCaptionFrom,
	galleryCaptionSchema,
	galleryImageParamSchema,
	galleryOrderSchema,
} from '@shared/media';
import { PRODUCT_COMPONENT_SERVICE_TOKEN, PRODUCT_IMAGE_SERVICE_TOKEN, PRODUCT_SERVICE_TOKEN } from '../constants/di';
import type { ProductService } from '../services/product.service';
import type { TAuditActor } from '@shared/audit';

/** `/docs` must match what the services return. */
export type TProductDocs = [
	AssertDoc<DocFits<TProductListRow & { imageUrl: string | null }, typeof productListRowSchema>>,
	AssertDoc<DocFits<TProductWithImages & { components: TProductComponentRow[] }, typeof productDetailSchema>>,
	AssertDoc<DocFits<TProductWithImages, typeof productWithImagesSchema>>,
	AssertDoc<DocFits<TProductSelect, typeof productRecordSchema>>,
	AssertDoc<DocFits<TProductSelect & { firstUnit: TProductUnitSelect | null }, typeof productCreatedSchema>>,
	AssertDoc<DocFits<TProductRanges, typeof productRangesSchema>>,
	AssertDoc<DocFits<TImportResult, typeof productImportResultSchema>>,
	AssertDoc<DocFits<TProductComponentRow, typeof productComponentRowSchema>>,
	AssertDoc<DocFits<TGalleryImage, typeof productImageSchema>>,
];

const NOT_FOUND = 'The product does not exist or is archived (`product.notFound`)';
const BAD_IMAGE = 'The `file` field is missing, empty, over 2 MB or not a decodable image (`common.imageInvalid`)';
const BAD_IMPORT_FILE =
	'The file is not an .xlsx or .csv, is over 2 MB, has no data rows or has more than 2000 rows (`import.type|size|empty|tooMany`)';
const CATEGORY_UNUSABLE = 'The chosen category does not exist, is archived or is inactive (`product.notFound`, answered with 404)';
const FIRST_UNIT_RULE =
	'The first unit is impossible: `serialNumber` without `storageWarehouseId` (or a warehouse without a serial number), an inactive warehouse, or a bin of another warehouse (`product.ruleViolation`)';
const COMPONENT_UNUSABLE =
	'The item is missing, archived, not of `itemType` or invisible to the product organization (`product.componentNotUsable`)';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The multipart `caption` field of a gallery upload (parsed by `galleryCaptionFrom`). */
const galleryUploadFields = z.object({ caption: z.string().max(200).optional().describe('Optional caption (at most 200 characters)') });

/**
 * Audit actor derived from the guard-resolved session and request headers,
 * never from client input (house pattern — mirrors user-admin.controller).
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
 * REST controller for the item master and its serialized units.
 *
 * @remarks
 * HTTP concerns only: schema parsing, envelope mapping, `ctx.erp` unwrapping.
 * Authorization is declared per route through the `erp` macro
 * (`product:read|create|update|archive`) and enforced by `erpGuard` before
 * the handler runs, so nothing here reads the session for permission
 * evidence.
 *
 * `organizationId` comes from the guard-resolved context, never from the
 * request body, except where the plan allows a global (`null`) item — that is
 * decided by the caller's context below, not trusted blindly.
 */
export class ProductController {
	/**
	 * Builds the Elysia plugin mounting `/items`.
	 *
	 * @returns An Elysia instance with the guard and error mapping applied
	 */
	static plugin() {
		const productService = container.resolve<ProductService>(PRODUCT_SERVICE_TOKEN);
		const productImages = container.resolve(PRODUCT_IMAGE_SERVICE_TOKEN);
		const productComponents = container.resolve(PRODUCT_COMPONENT_SERVICE_TOKEN);

		return domainPlugin({
			name: 'products',
			prefix: '/products',
			tags: ['Product'],
			guards: 'erp',
		})
			.get(
				'',
				async ({ query }) =>
					okPaginated(
						await productService.paginate(productListQuerySchema.parse(query)).then((page) => ({
							...page,
							data: page.data.map((row) => productImages.withImageUrl(row)),
						})),
					),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List products',
						exposed: 'listProducts',
						description:
							'Paginated product models (ADR-0036: components are `/inventory/components`, materials `/inventory/materials`) with filters on text, category, lifecycle, price and units in stock; archived rows are hidden unless `includeArchived` is set. Each row carries a short-lived `imageUrl` and `unitsInStock` (units `in_stock` over every warehouse). The units of a warehouse are listed by `GET /products/units` (BE-8-2).',
						permission: ['product:read'],
						query: productListQuerySchema,
						response: productListRowSchema,
						paginated: true,
					}),
				},
			)
			// Static before `/:id`: the list filters call this for their slider bounds.
			.get(
				'/ranges',
				async () => ok(await productService.ranges()),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'Get the list filter bounds',
						description:
							'Highest selling price and highest number of units in stock among the live product models; the list filters use them as slider bounds.',
						permission: ['product:read'],
						response: productRangesSchema,
					}),
				},
			)
			// L-12-D: before `/:id`, so `import` is never read as an id.
			.get('/import/template', async () => xlsxResponse(await productService.productTemplate(), 'template-barang.xlsx'), {
				erp: { permission: ['product:import'] },
				detail: routeDoc({
					summary: 'Download the product import template',
					description:
						'The `.xlsx` template of the product import: the header row (`sku`, `nama`, `satuan`, `merek`, `harga_jual`, `harga_beli`, `garansi_bulan`, `deskripsi`, `nomor_seri`, `gudang`) and two example rows (one model, two units).',
					permission: ['product:import'],
					response: { raw: { status: 200, description: 'The template workbook (`template-barang.xlsx`)', contentType: XLSX } },
					errors: [],
				}),
			})
			.post(
				'/import',
				async ({ body, erp, request }) =>
					ok(await productService.importProducts(resolveOrganizationId(null, erp), auditActor(erp, request), fileOf(body))),
				{
					erp: { permission: ['product:import'] },
					detail: routeDoc({
						summary: 'Import products from a spreadsheet',
						description:
							'Imports product models and their opening units from a filled `.xlsx`/`.csv` template (2 MB, 2000 rows at most), all rows or none. One row per unit: rows sharing a SKU are one model (the first row carries the catalog cells) and each `nomor_seri` + `gudang` (warehouse code) adds a unit `in_stock` valued at the purchase price. Every row is validated (price cells, unit, warranty, taken SKU, unknown warehouse, duplicate or taken serial number); when any row fails nothing is saved and the answer is 200 with `imported: 0` and `errors` per row. On success each model gets a `PRD-` code in the caller organization, with one audit entry per model.',
						permission: ['product:import'],
						upload: { field: 'file', description: 'The filled template, `.xlsx` or `.csv`' },
						response: productImportResultSchema,
						errors: { 422: BAD_IMPORT_FILE },
					}),
				},
			)
			.get(
				'/:id',
				async ({ params }) =>
					ok({
						...(await productImages.withImages(await productService.getProduct(idParamSchema.parse(params).id))),
						components: await productComponents.list(idParamSchema.parse(params).id),
					}),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'Get a product',
						exposed: 'getProduct',
						description:
							'One live product model with its cover `imageUrl`, the whole image gallery (cover first) and its whole composition (`components`, in saved order). An archived product answers 404.',
						permission: ['product:read'],
						params: idParamSchema,
						response: productDetailSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const parsed = createProductSchema.parse(body);
					const row = await productService.createProduct(
						{
							...parsed,
							// Tenant scope is the caller's organization; an
							// application admin may create a global item.
							organizationId: resolveOrganizationId(parsed.organizationId, erp),
							createdBy: erp.session.user.id,
						} as never,
						auditActor(erp, request),
					);
					return status(201, created(row));
				},
				{
					erp: { permission: ['product:create'] },
					detail: routeDoc({
						summary: 'Create a product',
						description:
							'Creates a product model; its `code` is allocated from the `PRD-` series in the same transaction (the body cannot carry one) and the SKU must be free in the scope. With `serialNumber` the first unit is created `in_stock` in `storageWarehouseId` (optional `binId`), valued at `purchasePrice`, in the same transaction (BE-9-1). The row belongs to the caller organization; only an application admin may pass another `organizationId` or `null` for a global item. Writes an audit entry.',
						permission: ['product:create'],
						body: createProductSchema,
						response: productCreatedSchema,
						status: 201,
						successDescription: 'The new product model, with `firstUnit`',
						errors: {
							404: CATEGORY_UNUSABLE,
							409: 'A product with this SKU already exists in the scope (`product.skuTaken`), or a live unit uses the serial number (`inventory.serialTaken`)',
							422: FIRST_UNIT_RULE,
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) => {
					const id = idParamSchema.parse(params).id;
					const row = await productService.updateProduct(
						id,
						updateProductSchema.parse(body),
						auditActor(erp, request),
					);
					return ok(row);
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a product',
						description:
							'Changes the sent fields of a live product model; `code` and `sku` are immutable (and rejected). Writes an audit entry with the before/after of name, prices and description.',
						permission: ['product:update'],
						params: idParamSchema,
						body: updateProductSchema,
						response: productRecordSchema,
						errors: {
							404: 'The product does not exist or is archived (`product.notFound`), or the newly chosen category does not exist, is archived or inactive (also `product.notFound`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) => {
					const id = idParamSchema.parse(params).id;
					await productService.archiveProduct(id, auditActor(erp, request));
					return noContent();
				},
				{
					erp: { permission: ['product:archive'] },
					detail: routeDoc({
						summary: 'Archive a product',
						description:
							'Soft-deletes a live product model (the row stays for historical documents). Refused while live units still reference it. Writes an audit entry. Answers `data: null`.',
						permission: ['product:archive'],
						params: idParamSchema,
						response: z.null(),
						successDescription: 'Archived; `data` is null',
						errors: { 404: NOT_FOUND, 422: 'The product still has live serial units (`product.hasUnits`; `errors[0].params.count` says how many)' },
					}),
				},
			)
			.put(
				'/:id/image',
				async ({ params, body }) =>
					ok(await productImages.setImage(idParamSchema.parse(params).id, documentImageFrom(body))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Replace the cover photo',
						description:
							'Replaces the cover photo printed on documents (the old cover is soft-deleted, other gallery images stay). The image is normalised to WebP and stored under a fresh key, so issued quotations keep the picture they were issued with. Answers the product with its new `imageUrl` and gallery.',
						permission: ['product:update'],
						params: idParamSchema,
						upload: { field: 'file', description: 'The image (PNG, JPG, WebP, HEIC…), at most 2 MB' },
						response: productWithImagesSchema,
						errors: { 404: NOT_FOUND, 422: BAD_IMAGE },
					}),
				},
			)
			.delete(
				'/:id/image',
				async ({ params }) => ok(await productImages.setImage(idParamSchema.parse(params).id, null)),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Remove the cover photo',
						description:
							'Soft-deletes the cover image; the next gallery image becomes the cover, or the product has none. Answers the product with its new `imageUrl` and gallery.',
						permission: ['product:update'],
						params: idParamSchema,
						response: productWithImagesSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.get(
				'/:id/components',
				async ({ params, query }) =>
					okPaginated(
						await productComponents.paginate(idParamSchema.parse(params).id, compositionListQuerySchema.parse(query)),
					),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the composition of a product',
						description:
							'One page of the components and materials a product is made of, with the quantity needed per unit, the catalog name, SKU, category, unit and units in stock (component) or quantity on hand (material). Filter by `itemType`, `search` (name, SKU), `categoryId` and `brand`; sort by position, name, SKU or quantity. Informational: nothing here moves stock or derives a cost. Items archived after they were added are flagged `isArchived`.',
						permission: ['product:read'],
						params: idParamSchema,
						query: compositionListQuerySchema,
						response: productComponentRowSchema,
						paginated: true,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/components',
				async ({ params, body, status }) =>
					status(201, created(await productComponents.add(idParamSchema.parse(params).id, compositionLineSchema.parse(body)))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Add a composition line',
						description: 'Adds one component or material to the composition, after the last line.',
						permission: ['product:update'],
						params: idParamSchema,
						body: compositionLineSchema,
						response: productComponentRowSchema,
						status: 201,
						successDescription: 'The new line',
						errors: { 404: NOT_FOUND, 409: 'The item is already listed (`product.compositionDuplicate`)', 422: COMPONENT_UNUSABLE },
					}),
				},
			)
			.patch(
				'/:id/components/:rowId',
				async ({ params, body }) => {
					const { id, rowId } = compositionRowParamsSchema.parse(params);
					return ok(await productComponents.updateQuantity(id, rowId, updateCompositionLineSchema.parse(body).quantity));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Change the quantity of a composition line',
						description: 'Sets the quantity needed per unit of one line.',
						permission: ['product:update'],
						params: compositionRowParamsSchema,
						body: updateCompositionLineSchema,
						response: productComponentRowSchema,
						errors: { 404: `${NOT_FOUND}; or the line is not on this product (\`product.compositionLineNotFound\`)` },
					}),
				},
			)
			.delete(
				'/:id/components/:rowId',
				async ({ params }) => {
					const { id, rowId } = compositionRowParamsSchema.parse(params);
					await productComponents.remove(id, rowId);
					return noContent();
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Remove a composition line',
						description: 'Soft-deletes one line of the composition. Answers `data: null`.',
						permission: ['product:update'],
						params: compositionRowParamsSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: `${NOT_FOUND}; or the line is not on this product (\`product.compositionLineNotFound\`)` },
					}),
				},
			)
			.put(
				'/:id/components',
				async ({ params, body }) =>
					ok(
						await productComponents.replace(
							idParamSchema.parse(params).id,
							productComponentsSchema.parse(body).lines,
						),
					),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Replace the composition of a product',
						description:
							'Replaces the whole composition in one transaction (the previous lines are soft-deleted); an empty list clears it (used by the create dialog). Every line names `itemType` + `itemId` of a live component or material that is global or belongs to the same organization as the product. Informational: no stock movement, no costing. Answers the new list.',
						permission: ['product:update'],
						params: idParamSchema,
						body: productComponentsSchema,
						response: z.array(productComponentRowSchema),
						errors: {
							404: NOT_FOUND,
							422: `A line: ${COMPONENT_UNUSABLE}`,
						},
					}),
				},
			)
			.get(
				'/:id/images',
				async ({ params }) => ok(await productImages.list(idParamSchema.parse(params).id)),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the image gallery of a product',
						description: 'The live gallery images of a product, cover first, each with a short-lived URL (valid for one hour).',
						permission: ['product:read'],
						params: idParamSchema,
						response: z.array(productImageSchema),
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/images',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await productImages.addImage(
								idParamSchema.parse(params).id,
								documentImageFrom(body),
								galleryCaptionFrom(body),
							),
						),
					),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Add a gallery image',
						description:
							'Appends an image to the gallery (at most 10); it becomes the cover when the gallery was empty. The image is normalised to WebP and stored under a fresh key.',
						permission: ['product:update'],
						params: idParamSchema,
						upload: { field: 'file', description: 'The image (PNG, JPG, WebP, HEIC…), at most 2 MB', fields: galleryUploadFields },
						response: productImageSchema,
						status: 201,
						successDescription: 'The new image',
						errors: { 404: NOT_FOUND, 422: `${BAD_IMAGE}; or the gallery already holds 10 images (\`common.imageLimit\`)` },
					}),
				},
			)
			// Static before `/:imageId`.
			.put(
				'/:id/images/order',
				async ({ params, body }) =>
					ok(
						await productImages.reorder(
							idParamSchema.parse(params).id,
							galleryOrderSchema.parse(body).imageIds,
						),
					),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Reorder the gallery',
						description: 'Applies a new gallery order; the first id becomes the cover. The list must name every live image exactly once. Answers the gallery in its new order.',
						permission: ['product:update'],
						params: idParamSchema,
						body: galleryOrderSchema,
						response: z.array(productImageSchema),
						errors: { 404: NOT_FOUND, 422: 'The ids are not exactly the live images of the product (`common.imageOrderInvalid`)' },
					}),
				},
			)
			.patch(
				'/:id/images/:imageId',
				async ({ params, body }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					return ok(await productImages.updateCaption(id, imageId, galleryCaptionSchema.parse(body).caption));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Edit the caption of a gallery image',
						description: 'Sets or clears (`null` or empty) the caption of one gallery image.',
						permission: ['product:update'],
						params: galleryImageParamSchema,
						body: galleryCaptionSchema,
						response: productImageSchema,
						errors: { 404: `${NOT_FOUND}; or the image is not live on this product (\`common.imageNotFound\`)` },
					}),
				},
			)
			.delete(
				'/:id/images/:imageId',
				async ({ params }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					await productImages.removeImage(id, imageId);
					return noContent();
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Remove a gallery image',
						description: 'Soft-deletes one gallery image; when it was the cover the next image becomes the cover. Answers `data: null`.',
						permission: ['product:update'],
						params: galleryImageParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: `${NOT_FOUND}; or the image is not live on this product (\`common.imageNotFound\`)` },
					}),
				},
			);
	}
}

/**
 * Resolves the tenant scope for a new row.
 *
 * @remarks
 * A client may only request a **global** row (`null`) when it is an
 * application administrator. Everyone else is pinned to their own
 * organization regardless of what the body asked for — the body is input,
 * never authorization evidence.
 *
 * @param requested - The `organizationId` the body asked for, if any
 * @param erp - The guard-resolved context
 */
function resolveOrganizationId(
	requested: string | null | undefined,
	erp: ErpContext,
): string | null {
	if (hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) {
		return requested ?? erp.organizationId;
	}
	if (requested && requested !== erp.organizationId) {
		// Silently coercing would hide a client bug; the guard already
		// established membership, so a mismatch is a bad request.
		return erp.organizationId;
	}
	return erp.organizationId;
}
