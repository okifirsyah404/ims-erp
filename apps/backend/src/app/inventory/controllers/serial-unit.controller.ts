import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, ok, okPaginated } from '@http/response';
import { z } from 'zod';
import {
	createUnitSchema,
	replaceSerialSchema,
	unitListQuerySchema,
} from '../contracts/serial-unit.contract';
import { idParamSchema } from '../contracts/pagination.contract';
import { SERIAL_UNIT_SERVICE_TOKEN } from '../constants/di';
import { serialUnitSchema } from '../contracts/serial-unit-response.contract';
import type { SerialUnitService } from '../services/serial-unit.service';

/** `/docs` must match what the serial unit service returns. */
export type TSerialUnitDocs = [AssertDoc<DocFits<Awaited<ReturnType<SerialUnitService['registerUnit']>>, typeof serialUnitSchema>>];

/** Path of the unit routes with a unit: the handler reads `unitId` (a unit is looked up by its own id, not through the product). */
const unitParamsSchema = z.object({
	id: z.uuid().describe('Product id (not used to look the unit up)'),
	unitId: z.string().describe('Unit id'),
});

/**
 * REST controller for serial units of a serialized product (ADR-0026).
 *
 * @remarks
 * The routes are nested under the product they describe (`/products/:id/units`)
 * so the URLs the web-admin already calls keep their shape, but the unit rows
 * are `inventory.item_serials` and the matrix lives in this module, so the
 * controller and the service do too. The product id is validated by the
 * service through the `product` module contract, never by a local join.
 */
export class SerialUnitController {
	/** Builds the Elysia plugin mounting the unit routes. */
	static plugin() {
		const units = container.resolve<SerialUnitService>(SERIAL_UNIT_SERVICE_TOKEN);

		return domainPlugin({
			name: 'inventory-serial-units',
			prefix: '/products',
			tags: ['Inventory'],
			guards: 'erp',
		})
			.get(
				'/:id/units',
				async ({ params, query }) => {
					const id = idParamSchema.parse(params).id;
					const parsed = unitListQuerySchema.parse(query);
					return okPaginated(await units.paginate({ ...parsed, productId: id }));
				},
				{
					erp: { permission: ['product:read'] },
					detail: routeDoc({
						summary: 'List the units of a product',
						description:
							'One page of the serial units of one serialized product, ordered by serial number. Filter by status or warehouse. The `productId` query parameter is ignored: the product is the one in the path.',
						permission: ['product:read'],
						params: idParamSchema,
						query: unitListQuerySchema,
						response: serialUnitSchema,
						paginated: true,
						errors: [],
					}),
				},
			)
			.post(
				'/:id/units',
				async ({ params, body, erp, status }) => {
					const id = idParamSchema.parse(params).id;
					const parsed = createUnitSchema.parse(body);
					const row = await units.registerUnit(id, {
						...parsed,
						organizationId: resolveOrganizationId(parsed.organizationId, erp),
					});
					return status(201, created(row));
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Register a unit of a product',
						description:
							'Registers one serial unit of a serialized product. A unit created as `pre_order` gets a provisional serial (`PO-.`) when none is sent, to be replaced once on receipt; any other status needs a serial number. The status must be allowed for the product kind. Only an application admin may choose the owning organization (or null for a global unit); everyone else registers into their own organization. No stock movement is posted: use the stock receipt for that.',
						permission: ['product:update'],
						params: idParamSchema,
						body: createUnitSchema,
						response: serialUnitSchema,
						status: 201,
						errors: {
							404: 'Product not found or archived (`product.notFound`)',
							409: 'A unit with this serial number already exists for the organization (`inventory.serialTaken`)',
							422: 'The product is not serialized, the status is not allowed for its kind, or no serial number was sent for a unit that is not pre-ordered (`inventory.ruleViolation`)',
						},
					}),
				},
			)
			.patch(
				'/:id/units/:unitId',
				async ({ params, body }) => {
					const { unitId } = params as { unitId: string };
					const row = await units.replaceProvisionalSerial(
						unitId,
						replaceSerialSchema.parse(body).serialNumber,
					);
					return ok(row);
				},
				{
					erp: { permission: ['product:update'] },
					detail: routeDoc({
						summary: 'Replace a provisional serial',
						description:
							'Replaces the provisional serial of a pre-ordered unit with the real one. This is the only edit allowed on a serial number and it can happen once: the unit must still be `pre_order` with a provisional serial. The unit is looked up by `unitId` alone; the product in the path is not checked.',
						permission: ['product:update'],
						params: unitParamsSchema,
						body: replaceSerialSchema,
						response: serialUnitSchema,
						errors: {
							404: 'Unit not found (`inventory.unitNotFound`)',
							409: 'A unit with this serial number already exists (`inventory.serialTaken`)',
							422: 'Only a pre-ordered unit with a provisional serial can be replaced, or it was already replaced (`inventory.ruleViolation`)',
						},
					}),
				},
			);
	}
}

/**
 * Resolves the tenant scope for a new unit.
 *
 * @remarks
 * A client may only request a **global** row (`null`) when it is an
 * application administrator. Everyone else is pinned to their own organization
 * regardless of what the body asked for - the body is input, never
 * authorization evidence.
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
		return erp.organizationId;
	}
	return erp.organizationId;
}
