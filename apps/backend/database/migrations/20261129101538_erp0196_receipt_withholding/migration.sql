ALTER TABLE "sale"."receipts" ADD COLUMN "withholding_amount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale"."receipts" ADD COLUMN "withholding_tax_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."receipts" ADD COLUMN "withholding_slip_number" varchar(40);--> statement-breakpoint
ALTER TABLE "sale"."receipts" ADD CONSTRAINT "receipts_withholding_amount_check" CHECK (withholding_amount >= 0);