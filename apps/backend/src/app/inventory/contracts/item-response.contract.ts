import { z } from 'zod';
import { DEPRECIATION_METHODS, ITEM_CONDITIONS, ITEM_KINDS, ITEM_STATUSES } from '@drizzle/schemas/inventory.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp } from '@http/openapi-fields';

/**
 * Response bodies of the asset register routes (`/inventory/items`,
 * `/inventory/item-categories`) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each against the service's return
 * type with `AssertDoc<DocFits<.>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 */

/** `data` of the asset routes: one physical unit of the asset register (a row of `inventory.items`). */
export const itemRecordSchema = z
	.object({
		id: docId('Asset id'),
		organizationId: z.string().nullable().describe('Owning organization'),
		code: z.string().describe('Asset code from the `AST-` numbering, allocated when the asset is registered'),
		name: z.string(),
		description: z.string().nullable(),
		itemKind: docEnum(ITEM_KINDS, 'Kind of asset'),
		itemCategoryId: z.string().nullable().describe('Category of the asset (`inventory.item_categories`)'),
		serialNumber: z.string().nullable().describe('Manufacturer serial number; unique per organization among live assets'),
		barcode: z.string().nullable(),
		acquisitionDate: docDate('Date the asset was acquired').nullable(),
		acquisitionCost: docMoney('Cost when acquired, in minor units'),
		salvageValue: docMoney('Expected value at the end of its useful life, in minor units'),
		accumulatedDepreciation: docMoney('Depreciation posted so far, in minor units; written only by the finance depreciation run'),
		bookValue: docMoney('Acquisition cost minus accumulated depreciation, in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		usefulLifeMonths: z.number().nullable(),
		depreciationMethod: docEnum(DEPRECIATION_METHODS),
		depreciationStartedOn: docDate('Date the depreciation starts').nullable(),
		condition: docEnum(ITEM_CONDITIONS, 'Current physical condition; follows the latest condition check'),
		status: docEnum(
			ITEM_STATUSES,
			'`ready` available; `borrowed` out on a borrowing; `maintenance` in service; `inactive` parked with a reason; `lost` reported lost; `disposed` disposed (terminal)',
		),
		deactivationReason: z.string().nullable().describe('Why the asset was parked (`inactive` only)'),
		locationDescription: z.string().nullable().describe('Free-text location'),
		warehouseId: z.string().nullable().describe('Warehouse holding the asset (`warehouse.warehouses`); null while borrowed or never placed'),
		storageId: z.string().nullable().describe('Storage inside the warehouse (`warehouse.warehouse_storages`)'),
		custodianEmployeeId: z.string().nullable().describe('Employee in charge (`human_resource.employees`)'),
		borrowedSince: docTimestamp('When the open borrowing issued the asset; null when nothing is out').nullable(),
		supplierCompanyId: z.string().nullable().describe('Supplier it was bought from (`supplier.companies`)'),
		purchaseOrderId: z.string().nullable().describe('Purchase order it was bought on (`procurement.purchase_orders`)'),
		documentId: z.string().nullable().describe('Related document (`document.documents`)'),
		imageUrl: z.string().nullable().describe('Short-lived signed URL of the cover photo; null without a photo'),
		imageObjectKey: z.string().nullable().describe('Storage key of the cover photo; use `imageUrl` to show it'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('Set when the asset is archived or disposed').nullable(),
	})
	.meta({ id: 'ItemRecord' })
	.describe('A physical asset or tool of the register');

/** `data` rows of `GET /inventory/items`: the asset plus the name of its warehouse. */
export const itemListRowSchema = z
	.intersection(
		itemRecordSchema,
		z.object({ warehouseName: z.string().nullable().describe('Name of the warehouse holding the asset; null when unallocated') }),
	)
	.meta({ id: 'ItemListRow' })
	.describe('A register row: the asset with the name of its warehouse');

/** `data` of the item kinds route. */
export const itemKindsSchema = z.array(z.enum(ITEM_KINDS).describe('An asset kind')).describe('Every asset kind, for form and filter options');

/** `data` of the register import. */
export const itemImportResultSchema = z.object({
	imported: z.number().describe('Rows registered; 0 when any row had a problem (all-or-nothing)'),
	errors: z
		.array(
			z.object({
				row: z.number().describe('Spreadsheet row number'),
				code: z.string().describe('Problem code, translated by the web admin'),
				value: z.string().describe('The cell value that caused it'),
			}),
		)
		.describe('Every problem found; empty when the import went through'),
});

/** One photo of the asset gallery. */
export const itemGalleryImageSchema = z
	.object({
		id: docId('Image id'),
		url: z.string().nullable().describe('Short-lived signed URL of the image'),
		caption: z.string().nullable(),
		sortOrder: z.number().describe('Position in the gallery; 0 is the cover'),
	})
	.meta({ id: 'ItemGalleryImage' })
	.describe('An image of the asset gallery');

/** `data` of `PUT`/`DELETE /inventory/items/:id/image`: the asset with its whole gallery. */
export const itemWithImagesSchema = z
	.intersection(itemRecordSchema, z.object({ images: z.array(itemGalleryImageSchema).describe('Gallery, cover first') }))
	.describe('The asset with its photo gallery');

/** `data` of the category routes (a row of `inventory.item_categories`). */
export const itemCategorySchema = z
	.object({
		id: docId('Category id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Category code; unique per organization'),
		name: z.string(),
		parentCategoryId: z.string().nullable().describe('Parent category; the tree is at most 3 levels deep'),
		itemKind: docEnum(ITEM_KINDS, 'Kind of asset the category holds'),
		defaultUsefulLifeMonths: z.number().nullable().describe('Useful life the depreciation run uses for its assets'),
		defaultDepreciationMethod: docEnum(DEPRECIATION_METHODS, 'Depreciation method the run uses for its assets'),
		isActive: z.boolean(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('Set when the category is archived').nullable(),
	})
	.meta({ id: 'ItemCategory' })
	.describe('An asset category with its default depreciation rule');
