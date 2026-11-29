ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "absence_deduction" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "unpaid_leave_deduction" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "late_deduction" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "prorate_deduction" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "working_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "absent_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "unpaid_leave_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "late_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "field_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD COLUMN "overtime_hours" numeric(6,2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."leave_types" ADD COLUMN "is_paid" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD CONSTRAINT "employee_salary_records_attendance_deductions_check" CHECK (absence_deduction >= 0 AND unpaid_leave_deduction >= 0 AND late_deduction >= 0 AND prorate_deduction >= 0);--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD CONSTRAINT "employee_salary_records_deductions_total_check" CHECK (deductions >= absence_deduction + unpaid_leave_deduction + late_deduction + prorate_deduction);--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_records" ADD CONSTRAINT "employee_salary_records_attendance_counts_check" CHECK (working_days >= 0 AND absent_days >= 0 AND unpaid_leave_days >= 0 AND late_count >= 0 AND field_days >= 0 AND overtime_hours >= 0);