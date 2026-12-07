ALTER TABLE "product"."product_components" DROP CONSTRAINT "product_components_product_id_products_id_fkey";--> statement-breakpoint
ALTER TABLE "product"."product_components" DROP CONSTRAINT "product_components_component_id_products_id_fkey";--> statement-breakpoint
ALTER TABLE "product"."product_images" DROP CONSTRAINT "product_images_product_id_products_id_fkey";--> statement-breakpoint
DROP TABLE "product"."products";--> statement-breakpoint
ALTER TABLE "product"."product_components" DROP CONSTRAINT "product_components_distinct_check";--> statement-breakpoint
DROP INDEX "product"."product_components_product_component_uq";--> statement-breakpoint
DROP INDEX "product"."product_components_component_id_idx";--> statement-breakpoint
DROP INDEX "product"."product_images_product_id_sort_idx";--> statement-breakpoint
ALTER TABLE "product"."product_components" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "product"."product_components" DROP COLUMN "component_id";--> statement-breakpoint
ALTER TABLE "product"."product_images" DROP COLUMN "product_id";--> statement-breakpoint
ALTER TABLE "product"."product_components" ALTER COLUMN "product_model_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product"."product_components" ALTER COLUMN "item_type" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product"."product_components" ALTER COLUMN "item_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "product"."product_images" ALTER COLUMN "product_model_id" SET NOT NULL;--> statement-breakpoint
-- ERP-0292: the CMP/MAT series now live in inventory.code_numberings (copied by 20261206093201).
DELETE FROM "product"."code_numberings" WHERE "code_type" IN ('item_component', 'item_material');
