CREATE TABLE "human_resource"."work_report_photos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"work_report_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" varchar(200) NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "work_report_photos_size_check" CHECK (size_bytes > 0)
);
--> statement-breakpoint
CREATE TABLE "human_resource"."work_report_reviews" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"employee_id" uuid NOT NULL,
	"period_type" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"employee_summary" text,
	"employee_plan" text,
	"score_attendance" smallint,
	"score_timeliness" smallint,
	"score_quality" smallint,
	"score_completeness" smallint,
	"reviewer_comment" text,
	"reviewed_by" text,
	"reviewed_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "work_report_reviews_period_type_check" CHECK (period_type IN ('week', 'month')),
	CONSTRAINT "work_report_reviews_period_check" CHECK (period_end >= period_start),
	CONSTRAINT "work_report_reviews_score_attendance_check" CHECK (score_attendance IS NULL OR score_attendance BETWEEN 1 AND 5),
	CONSTRAINT "work_report_reviews_score_timeliness_check" CHECK (score_timeliness IS NULL OR score_timeliness BETWEEN 1 AND 5),
	CONSTRAINT "work_report_reviews_score_quality_check" CHECK (score_quality IS NULL OR score_quality BETWEEN 1 AND 5),
	CONSTRAINT "work_report_reviews_score_completeness_check" CHECK (score_completeness IS NULL OR score_completeness BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "human_resource"."work_reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"employee_id" uuid NOT NULL,
	"report_date" date NOT NULL,
	"work_done" text NOT NULL,
	"project_id" uuid,
	"task_id" uuid,
	"hours_worked" numeric(5,2) DEFAULT '0' NOT NULL,
	"obstacles" text,
	"plan_tomorrow" text,
	"submitted_at" bigint NOT NULL,
	"is_late" boolean DEFAULT false NOT NULL,
	"recorded_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "work_reports_hours_check" CHECK (hours_worked >= 0 AND hours_worked <= 24)
);
--> statement-breakpoint
CREATE INDEX "work_report_photos_report_id_idx" ON "human_resource"."work_report_photos" ("work_report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "work_report_reviews_period_uq" ON "human_resource"."work_report_reviews" ("employee_id","period_type","period_start") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "work_reports_employee_date_uq" ON "human_resource"."work_reports" ("employee_id","report_date") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "work_reports_report_date_idx" ON "human_resource"."work_reports" ("report_date");--> statement-breakpoint
CREATE INDEX "work_reports_project_id_idx" ON "human_resource"."work_reports" ("project_id");--> statement-breakpoint
ALTER TABLE "human_resource"."work_report_photos" ADD CONSTRAINT "work_report_photos_work_report_id_work_reports_id_fkey" FOREIGN KEY ("work_report_id") REFERENCES "human_resource"."work_reports"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "human_resource"."work_report_reviews" ADD CONSTRAINT "work_report_reviews_employee_id_employees_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "human_resource"."employees"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "human_resource"."work_reports" ADD CONSTRAINT "work_reports_employee_id_employees_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "human_resource"."employees"("id") ON DELETE RESTRICT;