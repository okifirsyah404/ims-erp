ALTER TABLE "project"."costs" ADD COLUMN "transport_kind" text;--> statement-breakpoint
ALTER TABLE "project"."costs" ADD COLUMN "employee_id" uuid;--> statement-breakpoint
CREATE INDEX "costs_employee_id_idx" ON "project"."costs" ("employee_id");--> statement-breakpoint
ALTER TABLE "project"."costs" ADD CONSTRAINT "costs_transport_kind_check" CHECK ("transport_kind" IS NULL OR ("category" = 'transport' AND "transport_kind" IN ('fuel', 'toll', 'parking', 'other')));--> statement-breakpoint
ALTER TABLE "project"."costs" DROP CONSTRAINT "costs_category_check", ADD CONSTRAINT "costs_category_check" CHECK ("category" IN ('material', 'transport', 'accommodation', 'subcontract', 'meal', 'travel_ticket', 'other'));