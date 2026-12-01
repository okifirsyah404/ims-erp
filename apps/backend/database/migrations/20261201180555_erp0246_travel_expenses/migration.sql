CREATE TABLE "finance"."travel_limits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"travel_category" text NOT NULL,
	"unit" text NOT NULL,
	"limit_amount" bigint NOT NULL,
	"updated_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "travel_limits_category_check" CHECK (travel_category IN ('accommodation', 'meal', 'transport', 'travel_ticket', 'other')),
	CONSTRAINT "travel_limits_unit_check" CHECK (unit IN ('per_line', 'per_day', 'per_night')),
	CONSTRAINT "travel_limits_per_night_check" CHECK (unit <> 'per_night' OR travel_category = 'accommodation'),
	CONSTRAINT "travel_limits_amount_check" CHECK (limit_amount > 0)
);
--> statement-breakpoint
CREATE TABLE "finance"."travel_settings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organization_id" text,
	"meal_allowance_in_town" bigint,
	"meal_allowance_out_of_town" bigint,
	"updated_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "travel_settings_meal_in_town_check" CHECK (meal_allowance_in_town IS NULL OR meal_allowance_in_town >= 0),
	CONSTRAINT "travel_settings_meal_out_of_town_check" CHECK (meal_allowance_out_of_town IS NULL OR meal_allowance_out_of_town >= 0)
);
--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "travel_category" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "transport_kind" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "nights" integer;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "is_over_limit" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "limit_amount" bigint;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "over_limit_reason" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "receipt_storage_key" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "receipt_file_name" varchar(200);--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD COLUMN "receipt_content_type" varchar(100);--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "travel_category" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "transport_kind" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "nights" integer;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "is_over_limit" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "limit_amount" bigint;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "over_limit_reason" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "receipt_storage_key" text;--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "receipt_file_name" varchar(200);--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD COLUMN "receipt_content_type" varchar(100);--> statement-breakpoint
ALTER TABLE "project"."costs" ADD COLUMN "source_type" text;--> statement-breakpoint
CREATE UNIQUE INDEX "travel_limits_org_category_uq" ON "finance"."travel_limits" ("organization_id","travel_category") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "travel_settings_org_uq" ON "finance"."travel_settings" ("organization_id") WHERE deleted_at IS NULL;--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD CONSTRAINT "expense_claim_items_travel_category_check" CHECK (travel_category IS NULL OR travel_category IN ('accommodation', 'meal', 'transport', 'travel_ticket', 'other'));--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD CONSTRAINT "expense_claim_items_transport_kind_check" CHECK (transport_kind IS NULL OR (travel_category = 'transport' AND transport_kind IN ('fuel', 'toll', 'parking', 'other')));--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD CONSTRAINT "expense_claim_items_nights_check" CHECK (nights IS NULL OR (travel_category = 'accommodation' AND nights > 0));--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD CONSTRAINT "expense_claim_items_limit_amount_check" CHECK (limit_amount IS NULL OR limit_amount > 0);--> statement-breakpoint
ALTER TABLE "finance"."expense_claim_items" ADD CONSTRAINT "expense_claim_items_over_limit_reason_check" CHECK (NOT is_over_limit OR over_limit_reason IS NOT NULL);--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD CONSTRAINT "expense_settlement_items_travel_category_check" CHECK (travel_category IS NULL OR travel_category IN ('accommodation', 'meal', 'transport', 'travel_ticket', 'other'));--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD CONSTRAINT "expense_settlement_items_transport_kind_check" CHECK (transport_kind IS NULL OR (travel_category = 'transport' AND transport_kind IN ('fuel', 'toll', 'parking', 'other')));--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD CONSTRAINT "expense_settlement_items_nights_check" CHECK (nights IS NULL OR (travel_category = 'accommodation' AND nights > 0));--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD CONSTRAINT "expense_settlement_items_limit_amount_check" CHECK (limit_amount IS NULL OR limit_amount > 0);--> statement-breakpoint
ALTER TABLE "finance"."expense_settlement_items" ADD CONSTRAINT "expense_settlement_items_over_limit_reason_check" CHECK (NOT is_over_limit OR over_limit_reason IS NOT NULL);--> statement-breakpoint
ALTER TABLE "project"."costs" ADD CONSTRAINT "costs_source_type_check" CHECK ("source_type" IS NULL OR "source_type" IN ('expense_settlement', 'expense_claim'));--> statement-breakpoint
ALTER TABLE "project"."costs" DROP CONSTRAINT "costs_payment_source_check", ADD CONSTRAINT "costs_payment_source_check" CHECK ("payment_source" IN ('employee_claim', 'petty_cash', 'bank', 'employee_advance'));