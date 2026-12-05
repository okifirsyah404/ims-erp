/**
 * Request schemas for the serial-unit routes (ADR-0026).
 *
 * @remarks
 * The unit rows stayed in `inventory` (`item_serials`) while the product
 * master moved to `product`, so the unit bodies and filters moved here with
 * them. The routes are still nested under the product they describe.
 */
import { z } from 'zod';
import { SERIAL_STATUSES } from '@drizzle/schemas/inventory.schema';
import { inventoryPaginationSchema } from './pagination.contract';

/** List filter for units. */
export const unitListQuerySchema = inventoryPaginationSchema.extend({
	productId: z.uuid().optional().describe('Ignored: the product is the one in the path'),
	status: z.enum(SERIAL_STATUSES).optional().describe('Only units in this status'),
	warehouseId: z.uuid().optional().describe('Only units held in this warehouse'),
	sort: z
		.enum(['serialNumber', 'status', 'acquiredOn', 'warrantyExpiresOn', 'createdAt'])
		.default('createdAt')
		.describe('Sort column'),
	order: z.enum(['asc', 'desc']).default('desc').describe('Sort direction'),
});

/** Body for registering a unit. */
export const createUnitSchema = z
	.object({
		serialNumber: z.string().min(1).describe('Serial number, unique per organization'),
		organizationId: z.string().min(1).nullable().optional().describe('Owning organization. Only an application admin may choose it (null = global unit); everyone else is pinned to their own organization'),
		status: z.enum(SERIAL_STATUSES).default('in_stock').describe('Initial status; the product kind limits the allowed ones. `pre_order` creates a unit with a provisional serial'),
		warehouseId: z.uuid().nullable().optional().describe('Warehouse holding the unit'),
		binId: z.uuid().nullable().optional().describe('Storage inside the warehouse'),
		assetTag: z.string().nullable().optional().describe('Asset tag of the unit'),
		acquiredOn: z.iso.date().nullable().optional().describe('Date acquired, `YYYY-MM-DD`'),
		warrantyExpiresOn: z.iso.date().nullable().optional().describe('Warranty end date, `YYYY-MM-DD`; not before `acquiredOn`'),
		notes: z.string().nullable().optional(),
	})
	.strict();

/** Body for replacing a provisional serial. */
export const replaceSerialSchema = z
	.object({ serialNumber: z.string().min(1).describe('The real serial number that replaces the provisional one') })
	.strict();
