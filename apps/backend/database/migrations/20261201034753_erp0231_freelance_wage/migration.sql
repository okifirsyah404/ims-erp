CREATE TABLE "human_resource"."freelance_wage_days" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"freelance_wage_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"amount" bigint NOT NULL,
	"project_codes" text NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "freelance_wage_days_amount_check" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE TABLE "human_resource"."freelance_wages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"employee_id" uuid NOT NULL,
	"employee_name" text NOT NULL,
	"rate_type" text NOT NULL,
	"period_from" date,
	"period_to" date,
	"valid_days" integer DEFAULT 0 NOT NULL,
	"daily_rate" bigint,
	"project_id" uuid,
	"description" varchar(300),
	"amount" bigint NOT NULL,
	"status" text DEFAULT 'recorded' NOT NULL,
	"journal_entry_id" uuid,
	"payment_id" uuid,
	"paid_at" bigint,
	"voided_by" text,
	"voided_at" bigint,
	"void_reason" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "freelance_wages_rate_type_check" CHECK (rate_type IN ('daily', 'lump_sum')),
	CONSTRAINT "freelance_wages_status_check" CHECK (status IN ('recorded', 'paid', 'void')),
	CONSTRAINT "freelance_wages_amount_check" CHECK (amount > 0),
	CONSTRAINT "freelance_wages_valid_days_check" CHECK (valid_days >= 0),
	CONSTRAINT "freelance_wages_shape_check" CHECK ((rate_type = 'daily' AND period_from IS NOT NULL AND period_to IS NOT NULL AND period_to >= period_from AND daily_rate IS NOT NULL AND daily_rate > 0 AND valid_days > 0) OR (rate_type = 'lump_sum' AND project_id IS NOT NULL AND description IS NOT NULL)),
	CONSTRAINT "freelance_wages_void_check" CHECK (status <> 'void' OR voided_at IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "freelance_wage_days_employee_date_uq" ON "human_resource"."freelance_wage_days" ("employee_id","work_date") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "freelance_wage_days_wage_id_idx" ON "human_resource"."freelance_wage_days" ("freelance_wage_id");--> statement-breakpoint
CREATE INDEX "freelance_wages_employee_id_idx" ON "human_resource"."freelance_wages" ("employee_id");--> statement-breakpoint
CREATE INDEX "freelance_wages_org_status_idx" ON "human_resource"."freelance_wages" ("organization_id","status");--> statement-breakpoint
ALTER TABLE "human_resource"."freelance_wage_days" ADD CONSTRAINT "freelance_wage_days_freelance_wage_id_freelance_wages_id_fkey" FOREIGN KEY ("freelance_wage_id") REFERENCES "human_resource"."freelance_wages"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "human_resource"."freelance_wage_days" ADD CONSTRAINT "freelance_wage_days_employee_id_employees_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "human_resource"."employees"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "human_resource"."freelance_wages" ADD CONSTRAINT "freelance_wages_employee_id_employees_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "human_resource"."employees"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "payment"."payment_allocations" DROP CONSTRAINT "payment_allocations_payable_type_check", ADD CONSTRAINT "payment_allocations_payable_type_check" CHECK (payable_type IN ('sale_invoice', 'supplier_bill', 'employee_advance', 'expense_claim', 'expense_settlement', 'employee_salary_record', 'freelance_wage'));--> statement-breakpoint
ALTER TABLE "project"."costs" DROP CONSTRAINT "costs_category_check", ADD CONSTRAINT "costs_category_check" CHECK ("category" IN ('material', 'transport', 'accommodation', 'subcontract', 'meal', 'travel_ticket', 'labor', 'other'));