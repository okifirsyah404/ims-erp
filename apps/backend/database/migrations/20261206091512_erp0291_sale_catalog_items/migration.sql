CREATE TABLE "sale"."delivery_note_item_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"delivery_note_item_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "delivery_note_item_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE "sale"."return_item_units" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"return_item_id" uuid NOT NULL,
	"product_unit_id" uuid,
	"component_unit_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "return_item_units_one_unit_check" CHECK ((product_unit_id IS NULL) <> (component_unit_id IS NULL))
);
--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."invoice_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "sale"."invoice_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."return_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "sale"."return_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_note_item_units_product_unit_uq" ON "sale"."delivery_note_item_units" ("delivery_note_item_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_note_item_units_component_unit_uq" ON "sale"."delivery_note_item_units" ("delivery_note_item_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "delivery_note_item_units_product_unit_id_idx" ON "sale"."delivery_note_item_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "delivery_note_item_units_component_unit_id_idx" ON "sale"."delivery_note_item_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "delivery_note_items_item_idx" ON "sale"."delivery_note_items" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "invoice_items_item_idx" ON "sale"."invoice_items" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "order_items_item_idx" ON "sale"."order_items" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "quotation_items_item_idx" ON "sale"."quotation_items" ("item_type","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "return_item_units_product_unit_uq" ON "sale"."return_item_units" ("return_item_id","product_unit_id") WHERE deleted_at IS NULL AND product_unit_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "return_item_units_component_unit_uq" ON "sale"."return_item_units" ("return_item_id","component_unit_id") WHERE deleted_at IS NULL AND component_unit_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "return_item_units_product_unit_id_idx" ON "sale"."return_item_units" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "return_item_units_component_unit_id_idx" ON "sale"."return_item_units" ("component_unit_id");--> statement-breakpoint
CREATE INDEX "return_items_item_idx" ON "sale"."return_items" ("item_type","item_id");--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_item_units" ADD CONSTRAINT "delivery_note_item_units_DqkSzfuQj6Om_fkey" FOREIGN KEY ("delivery_note_item_id") REFERENCES "sale"."delivery_note_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale"."return_item_units" ADD CONSTRAINT "return_item_units_return_item_id_return_items_id_fkey" FOREIGN KEY ("return_item_id") REFERENCES "sale"."return_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_items" ADD CONSTRAINT "delivery_note_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_items" ADD CONSTRAINT "delivery_note_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "sale"."invoice_items" ADD CONSTRAINT "invoice_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "sale"."invoice_items" ADD CONSTRAINT "invoice_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD CONSTRAINT "order_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD CONSTRAINT "order_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD CONSTRAINT "quotation_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD CONSTRAINT "quotation_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "sale"."return_items" ADD CONSTRAINT "return_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "sale"."return_items" ADD CONSTRAINT "return_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));
--> statement-breakpoint
-- ERP-0291 (ADR-0036, DB-8-1): backfill the catalog item pair from product_id.
-- ERP-0290 copied every product.products row into its per-kind catalog with the
-- same id, so item_id = product_id and the type is the old product_kind.
SELECT 1;
--> statement-breakpoint
UPDATE "sale"."quotation_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "sale"."order_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "sale"."invoice_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "sale"."delivery_note_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "sale"."return_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;