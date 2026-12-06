ALTER TABLE "automation"."whatsapp_messages" DROP CONSTRAINT "whatsapp_messages_3jpsZTHEO1Jd_fkey";--> statement-breakpoint
ALTER TABLE "automation"."whatsapp_messages" DROP CONSTRAINT "whatsapp_messages_faq_entry_id_faq_entries_id_fkey";--> statement-breakpoint
DROP TABLE "automation"."faq_entries";--> statement-breakpoint
DROP TABLE "automation"."whatsapp_conversations";--> statement-breakpoint
DROP TABLE "automation"."whatsapp_messages";--> statement-breakpoint
ALTER TABLE "notification"."push_notification_templates" DROP CONSTRAINT "push_push_notification_templates_channel_check";--> statement-breakpoint
-- DB-5-1: the whatsapp channel goes; existing rows become in_app before the new check.
UPDATE "notification"."push_notification_templates" SET "channel" = 'in_app' WHERE "channel" = 'whatsapp';--> statement-breakpoint
ALTER TABLE "notification"."push_notification_templates" ADD CONSTRAINT "push_push_notification_templates_channel_check" CHECK ("channel" IN ('email', 'in_app', 'webhook'));--> statement-breakpoint
ALTER TABLE "notification"."push_notifications" DROP CONSTRAINT "push_notifications_channel_check";--> statement-breakpoint
UPDATE "notification"."push_notifications" SET "channel" = 'in_app' WHERE "channel" = 'whatsapp';--> statement-breakpoint
ALTER TABLE "notification"."push_notifications" ADD CONSTRAINT "push_notifications_channel_check" CHECK ("channel" IN ('email', 'in_app', 'webhook'));