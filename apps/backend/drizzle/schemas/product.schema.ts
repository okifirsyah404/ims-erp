/**
 * Product module schema — owns the `product` Postgres schema (ADR-0026).
 *
 * @remarks
 * Split out of `inventory`: the product (SKU) master with its website listing
 * columns (ADR-0024 Q14), the product categories, the module settings and the
 * code series of products, materials and components.
 *
 * Stock balances, the stock ledger and serial units stay in `inventory`, which
 * points at `product.products` through plain nullable ids (ADR-0014).
 *
 * ADR-0036 (ERP-0290, phase I1) adds the product model catalog, the product
 * units and the installed component history beside `products`; the backend
 * moves to them in phase I3 (ERP-0292).
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { createCodeNumberingTable } from '@shared/numbering/table';
import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	numeric,
	pgSchema,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';
import type { PgColumn } from 'drizzle-orm/pg-core';

export const productSchema = pgSchema('product');

/* ------------------------------------------------------------------------ *
 * Vocabularies
 * ------------------------------------------------------------------------ */

/** Product kinds: consumables only. Tools are `items`, services neither. */
export const PRODUCT_KINDS = ['product', 'component', 'material'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

/** Fixed unit list (ADR-0011), guarded by a CHECK. */
export const ITEM_UNITS = [
	'pcs',
	'unit',
	'set',
	'paket',
	'titik',
	'm',
	'roll',
	'kg',
	'jam',
	'bulan',
	'tahun',
	'lic',
	'lot',
	'pulau',
] as const;
export type ItemUnit = (typeof ITEM_UNITS)[number];

/** What the public website shows when nothing is available. */
export const PRICE_MODES = ['list', 'rfq'] as const;
export type PriceMode = (typeof PRICE_MODES)[number];
export const OUT_OF_STOCK_MODES = ['out', 'preorder', 'request'] as const;
export type OutOfStockMode = (typeof OUT_OF_STOCK_MODES)[number];

/* ------------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------------ */

/**
 * Builds the partial-unique pair for a tenant-scoped coded value.
 *
 * @remarks
 * Emits `UNIQUE(organization_id, column) WHERE organization_id IS NOT NULL`
 * and `UNIQUE(column) WHERE organization_id IS NULL`, because PostgreSQL treats
 * every NULL as distinct and a plain composite index would let every global row
 * reuse the same code.
 */
function scopedUnique(
	orgColumn: PgColumn,
	scopedColumn: PgColumn,
	names: { orgScoped: string; global: string },
) {
	return [
		uniqueIndex(names.orgScoped)
			.on(orgColumn, scopedColumn)
			.where(sql`organization_id IS NOT NULL`),
		uniqueIndex(names.global)
			.on(scopedColumn)
			.where(sql`organization_id IS NULL`),
	];
}

const organizationId = () => text('organization_id');

const softDeleteTimestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestampNullable('updated_at').$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
};

const money = (name: string) => bigint(name, { mode: 'number' });
const day = (name: string) => date(name, { mode: 'string' });

/* ------------------------------------------------------------------------ *
 * product.products
 * ------------------------------------------------------------------------ */

/**
 * Product (SKU) master, plus its website listing (ADR-0024 Q14).
 *
 * @remarks
 * One product master for the whole ERP; `catalog.items` is superseded
 * (ADR-0008). `product_kind` is product|component|material only — physical tools
 * are `inventory.items` and services are neither stocked nor serialized.
 */
