ALTER TABLE "project"."projects" ADD COLUMN "project_kind" text DEFAULT 'with_installation' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale"."orders" ADD COLUMN "project_kind" text DEFAULT 'with_installation' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale"."orders" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD COLUMN "project_kind" text DEFAULT 'with_installation' NOT NULL;--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD COLUMN "project_id" uuid;--> statement-breakpoint
CREATE INDEX "orders_project_id_idx" ON "sale"."orders" ("project_id");--> statement-breakpoint
CREATE INDEX "quotations_project_id_idx" ON "sale"."quotations" ("project_id");--> statement-breakpoint
ALTER TABLE "project"."projects" ADD CONSTRAINT "projects_project_kind_check" CHECK ("project_kind" IN ('with_installation', 'without_installation'));--> statement-breakpoint
ALTER TABLE "sale"."orders" ADD CONSTRAINT "orders_project_kind_check" CHECK (project_kind IN ('with_installation', 'without_installation'));--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD CONSTRAINT "quotations_project_kind_check" CHECK (project_kind IN ('with_installation', 'without_installation'));--> statement-breakpoint
-- ERP-0328 (DB-3-6) backfill: every order with a live (not deleted, not cancelled) project gets that project_id. Kinds stay with_installation. Idempotent.
UPDATE "sale"."orders" AS o SET "project_id" = p."id" FROM "project"."projects" AS p WHERE p."order_id" = o."id" AND p."deleted_at" IS NULL AND p."status" <> 'cancelled' AND o."project_id" IS NULL;
