import { container } from 'tsyringe';
import { z } from 'zod';
import type { ErpContext } from '@authorization/elysia-auth';
import { PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import type { IPermissionResolver } from '@authorization/permission-resolver';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { documentImageFrom } from '@providers/s3/document-image';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok, okPaginated } from '@http/response';
import type { TComponentModelSelect, TComponentUnitSelect } from '@drizzle/schemas/inventory.schema';
import type { TAuditActor } from '@shared/audit';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import {
	galleryCaptionFrom,
	galleryCaptionSchema,
	galleryImageParamSchema,
	galleryOrderSchema,
	type TGalleryImage,
} from '@shared/media';
import {
	addUnitSchema,
	unitListQuerySchema,
	unitParamsSchema,
	updateComponentUnitSchema,
} from '@shared/units/unit.contract';
import { COMPONENT_MODEL_SERVICE_TOKEN, COMPONENT_UNIT_SERVICE_TOKEN } from '../constants/di';
import { catalogListQuerySchema, createComponentModelSchema, updateComponentModelSchema } from '../contracts/catalog.contract';
import type { TCatalogRanges, TComponentModelListRow } from '../contracts/catalog.repository.interface';
import {
	catalogImportResultSchema,
	catalogRangesSchema,
	componentGalleryImageSchema,
	componentModelCreatedSchema,
	componentModelDetailSchema,
	componentModelListRowSchema,
	componentModelSchema,
	componentUnitDetailSchema,
	componentUnitSchema,
} from '../contracts/catalog-response.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import type { ComponentModelService, TComponentModelDetail } from '../services/component-model.service';
import type { ComponentUnitService, TComponentUnitDetail, TComponentUnitView } from '../services/component-unit.service';

/** `/docs` must match what the services return. */
export type TComponentModelDocs = [
	AssertDoc<DocFits<TComponentModelListRow, typeof componentModelListRowSchema>>,
	AssertDoc<DocFits<TComponentModelDetail, typeof componentModelDetailSchema>>,
	AssertDoc<DocFits<TComponentModelSelect, typeof componentModelSchema>>,
	AssertDoc<DocFits<TComponentModelSelect & { firstUnit: TComponentUnitSelect | null }, typeof componentModelCreatedSchema>>,
	AssertDoc<DocFits<TCatalogRanges, typeof catalogRangesSchema>>,
	AssertDoc<DocFits<TImportResult, typeof catalogImportResultSchema>>,
	AssertDoc<DocFits<TGalleryImage, typeof componentGalleryImageSchema>>,
	AssertDoc<DocFits<TComponentUnitView, typeof componentUnitSchema>>,
	AssertDoc<DocFits<TComponentUnitDetail, typeof componentUnitDetailSchema>>,
];

const NOT_FOUND = 'The component does not exist or is archived (`inventory.componentNotFound`)';
const UNIT_NOT_FOUND = `${NOT_FOUND}; or the unit is not a live unit of this component (\`inventory.unitNotFound\`)`;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const galleryUploadFields = z.object({ caption: z.string().max(200).optional().describe('Optional caption') });

function auditActor(erp: ErpContext, request: Request): TAuditActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/** Tenant scope of a new row: only an application admin may choose another organization or `null`. */
export function catalogOrganizationId(requested: string | null | undefined, erp: ErpContext): string | null {
	if (hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) return requested === undefined ? erp.organizationId : requested;
	return erp.organizationId;
}

/**
 * REST controller of the component catalog (`/inventory/components`, ADR-0036, BE-9-1):
 * model CRUD, gallery, per-catalog import and the unit sub-resource.
 */
