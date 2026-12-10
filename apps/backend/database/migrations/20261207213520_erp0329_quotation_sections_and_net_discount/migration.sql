CREATE TABLE "sale"."quotation_sections" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"quotation_id" uuid NOT NULL,
	"title" varchar(200) DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint
);
--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD COLUMN "section_title" varchar(200);--> statement-breakpoint
ALTER TABLE "sale"."order_items" ADD COLUMN "note" varchar(200);--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD COLUMN "note" varchar(200);--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD COLUMN "net_discount_rate_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD COLUMN "net_discount_amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "quotation_items_section_id_idx" ON "sale"."quotation_items" ("section_id");--> statement-breakpoint
CREATE INDEX "quotation_sections_quotation_sort_idx" ON "sale"."quotation_sections" ("quotation_id","sort_order");--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ADD CONSTRAINT "quotation_items_section_id_quotation_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sale"."quotation_sections"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale"."quotation_sections" ADD CONSTRAINT "quotation_sections_quotation_id_quotations_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "sale"."quotations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD CONSTRAINT "quotations_net_discount_rate_check" CHECK (net_discount_rate_bps >= 0 AND net_discount_rate_bps <= 10000);--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD CONSTRAINT "quotations_net_discount_amount_check" CHECK (net_discount_amount >= 0);--> statement-breakpoint
-- ERP-0329 (DB-11-1) backfill: one untitled section per existing quotation (soft-deleted ones included), every line pointed at it, then section_id becomes NOT NULL. Idempotent.
INSERT INTO "sale"."quotation_sections" ("quotation_id", "title", "sort_order", "created_at", "updated_at") SELECT q."id", '', 0, q."created_at", q."updated_at" FROM "sale"."quotations" AS q WHERE NOT EXISTS (SELECT 1 FROM "sale"."quotation_sections" AS s WHERE s."quotation_id" = q."id");--> statement-breakpoint
UPDATE "sale"."quotation_items" AS i SET "section_id" = s."id" FROM "sale"."quotation_sections" AS s WHERE s."quotation_id" = i."quotation_id" AND s."sort_order" = 0 AND s."title" = '' AND i."section_id" IS NULL;--> statement-breakpoint
ALTER TABLE "sale"."quotation_items" ALTER COLUMN "section_id" SET NOT NULL;
