ALTER TABLE "tax"."withholding_tax_records" ADD COLUMN "reference_document_type" varchar(32);--> statement-breakpoint
ALTER TABLE "tax"."withholding_tax_records" ADD COLUMN "reference_document_number" varchar(100);--> statement-breakpoint
ALTER TABLE "tax"."withholding_tax_records" ADD COLUMN "reference_document_date" date;--> statement-breakpoint
ALTER TABLE "tax"."withholding_tax_records" ADD CONSTRAINT "withholding_reference_document_type_check" CHECK (reference_document_type IS NULL OR reference_document_type IN ('CommercialInvoice', 'PaymentProof', 'Contract', 'TaxInvoice', 'Other'));