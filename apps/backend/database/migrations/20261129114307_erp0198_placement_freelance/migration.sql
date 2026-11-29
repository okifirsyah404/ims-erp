ALTER TABLE "human_resource"."employees" ADD COLUMN "placement" text DEFAULT 'office' NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employees" ADD COLUMN "freelance_rate_type" text;--> statement-breakpoint
ALTER TABLE "human_resource"."employees" ADD COLUMN "freelance_daily_rate" bigint;--> statement-breakpoint
ALTER TABLE "project"."tasks" ADD COLUMN "field_start_time" varchar(5);--> statement-breakpoint
ALTER TABLE "human_resource"."employees" ADD CONSTRAINT "employees_placement_check" CHECK (placement IN ('office', 'field'));--> statement-breakpoint
ALTER TABLE "human_resource"."employees" ADD CONSTRAINT "employees_freelance_rate_type_check" CHECK (freelance_rate_type IS NULL OR freelance_rate_type IN ('daily', 'lump_sum'));--> statement-breakpoint
ALTER TABLE "human_resource"."employees" ADD CONSTRAINT "employees_freelance_daily_rate_check" CHECK (freelance_daily_rate IS NULL OR freelance_daily_rate >= 0);--> statement-breakpoint
ALTER TABLE "human_resource"."employees" DROP CONSTRAINT "employees_employment_type_check", ADD CONSTRAINT "employees_employment_type_check" CHECK (employment_type IN ('permanent', 'contract', 'probation', 'internship', 'outsourced', 'freelance'));