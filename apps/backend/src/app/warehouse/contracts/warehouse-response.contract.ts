import { z } from 'zod';
import { docId, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the warehouse routes as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks each against the service's return type
 * with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 *
 * Entity schemas carry a `Warehouse…` id so `components.schemas` holds them
 * once. Composite schemas are built from plain shape objects (not `.extend`)
 * so an id is never inherited by a different shape.
 */

/** Columns of `warehouse.warehouses`, with `imageUrl` already replaced by the signed cover URL. */
const warehouseShape = {
	id: docId('Warehouse id'),
	organizationId: z.string().nullable().describe('Always null: every warehouse is global; organization access comes from the organization links'),
	code: z.string().describe('Warehouse code (`WH-0001` when allocated by the numbering authority); immutable'),
	name: z.string(),
	responsibleEmployeeId: docId('Display-only person in charge (an employee); grants no access').nullable(),
	isDefault: z.boolean().describe('The default warehouse; at most one'),
	isActive: z.boolean().describe('An inactive warehouse accepts no new or edited storages'),
	imageUrl: z.string().nullable().describe('Signed URL of the cover photo, or null when there is none'),
	imageObjectKey: z.string().nullable().describe('Object-storage key of the cover photo (internal)'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp().nullable(),
	deletedAt: docTimestamp('When the warehouse was archived').nullable(),
};

/** The quantity counts a warehouse list row and a detail carry. */
const warehouseCountsShape = {
	productsCount: z.number().int().describe('Live serialized product units in the warehouse'),
	componentsCount: z.number().int().describe('Live serialized component units in the warehouse'),
	materialsCount: z.number().int().describe('Distinct materials with a positive on-hand quantity'),
	equipmentsCount: z.number().int().describe('Equipment assets currently located in the warehouse'),
	storagesCount: z.number().int().describe('Live storages (bins) of the warehouse'),
};

/** A warehouse row. */
export const warehouseRecordSchema = z.object(warehouseShape).describe('A warehouse').meta({ id: 'WarehouseRecord' });

/** One storage (bin) of a warehouse. */
export const warehouseStorageSchema = z
	.object({
		id: docId('Storage id'),
		warehouseId: docId('Owning warehouse'),
		code: z.string().describe('Storage code, unique within the warehouse; immutable'),
		name: z.string().nullable(),
		binType: z.string().nullable().describe('Free-text bin type'),
		capacity: z.string().nullable().describe('Capacity as a decimal string with three decimals'),
		isActive: z.boolean(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('When the storage was archived').nullable(),
	})
	.describe('A storage (bin) of a warehouse')
	.meta({ id: 'WarehouseStorage' });

/** The address of a warehouse (shared `location.addresses` row). */
export const warehouseAddressDataSchema = z
	.object({
		id: docId('Address id'),
		ownerType: z.string().describe('Polymorphic owner kind (`warehouse`)'),
		ownerId: docId('Owning warehouse'),
		tags: z.array(z.string()).describe('Canonical tags; `default` marks the main address'),
		isDefault: z.boolean().describe('Derived from the `default` tag'),
		label: z.string().nullable(),
		addressLine: z.string(),
		villageId: docId('Village of the location master').nullable(),
		postalCode: z.string().nullable(),
		contactName: z.string().nullable(),
		contactPhone: z.string().nullable(),
		rt: z.string().nullable(),
		rw: z.string().nullable(),
		latitude: z.string().nullable().describe('Decimal string with seven decimals'),
		longitude: z.string().nullable().describe('Decimal string with seven decimals'),
		point: z
			.object({ x: z.number(), y: z.number() })
			.nullable()
			.describe('PostGIS point (x = longitude, y = latitude)'),
		villagePath: z
			.object({
				villageId: docId('Village id'),
				villageName: z.string(),
				districtId: docId('District id').nullable(),
				districtName: z.string().nullable(),
				regencyId: docId('Regency id').nullable(),
				regencyName: z.string().nullable(),
				provinceId: docId('Province id').nullable(),
				provinceName: z.string().nullable(),
			})
			.nullable()
			.describe('Resolved village → province path, or null without a village'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('The address of a warehouse')
	.meta({ id: 'WarehouseAddress' });

/** One image of the warehouse gallery. */
export const warehouseImageSchema = z
	.object({
		id: docId('Image id'),
		url: z.string().nullable().describe('Signed URL of the image'),
		caption: z.string().nullable(),
		sortOrder: z.number().int().describe('Position in the gallery; the first image is the cover'),
	})
	.describe('An image of the warehouse gallery')
	.meta({ id: 'WarehouseImage' });

/** `data` of the list: a warehouse with its counts. */
export const warehouseWithCountsSchema = z
	.object({ ...warehouseShape, ...warehouseCountsShape })
	.describe('A warehouse with the counts of what it holds')
	.meta({ id: 'WarehouseWithCounts' });

/** `data` of create and update: a warehouse with its address, storages and counts. */
export const warehouseDetailSchema = z
	.object({
		...warehouseShape,
		...warehouseCountsShape,
		address: warehouseAddressDataSchema.nullable(),
		storages: z.array(warehouseStorageSchema),
	})
	.describe('A warehouse with its address, storages and counts')
	.meta({ id: 'WarehouseDetail' });

/** `data` of `GET /warehouses/:id`: the detail plus the image gallery. */
export const warehouseDetailWithImagesSchema = z
	.object({
		...warehouseShape,
		...warehouseCountsShape,
		address: warehouseAddressDataSchema.nullable(),
		storages: z.array(warehouseStorageSchema),
		images: z.array(warehouseImageSchema).describe('Gallery, cover first'),
	})
	.describe('A warehouse with its address, storages, counts and image gallery');

/** `data` of the cover photo routes: the warehouse row with its gallery. */
export const warehouseWithImagesSchema = z
	.object({
		...warehouseShape,
		images: z.array(warehouseImageSchema).describe('Gallery, cover first'),
	})
	.describe('A warehouse with its image gallery');

/** `data` of `GET /warehouses/mine` and `GET /warehouses/linked`: a warehouse with its storages. */
export const warehouseWithStoragesSchema = z
	.object({
		...warehouseShape,
		storages: z.array(warehouseStorageSchema),
	})
	.describe('A warehouse with its storages (bins)')
	.meta({ id: 'WarehouseWithStorages' });

/** `data` of `DELETE /warehouses/:id`: the archived row (`imageUrl` is the legacy column, not the signed URL). */
export const archivedWarehouseSchema = warehouseRecordSchema;

/** `data` of the removal routes that report whether something was removed. */
export const removedSchema = z.object({
	removed: z.boolean().describe('False when there was nothing to remove (the call is idempotent)'),
});

/** One person-in-charge grant as returned right after assigning. */
export const warehouseManagerSchema = z
	.object({
		id: docId('Assignment id'),
		warehouseId: docId('Warehouse'),
		userId: docUserId('The person in charge').nullable(),
		assignedBy: docUserId('The application admin who granted it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.describe('A person-in-charge grant')
	.meta({ id: 'WarehouseManager' });

/** One live person in charge of a warehouse, as the admin screen lists them. */
export const warehouseManagerViewSchema = z
	.object({
		userId: docUserId('The person in charge'),
		name: z.string().nullable().describe('Account name; null when the account no longer exists'),
		email: z.string().nullable().describe('Account email; null when the account no longer exists'),
		assignedBy: docUserId('The application admin who granted it').nullable(),
		assignedAt: docTimestamp(),
	})
	.describe('A live person in charge of a warehouse')
	.meta({ id: 'WarehouseManagerView' });

/** One account that may be assigned as a person in charge. */
export const warehouseManagerCandidateSchema = z
	.object({
		id: docUserId('Account id'),
		name: z.string(),
		email: z.string(),
	})
	.describe('An account that may be assigned as a person in charge')
	.meta({ id: 'WarehouseManagerCandidate' });

/** One organization linked to a warehouse. */
export const warehouseOrganizationLinkSchema = z
	.object({
		organizationId: z.string().describe('Id of the linked organization'),
		createdAt: docTimestamp('When the link was created'),
	})
	.describe('An organization linked to a warehouse')
	.meta({ id: 'WarehouseOrganizationLink' });

/** `data` of linking an organization. */
export const warehouseLinkResultSchema = z.object({
	created: z.boolean().describe('True when the link was created now; false when it already existed (idempotent retry)'),
});
