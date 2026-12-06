ALTER TABLE "product"."product_components" ADD COLUMN "product_model_id" uuid;--> statement-breakpoint
ALTER TABLE "product"."product_components" ADD COLUMN "item_type" text;--> statement-breakpoint
ALTER TABLE "product"."product_components" ADD COLUMN "item_id" uuid;--> statement-breakpoint
ALTER TABLE "product"."product_images" ADD COLUMN "product_model_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "product_components_model_item_uq" ON "product"."product_components" ("product_model_id","item_type","item_id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "product_components_item_idx" ON "product"."product_components" ("item_type","item_id");--> statement-breakpoint
CREATE INDEX "product_images_product_model_id_sort_idx" ON "product"."product_images" ("product_model_id","sort_order");--> statement-breakpoint
ALTER TABLE "product"."product_components" ADD CONSTRAINT "product_components_product_model_id_product_models_id_fkey" FOREIGN KEY ("product_model_id") REFERENCES "product"."product_models"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product"."product_images" ADD CONSTRAINT "product_images_product_model_id_product_models_id_fkey" FOREIGN KEY ("product_model_id") REFERENCES "product"."product_models"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product"."product_components" ADD CONSTRAINT "product_components_item_type_check" CHECK (item_type IN ('component', 'material'));--> statement-breakpoint
-- ERP-0292 data move: product.products rows written after ERP-0290 are upserted
-- into product_models by id, live product serial units are copied into
-- product_units, and images/composition are re-pointed to the models.
INSERT INTO "product"."product_models" ("id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at")
SELECT "id", "organization_id", "code", "sku", "name", "description", "product_category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at"
FROM "product"."products"
WHERE "product_kind" = 'product'
ON CONFLICT ("id") DO UPDATE SET
  "name" = EXCLUDED."name", "description" = EXCLUDED."description", "product_category_id" = EXCLUDED."product_category_id", "brand" = EXCLUDED."brand",
  "specification" = EXCLUDED."specification", "image_object_key" = EXCLUDED."image_object_key", "unit_label" = EXCLUDED."unit_label",
  "is_active" = EXCLUDED."is_active", "warranty_months" = EXCLUDED."warranty_months", "barcode" = EXCLUDED."barcode",
  "selling_price" = EXCLUDED."selling_price", "purchase_price" = EXCLUDED."purchase_price", "slug" = EXCLUDED."slug",
  "is_published" = EXCLUDED."is_published", "published_at" = EXCLUDED."published_at", "listing_specs" = EXCLUDED."listing_specs",
  "price_mode" = EXCLUDED."price_mode", "price_caption" = EXCLUDED."price_caption", "out_of_stock_mode" = EXCLUDED."out_of_stock_mode",
  "lead_time_label" = EXCLUDED."lead_time_label", "applications" = EXCLUDED."applications", "popularity" = EXCLUDED."popularity",
  "updated_at" = EXCLUDED."updated_at", "deleted_at" = EXCLUDED."deleted_at";--> statement-breakpoint
INSERT INTO "product"."product_units" ("id", "product_model_id", "serial_number", "status", "storage_warehouse_id", "bin_id", "acquired_on", "warranty_expires_on", "purchase_order_line_id", "customer_id", "company_id", "movement_id", "notes", "created_at", "updated_at", "deleted_at")
SELECT s."id", s."product_id", s."serial_number", s."status",
  CASE WHEN s."status" IN ('in_stock', 'damaged') THEN s."warehouse_id" END,
  CASE WHEN s."status" IN ('in_stock', 'damaged') AND s."warehouse_id" IS NOT NULL THEN s."bin_id" END,
  s."acquired_on", s."warranty_expires_on", s."purchase_order_line_id", s."customer_id", s."company_id", s."movement_id", s."notes", s."created_at", s."updated_at", s."deleted_at"
FROM "inventory"."item_serials" s
WHERE s."product_id" IN (SELECT "id" FROM "product"."product_models")
  AND s."status" <> 'pre_order'
  AND (s."status" <> 'in_stock' OR s."warehouse_id" IS NOT NULL)
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "product"."product_images" SET "product_model_id" = "product_id"
WHERE "product_id" IN (SELECT "id" FROM "product"."product_models");--> statement-breakpoint
DELETE FROM "product"."product_images" WHERE "product_model_id" IS NULL;--> statement-breakpoint
UPDATE "product"."product_components" pc SET
  "product_model_id" = pc."product_id",
  "item_type" = p."product_kind",
  "item_id" = pc."component_id"
FROM "product"."products" p
WHERE p."id" = pc."component_id"
  AND p."product_kind" IN ('component', 'material')
  AND pc."product_id" IN (SELECT "id" FROM "product"."product_models");--> statement-breakpoint
DELETE FROM "product"."product_components" WHERE "product_model_id" IS NULL;