export const products = productSchema.table(
	'products',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		organizationId: organizationId(),
		/** Human reference from the numbering authority; immutable. */
		code: varchar('code', { length: 32 }).notNull(),
		/** Manufacturer/business SKU, typed by the user; immutable. */
		sku: varchar('sku', { length: 64 }).notNull(),
		serialNumber: text('serial_number'),
		name: text('name').notNull(),
		description: text('description'),
		productKind: text('product_kind').notNull(),
		productCategoryId: uuid('product_category_id').references(
			() => productCategories.id,
			{ onDelete: 'restrict' },
		),
		brand: varchar('brand', { length: 100 }),
		specification: text('specification'),
		imageObjectKey: text('image_object_key'),
		unitLabel: varchar('unit_label', { length: 32 }).notNull().default('pcs'),
		isActive: boolean('is_active').notNull().default(true),
		isSerialized: boolean('is_serialized').notNull().default(false),
		isStockTracked: boolean('is_stock_tracked').notNull().default(true),
		minStockQty: numeric('min_stock_qty', { precision: 18, scale: 3 })
			.notNull()
			.default('0'),
		/** Standard customer warranty in months for a sale without a project (B-30); null = none. */
		warrantyMonths: integer('warranty_months'),
		barcode: text('barcode'),
		/** Exact integer IDR minor units (ADR-0002). Never a float. */
		sellingPrice: money('selling_price').notNull().default(0),
		purchasePrice: money('purchase_price').notNull().default(0),
		currencyCode: varchar('currency_code', { length: 3 })
			.notNull()
			.default('IDR'),
		// --- website listing (was catalog.web_listings) ---
		slug: varchar('slug', { length: 120 }),
		isPublished: boolean('is_published').notNull().default(false),
		publishedAt: unixTimestampNullable('published_at'),
		listingSpecs: varchar('listing_specs', { length: 400 }),
		priceMode: text('price_mode').notNull().default('list'),
		priceCaption: varchar('price_caption', { length: 120 }),
		outOfStockMode: text('out_of_stock_mode').notNull().default('request'),
		leadTimeLabel: varchar('lead_time_label', { length: 60 }),
		applications: jsonb('applications')
			.$type<string[]>()
			.notNull()
			.default([]),
		popularity: integer('popularity').notNull().default(0),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...softDeleteTimestamps,
	},
	(table) => [
		...scopedUnique(table.organizationId, table.code, {
			orgScoped: 'products_org_code_uq',
			global: 'products_global_code_uq',
		}),
		...scopedUnique(table.organizationId, table.sku, {
			orgScoped: 'products_org_sku_uq',
			global: 'products_global_sku_uq',
		}),
		uniqueIndex('products_slug_uq')
			.on(table.slug)
			.where(sql`deleted_at IS NULL AND slug IS NOT NULL`),
		index('products_kind_idx').on(table.productKind),
		index('products_org_name_idx').on(table.organizationId, table.name),
		index('products_barcode_idx').on(table.barcode),
		check(
			'products_kind_check',
			sql`product_kind IN ('product', 'component', 'material')`,
		),
		check('products_prices_check', sql`selling_price >= 0 AND purchase_price >= 0`),
		check('products_min_stock_check', sql`min_stock_qty >= 0`),
		check(
			'products_warranty_months_check',
			sql`warranty_months IS NULL OR (warranty_months >= 0 AND warranty_months <= 120)`,
		),
		check(
			'products_unit_label_check',
			sql`unit_label IN ('pcs', 'unit', 'set', 'paket', 'titik', 'm', 'roll', 'kg', 'jam', 'bulan', 'tahun', 'lic', 'lot', 'pulau')`,
		),
		check('products_price_mode_check', sql`price_mode IN ('list', 'rfq')`),
		check(
			'products_out_of_stock_mode_check',
			sql`out_of_stock_mode IN ('out', 'preorder', 'request')`,
		),
		check('products_popularity_check', sql`popularity >= 0`),
	],
);

/** Image gallery of a product, component or material; the first live row is the cover. */
export const productImages = productSchema.table(
	'product_images',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		productId: uuid('product_id')
			.notNull()
			.references(() => products.id, { onDelete: 'cascade' }),
		/** Object-storage key of the WebP image; never a public URL. */
		objectKey: text('object_key').notNull(),
		caption: varchar('caption', { length: 200 }),
		sortOrder: integer('sort_order').notNull().default(0),
		...softDeleteTimestamps,
	},
	(table) => [index('product_images_product_id_sort_idx').on(table.productId, table.sortOrder)],
);

/**
 * Composition of a product: which components and materials it is made of.
 *
 * @remarks
 * Informational only (no stock movement, no costing). Both ids point at
 * `products`, so the foreign keys are real; the service checks the kinds
 * (`product` parent, `component`/`material` child) and tenant visibility.
 * The list is replaced as a whole and replaced rows are soft-deleted.
 */
export const productComponents = productSchema.table(
	'product_components',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		productId: uuid('product_id')
			.notNull()
			.references(() => products.id, { onDelete: 'cascade' }),
		componentId: uuid('component_id')
			.notNull()
			.references(() => products.id, { onDelete: 'restrict' }),
		/** Needed per one unit of the product, in the component's unit. */
		quantity: numeric('quantity', { precision: 18, scale: 3 }).notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		...softDeleteTimestamps,
	},
	(table) => [
		uniqueIndex('product_components_product_component_uq')
			.on(table.productId, table.componentId)
			.where(sql`deleted_at IS NULL`),
		index('product_components_component_id_idx').on(table.componentId),
		check('product_components_quantity_check', sql`quantity > 0`),
		check('product_components_distinct_check', sql`product_id <> component_id`),
	],
);

