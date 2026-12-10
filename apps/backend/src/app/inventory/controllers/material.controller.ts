import { container } from 'tsyringe';
import { z } from 'zod';
import type { ErpContext } from '@authorization/elysia-auth';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, noContent, ok, okPaginated } from '@http/response';
import type { TMaterialSelect } from '@drizzle/schemas/inventory.schema';
import type { TAuditActor } from '@shared/audit';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import { MATERIAL_SERVICE_TOKEN } from '../constants/di';
import { createMaterialSchema, materialListQuerySchema, updateMaterialSchema } from '../contracts/catalog.contract';
import type { TCatalogRanges, TMaterialListRow } from '../contracts/catalog.repository.interface';
import {
	catalogImportResultSchema,
	catalogRangesSchema,
	materialDetailSchema,
	materialListRowSchema,
	materialSchema,
} from '../contracts/catalog-response.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import type { MaterialService, TMaterialDetail } from '../services/material.service';
import { catalogOrganizationId } from './component-model.controller';

/** `/docs` must match what the service returns. */
export type TMaterialDocs = [
	AssertDoc<DocFits<TMaterialListRow, typeof materialListRowSchema>>,
	AssertDoc<DocFits<TMaterialDetail, typeof materialDetailSchema>>,
	AssertDoc<DocFits<TMaterialSelect, typeof materialSchema>>,
	AssertDoc<DocFits<TCatalogRanges, typeof catalogRangesSchema>>,
	AssertDoc<DocFits<TImportResult, typeof catalogImportResultSchema>>,
];

const NOT_FOUND = 'The material does not exist or is archived (`inventory.materialNotFound`)';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function auditActor(erp: ErpContext, request: Request): TAuditActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/** REST controller of the material catalog (`/inventory/materials`, ADR-0036, BE-9-1): quantities, never units. */
export class MaterialController {
	static plugin() {
		const materials = container.resolve<MaterialService>(MATERIAL_SERVICE_TOKEN);

		return domainPlugin({ name: 'inventory-materials', prefix: '/inventory/materials', tags: ['Inventory'], guards: 'erp' })
			.get('', async ({ query }) => okPaginated(await materials.paginate(materialListQuerySchema.parse(query))), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'List materials',
					description:
						'Paginated material catalog with filters on text, category, lifecycle, price, quantity and warehouse. Each row carries `quantityTotal` (on hand over every warehouse), `storageWarehouseId` and, with `warehouseId`, `quantityOnHand` there. `storableIn` keeps only materials that may be stocked in that warehouse (stock form pickers).',
					permission: ['product:read'],
					query: materialListQuerySchema,
					response: materialListRowSchema,
					paginated: true,
				}),
			})
			.get('/ranges', async () => ok(await materials.ranges()), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'Get the material list filter bounds',
					description: 'Highest selling price and highest quantity on hand among the live materials.',
					permission: ['product:read'],
					response: catalogRangesSchema,
				}),
			})
			.get('/import/template', async () => xlsxResponse(await materials.materialTemplate(), 'template-material.xlsx'), {
				erp: { permission: ['product:import'] },
				detail: routeDoc({
					summary: 'Download the material import template',
					description: 'Header row (`sku`, `nama`, `satuan`, `merek`, `harga_jual`, `harga_beli`, `stok_minimum`, `deskripsi`) and one example row.',
					permission: ['product:import'],
					response: { raw: { status: 200, description: 'The template workbook', contentType: XLSX } },
					errors: [],
				}),
			})
			.post(
				'/import',
				async ({ body, erp, request }) =>
					ok(await materials.importMaterials(catalogOrganizationId(null, erp), auditActor(erp, request), fileOf(body))),
				{
					erp: { permission: ['product:import'] },
					detail: routeDoc({
						summary: 'Import materials',
						description:
							'All rows or none, one row per material, each with a `MAT-` code. Opening quantities are the opening stock adjustment import. Any failing row answers 200 with `imported: 0` and the row errors.',
						permission: ['product:import'],
						upload: { field: 'file', description: 'The filled template, `.xlsx` or `.csv`' },
						response: catalogImportResultSchema,
						errors: { 422: 'The file is not an .xlsx or .csv, too big, empty or too long (`import.*`)' },
					}),
				},
			)
			.get('/:id', async ({ params }) => ok(await materials.getDetail(idParamSchema.parse(params).id)), {
				erp: { permission: ['product:read'] },
				detail: routeDoc({
					summary: 'Get a material',
					description: 'One live material with its quantity on hand over every warehouse and category name.',
					permission: ['product:read'],
					params: idParamSchema,
					response: materialDetailSchema,
					errors: { 404: NOT_FOUND },
				}),
			})
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const parsed = createMaterialSchema.parse(body);
					const row = await materials.create(
						{
							...parsed,
							organizationId: catalogOrganizationId(parsed.organizationId, erp),
							createdBy: erp.session.user.id,
						} as never,
						erp.organizationId,
						auditActor(erp, request),
					);
					return status(201, created(row));
				},
				{
					erp: { permission: ['product:create'] },
					detail: routeDoc({
						summary: 'Create a material',
						description:
							'Creates a material with a `MAT-` code; the SKU must be free in the material catalog and scope. `storageWarehouseId` (a live warehouse, default `null` = every warehouse) limits where it may be stocked. `openingQuantity` with `openingWarehouseId` posts a receipt at the purchase price in the same transaction; with a storage warehouse it must be that one.',
						permission: ['product:create'],
						body: createMaterialSchema,
						response: materialSchema,
						status: 201,
						successDescription: 'The new material',
						errors: {
							409: 'The SKU is taken (`product.skuTaken`)',
							422: 'Unknown, archived or inactive material category (`inventory.categoryNotFound`); an opening quantity without its warehouse (`inventory.ruleViolation`); opening warehouse other than the storage warehouse (`inventory.storageWarehouseMismatch`); unknown or archived warehouse (`warehouse.notFound`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) =>
					ok(await materials.update(idParamSchema.parse(params).id, updateMaterialSchema.parse(body), auditActor(erp, request))),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a material',
						description:
							'Changes the sent fields; `code` and `sku` are immutable. A new `storageWarehouseId` must be a live warehouse and is refused while another warehouse still holds stock of the material; `null` lifts the limit. Existing stock is never moved.',
						permission: ['product:update'],
						params: idParamSchema,
						body: updateMaterialSchema,
						response: materialSchema,
						errors: {
							404: NOT_FOUND,
							422: 'Unknown, archived or inactive material category (`inventory.categoryNotFound`); another warehouse still holds stock (`inventory.materialStockElsewhere`, `errors[0].params.warehouse`); unknown or archived warehouse (`warehouse.notFound`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) => {
					await materials.archive(idParamSchema.parse(params).id, auditActor(erp, request));
					return noContent();
				},
				{
					erp: { permission: ['product:archive'] },
					detail: routeDoc({
						summary: 'Archive a material',
						description: 'Soft-deletes a material; its stock balances stay for history. Answers `data: null`.',
						permission: ['product:archive'],
						params: idParamSchema,
						response: z.null(),
						successDescription: 'Archived; `data` is null',
						errors: { 404: NOT_FOUND },
					}),
				},
			);
	}
}
