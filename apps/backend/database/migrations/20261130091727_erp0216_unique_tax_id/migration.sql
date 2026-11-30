DROP INDEX "customer"."customer_companies_tax_id_idx";--> statement-breakpoint
DROP INDEX "supplier"."supplier_companies_tax_id_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "customer_companies_tax_id_uq" ON "customer"."companies" ("tax_id") WHERE deleted_at IS NULL AND tax_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_companies_tax_id_uq" ON "supplier"."companies" ("tax_id") WHERE deleted_at IS NULL AND tax_id IS NOT NULL;