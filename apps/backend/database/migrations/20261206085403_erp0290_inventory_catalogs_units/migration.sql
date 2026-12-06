CREATE TABLE "inventory"."component_categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" varchar(120) NOT NULL,
	"short_name" varchar(60),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint
);
--> statement-breakpoint
CREATE TABLE "inventory"."component_model_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"component_model_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"caption" varchar(200),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint
);
--> statement-breakpoint
CREATE TABLE "inventory"."component_models" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"code" varchar(32) NOT NULL,
	"sku" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category_id" uuid,
	"brand" varchar(100),
	"specification" text,
	"image_object_key" text,
	"unit_label" varchar(32) DEFAULT 'pcs' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"warranty_months" integer,
	"barcode" text,
	"selling_price" bigint DEFAULT 0 NOT NULL,
	"purchase_price" bigint DEFAULT 0 NOT NULL,
	"currency_code" varchar(3) DEFAULT 'IDR' NOT NULL,
	"slug" varchar(120),
	"is_published" boolean DEFAULT false NOT NULL,
	"published_at" bigint,
	"listing_specs" varchar(400),
	"price_mode" text DEFAULT 'list' NOT NULL,
	"price_caption" varchar(120),
	"out_of_stock_mode" text DEFAULT 'request' NOT NULL,
	"lead_time_label" varchar(60),
	"applications" jsonb DEFAULT '[]' NOT NULL,
	"popularity" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "component_models_prices_check" CHECK (selling_price >= 0 AND purchase_price >= 0),
	CONSTRAINT "component_models_warranty_months_check" CHECK (warranty_months IS NULL OR (warranty_months >= 0 AND warranty_months <= 120)),
	CONSTRAINT "component_models_unit_label_check" CHECK (unit_label IN ('pcs', 'unit', 'set', 'paket', 'titik', 'm', 'roll', 'kg', 'jam', 'bulan', 'tahun', 'lic', 'lot', 'pulau')),
	CONSTRAINT "component_models_price_mode_check" CHECK (price_mode IN ('list', 'rfq')),
	CONSTRAINT "component_models_out_of_stock_mode_check" CHECK (out_of_stock_mode IN ('out', 'preorder', 'request')),
	CONSTRAINT "component_models_popularity_check" CHECK (popularity >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory"."component_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"component_model_id" uuid NOT NULL,
	"serial_number" text NOT NULL,
	"status" text DEFAULT 'in_stock' NOT NULL,
	"storage_warehouse_id" uuid,
	"bin_id" uuid,
	"acquired_on" date,
	"warranty_expires_on" date,
	"supplier_warranty_expires_on" date,
	"purchase_order_line_id" uuid,
	"customer_id" uuid,
	"company_id" uuid,
	"movement_id" uuid,
	"unit_cost" bigint,
	"notes" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "component_units_status_check" CHECK (status IN ('in_stock', 'sold', 'issued', 'lost', 'damaged', 'returned', 'applied_warranty', 'installed')),
	CONSTRAINT "component_units_in_stock_warehouse_check" CHECK (status <> 'in_stock' OR storage_warehouse_id IS NOT NULL),
	CONSTRAINT "component_units_out_of_warehouse_check" CHECK (status NOT IN ('sold', 'issued', 'lost', 'returned', 'applied_warranty', 'installed') OR storage_warehouse_id IS NULL),
	CONSTRAINT "component_units_bin_check" CHECK (storage_warehouse_id IS NOT NULL OR bin_id IS NULL),
	CONSTRAINT "component_units_warranty_check" CHECK (warranty_expires_on IS NULL OR acquired_on IS NULL OR warranty_expires_on >= acquired_on),
	CONSTRAINT "component_units_supplier_warranty_check" CHECK (supplier_warranty_expires_on IS NULL OR acquired_on IS NULL OR supplier_warranty_expires_on >= acquired_on),
	CONSTRAINT "component_units_unit_cost_check" CHECK (unit_cost IS NULL OR unit_cost >= 0)
);
--> statement-breakpoint
CREATE TABLE "inventory"."material_categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" varchar(120) NOT NULL,
	"short_name" varchar(60),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint
);
--> statement-breakpoint
CREATE TABLE "inventory"."materials" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"code" varchar(32) NOT NULL,
	"sku" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category_id" uuid,
	"brand" varchar(100),
	"unit_label" varchar(32) DEFAULT 'pcs' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"min_stock_qty" numeric(18,3) DEFAULT '0' NOT NULL,
	"barcode" text,
	"selling_price" bigint DEFAULT 0 NOT NULL,
	"purchase_price" bigint DEFAULT 0 NOT NULL,
	"currency_code" varchar(3) DEFAULT 'IDR' NOT NULL,
	"storage_warehouse_id" uuid,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "materials_prices_check" CHECK (selling_price >= 0 AND purchase_price >= 0),
	CONSTRAINT "materials_min_stock_check" CHECK (min_stock_qty >= 0),
	CONSTRAINT "materials_unit_label_check" CHECK (unit_label IN ('pcs', 'unit', 'set', 'paket', 'titik', 'm', 'roll', 'kg', 'jam', 'bulan', 'tahun', 'lic', 'lot', 'pulau'))
);
--> statement-breakpoint
ALTER TABLE "inventory"."stocks" ADD COLUMN "material_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "component_categories_name_uq" ON "inventory"."component_categories" ("name") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "component_model_images_model_id_sort_idx" ON "inventory"."component_model_images" ("component_model_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "component_models_org_code_uq" ON "inventory"."component_models" ("organization_id","code") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "component_models_global_code_uq" ON "inventory"."component_models" ("code") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "component_models_org_sku_uq" ON "inventory"."component_models" ("organization_id","sku") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "component_models_global_sku_uq" ON "inventory"."component_models" ("sku") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "component_models_slug_uq" ON "inventory"."component_models" ("slug") WHERE deleted_at IS NULL AND slug IS NOT NULL;--> statement-breakpoint
CREATE INDEX "component_models_org_name_idx" ON "inventory"."component_models" ("organization_id","name");--> statement-breakpoint
CREATE INDEX "component_models_barcode_idx" ON "inventory"."component_models" ("barcode");--> statement-breakpoint
CREATE INDEX "component_models_category_id_idx" ON "inventory"."component_models" ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "component_units_serial_uq" ON "inventory"."component_units" ("serial_number") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "component_units_component_model_id_idx" ON "inventory"."component_units" ("component_model_id");--> statement-breakpoint
CREATE INDEX "component_units_status_idx" ON "inventory"."component_units" ("status");--> statement-breakpoint
CREATE INDEX "component_units_storage_warehouse_id_idx" ON "inventory"."component_units" ("storage_warehouse_id");--> statement-breakpoint
CREATE INDEX "component_units_created_at_idx" ON "inventory"."component_units" ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "material_categories_name_uq" ON "inventory"."material_categories" ("name") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "materials_org_code_uq" ON "inventory"."materials" ("organization_id","code") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "materials_global_code_uq" ON "inventory"."materials" ("code") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "materials_org_sku_uq" ON "inventory"."materials" ("organization_id","sku") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "materials_global_sku_uq" ON "inventory"."materials" ("sku") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE INDEX "materials_org_name_idx" ON "inventory"."materials" ("organization_id","name");--> statement-breakpoint
CREATE INDEX "materials_barcode_idx" ON "inventory"."materials" ("barcode");--> statement-breakpoint
CREATE INDEX "materials_category_id_idx" ON "inventory"."materials" ("category_id");--> statement-breakpoint
CREATE INDEX "materials_storage_warehouse_id_idx" ON "inventory"."materials" ("storage_warehouse_id");--> statement-breakpoint
CREATE INDEX "stocks_material_id_idx" ON "inventory"."stocks" ("material_id");--> statement-breakpoint
ALTER TABLE "inventory"."component_model_images" ADD CONSTRAINT "component_model_images_0y2ROaGudZNb_fkey" FOREIGN KEY ("component_model_id") REFERENCES "inventory"."component_models"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory"."component_models" ADD CONSTRAINT "component_models_category_id_component_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "inventory"."component_categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory"."component_units" ADD CONSTRAINT "component_units_component_model_id_component_models_id_fkey" FOREIGN KEY ("component_model_id") REFERENCES "inventory"."component_models"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory"."materials" ADD CONSTRAINT "materials_category_id_material_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "inventory"."material_categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory"."stocks" ADD CONSTRAINT "stocks_material_id_materials_id_fkey" FOREIGN KEY ("material_id") REFERENCES "inventory"."materials"("id") ON DELETE RESTRICT;--> statement-breakpoint
-- ERP-0290 (ADR-0036, DB-8-1, DB-8-3): data move with ids kept, so the copied
-- category_id values stay valid and the phase I3 cutover keeps every id that
-- documents already hold. A category used by both kinds is copied to each
-- table; a live name used twice gets its slug appended (names are unique among
-- live rows here, slugs were unique in product.product_categories).
INSERT INTO "inventory"."component_categories" ("id", "name", "short_name", "sort_order", "description", "is_active", "created_at", "updated_at", "deleted_at")
SELECT c."id",
	CASE WHEN row_number() OVER (PARTITION BY c."name", (c."deleted_at" IS NULL) ORDER BY c."id") > 1 AND c."deleted_at" IS NULL
		THEN left(c."name" || ' (' || c."slug" || ')', 120) ELSE c."name" END,
	c."short_name", c."sort_order", c."description", c."is_active", c."created_at", c."updated_at", c."deleted_at"
