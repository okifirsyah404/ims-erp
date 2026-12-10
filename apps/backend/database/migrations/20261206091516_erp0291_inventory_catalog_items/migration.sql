CREATE TABLE "inventory"."movement_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"movement_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "movement_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE "inventory"."stock_adjustment_item_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"stock_adjustment_item_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "stock_adjustment_item_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
ALTER TABLE "inventory"."documents" ADD COLUMN "catalog_item_type" text;--> statement-breakpoint
ALTER TABLE "inventory"."documents" ADD COLUMN "catalog_item_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD COLUMN "catalog_item_type" text;--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD COLUMN "catalog_item_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
CREATE INDEX "inventory_documents_catalog_item_idx" ON "inventory"."documents" ("catalog_item_type","catalog_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "movement_units_product_unit_uq" ON "inventory"."movement_units" ("movement_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "movement_units_component_unit_uq" ON "inventory"."movement_units" ("movement_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "movement_units_product_unit_id_idx" ON "inventory"."movement_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "movement_units_component_unit_id_idx" ON "inventory"."movement_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "movements_catalog_item_idx" ON "inventory"."movements" ("catalog_item_type","catalog_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_adjustment_item_units_product_unit_uq" ON "inventory"."stock_adjustment_item_units" ("stock_adjustment_item_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_adjustment_item_units_component_unit_uq" ON "inventory"."stock_adjustment_item_units" ("stock_adjustment_item_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "stock_adjustment_item_units_product_unit_id_idx" ON "inventory"."stock_adjustment_item_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "stock_adjustment_item_units_component_unit_id_idx" ON "inventory"."stock_adjustment_item_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "stock_adjustment_items_item_idx" ON "inventory"."stock_adjustment_items" ("item_type","item_id");--> statement-breakpoint
ALTER TABLE "inventory"."movement_units" ADD CONSTRAINT "movement_units_movement_id_movements_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "inventory"."movements"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory"."movement_units" ADD CONSTRAINT "movement_units_component_unit_id_component_units_id_fkey" FOREIGN KEY ("component_unit_id") REFERENCES "inventory"."component_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_item_units" ADD CONSTRAINT "stock_adjustment_item_units_Q7Tu3grMrJ2R_fkey" FOREIGN KEY ("stock_adjustment_item_id") REFERENCES "inventory"."stock_adjustment_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_item_units" ADD CONSTRAINT "stock_adjustment_item_units_m13g48Qsc3NH_fkey" FOREIGN KEY ("component_unit_id") REFERENCES "inventory"."component_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory"."documents" ADD CONSTRAINT "inventory_documents_catalog_item_type_check" CHECK (catalog_item_type IS NULL OR catalog_item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "inventory"."documents" ADD CONSTRAINT "inventory_documents_catalog_item_pair_check" CHECK ((catalog_item_type IS NULL) = (catalog_item_id IS NULL));--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD CONSTRAINT "movements_catalog_item_type_check" CHECK (catalog_item_type IS NULL OR catalog_item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD CONSTRAINT "movements_catalog_item_pair_check" CHECK ((catalog_item_type IS NULL) = (catalog_item_id IS NULL));--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_items" ADD CONSTRAINT "stock_adjustment_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_items" ADD CONSTRAINT "stock_adjustment_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));
--> statement-breakpoint
-- ERP-0291 (ADR-0036, DB-8-1): backfill the catalog item pair from product_id.
-- ERP-0290 copied every product.products row into its per-kind catalog with the
-- same id, so item_id = product_id and the type is the old product_kind.
SELECT 1;
--> statement-breakpoint
UPDATE "inventory"."stock_adjustment_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "inventory"."movements" AS l SET "catalog_item_type" = p."product_kind", "catalog_item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."catalog_item_id" IS NULL;
--> statement-breakpoint
UPDATE "inventory"."documents" AS l SET "catalog_item_type" = p."product_kind", "catalog_item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."catalog_item_id" IS NULL;