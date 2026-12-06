import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import type { IPermissionResolver } from '@authorization/permission-resolver';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import type { TAuditActor } from '@shared/audit';
import {
	addUnitSchema,
	unitListQuerySchema,
	unitParamsSchema,
	updateProductUnitSchema,
} from '@shared/units/unit.contract';
import { INSTALLED_COMPONENT_SERVICE_TOKEN, PRODUCT_UNIT_SERVICE_TOKEN } from '../constants/di';
import {
	installComponentSchema,
	installedComponentListQuerySchema,
	installedComponentSchema,
	installParamsSchema,
	removeComponentSchema,
} from '../contracts/installed-component.contract';
import { idParamSchema } from '../contracts/product.contract';
import { productUnitDetailSchema, productUnitSchema } from '../contracts/product-response.contract';
import type { InstalledComponentService, TInstalledComponentView } from '../services/installed-component.service';
import type { ProductUnitService, TProductUnitDetail, TProductUnitView } from '../services/product-unit.service';

/** `/docs` must match what the unit service returns. */
export type TProductUnitDocs = [
	AssertDoc<DocFits<TProductUnitView, typeof productUnitSchema>>,
	AssertDoc<DocFits<TProductUnitDetail, typeof productUnitDetailSchema>>,
	AssertDoc<DocFits<TInstalledComponentView, typeof installedComponentSchema>>,
];

const NOT_FOUND = 'The product does not exist or is archived (`product.notFound`)';
const UNIT_NOT_FOUND = `${NOT_FOUND}; or the unit is not a live unit of this product (\`inventory.unitNotFound\`)`;
const INSTALL_NOT_FOUND = `${UNIT_NOT_FOUND}; or the install is not one of this unit (\`product.installNotFound\`)`;

