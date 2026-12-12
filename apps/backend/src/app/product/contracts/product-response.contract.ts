import { z } from 'zod';
import { OUT_OF_STOCK_MODES, PRICE_MODES, PRODUCT_UNIT_STATUSES } from '@drizzle/schemas/product.schema';
import { docEnum, docId, docMoney, docTimestamp } from '@http/openapi-fields';
import { unitBaseShape, unitModelSchema } from '@shared/units/unit.contract';
import { COMPOSITION_ITEM_TYPES } from './product.contract';

/**
 * Response bodies of the product module as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controllers check each against the service's return
 * type with `AssertDoc<DocFits<…>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 */

/** One image of a product gallery (cover first). */
export const productImageSchema = z
	.object({
		id: docId('Image id'),
		url: z.string().nullable().describe('Short-lived URL of the image (valid for one hour); `null` when the storage cannot sign one'),
		caption: z.string().nullable().describe('Caption'),
		sortOrder: z.number().describe('Position in the gallery; the lowest is the cover'),
	})
	.meta({ id: 'ProductImage' })
	.describe('One gallery image');

/** A product model: one row of `product.product_models`, listing columns included (ADR-0036). */
export const productRecordSchema = z
	.object({
		id: docId('Product id'),
		organizationId: z.string().nullable().describe('Owning organization; `null` = a global item visible to every organization'),
		code: z.string().describe('Code from the `PRD-` series; immutable'),
		sku: z.string().describe('Manufacturer/business SKU, unique per organization; immutable'),
		name: z.string(),
		description: z.string().nullable(),
		productCategoryId: z.string().nullable().describe('Category (`ProductCategory`)'),
		brand: z.string().nullable(),
		specification: z.string().nullable(),
		imageObjectKey: z.string().nullable().describe('Storage key of the cover photo (internal); use `imageUrl` of the detail'),
		unitLabel: z.string().describe('Unit of measure: pcs, unit, set, paket, titik, m, roll, kg, jam, bulan, tahun, lic, lot or pulau'),
		isActive: z.boolean().describe('Offered for new documents'),
		warrantyMonths: z.number().nullable().describe('Standard customer warranty in months; `null` = none'),
		barcode: z.string().nullable(),
		sellingPrice: docMoney('Selling price in minor units'),
		purchasePrice: docMoney('Purchase price in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		slug: z.string().nullable().describe('Website listing slug; `null` = no listing'),
		isPublished: z.boolean().describe('The listing is shown on the website'),
		publishedAt: docTimestamp('First publication of the listing').nullable(),
		listingSpecs: z.string().nullable().describe('One-line specification of the listing'),
		priceMode: docEnum(PRICE_MODES, 'Listing price: `list` shows the selling price, `rfq` asks for a quotation'),
		priceCaption: z.string().nullable(),
		outOfStockMode: docEnum(OUT_OF_STOCK_MODES, 'What the website shows when nothing is in stock'),
		leadTimeLabel: z.string().nullable(),
		applications: z.array(z.string()).describe('Use-case tags of the listing'),
		popularity: z.number().describe('Sort weight of the listing'),
		websiteSummary: z.string().nullable().describe('ERP-0333: introduction on the website product page'),
		websiteFeatures: z.array(z.string()).describe('ERP-0333: feature bullets on the website product page'),
		websiteSpecs: z.array(z.object({ label: z.string(), value: z.string() })).describe('ERP-0333: specification table on the website product page'),
		websiteDatasheetObjectKey: z.string().nullable().describe('ERP-0333: storage key of the datasheet PDF'),
		isFeatured: z.boolean().describe('ERP-0333: featured on the website home page'),
		createdBy: z.string().nullable().describe('User who created the product'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp('Set when the product is archived').nullable(),
	})
	.meta({ id: 'ProductRecord' })
	.describe('A product model of the catalog');

/** A row of the paginated list: the record, its cover URL and its units in stock. */
export const productListRowSchema = z.intersection(
	productRecordSchema,
	z.object({
		imageUrl: z.string().nullable().describe('Short-lived URL of the cover photo; `null` = none'),
		unitsInStock: z.number().describe('Units `in_stock` over every warehouse'),
	}),
);

/** A product unit (`product.product_units`) as the unit list returns it (BE-9-1). */
export const productUnitSchema = z
	.object({
		...unitBaseShape,
		productModelId: docId('Product model id'),
		status: docEnum(PRODUCT_UNIT_STATUSES, 'Product unit status'),
		installationStartedAt: docTimestamp('Start of the installation at the customer').nullable(),
		installationFinishedAt: docTimestamp('End of the installation').nullable(),
	})
	.meta({ id: 'ProductUnit' })
	.describe('One real product (one serial number)');

/** A product unit with its model (unit detail). */
export const productUnitDetailSchema = z.intersection(productUnitSchema, z.object({ model: unitModelSchema }));

/** `POST /products` answer: the model and the first unit when one was sent. */
export const productCreatedSchema = z.intersection(
	productRecordSchema,
	z.object({
		firstUnit: z
			.object({
				id: docId('Unit id'),
				productModelId: docId(),
				serialNumber: z.string(),
				status: z.string(),
				storageWarehouseId: z.string().nullable(),
				binId: z.string().nullable(),
				acquiredOn: z.string().nullable(),
				warrantyExpiresOn: z.string().nullable(),
				supplierWarrantyExpiresOn: z.string().nullable(),
				installationStartedAt: docTimestamp().nullable(),
				installationFinishedAt: docTimestamp().nullable(),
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
			.nullable()
			.describe('The first unit created with the model; `null` without `serialNumber`'),
	}),
);

/** One line of the composition of a product. */
export const productComponentRowSchema = z
	.object({
		id: docId('Composition line id'),
		itemType: z.enum(COMPOSITION_ITEM_TYPES).describe('`component` or `material`'),
		itemId: docId('The component model or material'),
		code: z.string().describe('Code of the item (`CMP-…` / `MAT-…`)'),
		sku: z.string(),
		name: z.string(),
		categoryId: z.string().nullable().describe('Component or material category'),
		categoryName: z.string().nullable(),
		brand: z.string().nullable(),
		unitLabel: z.string(),
		quantity: z.string().describe('Needed per one unit of the product, as a decimal string (`numeric(18,3)`)'),
		onHand: z.string().describe('Component: units in stock; material: quantity on hand over every warehouse'),
		sortOrder: z.number(),
		isArchived: z.boolean().describe('The component was archived after it was added'),
	})
	.meta({ id: 'ProductComponentLine' })
	.describe('A component or material a product is made of');

/** A product with its cover URL and the whole gallery. */
export const productWithImagesSchema = z.intersection(
	productRecordSchema,
	z.object({
		imageUrl: z.string().nullable().describe('Short-lived URL of the cover photo; `null` = none'),
		images: z.array(productImageSchema).describe('Gallery, cover first'),
	}),
);

/** One product as the detail screen reads it: the record, cover, gallery and composition. */
export const productDetailSchema = z.intersection(
	productWithImagesSchema,
	z.object({ components: z.array(productComponentRowSchema).describe('Components and materials, in order') }),
);

/** Slider bounds of the list filters. */
export const productRangesSchema = z.object({
	maxSellingPrice: docMoney('Highest selling price among the live products, minor units'),
	maxStock: z.number().describe('Highest number of units in stock of one live product'),
});

/** Outcome of an all-or-nothing import. */
export const productImportResultSchema = z.object({
	imported: z.number().describe('Rows created; 0 when any row failed (nothing is saved then)'),
	errors: z
		.array(
			z.object({
				row: z.number().describe('Spreadsheet row number'),
				code: z.string().describe('Error code the web admin translates, e.g. `skuTaken`, `amountInvalid`, `duplicate`'),
				value: z.string().describe('The offending cell value'),
			}),
		)
		.describe('Every problem found, by row; empty on success'),
});

/** A product category: one row of `product.product_categories`. */
export const productCategorySchema = z
	.object({
		id: docId('Category id'),
		slug: z.string().describe('Lower-case kebab slug the public website links to; fixed after creation'),
		name: z.string(),
		shortName: z.string().nullable(),
		sortOrder: z.number().describe('Position in pickers (ascending)'),
		description: z.string().nullable(),
		icon: z.string().nullable().describe('ERP-0333 (WP-3): icon of the website category card'),
		imageObjectKey: z.string().nullable().describe('ERP-0333 (WP-3): storage key of the website category image'),
		imageUrl: z.string().nullable().describe('Short-lived URL of the website category image'),
		isActive: z.boolean().describe('Offered for new products'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp('Set when the category is archived').nullable(),
	})
	.meta({ id: 'ProductCategory' })
	.describe('A product category (one level, company-wide)');

/** A website listing as the admin screen shows it: the listing columns of one product. */
export const productListingSchema = z
	.object({
		id: docId('Product id; a listing is addressed by it'),
		sku: z.string(),
		name: z.string(),
		sellingPrice: docMoney('Selling price in minor units'),
		slug: z.string().nullable().describe('Website slug'),
		isPublished: z.boolean().describe('Shown on the website'),
		publishedAt: docTimestamp('First publication').nullable(),
		listingSpecs: z.string().nullable().describe('One-line specification'),
		priceMode: docEnum(PRICE_MODES, '`list` shows the selling price, `rfq` asks for a quotation'),
		priceCaption: z.string().nullable(),
		outOfStockMode: docEnum(OUT_OF_STOCK_MODES, 'What the website shows when nothing is in stock'),
		leadTimeLabel: z.string().nullable(),
		applications: z.array(z.string()).describe('Use-case tags'),
		popularity: z.number().describe('Sort weight'),
		websiteSummary: z.string().nullable().describe('ERP-0333 (WP-1): introduction on the website product page'),
		websiteFeatures: z.array(z.string()).describe('ERP-0333 (WP-1): feature bullets'),
		websiteSpecs: z.array(z.object({ label: z.string(), value: z.string() })).describe('ERP-0333 (WP-1): specification table'),
		datasheetUrl: z.string().nullable().describe('ERP-0333 (WP-1): short-lived URL of the datasheet PDF; null = none'),
		isFeatured: z.boolean().describe('ERP-0333 (WP-3): featured on the website home page'),
		updatedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ProductListing' })
	.describe('The website listing of a product');