/* ------------------------------------------------------------------------ *
 * product.product_models / product.product_units / product.installed_components
 * ------------------------------------------------------------------------ */

/** Product unit statuses (ADR-0036, DB-8-1). */
export const PRODUCT_UNIT_STATUSES = [
	'in_stock',
	'sold',
	'issued',
	'lost',
	'damaged',
	'returned',
	'applied_warranty',
] as const;
export type ProductUnitStatus = (typeof PRODUCT_UNIT_STATUSES)[number];

/** Why an installed component unit was taken out (DB-9-1). */
export const INSTALL_REMOVAL_REASONS = ['replaced', 'repair', 'damaged', 'other'] as const;
export type InstallRemovalReason = (typeof INSTALL_REMOVAL_REASONS)[number];

/**
 * Product model catalog: products only (ADR-0036, DB-8-1).
 *
 * @remarks
 * Successor of {@link products}: ERP-0290 (phase I1) adds it beside the old
 * table and copies the product-kind rows with the same id; the backend moves
 * here and `products` is dropped in phase I3 (ERP-0292). No kind column, no
 * stock columns and no storage warehouse: the real items are
 * {@link productUnits}.
 */
export const productModels = productSchema.table(
	'product_models',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		organizationId: organizationId(),
		/** Human reference from the numbering authority (`PRD-`); immutable. */
		code: varchar('code', { length: 32 }).notNull(),
		/** Manufacturer/business SKU, typed by the user; immutable. */
		sku: varchar('sku', { length: 64 }).notNull(),
		name: text('name').notNull(),
		description: text('description'),
		productCategoryId: uuid('product_category_id').references(
			() => productCategories.id,
			{ onDelete: 'restrict' },
		),
		brand: varchar('brand', { length: 100 }),
		specification: text('specification'),
		imageObjectKey: text('image_object_key'),
		unitLabel: varchar('unit_label', { length: 32 }).notNull().default('pcs'),
		isActive: boolean('is_active').notNull().default(true),
		/** Standard customer warranty in months (B-30); null = none. */
		warrantyMonths: integer('warranty_months'),
		barcode: text('barcode'),
		/** Exact integer IDR minor units (ADR-0002). Never a float. */
		sellingPrice: money('selling_price').notNull().default(0),
		purchasePrice: money('purchase_price').notNull().default(0),
		currencyCode: varchar('currency_code', { length: 3 })
			.notNull()
			.default('IDR'),
		slug: varchar('slug', { length: 120 }),
		isPublished: boolean('is_published').notNull().default(false),
		publishedAt: unixTimestampNullable('published_at'),
		listingSpecs: varchar('listing_specs', { length: 400 }),
		priceMode: text('price_mode').notNull().default('list'),
		priceCaption: varchar('price_caption', { length: 120 }),
		outOfStockMode: text('out_of_stock_mode').notNull().default('request'),
		leadTimeLabel: varchar('lead_time_label', { length: 60 }),
		applications: jsonb('applications')
			.$type<string[]>()
			.notNull()
			.default([]),
		popularity: integer('popularity').notNull().default(0),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...softDeleteTimestamps,
	},
	(table) => [
		...scopedUnique(table.organizationId, table.code, {
			orgScoped: 'product_models_org_code_uq',
			global: 'product_models_global_code_uq',
		}),
		...scopedUnique(table.organizationId, table.sku, {
			orgScoped: 'product_models_org_sku_uq',
			global: 'product_models_global_sku_uq',
		}),
		uniqueIndex('product_models_slug_uq')
			.on(table.slug)
			.where(sql`deleted_at IS NULL AND slug IS NOT NULL`),
		index('product_models_org_name_idx').on(table.organizationId, table.name),
		index('product_models_barcode_idx').on(table.barcode),
		index('product_models_category_id_idx').on(table.productCategoryId),
		check('product_models_prices_check', sql`selling_price >= 0 AND purchase_price >= 0`),
		check(
			'product_models_warranty_months_check',
			sql`warranty_months IS NULL OR (warranty_months >= 0 AND warranty_months <= 120)`,
		),
		check(
			'product_models_unit_label_check',
			sql`unit_label IN ('pcs', 'unit', 'set', 'paket', 'titik', 'm', 'roll', 'kg', 'jam', 'bulan', 'tahun', 'lic', 'lot', 'pulau')`,
		),
		check('product_models_price_mode_check', sql`price_mode IN ('list', 'rfq')`),
		check(
			'product_models_out_of_stock_mode_check',
			sql`out_of_stock_mode IN ('out', 'preorder', 'request')`,
		),
		check('product_models_popularity_check', sql`popularity >= 0`),
	],
);

