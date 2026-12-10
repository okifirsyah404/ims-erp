CREATE TABLE "procurement"."goods_receipt_item_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"goods_receipt_item_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "goods_receipt_item_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE "procurement"."purchase_return_item_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"purchase_return_item_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "purchase_return_item_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_order_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_order_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_request_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_request_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipt_item_units_product_unit_uq" ON "procurement"."goods_receipt_item_units" ("goods_receipt_item_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "goods_receipt_item_units_component_unit_uq" ON "procurement"."goods_receipt_item_units" ("goods_receipt_item_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "goods_receipt_item_units_product_unit_id_idx" ON "procurement"."goods_receipt_item_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "goods_receipt_item_units_component_unit_id_idx" ON "procurement"."goods_receipt_item_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "goods_receipt_items_item_idx" ON "procurement"."goods_receipt_items" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "purchase_order_items_item_idx" ON "procurement"."purchase_order_items" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "purchase_request_items_item_idx" ON "procurement"."purchase_request_items" ("item_type","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_return_item_units_product_unit_uq" ON "procurement"."purchase_return_item_units" ("purchase_return_item_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_return_item_units_component_unit_uq" ON "procurement"."purchase_return_item_units" ("purchase_return_item_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "purchase_return_item_units_product_unit_id_idx" ON "procurement"."purchase_return_item_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "purchase_return_item_units_component_unit_id_idx" ON "procurement"."purchase_return_item_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "purchase_return_items_item_idx" ON "procurement"."purchase_return_items" ("item_type","item_id");--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_item_units" ADD CONSTRAINT "goods_receipt_item_units_xNymXkFEUqzy_fkey" FOREIGN KEY ("goods_receipt_item_id") REFERENCES "procurement"."goods_receipt_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_item_units" ADD CONSTRAINT "purchase_return_item_units_Sp4FFVaPMT5X_fkey" FOREIGN KEY ("purchase_return_item_id") REFERENCES "procurement"."purchase_return_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_order_items" ADD CONSTRAINT "purchase_order_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_request_items" ADD CONSTRAINT "purchase_request_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_request_items" ADD CONSTRAINT "purchase_request_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_items" ADD CONSTRAINT "purchase_return_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_items" ADD CONSTRAINT "purchase_return_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));
--> statement-breakpoint
-- ERP-0291 (ADR-0036, DB-8-1): backfill the catalog item pair from product_id.
-- ERP-0290 copied every product.products row into its per-kind catalog with the
-- same id, so item_id = product_id and the type is the old product_kind.
SELECT 1;
--> statement-breakpoint
UPDATE "procurement"."purchase_request_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "procurement"."purchase_order_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "procurement"."goods_receipt_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "procurement"."purchase_return_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;