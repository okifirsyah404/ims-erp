CREATE TABLE "project"."project_sites" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid NOT NULL,
	"address_id" uuid,
	"label" varchar(100) NOT NULL,
	"attendance_radius_meters" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "project_sites_attendance_radius_check" CHECK ("attendance_radius_meters" IS NULL OR "attendance_radius_meters" > 0)
);
--> statement-breakpoint
ALTER TABLE "project"."license_contracts" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "project"."projects" ADD COLUMN "attendance_radius_meters" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "project"."projects" ADD COLUMN "installation_started_at" bigint;--> statement-breakpoint
ALTER TABLE "project"."projects" ADD COLUMN "installation_finished_at" bigint;--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ADD COLUMN "site_id" uuid;--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ADD COLUMN "no_site_point" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ALTER COLUMN "distance_meters" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ALTER COLUMN "radius_meters" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "license_contracts_project_id_idx" ON "project"."license_contracts" ("project_id");--> statement-breakpoint
CREATE INDEX "project_sites_project_id_idx" ON "project"."project_sites" ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_sites_address_uq" ON "project"."project_sites" ("project_id","address_id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "site_attendances_site_id_idx" ON "project"."site_attendances" ("site_id");--> statement-breakpoint
-- ERP-0330 (DB-3-3) backfill 1: every live project address tagged 'site' becomes a project site that follows the project radius (attendance_radius_meters NULL). Idempotent.
INSERT INTO "project"."project_sites" ("project_id", "address_id", "label", "attendance_radius_meters", "is_active", "created_at", "updated_at")
SELECT a."owner_id", a."id", left(coalesce(nullif(a."label", ''), p."site_name", p."title"), 100), NULL, true, a."created_at", coalesce(a."updated_at", a."created_at")
FROM "location"."addresses" AS a
JOIN "project"."projects" AS p ON p."id" = a."owner_id" AND p."deleted_at" IS NULL
WHERE a."owner_type" = 'project' AND 'site' = ANY(a."tags") AND a."deleted_at" IS NULL
AND NOT EXISTS (SELECT 1 FROM "project"."project_sites" AS s WHERE s."project_id" = a."owner_id" AND s."address_id" = a."id" AND s."deleted_at" IS NULL);--> statement-breakpoint
-- ERP-0330 (DB-3-3) backfill 2: a project with a site_name and no live address gets an address (no coordinates, tags site + default) and a site labelled with the site_name, before site_name is dropped. It cannot be used for check-in until a point is set. Idempotent.
WITH "named" AS (
	SELECT p."id", left(p."site_name", 100) AS "label", p."site_name" AS "line"
	FROM "project"."projects" AS p
	WHERE p."deleted_at" IS NULL AND nullif(trim(p."site_name"), '') IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM "location"."addresses" AS a WHERE a."owner_type" = 'project' AND a."owner_id" = p."id" AND a."deleted_at" IS NULL)
), "created" AS (
	INSERT INTO "location"."addresses" ("owner_type", "owner_id", "tags", "label", "address_line", "created_at", "updated_at")
	SELECT 'project', n."id", ARRAY['site', 'default']::text[], n."label", n."line", (extract(epoch FROM now()) * 1000)::bigint, (extract(epoch FROM now()) * 1000)::bigint
	FROM "named" AS n
	RETURNING "id", "owner_id", "label"
)
INSERT INTO "project"."project_sites" ("project_id", "address_id", "label", "attendance_radius_meters", "is_active", "created_at", "updated_at")
SELECT c."owner_id", c."id", c."label", NULL, true, (extract(epoch FROM now()) * 1000)::bigint, (extract(epoch FROM now()) * 1000)::bigint
FROM "created" AS c;--> statement-breakpoint
-- ERP-0330 (DB-3-3) backfill 3: existing visits get the project's default site (the site whose address carries the default tag, else the oldest site); they keep their radius_meters snapshot (100). A project without a site leaves site_id NULL. Idempotent.
UPDATE "project"."site_attendances" AS v SET "site_id" = (
	SELECT s."id" FROM "project"."project_sites" AS s
	LEFT JOIN "location"."addresses" AS a ON a."id" = s."address_id" AND a."deleted_at" IS NULL
	WHERE s."project_id" = v."project_id" AND s."deleted_at" IS NULL
	ORDER BY ('default' = ANY(coalesce(a."tags", '{}'::text[]))) DESC, s."created_at", s."id"
	LIMIT 1
) WHERE v."site_id" IS NULL;--> statement-breakpoint
-- ERP-0330 (DB-3-4) backfill: a licence contract belongs to the live (not deleted, not cancelled) project of its order. A contract without an order or without such a project stays NULL. Idempotent.
UPDATE "project"."license_contracts" AS c SET "project_id" = p."id" FROM "project"."projects" AS p WHERE p."order_id" = c."order_id" AND p."deleted_at" IS NULL AND p."status" <> 'cancelled' AND c."project_id" IS NULL;--> statement-breakpoint
-- ERP-0330 (DB-3-3): the company-wide site radius setting goes away (soft delete); the 50 m default is the column default of projects.attendance_radius_meters.
UPDATE "project"."settings" SET "deleted_at" = (extract(epoch FROM now()) * 1000)::bigint, "updated_at" = (extract(epoch FROM now()) * 1000)::bigint WHERE "setting_group" = 'attendance' AND "setting_key" = 'site_radius_meters' AND "deleted_at" IS NULL;--> statement-breakpoint
-- ERP-0330 (DB-3-3): site_name is dropped only after every project with a value has a site (backfill 2 above).
ALTER TABLE "project"."projects" DROP COLUMN "site_name";--> statement-breakpoint
ALTER TABLE "project"."license_contracts" ADD CONSTRAINT "license_contracts_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"."projects"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "project"."project_sites" ADD CONSTRAINT "project_sites_project_id_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "project"."projects"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ADD CONSTRAINT "site_attendances_site_id_project_sites_id_fkey" FOREIGN KEY ("site_id") REFERENCES "project"."project_sites"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "project"."projects" ADD CONSTRAINT "projects_attendance_radius_check" CHECK ("attendance_radius_meters" > 0);--> statement-breakpoint
ALTER TABLE "project"."projects" ADD CONSTRAINT "projects_installation_check" CHECK ("installation_finished_at" IS NULL OR "installation_started_at" IS NULL OR "installation_finished_at" >= "installation_started_at");--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ADD CONSTRAINT "site_attendances_no_site_point_check" CHECK (NOT no_site_point OR (site_id IS NULL AND distance_meters IS NULL AND radius_meters IS NULL));--> statement-breakpoint
ALTER TABLE "project"."site_attendances" ADD CONSTRAINT "site_attendances_measured_check" CHECK (no_site_point OR (distance_meters IS NOT NULL AND radius_meters IS NOT NULL));--> statement-breakpoint
ALTER TABLE "project"."site_attendances" DROP CONSTRAINT "site_attendances_distance_check", ADD CONSTRAINT "site_attendances_distance_check" CHECK ((distance_meters IS NULL OR distance_meters >= 0) AND (radius_meters IS NULL OR radius_meters > 0));