ALTER TABLE "project"."projects" DROP CONSTRAINT "projects_address_id_addresses_id_fkey";--> statement-breakpoint
DROP TABLE "company"."addresses";--> statement-breakpoint
DROP TABLE "customer"."addresses";--> statement-breakpoint
DROP TABLE "customer"."company_addresses";--> statement-breakpoint
DROP TABLE "human_resource"."employee_addresses";--> statement-breakpoint
DROP TABLE "project"."addresses";--> statement-breakpoint
DROP TABLE "supplier"."addresses";--> statement-breakpoint
DROP TABLE "supplier"."company_addresses";--> statement-breakpoint
DROP TABLE "warehouse"."warehouse_addresses";--> statement-breakpoint
ALTER TABLE "project"."projects" DROP COLUMN "address_id";