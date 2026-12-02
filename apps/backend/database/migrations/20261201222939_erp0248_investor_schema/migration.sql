CREATE SCHEMA "investor";
--> statement-breakpoint
CREATE TABLE "investor"."agreements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"investor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"signed_on" date,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"principal_amount" bigint,
	"return_type" text,
	"return_rate_bps" integer,
	"return_amount" bigint,
	"installment_count" integer,
	"first_due_date" date,
	"project_id" uuid,
	"committed_amount" bigint,
	"margin_share_bps" integer,
	"notes" text,
	"approved_by" text,
	"approved_at" bigint,
	"cancelled_at" bigint,
	"cancel_reason" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "agreements_kind_check" CHECK (kind IN ('capital', 'loan', 'project_fund')),
	CONSTRAINT "agreements_status_check" CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
	CONSTRAINT "agreements_return_type_check" CHECK (return_type IS NULL OR return_type IN ('percent_per_year', 'fixed_amount')),
	CONSTRAINT "agreements_shape_check" CHECK ((kind = 'capital' AND principal_amount IS NULL AND return_type IS NULL AND installment_count IS NULL AND project_id IS NULL AND committed_amount IS NULL AND margin_share_bps IS NULL) OR (kind = 'loan' AND principal_amount > 0 AND installment_count > 0 AND first_due_date IS NOT NULL AND project_id IS NULL AND ((return_type = 'percent_per_year' AND return_rate_bps >= 0 AND return_amount IS NULL) OR (return_type = 'fixed_amount' AND return_amount >= 0 AND return_rate_bps IS NULL))) OR (kind = 'project_fund' AND project_id IS NOT NULL AND committed_amount > 0 AND margin_share_bps BETWEEN 1 AND 10000 AND principal_amount IS NULL AND return_type IS NULL)),
	CONSTRAINT "agreements_dates_check" CHECK (ends_on IS NULL OR ends_on >= starts_on),
	CONSTRAINT "agreements_cancel_check" CHECK (status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "investor"."fund_transactions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"investor_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"source" text NOT NULL,
	"amount" bigint NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"transfer_date" date,
	"effective_date" date,
	"proof_document_id" uuid,
	"cash_bank_account_id" uuid,
	"journal_entry_id" uuid,
	"payment_id" uuid,
	"note" text,
	"requested_by" text,
	"decided_by" text,
	"decided_at" bigint,
	"rejection_reason" text,
	"paid_by" text,
	"cancelled_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "fund_transactions_direction_check" CHECK (direction IN ('in', 'out')),
	CONSTRAINT "fund_transactions_source_check" CHECK (source IN ('initial', 'portal_request', 'owner_entry')),
	CONSTRAINT "fund_transactions_status_check" CHECK (status IN ('submitted', 'approved', 'received', 'paid', 'rejected', 'cancelled')),
	CONSTRAINT "fund_transactions_amount_check" CHECK (amount > 0),
	CONSTRAINT "fund_transactions_flow_check" CHECK ((direction = 'in' AND status IN ('submitted', 'received', 'rejected', 'cancelled')) OR (direction = 'out' AND status IN ('submitted', 'approved', 'paid', 'rejected', 'cancelled'))),
	CONSTRAINT "fund_transactions_initial_check" CHECK (source <> 'initial' OR (direction = 'in' AND status = 'received')),
	CONSTRAINT "fund_transactions_effective_check" CHECK (status NOT IN ('received', 'paid') OR effective_date IS NOT NULL),
	CONSTRAINT "fund_transactions_rejected_check" CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL),
	CONSTRAINT "fund_transactions_cancelled_check" CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "investor"."code_numberings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code_type" varchar(32) NOT NULL,
	"pattern" varchar(100),
	"reset_policy" text,
	"period_key" varchar(7) NOT NULL,
	"next_number" bigint DEFAULT 1 NOT NULL,
	"updated_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "investor_code_numberings_reset_check" CHECK (reset_policy IS NULL OR reset_policy IN ('never', 'yearly', 'monthly')),
	CONSTRAINT "investor_code_numberings_next_check" CHECK (next_number > 0)
);
--> statement-breakpoint
CREATE TABLE "investor"."reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"title" text NOT NULL,
	"period_year" integer NOT NULL,
	"revenue" bigint DEFAULT 0 NOT NULL,
	"profit_after_tax" bigint DEFAULT 0 NOT NULL,
	"summary" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_by" text,
	"published_at" bigint,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "reports_status_check" CHECK (status IN ('draft', 'published', 'withdrawn')),
	CONSTRAINT "reports_period_year_check" CHECK (period_year BETWEEN 2000 AND 2999),
	CONSTRAINT "reports_published_check" CHECK (status <> 'published' OR published_at IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "investor"."investors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" varchar(32),
	"tax_id" varchar(32),
	"address" text,
	"bank_name" text,
	"bank_account_number" varchar(64),
	"bank_account_holder" text,
	"user_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"notes" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "investors_status_check" CHECK (status IN ('active', 'inactive'))
);
--> statement-breakpoint
CREATE TABLE "investor"."loan_installments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"agreement_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"due_date" date NOT NULL,
	"principal_amount" bigint NOT NULL,
	"return_amount" bigint NOT NULL,
	"total_amount" bigint NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"paid_on" date,
	"payment_id" uuid,
	"journal_entry_id" uuid,
	"reminder_sent_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "loan_installments_sequence_check" CHECK (sequence > 0),
	CONSTRAINT "loan_installments_amounts_check" CHECK (principal_amount >= 0 AND return_amount >= 0 AND total_amount > 0),
	CONSTRAINT "loan_installments_total_check" CHECK (total_amount = principal_amount + return_amount),
	CONSTRAINT "loan_installments_status_check" CHECK (status IN ('scheduled', 'paid', 'cancelled')),
	CONSTRAINT "loan_installments_paid_check" CHECK (status <> 'paid' OR paid_on IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "investor"."profit_sharing_lines" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"period_id" uuid NOT NULL,
	"investor_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"average_capital" bigint DEFAULT 0 NOT NULL,
	"share_amount" bigint DEFAULT 0 NOT NULL,
	"deferred_in" bigint DEFAULT 0 NOT NULL,
	"deferred_out" bigint DEFAULT 0 NOT NULL,
	"payable_amount" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paid_on" date,
	"payment_id" uuid,
	"journal_entry_id" uuid,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "profit_sharing_lines_amounts_check" CHECK (average_capital >= 0 AND share_amount >= 0 AND deferred_in >= 0 AND deferred_out >= 0),
	CONSTRAINT "profit_sharing_lines_payable_check" CHECK (payable_amount >= 0 AND payable_amount = share_amount + deferred_in - deferred_out),
	CONSTRAINT "profit_sharing_lines_status_check" CHECK (status IN ('pending', 'paid', 'skipped')),
	CONSTRAINT "profit_sharing_lines_paid_check" CHECK (status <> 'paid' OR paid_on IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "investor"."profit_sharing_periods" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"settings_id" uuid NOT NULL,
	"frequency" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"investor_share_bps" integer NOT NULL,
	"reserve_bps" integer NOT NULL,
	"min_cash_balance" bigint NOT NULL,
	"profit_before_tax" bigint DEFAULT 0 NOT NULL,
	"income_tax" bigint DEFAULT 0 NOT NULL,
	"profit_after_tax" bigint DEFAULT 0 NOT NULL,
	"loss_carried_in" bigint DEFAULT 0 NOT NULL,
	"project_fund_share" bigint DEFAULT 0 NOT NULL,
	"reserve_amount" bigint DEFAULT 0 NOT NULL,
	"distributable_amount" bigint DEFAULT 0 NOT NULL,
	"investor_pool_amount" bigint DEFAULT 0 NOT NULL,
	"total_average_capital" bigint DEFAULT 0 NOT NULL,
	"cash_balance" bigint DEFAULT 0 NOT NULL,
	"deferred_carried_in" bigint DEFAULT 0 NOT NULL,
	"cash_cap_amount" bigint DEFAULT 0 NOT NULL,
	"payable_amount" bigint DEFAULT 0 NOT NULL,
	"loss_carried_out" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"calculated_at" bigint,
	"approved_by" text,
	"approved_at" bigint,
	"journal_entry_id" uuid,
	"published_at" bigint,
	"paid_at" bigint,
	"cancelled_at" bigint,
	"cancel_reason" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "profit_sharing_periods_frequency_check" CHECK (frequency IN ('monthly', 'quarterly', 'semiannual', 'annual')),
	CONSTRAINT "profit_sharing_periods_status_check" CHECK (status IN ('draft', 'approved', 'paid', 'cancelled')),
	CONSTRAINT "profit_sharing_periods_range_check" CHECK (period_end >= period_start),
	CONSTRAINT "profit_sharing_periods_day_check" CHECK (EXTRACT(DAY FROM period_start) = 1),
	CONSTRAINT "profit_sharing_periods_settings_check" CHECK (investor_share_bps BETWEEN 0 AND 10000 AND reserve_bps BETWEEN 0 AND 10000 AND min_cash_balance >= 0),
	CONSTRAINT "profit_sharing_periods_amounts_check" CHECK (loss_carried_in >= 0 AND project_fund_share >= 0 AND reserve_amount >= 0 AND distributable_amount >= 0 AND investor_pool_amount >= 0 AND total_average_capital >= 0 AND deferred_carried_in >= 0 AND cash_cap_amount >= 0 AND loss_carried_out >= 0),
	CONSTRAINT "profit_sharing_periods_payable_check" CHECK (payable_amount >= 0 AND payable_amount = investor_pool_amount + deferred_carried_in - cash_cap_amount),
	CONSTRAINT "profit_sharing_periods_cancel_check" CHECK (status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "investor"."profit_sharing_settings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"effective_from" date NOT NULL,
	"frequency" text NOT NULL,
	"investor_share_bps" integer NOT NULL,
	"reserve_bps" integer DEFAULT 0 NOT NULL,
	"min_cash_balance" bigint DEFAULT 0 NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "profit_sharing_settings_frequency_check" CHECK (frequency IN ('monthly', 'quarterly', 'semiannual', 'annual')),
	CONSTRAINT "profit_sharing_settings_share_check" CHECK (investor_share_bps BETWEEN 0 AND 10000),
	CONSTRAINT "profit_sharing_settings_reserve_check" CHECK (reserve_bps BETWEEN 0 AND 10000),
	CONSTRAINT "profit_sharing_settings_min_cash_check" CHECK (min_cash_balance >= 0),
	CONSTRAINT "profit_sharing_settings_day_check" CHECK (EXTRACT(DAY FROM effective_from) = 1),
	CONSTRAINT "profit_sharing_settings_alignment_check" CHECK (frequency = 'monthly' OR (frequency = 'quarterly' AND EXTRACT(MONTH FROM effective_from) IN (1, 4, 7, 10)) OR (frequency = 'semiannual' AND EXTRACT(MONTH FROM effective_from) IN (1, 7)) OR (frequency = 'annual' AND EXTRACT(MONTH FROM effective_from) = 1))
);
--> statement-breakpoint
CREATE TABLE "investor"."project_fund_settlements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" varchar(32) NOT NULL,
	"agreement_id" uuid NOT NULL,
	"investor_id" uuid NOT NULL,
	"project_id" uuid,
	"contract_value" bigint DEFAULT 0 NOT NULL,
	"project_cost" bigint DEFAULT 0 NOT NULL,
	"margin" bigint DEFAULT 0 NOT NULL,
	"margin_share_bps" integer NOT NULL,
	"share_amount" bigint DEFAULT 0 NOT NULL,
	"principal_amount" bigint DEFAULT 0 NOT NULL,
	"total_amount" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"period_id" uuid,
	"approved_by" text,
	"approved_at" bigint,
	"journal_entry_id" uuid,
	"payment_id" uuid,
	"paid_on" date,
	"cancelled_at" bigint,
	"cancel_reason" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "project_fund_settlements_status_check" CHECK (status IN ('draft', 'approved', 'paid', 'cancelled')),
	CONSTRAINT "project_fund_settlements_share_bps_check" CHECK (margin_share_bps BETWEEN 1 AND 10000),
	CONSTRAINT "project_fund_settlements_amounts_check" CHECK (contract_value >= 0 AND project_cost >= 0 AND share_amount >= 0 AND principal_amount >= 0),
	CONSTRAINT "project_fund_settlements_total_check" CHECK (total_amount = principal_amount + share_amount),
	CONSTRAINT "project_fund_settlements_paid_check" CHECK (status <> 'paid' OR paid_on IS NOT NULL),
	CONSTRAINT "project_fund_settlements_cancel_check" CHECK (status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_code_uq" ON "investor"."agreements" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "agreements_investor_id_idx" ON "investor"."agreements" ("investor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_one_capital_uq" ON "investor"."agreements" ("investor_id") WHERE deleted_at IS NULL AND kind = 'capital' AND status <> 'cancelled';--> statement-breakpoint
CREATE INDEX "agreements_project_id_idx" ON "investor"."agreements" ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fund_transactions_code_uq" ON "investor"."fund_transactions" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "fund_transactions_investor_id_idx" ON "investor"."fund_transactions" ("investor_id");--> statement-breakpoint
CREATE INDEX "fund_transactions_agreement_date_idx" ON "investor"."fund_transactions" ("agreement_id","effective_date");--> statement-breakpoint
CREATE INDEX "fund_transactions_status_idx" ON "investor"."fund_transactions" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "investor_code_numberings_type_uq" ON "investor"."code_numberings" ("code_type") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_code_uq" ON "investor"."reports" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "reports_period_year_idx" ON "investor"."reports" ("period_year");--> statement-breakpoint
CREATE UNIQUE INDEX "investors_code_uq" ON "investor"."investors" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "investors_email_uq" ON "investor"."investors" ("email") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "investors_user_id_uq" ON "investor"."investors" ("user_id") WHERE deleted_at IS NULL AND user_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "loan_installments_agreement_sequence_uq" ON "investor"."loan_installments" ("agreement_id","sequence") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "loan_installments_status_due_idx" ON "investor"."loan_installments" ("status","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_sharing_lines_period_investor_uq" ON "investor"."profit_sharing_lines" ("period_id","investor_id") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "profit_sharing_lines_investor_id_idx" ON "investor"."profit_sharing_lines" ("investor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_sharing_periods_code_uq" ON "investor"."profit_sharing_periods" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "profit_sharing_periods_start_uq" ON "investor"."profit_sharing_periods" ("period_start") WHERE deleted_at IS NULL AND status <> 'cancelled';--> statement-breakpoint
CREATE INDEX "profit_sharing_periods_settings_id_idx" ON "investor"."profit_sharing_periods" ("settings_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profit_sharing_settings_effective_uq" ON "investor"."profit_sharing_settings" ("effective_from") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "project_fund_settlements_code_uq" ON "investor"."project_fund_settlements" ("code") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "project_fund_settlements_agreement_uq" ON "investor"."project_fund_settlements" ("agreement_id") WHERE deleted_at IS NULL AND status <> 'cancelled';--> statement-breakpoint
CREATE INDEX "project_fund_settlements_investor_id_idx" ON "investor"."project_fund_settlements" ("investor_id");--> statement-breakpoint
ALTER TABLE "investor"."agreements" ADD CONSTRAINT "agreements_investor_id_investors_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor"."investors"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."fund_transactions" ADD CONSTRAINT "fund_transactions_investor_id_investors_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor"."investors"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."fund_transactions" ADD CONSTRAINT "fund_transactions_agreement_id_agreements_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "investor"."agreements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."loan_installments" ADD CONSTRAINT "loan_installments_agreement_id_agreements_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "investor"."agreements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."profit_sharing_lines" ADD CONSTRAINT "profit_sharing_lines_period_id_profit_sharing_periods_id_fkey" FOREIGN KEY ("period_id") REFERENCES "investor"."profit_sharing_periods"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."profit_sharing_lines" ADD CONSTRAINT "profit_sharing_lines_investor_id_investors_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor"."investors"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."profit_sharing_lines" ADD CONSTRAINT "profit_sharing_lines_agreement_id_agreements_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "investor"."agreements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."profit_sharing_periods" ADD CONSTRAINT "profit_sharing_periods_brdI4GssB9Li_fkey" FOREIGN KEY ("settings_id") REFERENCES "investor"."profit_sharing_settings"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."project_fund_settlements" ADD CONSTRAINT "project_fund_settlements_agreement_id_agreements_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "investor"."agreements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."project_fund_settlements" ADD CONSTRAINT "project_fund_settlements_investor_id_investors_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor"."investors"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."project_fund_settlements" ADD CONSTRAINT "project_fund_settlements_H8W3dwdGeUOV_fkey" FOREIGN KEY ("period_id") REFERENCES "investor"."profit_sharing_periods"("id") ON DELETE RESTRICT;