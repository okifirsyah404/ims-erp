ALTER TABLE "product"."product_categories" ADD COLUMN "icon" varchar(40);--> statement-breakpoint
ALTER TABLE "product"."product_categories" ADD COLUMN "image_object_key" text;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD COLUMN "website_summary" text;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD COLUMN "website_features" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD COLUMN "website_specs" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD COLUMN "website_datasheet_object_key" text;--> statement-breakpoint
ALTER TABLE "product"."product_models" ADD COLUMN "is_featured" boolean DEFAULT false NOT NULL;