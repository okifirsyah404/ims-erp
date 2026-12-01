ALTER TABLE "finance"."cash_bank_transactions" ADD COLUMN "reversal_reason" text;--> statement-breakpoint
ALTER TABLE "finance"."cash_bank_transactions" ADD COLUMN "reversed_by" text;--> statement-breakpoint
ALTER TABLE "finance"."cash_bank_transactions" ADD COLUMN "reversed_at" bigint;--> statement-breakpoint
ALTER TABLE "finance"."cash_bank_transactions" ADD CONSTRAINT "cash_bank_transactions_reversal_reason_check" CHECK (status <> 'reversed' OR reversal_reason IS NOT NULL);