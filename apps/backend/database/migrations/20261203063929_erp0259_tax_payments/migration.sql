CREATE TABLE "tax"."tax_payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"tax_record_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency_code" varchar(3) DEFAULT 'IDR' NOT NULL,
	"payment_date" date NOT NULL,
	"reference" varchar(100) NOT NULL,
	"cash_bank_transaction_id" uuid,
	"status" text DEFAULT 'posted' NOT NULL,
	"reversal_reason" text,
	"reversed_by" text,
	"reversed_at" bigint,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "tax_payments_amount_check" CHECK (amount > 0),
	CONSTRAINT "tax_payments_status_check" CHECK (status IN ('posted', 'reversed')),
	CONSTRAINT "tax_payments_reversal_reason_check" CHECK (status = 'posted' OR char_length(trim(reversal_reason)) > 0)
);
--> statement-breakpoint
CREATE INDEX "tax_payments_tax_record_id_idx" ON "tax"."tax_payments" ("tax_record_id");--> statement-breakpoint
CREATE INDEX "tax_payments_cash_bank_transaction_id_idx" ON "tax"."tax_payments" ("cash_bank_transaction_id");--> statement-breakpoint
CREATE INDEX "tax_payments_org_status_idx" ON "tax"."tax_payments" ("organization_id","status");--> statement-breakpoint
ALTER TABLE "tax"."tax_payments" ADD CONSTRAINT "tax_payments_tax_record_id_records_id_fkey" FOREIGN KEY ("tax_record_id") REFERENCES "tax"."records"("id") ON DELETE RESTRICT;