export class ComponentModelController {
	static plugin() {
		const models = container.resolve<ComponentModelService>(COMPONENT_MODEL_SERVICE_TOKEN);
		const units = container.resolve<ComponentUnitService>(COMPONENT_UNIT_SERVICE_TOKEN);
		const resolver = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			resolver.hasPermission(erp.organizationId, erp.member.role.split(',').map((role) => role.trim()), { product: ['read_cost'] });

		return domainPlugin({ name: 'inventory-components', prefix: '/inventory/components', tags: ['Inventory'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await models.paginate(catalogListQuerySchema.parse(query))), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'List component models',
					description:
						'Paginated component catalog with filters on text, category, lifecycle, price and units in stock. Each row carries `unitsInStock` (units `in_stock` over every warehouse), `categoryName` and a short-lived `imageUrl`. The units of a warehouse are listed by `GET /inventory/component-units` (BE-8-2).',
					permission: ['product:read'],
					query: catalogListQuerySchema,
					response: componentModelListRowSchema,
					paginated: true,
				}),
			})
			.get('/ranges', async () => ok(await models.ranges()), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'Get the component list filter bounds',
					description: 'Highest selling price and highest units in stock among the live component models.',
					permission: ['product:read'],
					response: catalogRangesSchema,
				}),
			})
			.get('/import/template', async () => xlsxResponse(await models.componentTemplate(), 'template-komponen.xlsx'), {
				erp: { permission: ['product:import'] },
				detail: routeDoc({
					summary: 'Download the component import template',
					description: 'Header row (`sku`, `nama`, `satuan`, `merek`, `harga_jual`, `harga_beli`, `garansi_bulan`, `deskripsi`, `nomor_seri`, `gudang`) and two example rows (one model, two units).',
					permission: ['product:import'],
					response: { raw: { status: 200, description: 'The template workbook', contentType: XLSX } },
					errors: [],
				}),
			})
			.post(
				'/import',
				async ({ body, erp, request }) =>
					ok(await models.importComponents(catalogOrganizationId(null, erp), auditActor(erp, request), fileOf(body))),
				{
					erp: { permission: ['product:import'] },
					detail: routeDoc({
						summary: 'Import component models and units',
						description:
							'All rows or none, one row per unit: rows sharing a SKU are one model and each `nomor_seri` + `gudang` adds a unit `in_stock` valued at the purchase price. Any failing row answers 200 with `imported: 0` and the row errors.',
						permission: ['product:import'],
						upload: { field: 'file', description: 'The filled template, `.xlsx` or `.csv`' },
						response: catalogImportResultSchema,
						errors: { 422: 'The file is not an .xlsx or .csv, too big, empty or too long (`import.*`)' },
					}),
				},
			)
			.get('/:id', async ({ params }) => ok(await models.getDetail(idParamSchema.parse(params).id)), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'Get a component model',
					description: 'One live component model with cover, gallery, category name and units in stock.',
					permission: ['product:read'],
					params: idParamSchema,
					response: componentModelDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const parsed = createComponentModelSchema.parse(body);
					const row = await models.create(
						{
							...parsed,
							organizationId: catalogOrganizationId(parsed.organizationId, erp),
							createdBy: erp.session.user.id,
						} as never,
						auditActor(erp, request),
					);
					return status(201, created(row));
				},
				{
					erp: { permission: ['product:create'] },
					detail: routeDoc({
						summary: 'Create a component model',
						description:
							'Creates a component model with a `CMP-` code; the SKU must be free in the component catalog and scope. With `serialNumber` the first unit is created `in_stock` in `storageWarehouseId` in the same transaction.',
						permission: ['product:create'],
						body: createComponentModelSchema,
						response: componentModelCreatedSchema,
						status: 201,
						successDescription: 'The new component model, with `firstUnit`',
						errors: {
							409: 'The SKU is taken (`product.skuTaken`) or a live unit uses the serial number (`inventory.serialTaken`)',
							422: 'Unknown, archived or inactive component category (`inventory.categoryNotFound`); unusable warehouse or bin, or a first unit without its warehouse (`inventory.ruleViolation`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) =>
					ok(await models.update(idParamSchema.parse(params).id, updateComponentModelSchema.parse(body), auditActor(erp, request))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a component model',
						description: 'Changes the sent fields; `code` and `sku` are immutable.',
						permission: ['product:update'],
						params: idParamSchema,
						body: updateComponentModelSchema,
						response: componentModelSchema,
						errors: { 404: NOT_FOUND, 422: 'Unknown, archived or inactive component category (`inventory.categoryNotFound`)' },
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) => {
					await models.archive(idParamSchema.parse(params).id, auditActor(erp, request));
					return noContent();
				},
				{
					erp: { permission: ['product:archive'] },
					detail: routeDoc({
						summary: 'Archive a component model',
						description: 'Soft-deletes a component model; refused while live units reference it. Answers `data: null`.',
						permission: ['product:archive'],
						params: idParamSchema,
						response: z.null(),
						successDescription: 'Archived; `data` is null',
						errors: { 404: NOT_FOUND, 422: 'The component still has live units (`product.hasUnits`)' },
					}),
				},
			)
			.get('/:id/images', async ({ params }) => ok(await models.listImages(idParamSchema.parse(params).id)), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'List the gallery of a component model',
					description: 'Live gallery images, cover first, each with a short-lived URL.',
					permission: ['product:read'],
					params: idParamSchema,
					response: z.array(componentGalleryImageSchema),
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'/:id/images',
				async ({ params, body, status }) =>
					status(201, created(await models.addImage(idParamSchema.parse(params).id, documentImageFrom(body), galleryCaptionFrom(body)))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Add a component gallery image',
						description: 'Appends an image (at most 10); the first becomes the cover.',
						permission: ['product:update'],
						params: idParamSchema,
						upload: { field: 'file', description: 'The image, at most 2 MB', fields: galleryUploadFields },
						response: componentGalleryImageSchema,
						status: 201,
						successDescription: 'The new image',
						errors: { 404: NOT_FOUND, 422: 'Missing or invalid image, or the gallery is full (`common.imageInvalid`, `common.imageLimit`)' },
					}),
				},
			)
			.put(
				'/:id/images/order',
				async ({ params, body }) =>
					ok(await models.reorderImages(idParamSchema.parse(params).id, galleryOrderSchema.parse(body).imageIds)),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Reorder the component gallery',
						description: 'Applies a new order; the first id becomes the cover.',
						permission: ['product:update'],
						params: idParamSchema,
						body: galleryOrderSchema,
						response: z.array(componentGalleryImageSchema),
						errors: { 404: NOT_FOUND, 422: 'The ids are not exactly the live images (`common.imageOrderInvalid`)' },
					}),
				},
			)
			.patch(
				'/:id/images/:imageId',
				async ({ params, body }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					return ok(await models.updateImageCaption(id, imageId, galleryCaptionSchema.parse(body).caption));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Edit a component image caption',
						description: 'Sets or clears the caption of one gallery image.',
						permission: ['product:update'],
						params: galleryImageParamSchema,
						body: galleryCaptionSchema,
						response: componentGalleryImageSchema,
						errors: { 404: `${NOT_FOUND}; or the image is not live (\`common.imageNotFound\`)` },
					}),
				},
			)
			.delete(
				'/:id/images/:imageId',
				async ({ params }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					await models.removeImage(id, imageId);
					return noContent();
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Remove a component image',
						description: 'Soft-deletes one gallery image. Answers `data: null`.',
						permission: ['product:update'],
						params: galleryImageParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: `${NOT_FOUND}; or the image is not live (\`common.imageNotFound\`)` },
					}),
				},
			)
			.get(
				'/:id/units',
				async ({ params, query, erp }) =>
					okPaginated(await units.list(idParamSchema.parse(params).id, unitListQuerySchema.parse(query), await canSeeCost(erp))),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the units of a component model',
						description:
							'One page of the units (`inventory.component_units`) of one component model with storage warehouse and bin names. Filter by `status`, `storageWarehouseId`, `serialNumber`; sortable. `unitCost` is `null` without `product:read_cost`.',
						permission: ['product:read'],
						params: idParamSchema,
						query: unitListQuerySchema,
						response: componentUnitSchema,
						paginated: true,
						errors: { 404: NOT_FOUND, 422: 'Unknown `status` (`inventory.ruleViolation`)' },
					}),
				},
			)
			.post(
				'/:id/units',
				async ({ params, body, erp, request, status }) =>
					status(
						201,
						created(await units.add(idParamSchema.parse(params).id, addUnitSchema.parse(body), await canSeeCost(erp), auditActor(erp, request))),
					),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Add a component unit',
						description:
							'Adds one unit `in_stock` in `storageWarehouseId`. The cost is `unitCost` for `product:read_cost` holders, else the purchase price. Audit `item_unit.created`.',
						permission: ['product:update'],
						params: idParamSchema,
						body: addUnitSchema,
						response: componentUnitDetailSchema,
						status: 201,
						successDescription: 'The new unit',
						errors: {
							404: NOT_FOUND,
							409: 'A live component unit uses the serial number (`inventory.serialTaken`)',
							422: 'Inactive warehouse, a bin of another warehouse or a warranty before the procurement date (`inventory.ruleViolation`)',
						},
					}),
				},
			)
			.get(
				'/:id/units/:unitId',
				async ({ params, erp }) => {
					const { id, unitId } = unitParamsSchema.parse(params);
					return ok(await units.get(id, unitId, await canSeeCost(erp)));
				},
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'Get a component unit',
						description: 'One unit with its model. A unit of another model answers 404.',
						permission: ['product:read'],
						params: unitParamsSchema,
						response: componentUnitDetailSchema,
						errors: { 404: UNIT_NOT_FOUND },
					}),
				},
			)
			.patch(
				'/:id/units/:unitId',
				async ({ params, body, erp, request }) => {
					const { id, unitId } = unitParamsSchema.parse(params);
					return ok(await units.update(id, unitId, updateComponentUnitSchema.parse(body), await canSeeCost(erp), auditActor(erp, request)));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a component unit',
						description:
							'Changes only `binId` and `notes`. The bin must belong to the unit storage warehouse and is refused while the unit is outside a warehouse. Audit `item_unit.updated`.',
						permission: ['product:update'],
						params: unitParamsSchema,
						body: updateComponentUnitSchema,
						response: componentUnitDetailSchema,
						errors: { 404: UNIT_NOT_FOUND, 422: 'A bin outside a warehouse or of another warehouse (`inventory.ruleViolation`)' },
					}),
				},
			);
	}
}
