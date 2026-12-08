CREATE SCHEMA "task";
--> statement-breakpoint
CREATE TABLE "task"."tasks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"project_id" uuid,
	"assignee_employee_id" uuid,
	"title" varchar(200) NOT NULL,
	"description" text,
	"due_date" date,
	"stage" text,
	"position" integer,
	"field_start_time" varchar(5),
	"status" text DEFAULT 'todo' NOT NULL,
	"done_by" text,
	"done_at" bigint,
	"created_by" text,
	"deleted_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "tasks_status_check" CHECK ("status" IN ('todo', 'in_progress', 'done', 'cancelled')),
	CONSTRAINT "tasks_stage_check" CHECK ("stage" IS NULL OR "stage" IN ('preparation', 'delivery', 'installation', 'testing', 'training', 'handover', 'warranty')),
	CONSTRAINT "tasks_project_columns_check" CHECK ("project_id" IS NOT NULL OR ("stage" IS NULL AND "position" IS NULL AND "field_start_time" IS NULL))
);
--> statement-breakpoint
-- DB-6-1 (ADR-0035): copy both task tables into task.tasks, ids kept, before the drops.
-- Project tasks: the assignee user becomes the live employee with that login (none -> unassigned).
INSERT INTO "task"."tasks" ("id", "project_id", "assignee_employee_id", "title", "description", "due_date", "stage", "position", "field_start_time", "status", "done_by", "done_at", "created_by", "deleted_by", "created_at", "updated_at", "deleted_at")
SELECT t."id", t."project_id",
	(SELECT e."id" FROM "human_resource"."employees" e WHERE e."user_id" = t."assignee_user_id" AND e."deleted_at" IS NULL ORDER BY e."created_at" LIMIT 1),
	left(t."title", 200), NULL, t."due_date", t."stage", t."position", t."field_start_time", t."status", t."done_by", t."done_at", t."created_by", t."deleted_by", t."created_at", t."updated_at", t."deleted_at"
FROM "project"."tasks" t;
--> statement-breakpoint
-- Employee tasks: employee_id -> assignee_employee_id, open -> todo, no project.
INSERT INTO "task"."tasks" ("id", "project_id", "assignee_employee_id", "title", "description", "due_date", "stage", "position", "field_start_time", "status", "done_by", "done_at", "created_by", "deleted_by", "created_at", "updated_at", "deleted_at")
SELECT et."id", NULL, et."employee_id", et."title", et."description", et."due_date", NULL, NULL, NULL,
	CASE WHEN et."status" = 'open' THEN 'todo' ELSE et."status" END,
	NULL, et."done_at", et."created_by", NULL, et."created_at", et."updated_at", et."deleted_at"
FROM "human_resource"."employee_tasks" et;
--> statement-breakpoint
DROP TABLE "human_resource"."employee_tasks";--> statement-breakpoint
DROP TABLE "project"."tasks";--> statement-breakpoint
CREATE INDEX "tasks_project_position_idx" ON "task"."tasks" ("project_id","position");--> statement-breakpoint
CREATE INDEX "tasks_assignee_employee_id_idx" ON "task"."tasks" ("assignee_employee_id");--> statement-breakpoint
CREATE INDEX "tasks_status_due_date_idx" ON "task"."tasks" ("status","due_date");--> statement-breakpoint
CREATE INDEX "tasks_created_at_idx" ON "task"."tasks" ("created_at");