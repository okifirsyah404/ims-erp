-- ERP-0295 (BE-9-1, I6 part 3): inventory.stocks becomes material-only.
-- Products and components are counted from their in_stock units (product.product_units,
-- inventory.component_units), so their balance rows are removed here; the next migration
-- drops stocks.product_id, makes material_id NOT NULL and moves the scope indexes onto it.
-- 1. A material row written before ERP-0292 carries only product_id: name its material.
UPDATE "inventory"."stocks" AS s SET "material_id" = s."product_id" WHERE s."material_id" IS NULL AND s."product_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "inventory"."materials" AS m WHERE m."id" = s."product_id");--> statement-breakpoint
-- 2. Every other row (a product or component balance, or an orphan) goes.
DELETE FROM "inventory"."stocks" WHERE "material_id" IS NULL;