function auditActor(erp: ErpContext, request: Request): TAuditActor {
	return {
		userId: erp.session.user.id,
		email: erp.session.user.email,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/**
 * REST controller for the units of a product model (`/products/:id/units`, BE-9-1).
 *
 * @remarks
 * HTTP only. The unit cost is returned (and accepted on Add unit) only for
 * callers holding `product:read_cost`, decided here from the guard-resolved
 * roles and passed to the service as a flag.
 */
export class ProductUnitController {
	static plugin() {
		const units = container.resolve<ProductUnitService>(PRODUCT_UNIT_SERVICE_TOKEN);
		const installs = container.resolve<InstalledComponentService>(INSTALLED_COMPONENT_SERVICE_TOKEN);
		const resolver = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeCost = (erp: ErpContext) =>
			resolver.hasPermission(
				erp.organizationId,
				erp.member.role.split(',').map((role) => role.trim()),
				{ product: ['read_cost'] },
			);

		return domainPlugin({ name: 'product-units', prefix: '/products', tags: ['Product'], guards: 'erp' })
			.get(
				'/:id/units',
				async ({ params, query, erp }) =>
					okPaginated(
						await units.list(idParamSchema.parse(params).id, unitListQuerySchema.parse(query), await canSeeCost(erp)),
					),
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the units of a product',
						description:
							'One page of the units (`product.product_units`) of one product model: serial number, status, storage warehouse and bin with names, procurement date, supplier and customer warranty ends, customer, installation period. Filter by `status`, `storageWarehouseId`, `serialNumber`; sortable. `unitCost` is `null` without `product:read_cost`.',
						permission: ['product:read'],
						params: idParamSchema,
						query: unitListQuerySchema,
						response: productUnitSchema,
						paginated: true,
						errors: { 404: NOT_FOUND, 422: 'Unknown `status` (`product.ruleViolation`)' },
					}),
				},
			)
			.post(
				'/:id/units',
				async ({ params, body, erp, request, status }) =>
					status(
						201,
						created(
							await units.add(
								idParamSchema.parse(params).id,
								addUnitSchema.parse(body),
								await canSeeCost(erp),
								auditActor(erp, request),
							),
						),
					),
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Add a unit',
						description:
							'Adds one unit `in_stock` in `storageWarehouseId` (optional bin of that warehouse). The cost is `unitCost` for `product:read_cost` holders, else the purchase price. Writes the audit entry `item_unit.created`.',
						permission: ['product:update'],
						params: idParamSchema,
						body: addUnitSchema,
						response: productUnitDetailSchema,
						status: 201,
						successDescription: 'The new unit',
						errors: {
							404: NOT_FOUND,
							409: 'A live unit already uses the serial number (`inventory.serialTaken`)',
							422: 'Inactive warehouse, a bin of another warehouse, or a supplier warranty before the procurement date (`product.ruleViolation`)',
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
						summary: 'Get a unit',
						description:
							'One unit with the list fields and its model (id, code, SKU, name). A unit of another model answers 404. `unitCost` is `null` without `product:read_cost`.',
						permission: ['product:read'],
						params: unitParamsSchema,
						response: productUnitDetailSchema,
						errors: { 404: UNIT_NOT_FOUND },
					}),
				},
			)
			.patch(
				'/:id/units/:unitId',
				async ({ params, body, erp, request }) => {
					const { id, unitId } = unitParamsSchema.parse(params);
					return ok(
						await units.update(id, unitId, updateProductUnitSchema.parse(body), await canSeeCost(erp), auditActor(erp, request)),
					);
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Update a unit',
						description:
							'Changes only `binId`, `notes` and the installation period of a unit. The bin must belong to the unit storage warehouse and is refused while the unit is outside a warehouse. Serial number, status, storage warehouse and customer change only through receipts, movements, deliveries and returns. Writes the audit entry `item_unit.updated`.',
						permission: ['product:update'],
						params: unitParamsSchema,
						body: updateProductUnitSchema,
						response: productUnitDetailSchema,
						errors: {
							404: UNIT_NOT_FOUND,
							422: 'A bin while the unit is outside a warehouse, a bin of another warehouse, or an installation ending before it starts (`product.ruleViolation`)',
						},
					}),
				},
			)
			.get(
				'/:id/units/:unitId/installed-components',
				async ({ params, query }) => {
					const { id, unitId } = unitParamsSchema.parse(params);
					return okPaginated(await installs.list(id, unitId, installedComponentListQuerySchema.parse(query)));
				},
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the components installed in a unit',
						description:
							'One page of the component units installed in one product unit (`product.installed_components`, BE-10-1): serial number, component model with cover, installed at/by, and for removed rows removed at/by and the reason. Only current installs unless `includeRemoved=true` (history). `search` matches the component serial number or name.',
						permission: ['product:read'],
						params: unitParamsSchema,
						query: installedComponentListQuerySchema,
						response: installedComponentSchema,
						paginated: true,
						errors: { 404: UNIT_NOT_FOUND },
					}),
				},
			)
			.post(
				'/:id/units/:unitId/installed-components',
				async ({ params, body, erp, request, status }) => {
					const { id, unitId } = unitParamsSchema.parse(params);
					return status(
						201,
						created(await installs.install(id, unitId, installComponentSchema.parse(body), auditActor(erp, request))),
					);
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Install a component unit',
						description:
							'Installs an `in_stock` component unit in the product unit: the component unit becomes `installed` (out of its warehouse) and an install row is written, in one transaction. A component model outside the product composition answers 409 `product.componentNotInComposition` unless `acknowledgeIncompatible` is `true`; the install is then flagged `outOfComposition`. No stock movement is posted. Writes the audit entry `product.componentInstalled`.',
						permission: ['product:update'],
						params: unitParamsSchema,
						body: installComponentSchema,
						response: installedComponentSchema,
						status: 201,
						successDescription: 'The new install',
						errors: {
							404: `${UNIT_NOT_FOUND}; or the component unit does not exist (\`inventory.unitNotFound\`)`,
							409: 'The component unit is not `in_stock` (`product.componentUnitUnavailable`), is installed in a product unit (`product.componentAlreadyInstalled`), or is outside the composition without the acknowledgement (`product.componentNotInComposition`)',
						},
					}),
				},
			)
			.post(
				'/:id/units/:unitId/installed-components/:installId/remove',
				async ({ params, body, erp, request }) => {
					const { id, unitId, installId } = installParamsSchema.parse(params);
					return ok(await installs.remove(id, unitId, installId, removeComponentSchema.parse(body), auditActor(erp, request)));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Remove an installed component unit',
						description:
							'Removes a current install: sets `removedAt`, the reason and who removed it (the row stays as history). The component unit goes back `in_stock` in `storageWarehouseId` (optional bin), chosen by the technician; with reason `damaged` it becomes `damaged` and the warehouse is optional. Writes the audit entry `product.componentRemoved`.',
						permission: ['product:update'],
						params: installParamsSchema,
						body: removeComponentSchema,
						response: installedComponentSchema,
						successDescription: 'The removed install',
						errors: {
							404: INSTALL_NOT_FOUND,
							409: 'The install was removed already (`product.installAlreadyRemoved`)',
							422: 'No warehouse for a non-damaged removal (validation), an inactive warehouse or a bin of another warehouse (`product.ruleViolation`)',
						},
					}),
				},
			);
	}
}