/**
 * One real product: one row per serial number (ADR-0036, DB-8-1).
 *
 * @remarks
 * Replaces `inventory.item_serials` for products (backend cutover in phase I3).
 * `storage_warehouse_id` is the warehouse the unit is in now: required while
 * `in_stock`, kept or empty while `damaged`, empty otherwise; `bin_id` is empty
 * whenever it is. Written only by the product module.
 */
export const productUnits = productSchema.table(
	'product_units',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		productModelId: uuid('product_model_id')
			.notNull()
			.references(() => productModels.id, { onDelete: 'restrict' }),
		serialNumber: text('serial_number').notNull(),
		status: text('status').notNull().default('in_stock'),
		/** Logical reference to warehouse.warehouses.id — cross-module FK omitted (ADR-0014). */
		storageWarehouseId: uuid('storage_warehouse_id'),
		/** Logical reference to warehouse.warehouse_storages.id — cross-module FK omitted (ADR-0014). */
		binId: uuid('bin_id'),
		acquiredOn: day('acquired_on'),
		warrantyExpiresOn: day('warranty_expires_on'),
		supplierWarrantyExpiresOn: day('supplier_warranty_expires_on'),
		/** DB-3-5: installation period at the customer, copied from the project; editable. */
		installationStartedAt: unixTimestampNullable('installation_started_at'),
		installationFinishedAt: unixTimestampNullable('installation_finished_at'),
		/** Logical reference to procurement.purchase_order_items.id — cross-module FK omitted. */
		purchaseOrderLineId: uuid('purchase_order_line_id'),
		/** Logical reference to customer.customers.id — cross-module FK omitted. */
		customerId: uuid('customer_id'),
		/** Logical reference to customer.companies.id — cross-module FK omitted. */
		companyId: uuid('company_id'),
		/** Logical reference to inventory.movements.id — cross-module FK omitted. */
		movementId: uuid('movement_id'),
		/** Acquisition cost, IDR minor units. Restricted to `product:read_cost`. */
		unitCost: money('unit_cost'),
		notes: text('notes'),
		...softDeleteTimestamps,
	},
	(table) => [
		uniqueIndex('product_units_serial_uq')
			.on(table.serialNumber)
			.where(sql`deleted_at IS NULL`),
		index('product_units_product_model_id_idx').on(table.productModelId),
		index('product_units_status_idx').on(table.status),
		index('product_units_storage_warehouse_id_idx').on(table.storageWarehouseId),
		index('product_units_customer_id_idx').on(table.customerId),
		index('product_units_created_at_idx').on(table.createdAt),
		check(
			'product_units_status_check',
			sql`status IN ('in_stock', 'sold', 'issued', 'lost', 'damaged', 'returned', 'applied_warranty')`,
		),
		check(
			'product_units_in_stock_warehouse_check',
			sql`status <> 'in_stock' OR storage_warehouse_id IS NOT NULL`,
		),
		check(
			'product_units_out_of_warehouse_check',
			sql`status NOT IN ('sold', 'issued', 'lost', 'returned', 'applied_warranty') OR storage_warehouse_id IS NULL`,
		),
		check(
			'product_units_bin_check',
			sql`storage_warehouse_id IS NOT NULL OR bin_id IS NULL`,
		),
		check(
			'product_units_warranty_check',
			sql`warranty_expires_on IS NULL OR acquired_on IS NULL OR warranty_expires_on >= acquired_on`,
		),
		check(
			'product_units_supplier_warranty_check',
			sql`supplier_warranty_expires_on IS NULL OR acquired_on IS NULL OR supplier_warranty_expires_on >= acquired_on`,
		),
		check(
			'product_units_installation_check',
			sql`installation_finished_at IS NULL OR installation_started_at IS NULL OR installation_finished_at >= installation_started_at`,
		),
		check('product_units_unit_cost_check', sql`unit_cost IS NULL OR unit_cost >= 0`),
	],
);

/**
 * Installed component history (ADR-0036 Q8, DB-9-1).
 *
 * @remarks
 * Which component unit sits in which product unit. A component unit is in at
 * most one product unit at a time (partial unique index); removal sets
 * `removed_at` and keeps the row. `component_unit_id` is a logical reference
 * into `inventory.component_units`, checked through the inventory contract.
 */
