-- ERP-0292 (phase I3): last copy from product.products before the product
-- module drops it. Rows written through the API after ERP-0290 landed only in
-- product.products, so components and materials are upserted by id, their
-- categories, images and live serial units follow, and the CMP/MAT series move
-- from product.code_numberings to inventory.code_numberings.
INSERT INTO "inventory"."component_categories" ("id", "name", "short_name", "sort_order", "description", "is_active", "created_at", "updated_at", "deleted_at")
SELECT c."id", c."name", c."short_name", c."sort_order", c."description", c."is_active", c."created_at", c."updated_at", c."deleted_at"
FROM "product"."product_categories" c
WHERE c."id" IN (SELECT "product_category_id" FROM "product"."products" WHERE "product_kind" = 'component' AND "product_category_id" IS NOT NULL)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "inventory"."material_categories" ("id", "name", "short_name", "sort_order", "description", "is_active", "created_at", "updated_at", "deleted_at")
SELECT c."id", c."name", c."short_name", c."sort_order", c."description", c."is_active", c."created_at", c."updated_at", c."deleted_at"
FROM "product"."product_categories" c
WHERE c."id" IN (SELECT "product_category_id" FROM "product"."products" WHERE "product_kind" = 'material' AND "product_category_id" IS NOT NULL)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "inventory"."component_models" ("id", "organization_id", "code", "sku", "name", "description", "category_id", "brand", "specification", "image_object_key", "unit_label", "is_active", "warranty_months", "barcode", "selling_price", "purchase_price", "currency_code", "slug", "is_published", "published_at", "listing_specs", "price_mode", "price_caption", "out_of_stock_mode", "lead_time_label", "applications", "popularity", "created_by", "created_at", "updated_at", "deleted_at")
SELECT p."id", p."organization_id", p."code", p."sku", p."name", p."description",
  CASE WHEN p."product_category_id" IN (SELECT "id" FROM "inventory"."component_categories") THEN p."product_category_id" END,
  p."brand", p."specification", p."image_object_key", p."unit_label", p."is_active", p."warranty_months", p."barcode", p."selling_price", p."purchase_price", p."currency_code", p."slug", p."is_published", p."published_at", p."listing_specs", p."price_mode", p."price_caption", p."out_of_stock_mode", p."lead_time_label", p."applications", p."popularity", p."created_by", p."created_at", p."updated_at", p."deleted_at"
FROM "product"."products" p
WHERE p."product_kind" = 'component'
ON CONFLICT ("id") DO UPDATE SET
  "name" = EXCLUDED."name", "description" = EXCLUDED."description", "category_id" = EXCLUDED."category_id", "brand" = EXCLUDED."brand",
  "specification" = EXCLUDED."specification", "image_object_key" = EXCLUDED."image_object_key", "unit_label" = EXCLUDED."unit_label",
  "is_active" = EXCLUDED."is_active", "warranty_months" = EXCLUDED."warranty_months", "barcode" = EXCLUDED."barcode",
  "selling_price" = EXCLUDED."selling_price", "purchase_price" = EXCLUDED."purchase_price", "updated_at" = EXCLUDED."updated_at", "deleted_at" = EXCLUDED."deleted_at";--> statement-breakpoint
INSERT INTO "inventory"."materials" ("id", "organization_id", "code", "sku", "name", "description", "category_id", "brand", "unit_label", "is_active", "min_stock_qty", "barcode", "selling_price", "purchase_price", "currency_code", "created_by", "created_at", "updated_at", "deleted_at")
SELECT p."id", p."organization_id", p."code", p."sku", p."name", p."description",
  CASE WHEN p."product_category_id" IN (SELECT "id" FROM "inventory"."material_categories") THEN p."product_category_id" END,
  p."brand", p."unit_label", p."is_active", p."min_stock_qty", p."barcode", p."selling_price", p."purchase_price", p."currency_code", p."created_by", p."created_at", p."updated_at", p."deleted_at"
FROM "product"."products" p
WHERE p."product_kind" = 'material'
ON CONFLICT ("id") DO UPDATE SET
  "name" = EXCLUDED."name", "description" = EXCLUDED."description", "category_id" = EXCLUDED."category_id", "brand" = EXCLUDED."brand",
  "unit_label" = EXCLUDED."unit_label", "is_active" = EXCLUDED."is_active", "min_stock_qty" = EXCLUDED."min_stock_qty", "barcode" = EXCLUDED."barcode",
  "selling_price" = EXCLUDED."selling_price", "purchase_price" = EXCLUDED."purchase_price", "updated_at" = EXCLUDED."updated_at", "deleted_at" = EXCLUDED."deleted_at";--> statement-breakpoint
UPDATE "inventory"."stocks" SET "material_id" = "product_id"
WHERE "material_id" IS NULL AND "product_id" IN (SELECT "id" FROM "inventory"."materials");--> statement-breakpoint
INSERT INTO "inventory"."component_model_images" ("id", "component_model_id", "object_key", "caption", "sort_order", "created_at", "updated_at", "deleted_at")
SELECT "id", "product_id", "object_key", "caption", "sort_order", "created_at", "updated_at", "deleted_at"
FROM "product"."product_images"
WHERE "product_id" IN (SELECT "id" FROM "inventory"."component_models")
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
INSERT INTO "inventory"."component_units" ("id", "component_model_id", "serial_number", "status", "storage_warehouse_id", "bin_id", "acquired_on", "warranty_expires_on", "purchase_order_line_id", "customer_id", "company_id", "movement_id", "notes", "created_at", "updated_at", "deleted_at")
SELECT s."id", s."product_id", s."serial_number", s."status",
  CASE WHEN s."status" IN ('in_stock', 'damaged') THEN s."warehouse_id" END,
  CASE WHEN s."status" IN ('in_stock', 'damaged') AND s."warehouse_id" IS NOT NULL THEN s."bin_id" END,
  s."acquired_on", s."warranty_expires_on", s."purchase_order_line_id", s."customer_id", s."company_id", s."movement_id", s."notes", s."created_at", s."updated_at", s."deleted_at"
FROM "inventory"."item_serials" s
WHERE s."product_id" IN (SELECT "id" FROM "inventory"."component_models")
  AND s."status" <> 'pre_order'
  AND (s."status" <> 'in_stock' OR s."warehouse_id" IS NOT NULL)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "inventory"."code_numberings" ("code_type", "pattern", "reset_policy", "period_key", "next_number", "updated_by", "created_at", "updated_at", "deleted_at")
SELECT n."code_type", n."pattern", n."reset_policy", n."period_key", n."next_number", n."updated_by", n."created_at", n."updated_at", n."deleted_at"
FROM "product"."code_numberings" n
WHERE n."code_type" IN ('item_component', 'item_material')
  AND NOT EXISTS (SELECT 1 FROM "inventory"."code_numberings" i WHERE i."code_type" = n."code_type" AND i."period_key" = n."period_key");
