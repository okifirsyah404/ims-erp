ALTER TABLE "audit"."audit_logs" ADD COLUMN "api_key_id" text;--> statement-breakpoint
CREATE INDEX "audit_logs_api_key_id_idx" ON "audit"."audit_logs" ("api_key_id");