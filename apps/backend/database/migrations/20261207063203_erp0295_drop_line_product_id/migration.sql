DROP INDEX "inventory"."movements_product_ledger_idx";--> statement-breakpoint
DROP INDEX "inventory"."inventory_documents_product_id_idx";--> statement-breakpoint
DROP INDEX "sale"."invoice_items_product_id_idx";--> statement-breakpoint
ALTER TABLE "inventory"."documents" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "inventory"."movements" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "inventory"."stock_adjustment_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "procurement"."goods_receipt_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "procurement"."purchase_order_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "procurement"."purchase_request_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "procurement"."purchase_return_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "sale"."delivery_note_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "sale"."invoice_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "sale"."order_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "sale"."return_items" DROP COLUMN "product_id";--> statement-breakpoint
CREATE INDEX "movements_catalog_ledger_idx" ON "inventory"."movements" ("organization_id","catalog_item_id","warehouse_id","occurred_at");--> statement-breakpoint
ALTER TABLE "inventory"."documents" ADD CONSTRAINT "inventory_documents_owner_check" CHECK ((catalog_item_id IS NOT NULL AND item_id IS NULL) OR (catalog_item_id IS NULL AND item_id IS NOT NULL));--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD CONSTRAINT "movements_owner_check" CHECK ((catalog_item_id IS NOT NULL AND item_id IS NULL) OR (catalog_item_id IS NULL AND item_id IS NOT NULL));