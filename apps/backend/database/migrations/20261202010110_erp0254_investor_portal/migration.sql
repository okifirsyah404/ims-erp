CREATE TABLE "investor"."trusted_devices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"investor_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"label" varchar(200),
	"verified_at" bigint NOT NULL,
	"last_used_at" bigint,
	"expires_at" bigint NOT NULL,
	"revoked_at" bigint,
	"revoke_reason" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "trusted_devices_expiry_check" CHECK (expires_at > verified_at),
	CONSTRAINT "trusted_devices_revoke_reason_check" CHECK (revoke_reason IS NULL OR revoke_reason IN ('investor', 'password_changed', 'deactivated')),
	CONSTRAINT "trusted_devices_revoked_check" CHECK (revoked_at IS NULL OR revoke_reason IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "investor"."reports" ADD COLUMN "profit_shared" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "trusted_devices_token_hash_uq" ON "investor"."trusted_devices" ("token_hash") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "trusted_devices_investor_id_idx" ON "investor"."trusted_devices" ("investor_id");--> statement-breakpoint
ALTER TABLE "investor"."trusted_devices" ADD CONSTRAINT "trusted_devices_investor_id_investors_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor"."investors"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "investor"."reports" ADD CONSTRAINT "reports_profit_shared_check" CHECK (profit_shared >= 0);--> statement-breakpoint
ALTER TABLE "payment"."payment_allocations" DROP CONSTRAINT "payment_allocations_payable_type_check", ADD CONSTRAINT "payment_allocations_payable_type_check" CHECK (payable_type IN ('sale_invoice', 'supplier_bill', 'employee_advance', 'expense_claim', 'expense_settlement', 'employee_salary_record', 'freelance_wage', 'investor_withdrawal', 'investor_installment', 'investor_profit_share', 'project_fund_settlement'));