FROM "product"."product_categories" c
WHERE c."id" IN (SELECT "product_category_id" FROM "product"."products" WHERE "product_kind" = 'component' AND "product_category_id" IS NOT NULL);
--> statement-breakpoint
INSERT INTO "inventory"."material_categories" ("id", "name", "short_name", "sort_order", "description", "is_active", "created_at", "updated_at", "deleted_at")
SELECT c."id",
	CASE WHEN row_number() OVER (PARTITION BY c."name", (c."deleted_at" IS NULL) ORDER BY c."id") > 1 AND c."deleted_at" IS NULL
		THEN left(c."name" || ' (' || c."slug" || ')', 120) ELSE c."name" END,
	c."short_name", c."sort_order", c."description", c."is_active", c."created_at", c."updated_at", c."deleted_at"
FROM "product"."product_categories" c
WHERE c."id" IN (SELECT "product_category_id" FROM "product"."products" WHERE "product_kind" = 'material' AND "product_category_id" IS NOT NULL);
--> statement-breakpoint
INSERT INTO "inventory"."component_models" ("id", "organization_id", "code", "sku", "name", "description", "category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at")
SELECT "id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at"
FROM "product"."products"
WHERE "product_kind" = 'component';
--> statement-breakpoint
INSERT INTO "inventory"."materials" ("id", "organization_id", "code", "sku", "name", "description", "category_id", "brand", "unit_label", "is_active", "min_stock_qty", "barcode", "selling_price", "purchase_price", "currency_code", "created_by", "created_at", "updated_at", "deleted_at")
SELECT "id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "unit_label", "is_active", "min_stock_qty", "barcode", "selling_price", "purchase_price", "currency_code", "created_by", "created_at", "updated_at", "deleted_at"
FROM "product"."products"
WHERE "product_kind" = 'material';
--> statement-breakpoint
UPDATE "inventory"."stocks" SET "material_id" = "product_id"
WHERE "material_id" IS NULL AND "product_id" IN (SELECT "id" FROM "inventory"."materials");
--> statement-breakpoint
INSERT INTO "inventory"."component_model_images" ("id", "component_model_id", "object_key", "caption", "sort_order", "created_at", "updated_at", "deleted_at")
SELECT "id", "product_id", "object_key", "caption", "sort_order", "created_at", "updated_at", "deleted_at"
FROM "product"."product_images"
WHERE "product_id" IN (SELECT "id" FROM "inventory"."component_models");
