ALTER TABLE "ticket"."tickets" ADD COLUMN "product_unit_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket"."tickets" ADD COLUMN "component_unit_id" uuid;--> statement-breakpoint
CREATE INDEX "tickets_product_unit_id_idx" ON "ticket"."tickets" ("product_unit_id");--> statement-breakpoint
CREATE INDEX "tickets_component_unit_id_idx" ON "ticket"."tickets" ("component_unit_id");--> statement-breakpoint
ALTER TABLE "ticket"."tickets" ADD CONSTRAINT "tickets_one_unit_check" CHECK (product_unit_id IS NULL OR component_unit_id IS NULL);
--> statement-breakpoint
-- ERP-0291 (DB-10-1): a ticket keeps pointing at the same unit where the unit
-- kept the id of its inventory.item_serials row (seeded units do).
UPDATE "ticket"."tickets" AS t SET "product_unit_id" = t."item_serial_id" WHERE t."item_serial_id" IS NOT NULL AND t."product_unit_id" IS NULL AND EXISTS (SELECT 1 FROM "product"."product_units" AS u WHERE u."id" = t."item_serial_id");
--> statement-breakpoint
UPDATE "ticket"."tickets" AS t SET "component_unit_id" = t."item_serial_id" WHERE t."item_serial_id" IS NOT NULL AND t."product_unit_id" IS NULL AND t."component_unit_id" IS NULL AND EXISTS (SELECT 1 FROM "inventory"."component_units" AS u WHERE u."id" = t."item_serial_id");
