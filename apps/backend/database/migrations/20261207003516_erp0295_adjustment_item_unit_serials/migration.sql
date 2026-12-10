-- ERP-0295 (owner decision 2026-12-07): adjustment lines of products and components name their units.
-- No code wrote stock_adjustment_item_units before this step, so the NOT NULL serial_number column
-- is added to an empty table.
ALTER TABLE "inventory"."stock_adjustment_item_units" ADD COLUMN "serial_number" varchar(128) NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_item_units" ADD COLUMN "outcome" text;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_adjustment_item_units_serial_uq" ON "inventory"."stock_adjustment_item_units" ("stock_adjustment_item_id","serial_number") WHERE deleted_at IS NULL;--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_item_units" ADD CONSTRAINT "stock_adjustment_item_units_outcome_check" CHECK (outcome IS NULL OR (outcome IN ('lost', 'damaged') AND (product_unit_id IS NOT NULL OR component_unit_id IS NOT NULL)));--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_item_units" DROP CONSTRAINT "stock_adjustment_item_units_one_unit_check", ADD CONSTRAINT "stock_adjustment_item_units_one_unit_check" CHECK (product_unit_id IS NULL OR component_unit_id IS NULL);