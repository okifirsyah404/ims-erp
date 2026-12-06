import { z } from 'zod';
import { COMPONENT_UNIT_STATUSES } from '@drizzle/schemas/inventory.schema';
import { docEnum, docId, docMoney, docTimestamp } from '@http/openapi-fields';
import { unitBaseShape, unitModelSchema } from '@shared/units/unit.contract';

/** Response bodies of the inventory catalogs (ADR-0036, BE-9-1); checked with `AssertDoc` in the controllers. */

const catalogShape = {
	id: docId(),
	organizationId: z.string().nullable().describe('Owning organization; `null` = global'),
	code: z.string().describe('Code from the catalog series; immutable'),
	sku: z.string(),
	name: z.string(),
	description: z.string().nullable(),
	categoryId: z.string().nullable(),
	brand: z.string().nullable(),
	unitLabel: z.string(),
	isActive: z.boolean(),
	barcode: z.string().nullable(),
	sellingPrice: docMoney(),
	purchasePrice: docMoney(),
	currencyCode: z.string(),
	createdBy: z.string().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp().nullable(),
	deletedAt: docTimestamp().nullable(),
};

/** A component model: one row of `inventory.component_models`. */
export const componentModelSchema = z
	.object({
		...catalogShape,
		code: z.string().describe('Code from the `CMP-` series; immutable'),
		specification: z.string().nullable(),
		imageObjectKey: z.string().nullable().describe('Storage key of the cover (internal); use `imageUrl`'),
		warrantyMonths: z.number().nullable(),
		slug: z.string().nullable(),
		isPublished: z.boolean(),
		publishedAt: docTimestamp().nullable(),
		listingSpecs: z.string().nullable(),
		priceMode: z.string(),
		priceCaption: z.string().nullable(),
		outOfStockMode: z.string(),
		leadTimeLabel: z.string().nullable(),
		applications: z.array(z.string()),
		popularity: z.number(),
	})
	.meta({ id: 'ComponentModel' })
	.describe('A component model of the catalog');

export const componentModelListRowSchema = z.intersection(
	componentModelSchema,
	z.object({
		imageUrl: z.string().nullable().optional(),
		categoryName: z.string().nullable(),
		unitsInStock: z.number().describe('Units `in_stock` over every warehouse'),
		quantityOnHand: z.string().nullable().describe('With `warehouseId`: units `in_stock` there'),
	}),
);

const galleryImage = z.object({
	id: docId(),
	url: z.string().nullable(),
	caption: z.string().nullable(),
	sortOrder: z.number(),
});

export const componentModelDetailSchema = z.intersection(
	componentModelSchema,
	z.object({
		imageUrl: z.string().nullable(),
		images: z.array(galleryImage),
		categoryName: z.string().nullable(),
		unitsInStock: z.number(),
	}),
);

export const componentGalleryImageSchema = galleryImage.meta({ id: 'ComponentModelImage' });

/** A component unit (`inventory.component_units`). */
export const componentUnitSchema = z
	.object({
		...unitBaseShape,
		componentModelId: docId('Component model id'),
		status: docEnum(COMPONENT_UNIT_STATUSES, 'Component unit status'),
	})
	.meta({ id: 'ComponentUnit' })
	.describe('One real component (one serial number)');

export const componentUnitDetailSchema = z.intersection(componentUnitSchema, z.object({ model: unitModelSchema }));

const createdUnit = z
	.object({
		id: docId(),
		componentModelId: docId(),
		serialNumber: z.string(),
		status: z.string(),
		storageWarehouseId: z.string().nullable(),
		binId: z.string().nullable(),
		acquiredOn: z.string().nullable(),
		warrantyExpiresOn: z.string().nullable(),
		supplierWarrantyExpiresOn: z.string().nullable(),
		purchaseOrderLineId: z.string().nullable(),
		customerId: z.string().nullable(),
		companyId: z.string().nullable(),
		movementId: z.string().nullable(),
		unitCost: docMoney().nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.nullable();

export const componentModelCreatedSchema = z.intersection(componentModelSchema, z.object({ firstUnit: createdUnit }));

/** A material: one row of `inventory.materials`. */
export const materialSchema = z
	.object({
		...catalogShape,
		code: z.string().describe('Code from the `MAT-` series; immutable'),
		minStockQty: z.string().describe('Low-stock threshold (decimal string)'),
		storageWarehouseId: z.string().nullable().describe('The one warehouse the material may be stocked in; `null` = every warehouse (BE-9-2)'),
	})
	.meta({ id: 'Material' })
	.describe('A material of the catalog (quantities only)');

export const materialListRowSchema = z.intersection(
	materialSchema,
	z.object({
		categoryName: z.string().nullable(),
		quantityTotal: z.string().describe('Quantity on hand over every warehouse (decimal string)'),
		quantityOnHand: z.string().nullable().describe('With `warehouseId`: quantity on hand there'),
	}),
);

export const materialDetailSchema = z.intersection(
	materialSchema,
	z.object({ quantityTotal: z.string(), categoryName: z.string().nullable() }),
);

export const catalogRangesSchema = z.object({
	maxSellingPrice: docMoney(),
	maxStock: z.number(),
});

export const catalogImportResultSchema = z.object({
	imported: z.number(),
	errors: z.array(z.object({ row: z.number(), code: z.string(), value: z.string() })),
});