export const installedComponents = productSchema.table(
	'installed_components',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		productUnitId: uuid('product_unit_id')
			.notNull()
			.references(() => productUnits.id, { onDelete: 'restrict' }),
		/** Logical reference to inventory.component_units.id — cross-module FK omitted; required by the service. */
		componentUnitId: uuid('component_unit_id'),
		installedAt: unixTimestamp('installed_at').notNull(),
		removedAt: unixTimestampNullable('removed_at'),
		removalReason: text('removal_reason'),
		/** The component model is outside the product's composition; the warning was acknowledged. */
		outOfComposition: boolean('out_of_composition').notNull().default(false),
		notes: text('notes'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		installedByUserId: text('installed_by_user_id'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		removedByUserId: text('removed_by_user_id'),
		...softDeleteTimestamps,
	},
	(table) => [
		uniqueIndex('installed_components_active_component_uq')
			.on(table.componentUnitId)
			.where(sql`removed_at IS NULL AND deleted_at IS NULL`),
		index('installed_components_product_unit_id_idx').on(table.productUnitId),
		check(
			'installed_components_removed_at_check',
			sql`removed_at IS NULL OR removed_at >= installed_at`,
		),
		check(
			'installed_components_removal_reason_check',
			sql`removal_reason IS NULL OR removal_reason IN ('replaced', 'repair', 'damaged', 'other')`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * product.product_categories
 * ------------------------------------------------------------------------ */

/**
 * Product category, one level, company-wide. Was `inventory.item_categories`.
 *
 * @remarks
 * Product categories only (DB-8-3): components and materials have their own
 * category tables in the `inventory` schema.
 */
export const productCategories = productSchema.table(
	'product_categories',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		slug: varchar('slug', { length: 64 }).notNull(),
		name: varchar('name', { length: 120 }).notNull(),
		shortName: varchar('short_name', { length: 60 }),
		sortOrder: integer('sort_order').notNull().default(0),
		description: text('description'),
		isActive: boolean('is_active').notNull().default(true),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestamp('updated_at')
			.notNull()
			.$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		uniqueIndex('product_categories_slug_uq')
			.on(table.slug)
			.where(sql`deleted_at IS NULL`),
	],
);

/* ------------------------------------------------------------------------ *
 * product.settings / product.code_numberings
 * ------------------------------------------------------------------------ */

/** Product module configuration key value store (ADR-0024 Q27). */
export const productSettings = productSchema.table(
	'settings',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		settingGroup: text('setting_group').notNull(),
		settingKey: text('setting_key').notNull(),
		settingValue: text('setting_value'),
		valueType: text('value_type').notNull().default('string'),
		description: text('description'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		updatedBy: text('updated_by'),
		...softDeleteTimestamps,
	},
	(table) => [
		uniqueIndex('product_settings_scope_uq')
			.on(table.settingGroup, table.settingKey)
			.where(sql`deleted_at IS NULL`),
		check(
			'product_settings_value_type_check',
			sql`value_type IN ('string', 'number', 'boolean', 'json', 'date')`,
		),
	],
);

export const productCodeNumberings = createCodeNumberingTable(productSchema);

/* ------------------------------------------------------------------------ *
 * Inferred types
 * ------------------------------------------------------------------------ */

export type TProductSelect = typeof products.$inferSelect;
export type TProductImageSelect = typeof productImages.$inferSelect;
export type TProductComponentSelect = typeof productComponents.$inferSelect;
export type TProductInsert = typeof products.$inferInsert;
export type TProductModelSelect = typeof productModels.$inferSelect;
export type TProductModelInsert = typeof productModels.$inferInsert;
export type TProductUnitSelect = typeof productUnits.$inferSelect;
export type TProductUnitInsert = typeof productUnits.$inferInsert;
export type TInstalledComponentSelect = typeof installedComponents.$inferSelect;
export type TInstalledComponentInsert = typeof installedComponents.$inferInsert;
export type TProductCategorySelect = typeof productCategories.$inferSelect;
export type TProductCategoryInsert = typeof productCategories.$inferInsert;
export type TProductSettingSelect = typeof productSettings.$inferSelect;
export type TProductSettingInsert = typeof productSettings.$inferInsert;
export type TProductCodeNumberingSelect =
	typeof productCodeNumberings.$inferSelect;
export type TProductCodeNumberingInsert =
	typeof productCodeNumberings.$inferInsert;
