ALTER TABLE "human_resource"."employee_salaries" ADD COLUMN "overtime_hourly_rate" bigint;--> statement-breakpoint
ALTER TABLE "human_resource"."overtime_requests" ADD COLUMN "start_time" varchar(5);--> statement-breakpoint
ALTER TABLE "human_resource"."overtime_requests" ADD COLUMN "end_time" varchar(5);--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salaries" ADD CONSTRAINT "employee_salaries_overtime_rate_check" CHECK (overtime_hourly_rate IS NULL OR overtime_hourly_rate >= 0);--> statement-breakpoint
ALTER TABLE "human_resource"."overtime_requests" ADD CONSTRAINT "overtime_requests_times_check" CHECK ((start_time IS NULL) = (end_time IS NULL));