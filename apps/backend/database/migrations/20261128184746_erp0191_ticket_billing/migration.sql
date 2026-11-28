ALTER TABLE "sale"."invoices" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "sale"."quotations" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
CREATE INDEX "invoices_ticket_id_idx" ON "sale"."invoices" ("ticket_id");--> statement-breakpoint
CREATE INDEX "quotations_ticket_id_idx" ON "sale"."quotations" ("ticket_id");