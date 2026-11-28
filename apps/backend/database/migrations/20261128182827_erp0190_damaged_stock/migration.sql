ALTER TABLE "inventory"."movements" ADD COLUMN "damaged_quantity" numeric(18,3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory"."stocks" ADD COLUMN "quantity_damaged" numeric(18,3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory"."movements" ADD CONSTRAINT "movements_damaged_quantity_check" CHECK (damaged_quantity >= 0 AND damaged_quantity <= abs(quantity));--> statement-breakpoint
ALTER TABLE "inventory"."stocks" ADD CONSTRAINT "stocks_damaged_check" CHECK (quantity_damaged >= 0 AND quantity_damaged <= quantity_on_hand);--> statement-breakpoint
ALTER TABLE "inventory"."stocks" DROP CONSTRAINT "stocks_available_check", ADD CONSTRAINT "stocks_available_check" CHECK (quantity_available = quantity_on_hand - quantity_reserved - quantity_damaged);