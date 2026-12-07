CREATE TABLE "human_resource"."employee_salary_record_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"salary_record_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"amount" bigint NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "employee_salary_record_items_kind_check" CHECK (kind IN ('allowance', 'deduction')),
	CONSTRAINT "employee_salary_record_items_category_check" CHECK ((kind = 'allowance' AND category IN ('transport', 'meal', 'position', 'other')) OR (kind = 'deduction' AND category IN ('cash_advance', 'fine', 'loan', 'uniform_tools', 'other'))),
	CONSTRAINT "employee_salary_record_items_amount_check" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE INDEX "employee_salary_record_items_record_idx" ON "human_resource"."employee_salary_record_items" ("salary_record_id");--> statement-breakpoint
ALTER TABLE "human_resource"."employee_salary_record_items" ADD CONSTRAINT "employee_salary_record_items_MA2zwyr6VQrK_fkey" FOREIGN KEY ("salary_record_id") REFERENCES "human_resource"."employee_salary_records"("id") ON DELETE CASCADE;