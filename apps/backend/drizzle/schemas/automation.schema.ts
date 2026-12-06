/**
 * Automation domain schema — owns the `automation` Postgres schema:
 * `outbox_messages`, the log of business events (M04). The WhatsApp assistant
 * tables were dropped by ADR-0034 (DB-5-1).
 *
 * House rules honoured here: company-wide, no `organization_id`
 * (ADR-0012); unix-ms timestamps; soft delete.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, index, jsonb, pgSchema, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { unixTimestamp, unixTimestampNullable } from '@drizzle/datatypes/unix-timestamp';

export const automationSchema = pgSchema('automation');

/** One business event (ADR-0034, DB-5-2). The id is the feed cursor and the delivery id consumers dedupe on. */
export const events = automationSchema.table(
	'events',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		topic: varchar('topic', { length: 64 }).notNull(),
		aggregateType: varchar('aggregate_type', { length: 64 }),
		aggregateId: text('aggregate_id'),
		payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
		/** Once-per-fact events (e.g. `license.due:<contract>:<end>:<days>`); a repeat publish is skipped. */
		dedupeKey: varchar('dedupe_key', { length: 200 }),
		/** When the event occurred. */
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestamp('updated_at')
			.notNull()
			.$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		index('events_topic_id_idx').on(table.topic, table.id),
		index('events_aggregate_idx').on(table.aggregateType, table.aggregateId),
		uniqueIndex('events_dedupe_key_key').on(table.dedupeKey),
	],
);

export type TEventSelect = typeof events.$inferSelect;
export type TEventInsert = typeof events.$inferInsert;

/** A URL that receives business events (ADR-0034, DB-5-2). */
export const webhooks = automationSchema.table(
	'webhooks',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		name: varchar('name', { length: 100 }).notNull(),
		/** https only, checked in the service. */
		url: text('url').notNull(),
		/** AES-256-GCM with `WEBHOOK_SECRET_KEY` (`iv.tag.ciphertext`); never returned after create/rotate. */
		secretCiphertext: text('secret_ciphertext').notNull(),
		topics: text('topics').array().notNull(),
		isActive: boolean('is_active').notNull().default(true),
		/** Logical reference to auth.users.id: cross-module FK omitted (ADR-0014). */
		createdBy: text('created_by'),
		lastDeliveryAt: unixTimestampNullable('last_delivery_at'),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestamp('updated_at')
			.notNull()
			.$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [index('webhooks_is_active_idx').on(table.isActive), check('webhooks_topics_check', sql`cardinality(${table.topics}) > 0`)],
);

export type TWebhookSelect = typeof webhooks.$inferSelect;
export type TWebhookInsert = typeof webhooks.$inferInsert;

export const WEBHOOK_DELIVERY_STATUSES = ['pending', 'succeeded', 'failed'] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/** One delivery of one event to one webhook (ADR-0034, DB-5-2). */
export const webhookDeliveries = automationSchema.table(
	'webhook_deliveries',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		eventId: uuid('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		webhookId: uuid('webhook_id')
			.notNull()
			.references(() => webhooks.id, { onDelete: 'restrict' }),
		status: text('status').$type<WebhookDeliveryStatus>().notNull().default('pending'),
		attempts: smallint('attempts').notNull().default(0),
		nextAttemptAt: unixTimestampNullable('next_attempt_at'),
		lastAttemptAt: unixTimestampNullable('last_attempt_at'),
		responseStatus: smallint('response_status'),
		errorMessage: varchar('error_message', { length: 500 }),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestamp('updated_at')
			.notNull()
			.$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		uniqueIndex('webhook_deliveries_event_webhook_key').on(table.eventId, table.webhookId),
		index('webhook_deliveries_status_next_idx').on(table.status, table.nextAttemptAt),
		index('webhook_deliveries_webhook_idx').on(table.webhookId),
		check('webhook_deliveries_status_check', sql`${table.status} IN ('pending', 'succeeded', 'failed')`),
		check('webhook_deliveries_attempts_check', sql`${table.attempts} >= 0`),
	],
);

export type TWebhookDeliverySelect = typeof webhookDeliveries.$inferSelect;
export type TWebhookDeliveryInsert = typeof webhookDeliveries.$inferInsert;

/** Automation key value store (ADR-0034, DB-5-3): MCP server switch and customer email switches. */
export const automationSettings = automationSchema.table(
	'settings',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		settingGroup: text('setting_group').notNull(),
		settingKey: text('setting_key').notNull(),
		settingValue: text('setting_value'),
		valueType: text('value_type').notNull().default('string'),
		description: text('description'),
		/** Logical reference to auth.users.id: cross-module FK omitted. */
		updatedBy: text('updated_by'),
		createdAt: unixTimestamp('created_at').notNull(),
		updatedAt: unixTimestamp('updated_at')
			.notNull()
			.$onUpdate(() => new Date()),
		deletedAt: unixTimestampNullable('deleted_at'),
	},
	(table) => [
		uniqueIndex('automation_settings_scope_uq').on(table.settingGroup, table.settingKey),
		check('automation_settings_value_type_check', sql`${table.valueType} IN ('string', 'number', 'boolean', 'json', 'date')`),
	],
);

export type TAutomationSettingSelect = typeof automationSettings.$inferSelect;

/** Per-tool switch of the MCP server (ADR-0034, DB-5-3); no row = off. */
export const mcpTools = automationSchema.table('mcp_tools', {
	toolName: varchar('tool_name', { length: 120 }).primaryKey(),
	isEnabled: boolean('is_enabled').notNull().default(false),
	/** Logical reference to auth.users.id: cross-module FK omitted. */
	updatedBy: text('updated_by'),
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at')
		.notNull()
		.$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
});

export type TMcpToolSelect = typeof mcpTools.$inferSelect;
