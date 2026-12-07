CREATE TABLE "location"."addresses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"owner_type" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"label" varchar(100),
	"address_line" text NOT NULL,
	"village_id" uuid,
	"postal_code" varchar(10),
	"contact_name" text,
	"contact_phone" varchar(30),
	"rt" varchar(8),
	"rw" varchar(8),
	"latitude" numeric(10,7),
	"longitude" numeric(10,7),
	"point" geometry(point,4326),
	"created_at" bigint NOT NULL,
	"updated_at" bigint,
	"deleted_at" bigint,
	CONSTRAINT "address_owner_type_check" CHECK ("owner_type" IN ('company', 'customer_person', 'customer_company', 'supplier_person', 'supplier_company', 'warehouse', 'project', 'employee')),
	CONSTRAINT "address_latitude_check" CHECK ("latitude" IS NULL OR "latitude" BETWEEN -90 AND 90),
	CONSTRAINT "address_longitude_check" CHECK ("longitude" IS NULL OR "longitude" BETWEEN -180 AND 180),
	CONSTRAINT "address_coordinates_pair_check" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)),
	CONSTRAINT "address_point_srid_check" CHECK ("point" IS NULL OR ST_SRID("point") = 4326)
);
--> statement-breakpoint
CREATE INDEX "address_owner_idx" ON "location"."addresses" ("owner_type","owner_id");--> statement-breakpoint
CREATE INDEX "address_village_id_idx" ON "location"."addresses" ("village_id");--> statement-breakpoint
CREATE INDEX "address_tags_idx" ON "location"."addresses" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "address_point_idx" ON "location"."addresses" USING gist ("point");--> statement-breakpoint
CREATE UNIQUE INDEX "address_default_uidx" ON "location"."addresses" ("owner_type","owner_id") WHERE 'default' = ANY("tags") AND "deleted_at" IS NULL;