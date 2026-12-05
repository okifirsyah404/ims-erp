CREATE TABLE "project"."lead_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"lead_id" uuid NOT NULL,
	"product_id" uuid,
	"product_kind" text NOT NULL,
	"quantity" numeric(18,3) NOT NULL,
	"unit_price" bigint,
	"note" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "lead_items_kind_check" CHECK ("product_kind" IN ('product', 'component', 'material')),
	CONSTRAINT "lead_items_quantity_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
DROP INDEX "project"."leads_company_id_idx";--> statement-breakpoint
ALTER TABLE "project"."lead_attachments" ADD COLUMN "document_id" uuid;--> statement-breakpoint
ALTER TABLE "project"."lead_attachments" DROP COLUMN "file_name";--> statement-breakpoint
ALTER TABLE "project"."lead_attachments" DROP COLUMN "content_type";--> statement-breakpoint
ALTER TABLE "project"."lead_attachments" DROP COLUMN "size_bytes";--> statement-breakpoint
ALTER TABLE "project"."lead_attachments" DROP COLUMN "storage_key";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "company_name";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "company_id";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "phone";--> statement-breakpoint
ALTER TABLE "project"."leads" DROP COLUMN "whatsapp";--> statement-breakpoint
CREATE INDEX "lead_items_lead_id_idx" ON "project"."lead_items" ("lead_id");--> statement-breakpoint
CREATE INDEX "leads_customer_id_idx" ON "project"."leads" ("customer_id");--> statement-breakpoint
ALTER TABLE "project"."lead_items" ADD CONSTRAINT "lead_items_lead_id_leads_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "project"."leads"("id") ON DELETE RESTRICT;--> statement-breakpoint
-- DB-4: legacy leads carried identity inline and have no customer yet. They
-- cannot be shown once the identity columns are gone; keep the rows but archive
-- them. The one-off legacy migration (BE-5) can restore them after linking a
-- customer. Lead attachments now belong to the document registry.
UPDATE "project"."leads" SET "deleted_at" = (extract(epoch from now()) * 1000)::bigint, "updated_at" = (extract(epoch from now()) * 1000)::bigint WHERE "customer_id" IS NULL AND "deleted_at" IS NULL;--> statement-breakpoint
UPDATE "project"."lead_attachments" SET "deleted_at" = (extract(epoch from now()) * 1000)::bigint, "updated_at" = (extract(epoch from now()) * 1000)::bigint WHERE "document_id" IS NULL AND "deleted_at" IS NULL;