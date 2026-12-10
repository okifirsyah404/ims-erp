CREATE TABLE "product"."installed_components" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_unit_id" uuid NOT NULL,
	"component_unit_id" uuid,
	"installed_at" bigint NOT NULL,
	"removed_at" bigint,
	"removal_reason" text,
	"out_of_composition" boolean DEFAULT false NOT NULL,
	"notes" text,
	"installed_by_user_id" text,
	"removed_by_user_id" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "installed_components_removed_at_check" CHECK (removed_at IS NULL OR removed_at >= installed_at),
	CONSTRAINT "installed_components_removal_reason_check" CHECK (removal_reason IS NULL OR removal_reason IN ('replaced', 'repair', 'damaged', 'other'))
);
--> statement-breakpoint
CREATE TABLE "product"."product_models" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"code" varchar(32) NOT NULL,
	"sku" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"product_category_id" uuid,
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
	CONSTRAINT "product_models_prices_check" CHECK (selling_price >= 0 AND purchase_price >= 0),
	CONSTRAINT "product_models_warranty_months_check" CHECK (warranty_months IS NULL OR (warranty_months >= 0 AND warranty_months <= 120)),
	CONSTRAINT "product_models_unit_label_check" CHECK (unit_label IN ('pcs', 'unit', 'set', 'paket', 'titik', 'm', 'roll', 'kg', 'jam', 'bulan', 'tahun', 'lic', 'lot', 'pulau')),
	CONSTRAINT "product_models_price_mode_check" CHECK (price_mode IN ('list', 'rfq')),
	CONSTRAINT "product_models_out_of_stock_mode_check" CHECK (out_of_stock_mode IN ('out', 'preorder', 'request')),
	CONSTRAINT "product_models_popularity_check" CHECK (popularity >= 0)
);
--> statement-breakpoint
CREATE TABLE "product"."product_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_model_id" uuid NOT NULL,
	"serial_number" text NOT NULL,
	"status" text DEFAULT 'in_stock' NOT NULL,
	"storage_warehouse_id" uuid,
	"bin_id" uuid,
	"acquired_on" date,
	"warranty_expires_on" date,
	"supplier_warranty_expires_on" date,
	"installation_started_at" bigint,
	"installation_finished_at" bigint,
	"purchase_order_line_id" uuid,
	"customer_id" uuid,
	"company_id" uuid,
	"movement_id" uuid,
	"unit_cost" bigint,
	"notes" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "product_units_status_check" CHECK (status IN ('in_stock', 'sold', 'issued', 'lost', 'damaged', 'returned', 'applied_warranty')),
	CONSTRAINT "product_units_in_stock_warehouse_check" CHECK (status <> 'in_stock' OR storage_warehouse_id IS NOT NULL),
	CONSTRAINT "product_units_out_of_warehouse_check" CHECK (status NOT IN ('sold', 'issued', 'lost', 'returned', 'applied_warranty') OR storage_warehouse_id IS NULL),
	CONSTRAINT "product_units_bin_check" CHECK (storage_warehouse_id IS NOT NULL OR bin_id IS NULL),
	CONSTRAINT "product_units_warranty_check" CHECK (warranty_expires_on IS NULL OR acquired_on IS NULL OR warranty_expires_on >= acquired_on),
	CONSTRAINT "product_units_supplier_warranty_check" CHECK (supplier_warranty_expires_on IS NULL OR acquired_on IS NULL OR supplier_warranty_expires_on >= acquired_on),
	CONSTRAINT "product_units_installation_check" CHECK (installation_finished_at IS NULL OR installation_started_at IS NULL OR installation_finished_at >= installation_started_at),
	CONSTRAINT "product_units_unit_cost_check" CHECK (unit_cost IS NULL OR unit_cost >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "installed_components_active_component_uq" ON "product"."installed_components" ("component_unit_id") WHERE removed_at IS NULL AND deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "installed_components_product_unit_id_idx" ON "product"."installed_components" ("product_unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_models_org_code_uq" ON "product"."product_models" ("organization_id","code") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "product_models_global_code_uq" ON "product"."product_models" ("code") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "product_models_org_sku_uq" ON "product"."product_models" ("organization_id","sku") WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "product_models_global_sku_uq" ON "product"."product_models" ("sku") WHERE organization_id IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "product_models_slug_uq" ON "product"."product_models" ("slug") WHERE deleted_at IS NULL AND slug IS NOT NULL;--> statement-breakpoint
CREATE INDEX "product_models_org_name_idx" ON "product"."product_models" ("organization_id","name");--> statement-breakpoint
CREATE INDEX "product_models_barcode_idx" ON "product"."product_models" ("barcode");--> statement-breakpoint
CREATE INDEX "product_models_category_id_idx" ON "product"."product_models" ("product_category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_units_serial_uq" ON "product"."product_units" ("serial_number") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "product_units_product_model_id_idx" ON "product"."product_units" ("product_model_id");--> statement-breakpoint
CREATE INDEX "product_units_status_idx" ON "product"."product_units" ("status");--> statement-breakpoint
CREATE INDEX "product_units_storage_warehouse_id_idx" ON "product"."product_units" ("storage_warehouse_id");--> statement-breakpoint
CREATE INDEX "product_units_customer_id_idx" ON "product"."product_units" ("customer_id");--> statement-breakpoint
CREATE INDEX "product_units_created_at_idx" ON "product"."product_units" ("created_at");--> statement-breakpoint
ALTER TABLE "product"."installed_components" ADD CONSTRAINT "installed_components_product_unit_id_product_units_id_fkey" FOREIGN KEY ("product_unit_id") REFERENCES "product"."product_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD CONSTRAINT "product_models_product_category_id_product_categories_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product"."product_categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "product"."product_units" ADD CONSTRAINT "product_units_product_model_id_product_models_id_fkey" FOREIGN KEY ("product_model_id") REFERENCES "product"."product_models"("id") ON DELETE RESTRICT;--> statement-breakpoint
-- ERP-0290 (ADR-0036, DB-8-1): copy the product-kind rows of product.products
-- into the model catalog with the same id, so the phase I3 cutover keeps every
-- id that documents already hold. Components and materials move to the
-- inventory catalogs in the inventory migration of the same phase.
INSERT INTO "product"."product_models" ("id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at")
SELECT "id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at"
FROM "product"."products"
WHERE "product_kind" = 'product';
