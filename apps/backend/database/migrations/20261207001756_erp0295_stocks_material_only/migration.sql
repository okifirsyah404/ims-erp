-- ERP-0295: stocks is material-only. Dropping product_id also drops the two old scope indexes
-- that contain it; they come back on material_id with NULLS NOT DISTINCT (ERP-0166: drizzle-orm
-- cannot declare it on a partial unique index, so it is added by hand to the generated SQL).
DROP INDEX "inventory"."stocks_product_id_idx";--> statement-breakpoint
ALTER TABLE "inventory"."stocks" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "inventory"."stocks" ALTER COLUMN "material_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "stocks_org_scope_uq" ON "inventory"."stocks" ("organization_id","warehouse_id","material_id","bin_id") NULLS NOT DISTINCT WHERE organization_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "stocks_global_scope_uq" ON "inventory"."stocks" ("warehouse_id","material_id","bin_id") NULLS NOT DISTINCT WHERE organization_id IS NULL;