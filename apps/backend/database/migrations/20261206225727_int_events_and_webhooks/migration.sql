CREATE TABLE "automation"."events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"topic" varchar(64) NOT NULL,
	"aggregate_type" varchar(64),
	"aggregate_id" text,
	"payload" jsonb NOT NULL,
	"dedupe_key" varchar(200),
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint
);
--> statement-breakpoint
CREATE TABLE "automation"."webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"event_id" uuid NOT NULL,
	"webhook_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" bigint,
	"last_attempt_at" bigint,
	"response_status" smallint,
	"error_message" varchar(500),
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "webhook_deliveries_status_check" CHECK ("status" IN ('pending', 'succeeded', 'failed')),
	CONSTRAINT "webhook_deliveries_attempts_check" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "automation"."webhooks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" varchar(100) NOT NULL,
	"url" text NOT NULL,
	"secret_ciphertext" text NOT NULL,
	"topics" text[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"last_delivery_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"deleted_at" bigint,
	CONSTRAINT "webhooks_topics_check" CHECK (cardinality("topics") > 0)
);
--> statement-breakpoint
CREATE INDEX "events_topic_id_idx" ON "automation"."events" ("topic","id");--> statement-breakpoint
CREATE INDEX "events_aggregate_idx" ON "automation"."events" ("aggregate_type","aggregate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "events_dedupe_key_key" ON "automation"."events" ("dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_deliveries_event_webhook_key" ON "automation"."webhook_deliveries" ("event_id","webhook_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_status_next_idx" ON "automation"."webhook_deliveries" ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_webhook_idx" ON "automation"."webhook_deliveries" ("webhook_id");--> statement-breakpoint
CREATE INDEX "webhooks_is_active_idx" ON "automation"."webhooks" ("is_active");--> statement-breakpoint
ALTER TABLE "automation"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "automation"."events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "automation"."webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_id_webhooks_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "automation"."webhooks"("id") ON DELETE RESTRICT;--> statement-breakpoint
-- DB-5-2: existing outbox rows move into automation.events as they are; their n8n delivery history is dropped.
INSERT INTO "automation"."events" ("id", "topic", "aggregate_type", "aggregate_id", "payload", "dedupe_key", "created_at", "updated_at", "deleted_at") SELECT "id", "topic", "aggregate_type", "aggregate_id", "payload", "dedupe_key", "created_at", "updated_at", "deleted_at" FROM "automation"."outbox_messages" ON CONFLICT DO NOTHING;
