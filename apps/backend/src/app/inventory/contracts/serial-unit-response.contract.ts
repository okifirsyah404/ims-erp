import { z } from 'zod';
import { SERIAL_STATUSES } from '@drizzle/schemas/inventory.schema';
import { docDate, docEnum, docId, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the serial unit routes (`/products/:id/units`) as `/docs`
 * publishes them. They describe a drizzle row of `inventory.item_serials`,
 * JSON-encoded; the controller checks it with `AssertDoc<DocFits<.>>`.
 */

/** `data` of the unit routes: one serial unit. */
export const serialUnitSchema = z
	.object({
		id: docId('Unit id'),
		organizationId: z.string().nullable().describe('Organization owning the unit; null for a global unit'),
		productId: docId('Serialized product the unit belongs to').nullable(),
		serialNumber: z.string().describe('Serial number; a provisional one (`PO-.`) until the real one is entered on receipt'),
		isProvisionalSerial: z.boolean().describe('True while the serial is a placeholder of a pre-ordered unit'),
		assetTag: z.string().nullable(),
		status: docEnum(SERIAL_STATUSES, 'Where the unit is in its life; the kind of product limits which statuses it can take'),
		warehouseId: docId('Warehouse holding the unit').nullable(),
		binId: docId('Storage inside the warehouse').nullable(),
		acquiredOn: docDate('Date the unit was acquired').nullable(),
		warrantyExpiresOn: docDate('Date the warranty ends').nullable(),
		purchaseOrderLineId: docId('Purchase order line the unit was received against').nullable(),
		customerId: docId('Customer the unit was sold to').nullable(),
		companyId: docId('Customer company the unit was sold to').nullable(),
		movementId: docId('Stock movement that brought the unit in').nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A serial unit of a serialized product')
	.meta({ id: 'StockSerialUnit' });
