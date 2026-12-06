ALTER TABLE "finance"."journal_lines" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "finance"."journal_lines" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "finance"."supplier_bill_items" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "finance"."supplier_bill_items" ADD COLUMN "item_id" uuid;--> statement-breakpoint
CREATE INDEX "journal_lines_item_idx" ON "finance"."journal_lines" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "supplier_bill_items_item_idx" ON "finance"."supplier_bill_items" ("item_type","item_id");--> statement-breakpoint
ALTER TABLE "finance"."journal_lines" ADD CONSTRAINT "journal_lines_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "finance"."journal_lines" ADD CONSTRAINT "journal_lines_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));--> statement-breakpoint
ALTER TABLE "finance"."supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_item_type_check" CHECK (item_type IS NULL OR item_type IN ('product', 'component', 'material'));--> statement-breakpoint
ALTER TABLE "finance"."supplier_bill_items" ADD CONSTRAINT "supplier_bill_items_item_pair_check" CHECK ((item_type IS NULL) = (item_id IS NULL));
--> statement-breakpoint
-- ERP-0291 (ADR-0036, DB-8-1): backfill the catalog item pair from product_id.
-- ERP-0290 copied every product.products row into its per-kind catalog with the
-- same id, so item_id = product_id and the type is the old product_kind.
SELECT 1;
--> statement-breakpoint
UPDATE "finance"."supplier_bill_items" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;
--> statement-breakpoint
UPDATE "finance"."journal_lines" AS l SET "item_type" = p."product_kind", "item_id" = l."product_id" FROM "product"."products" AS p WHERE p."id" = l."product_id" AND l."item_id" IS NULL;