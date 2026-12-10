-- ERP-0295 (BE-9-1): units written to item_serials by the documents between ERP-0292 and ERP-0295 are copied to the per-kind unit tables (same rule as ERP-0292; ON CONFLICT keeps rows already there), then the table is dropped.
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
DROP TABLE "inventory"."item_serials";
