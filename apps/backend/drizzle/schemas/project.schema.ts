/**
 * Project module schema — owns the `project` Postgres schema (was `projects`).
 *
 * @remarks
 * Absorbs the leads from `crm` (ADR-0024 Q12), the warranty certificates from
 * `aftersales` (Q13) and the licensing tables (Q11). Company-wide (ADR-0011).
 * Same-schema references between project tables are plain ids validated by the
 * service (module-ownership §9), except the ones the database can express.
 *
 * Target-only tables (`types`, `phases`, `milestones`,
 * `daily_reports`, `site_assignments`, `kpi_definitions`, `kpi_evaluations`,
 * `changes`, `work_plans`) are defined in `docs.dbml` only (Q22).
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { createCodeNumberingTable } from '@shared/numbering/table';
import { sql } from 'drizzle-orm';
import {
	type AnyPgColumn,
	bigint,
	boolean,
	check,
	date,
	geometry,
	index,
	integer,
	jsonb,
	numeric,
	pgSchema,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';

export const projectSchema = pgSchema('project');

/* ------------------------------------------------------------------------ *
 * Vocabularies
 * ------------------------------------------------------------------------ */

/** Work stages, in order. `warranty` is reached only by closing. */
export const PROJECT_STAGES = [
	'preparation',
	'delivery',
	'installation',
	'testing',
	'training',
	'handover',
	'warranty',
] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

/**
 * DB-3-6 (ERP-0328): what the deal delivers. Chosen on the SPH, copied to the
 * order and to the project the order creates. Both kinds carry goods and
 * service lines; the kind only decides the stages and the closing evidence.
 */
export const PROJECT_KINDS = ['with_installation', 'without_installation'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** Stages a project of each kind may be at, in order (vocabulary is code, DB-3-6). */
export const PROJECT_KIND_STAGES: Record<ProjectKind, readonly ProjectStage[]> = {
	with_installation: PROJECT_STAGES,
	without_installation: ['preparation', 'delivery', 'handover', 'warranty'],
};

/** DB-3-3: the project radius when none is given (metres). */
export const DEFAULT_ATTENDANCE_RADIUS_METERS = 50;
/** DB-3-3: the largest project or site radius the API accepts (10 km), so a typo cannot make every check-in valid. */
export const MAX_ATTENDANCE_RADIUS_METERS = 10_000;

export const PROJECT_STATUSES = ['active', 'closed', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const EVIDENCE_KINDS = [
	'testing',
	'training',
	'bast',
	'photo',
	'other',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/**
 * Field-attendance verification outcome (employee portal).
 *
 * @remarks
 * `verified` means the phone was inside the project site radius when the
 * photo was taken (checked by PostGIS in the service). `out_of_range` keeps
 * the record - the row is evidence, not a request - so a supervisor can see a
 * teleporting check-in instead of the database silently dropping it.
 */
export const SITE_ATTENDANCE_STATUSES = ['verified', 'out_of_range'] as const;
export type SiteAttendanceStatus = (typeof SITE_ATTENDANCE_STATUSES)[number];

/**
 * B-48 (BP-2): where a field day counts for the fixed daily meal allowance
 * (Settings -> Travel, M09-19). Picked per day by the employee at check-in.
 */
export const MEAL_ZONES = ['in_town', 'out_of_town'] as const;
export type MealZone = (typeof MEAL_ZONES)[number];

/**
 * Closing evidence per project kind: a function test, a training and a
 * signed BAST (2026-11-04) for an installation; a signed BAST only for a
 * project without installation (DB-3-6, ERP-0328).
 */
export const REQUIRED_EVIDENCE: Record<ProjectKind, readonly EvidenceKind[]> = {
	with_installation: ['testing', 'training', 'bast'],
	without_installation: ['bast'],
};

export const COST_CATEGORIES = [
	'material',
	'transport',
	'accommodation',
	'subcontract',
	/** B-48 (BP-5): meals and travel tickets of a field trip. */
	'meal',
	'travel_ticket',
	/** M09-18 (KL-4): a freelance wage, written only through the project contract. */
	'labor',
	'other',
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

/** Categories the cost form may use: `labor` comes only from a freelance wage (M09-18). */
export const MANUAL_COST_CATEGORIES = COST_CATEGORIES.filter(
	(category): category is Exclude<CostCategory, 'labor'> => category !== 'labor',
) as [Exclude<CostCategory, 'labor'>, ...Exclude<CostCategory, 'labor'>[]];

/** B-48 (BP-5): what a transport cost was for. */
export const TRANSPORT_KINDS = ['fuel', 'toll', 'parking', 'other'] as const;
export type TransportKind = (typeof TRANSPORT_KINDS)[number];

/** Who paid a project cost; decides the credit side of its journal (ERP-0141). The cost form offers these. */
export const COST_PAYMENT_SOURCES = ['employee_claim', 'petty_cash', 'bank'] as const;
/**
 * M09-19: `employee_advance` is a travel line Finance settled against an
 * employee advance (recordTravelCosts); never chosen on the cost form.
 */
export type CostPaymentSource = (typeof COST_PAYMENT_SOURCES)[number] | 'employee_advance';

/** M09-19: the Finance document a cost row was recorded from (`null` = the cost form). */
export const COST_SOURCE_TYPES = ['expense_settlement', 'expense_claim'] as const;
export type CostSourceType = (typeof COST_SOURCE_TYPES)[number];

export const BAST_STATUSES = ['issued', 'cancelled'] as const;
export type BastStatus = (typeof BAST_STATUSES)[number];

/** One handed-over or covered row (BAST and warranty tables). */
export type TDocumentItem = {
	description: string;
	volume: string;
	remarks: string;
};

/** Lead pipeline (owner-approved M02 statuses); `won` = converted. */
export const LEAD_STATUSES = [
	'new',
	'contacted',
	'survey',
	'quotation',
	'won',
	'lost',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

/** Statuses before conversion or loss; only these leads can still be converted or followed up. */
export const LEAD_OPEN_STATUSES = [
	'new',
	'contacted',
	'survey',
	'quotation',
] as const satisfies readonly LeadStatus[];

export const LEAD_SOURCES = [
	'website',
	'whatsapp',
	'instagram',
	'phone',
	'referral',
	'walk_in',
	'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_ACTIVITY_TYPES = [
	'call',
	'whatsapp',
	'email',
	'meeting',
	'survey',
	'note',
] as const;
export type LeadActivityType = (typeof LEAD_ACTIVITY_TYPES)[number];

/** Website form that created a lead. */
export const LEAD_CHANNELS = ['rfq', 'contact', 'demo'] as const;
export type LeadChannel = (typeof LEAD_CHANNELS)[number];

export const APPLICATION_SOURCES = ['third_party', 'own'] as const;
export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export const APPLICATION_STATUSES = ['active', 'retired'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const BILLING_CYCLES = [
	'monthly',
	'quarterly',
	'semi_annual',
	'annual',
	'one_time',
] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const CONTRACT_STATUSES = [
	'draft',
	'active',
	'suspended',
	'terminated',
	'renewed',
] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const KEY_SOURCES = ['vendor', 'generated'] as const;
export type KeySource = (typeof KEY_SOURCES)[number];

export const KEY_STATUSES = ['active', 'revoked'] as const;
export type KeyStatus = (typeof KEY_STATUSES)[number];

export const ACTIVATION_STATUSES = ['active', 'deactivated'] as const;
export type ActivationStatus = (typeof ACTIVATION_STATUSES)[number];

export const LICENSE_EVENT_TYPES = [
	'validated',
	'activated',
	'deactivated',
	'renewed',
	'suspended',
	'reactivated',
	'terminated',
	'key_revoked',
] as const;
export type LicenseEventType = (typeof LICENSE_EVENT_TYPES)[number];

export const API_KEY_STATUSES = ['active', 'revoked'] as const;
export type ApiKeyStatus = (typeof API_KEY_STATUSES)[number];

const stageCheck = (column: string) =>
	sql.raw(
		`${column} IN ('preparation', 'delivery', 'installation', 'testing', 'training', 'handover', 'warranty')`,
	);

const timestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at')
		.notNull()
		.$onUpdate(() => new Date()),
	deletedAt: unixTimestampNullable('deleted_at'),
};

/* ------------------------------------------------------------------------ *
 * project.projects / evidence / costs / handover / addresses
 * ------------------------------------------------------------------------ */

export const projects = projectSchema.table(
	'projects',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 32 }).notNull(),
		/** Logical reference to sale.orders.id — one live project per order. */
		orderId: uuid('order_id'),
		orderCode: varchar('order_code', { length: 32 }).notNull(),
		quotationCode: varchar('quotation_code', { length: 40 }),
		/** Logical reference to customer.customers.id — cross-module FK omitted. */
		customerId: uuid('customer_id'),
		/** Logical reference to customer.companies.id — cross-module FK omitted. */
		companyId: uuid('company_id'),
		leadId: uuid('lead_id').references((): AnyPgColumn => leads.id, {
			onDelete: 'set null',
		}),
		customerName: text('customer_name').notNull(),
		title: text('title').notNull(),
		/** DB-3-3: radius in metres of every site without its own (default 50, max {@link MAX_ATTENDANCE_RADIUS_METERS} in the service). */
		attendanceRadiusMeters: integer('attendance_radius_meters').notNull().default(DEFAULT_ATTENDANCE_RADIUS_METERS),
		/** DB-3-5: set when the project enters `installation`; editable. */
		installationStartedAt: unixTimestampNullable('installation_started_at'),
		/** DB-3-5: set when the project leaves `installation`; editable. Both are copied to the delivered product units. */
		installationFinishedAt: unixTimestampNullable('installation_finished_at'),
		contractValue: bigint('contract_value', { mode: 'number' })
			.notNull()
			.default(0),
		/** DB-3-6: stages and closing evidence follow the kind. */
		kind: text('project_kind').$type<ProjectKind>().notNull().default('with_installation'),
		/** Logical reference to auth.users.id; must hold `project:update`. */
		picUserId: text('pic_user_id'),
		targetStartDate: date('target_start_date'),
		targetEndDate: date('target_end_date'),
		stage: text('stage').$type<ProjectStage>().notNull().default('preparation'),
		status: text('status').$type<ProjectStatus>().notNull().default('active'),
		notes: text('notes'),
		closedBy: text('closed_by'),
		closedAt: unixTimestampNullable('closed_at'),
		cancelledBy: text('cancelled_by'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		cancelReason: text('cancel_reason'),
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('projects_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		uniqueIndex('projects_live_order_uq')
			.on(table.orderId)
			.where(sql`deleted_at IS NULL AND status <> 'cancelled'`),
		index('projects_order_id_idx').on(table.orderId),
		index('projects_customer_id_idx').on(table.customerId),
		index('projects_company_id_idx').on(table.companyId),
		index('projects_lead_id_idx').on(table.leadId),
		index('projects_pic_user_id_idx').on(table.picUserId),
		index('projects_status_idx').on(table.status),
		// BE-1: default list sort.
		index('projects_created_at_idx').on(table.createdAt),
		check(
			'projects_status_check',
			sql`${table.status} IN ('active', 'closed', 'cancelled')`,
		),
		check('projects_stage_check', stageCheck('stage')),
		check(
			'projects_project_kind_check',
			sql`${table.kind} IN ('with_installation', 'without_installation')`,
		),
		check('projects_contract_value_check', sql`${table.contractValue} >= 0`),
		check(
			'projects_dates_check',
			sql`${table.targetEndDate} IS NULL OR ${table.targetStartDate} IS NULL OR ${table.targetEndDate} >= ${table.targetStartDate}`,
		),
		check('projects_attendance_radius_check', sql`${table.attendanceRadiusMeters} > 0`),
		check(
			'projects_installation_check',
			sql`${table.installationFinishedAt} IS NULL OR ${table.installationStartedAt} IS NULL OR ${table.installationFinishedAt} >= ${table.installationStartedAt}`,
		),
	],
);

/**
 * The site locations of a project (DB-3-3). The point lives on the
 * `location.addresses` row (`owner_type = 'project'`, tag `site`); the
 * effective radius is `coalesce(site, project)`.
 */
export const projectSites = projectSchema.table(
	'project_sites',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'restrict' }),
		/** Logical reference to location.addresses.id — cross-module FK omitted. */
		addressId: uuid('address_id'),
		label: varchar('label', { length: 100 }).notNull(),
		/** Own radius in metres; `null` follows the project radius. */
		attendanceRadiusMeters: integer('attendance_radius_meters'),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps,
	},
	(table) => [
		index('project_sites_project_id_idx').on(table.projectId),
		uniqueIndex('project_sites_address_uq')
			.on(table.projectId, table.addressId)
			.where(sql`deleted_at IS NULL`),
		check(
			'project_sites_attendance_radius_check',
			sql`${table.attendanceRadiusMeters} IS NULL OR ${table.attendanceRadiusMeters} > 0`,
		),
	],
);

export const evidence = projectSchema.table(
	'evidence',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		projectId: uuid('project_id').notNull(),
		/** Logical reference to task.tasks.id (ADR-0035) — cross-module FK omitted. */
		taskId: uuid('task_id'),
		kind: text('kind').$type<EvidenceKind>().notNull(),
		storageKey: text('storage_key').notNull(),
		fileName: varchar('file_name', { length: 200 }).notNull(),
		/** Detected from the file content, never from the name. */
		contentType: varchar('content_type', { length: 100 }).notNull(),
		sizeBytes: integer('size_bytes').notNull(),
		note: varchar('note', { length: 500 }),
		uploadedBy: text('uploaded_by'),
		deletedBy: text('deleted_by'),
		...timestamps,
	},
	(table) => [
		index('evidence_project_kind_idx').on(table.projectId, table.kind),
		check(
			'evidence_kind_check',
			sql`${table.kind} IN ('testing', 'training', 'bast', 'photo', 'other')`,
		),
		check('evidence_size_check', sql`${table.sizeBytes} > 0`),
	],
);

export const costs = projectSchema.table(
	'costs',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		projectId: uuid('project_id').notNull(),
		category: text('category').$type<CostCategory>().notNull(),
		/** B-48 (BP-5): only on a transport cost. */
		transportKind: text('transport_kind').$type<TransportKind>(),
		/** Logical reference to human_resource.employees.id - cross-module FK omitted (B-48, per person). */
		employeeId: uuid('employee_id'),
		costDate: date('cost_date').notNull(),
		amount: bigint('amount', { mode: 'number' }).notNull(),
		description: varchar('description', { length: 300 }).notNull(),
		receiptStorageKey: text('receipt_storage_key'),
		receiptFileName: varchar('receipt_file_name', { length: 200 }),
		receiptContentType: varchar('receipt_content_type', { length: 100 }),
		createdBy: text('created_by'),
		voidedBy: text('voided_by'),
		voidedAt: unixTimestampNullable('voided_at'),
		voidReason: text('void_reason'),
		/** Who paid (ERP-0141). */
		paymentSource: text('payment_source').$type<CostPaymentSource>().notNull().default('employee_claim'),
		/** M09-19: set when Finance recorded the row (recordTravelCosts); such a row is not voidable here. */
		sourceType: text('source_type').$type<CostSourceType>(),
		reference: varchar('reference', { length: 100 }),
		/** Logical reference to finance.journal_entries.id (ERP-0141). */
		journalEntryId: uuid('journal_entry_id'),
		...timestamps,
	},
	(table) => [
		index('costs_project_date_idx').on(table.projectId, table.costDate),
		index('costs_employee_id_idx').on(table.employeeId),
		check(
			'costs_category_check',
			sql`${table.category} IN ('material', 'transport', 'accommodation', 'subcontract', 'meal', 'travel_ticket', 'labor', 'other')`,
		),
		check(
			'costs_transport_kind_check',
			sql`${table.transportKind} IS NULL OR (${table.category} = 'transport' AND ${table.transportKind} IN ('fuel', 'toll', 'parking', 'other'))`,
		),
		check('costs_amount_check', sql`${table.amount} > 0`),
		check(
			'costs_payment_source_check',
			sql`${table.paymentSource} IN ('employee_claim', 'petty_cash', 'bank', 'employee_advance')`,
		),
		check(
			'costs_source_type_check',
			sql`${table.sourceType} IS NULL OR ${table.sourceType} IN ('expense_settlement', 'expense_claim')`,
		),
	],
);

/**
 * Berita Acara Serah Terima. Several per project (owner decision 2026-11-06:
 * one per contract or work package).
 */
export const handover = projectSchema.table(
	'handover',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		projectId: uuid('project_id').notNull(),
		code: varchar('code', { length: 32 }).notNull(),
		bastDate: date('bast_date').notNull(),
		firstPartyCompany: varchar('first_party_company', { length: 200 }).notNull(),
		firstPartyName: varchar('first_party_name', { length: 120 }).notNull(),
		firstPartyTitle: varchar('first_party_title', { length: 120 }).notNull(),
		secondPartyCompany: varchar('second_party_company', {
			length: 200,
		}).notNull(),
		secondPartyName: varchar('second_party_name', { length: 120 }).notNull(),
		secondPartyTitle: varchar('second_party_title', { length: 120 }).notNull(),
		contractNumber: varchar('contract_number', { length: 120 }),
		workTitle: varchar('work_title', { length: 300 }).notNull(),
		projectName: varchar('project_name', { length: 200 }),
		items: jsonb('items').$type<TDocumentItem[]>().notNull(),
		scope: jsonb('scope').$type<string[]>().notNull(),
		status: text('status').$type<BastStatus>().notNull().default('issued'),
		createdBy: text('created_by'),
		cancelledBy: text('cancelled_by'),
		cancelledAt: unixTimestampNullable('cancelled_at'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('handover_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		index('handover_project_id_idx').on(table.projectId),
		// BE-1: default list sort, plus the handover date a user sorts by.
		index('handover_created_at_idx').on(table.createdAt),
		index('handover_bast_date_idx').on(table.bastDate),
		check('handover_status_check', sql`${table.status} IN ('issued', 'cancelled')`),
	],
);


/* ------------------------------------------------------------------------ *
 * project.leads / lead_activities / lead_attachments
 * ------------------------------------------------------------------------ */

/**
 * A customer-first prospect (DB-4).
 *
 * @remarks
 * Identity and contact data live on the referenced customer; the lead carries
 * the deal, the need and its item lines. Visibility is a service rule:
 * `lead:assign` holders see all leads, others only leads assigned to them
 * (`owner_user_id`).
 */
export const leads = projectSchema.table(
	'leads',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		/** Logical reference to customer.customers.id — cross-module FK omitted. */
		customerId: uuid('customer_id'),
		source: text('source').notNull(),
		status: text('status').notNull().default('new'),
		needs: text('needs'),
		estimatedValue: bigint('estimated_value', { mode: 'number' }),
		currencyCode: varchar('currency_code', { length: 3 })
			.notNull()
			.default('IDR'),
		/** Assigned salesperson. Logical reference to auth.users.id. */
		ownerUserId: text('owner_user_id'),
		nextFollowUpAt: unixTimestampNullable('next_follow_up_at'),
		/** Set when the lead is won; the customer already exists on customerId. */
		convertedAt: unixTimestampNullable('converted_at'),
		lostReason: text('lost_reason'),
		channel: text('channel'),
		/** Public reference handed back to the website visitor. */
		reference: varchar('reference', { length: 40 }),
		submission: jsonb('submission').$type<Record<string, unknown>>(),
		idempotencyKey: varchar('idempotency_key', { length: 100 }),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('leads_customer_id_idx').on(table.customerId),
		index('leads_owner_user_id_idx').on(table.ownerUserId),
		index('leads_status_idx').on(table.status),
		index('leads_next_follow_up_at_idx').on(table.nextFollowUpAt),
		// BE-1: default list sort.
		index('leads_created_at_idx').on(table.createdAt),
		uniqueIndex('leads_reference_uq')
			.on(table.reference)
			.where(sql`reference IS NOT NULL`),
		uniqueIndex('leads_idempotency_key_uq')
			.on(table.idempotencyKey)
			.where(sql`idempotency_key IS NOT NULL`),
		check(
			'leads_source_check',
			sql`${table.source} IN ('website', 'whatsapp', 'instagram', 'phone', 'referral', 'walk_in', 'other')`,
		),
		check(
			'leads_status_check',
			sql`${table.status} IN ('new', 'contacted', 'survey', 'quotation', 'won', 'lost')`,
		),
		check(
			'leads_channel_check',
			sql`${table.channel} IS NULL OR ${table.channel} IN ('rfq', 'contact', 'demo')`,
		),
	],
);

/** One requested line of a lead: a product, component or material. */
export const leadItems = projectSchema.table(
	'lead_items',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		leadId: uuid('lead_id')
			.notNull()
			.references(() => leads.id, { onDelete: 'restrict' }),
		/** ADR-0036 (ERP-0316): `product | component | material`; null with `item_id` for a line without a catalog item. */
		itemType: text('item_type'),
		/** Polymorphic logical reference to the catalog of `item_type` (product.product_models / inventory.component_models / inventory.materials) — cross-module FK omitted. */
		itemId: uuid('item_id'),
		/** Snapshot of product.products.product_kind at capture. */
		productKind: text('product_kind').notNull(),
		quantity: numeric('quantity', { precision: 18, scale: 3 }).notNull(),
		/** Optional display price; integer IDR minor units. */
		unitPrice: bigint('unit_price', { mode: 'number' }),
		note: text('note'),
		sortOrder: integer('sort_order').notNull().default(0),
		...timestamps,
	},
	(table) => [
		index('lead_items_item_idx').on(table.itemType, table.itemId),
		check('lead_items_item_type_check', sql`item_type IS NULL OR item_type IN ('product', 'component', 'material')`),
		check('lead_items_item_pair_check', sql`(item_type IS NULL) = (item_id IS NULL)`),
		index('lead_items_lead_id_idx').on(table.leadId),
		check(
			'lead_items_kind_check',
			sql`${table.productKind} IN ('product', 'component', 'material')`,
		),
		check('lead_items_quantity_check', sql`${table.quantity} > 0`),
	],
);

/** Follow-up log of a lead (calls, visits, surveys). */
export const leadActivities = projectSchema.table(
	'lead_activities',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		leadId: uuid('lead_id')
			.notNull()
			.references(() => leads.id, { onDelete: 'restrict' }),
		activityType: text('activity_type').notNull(),
		notes: text('notes').notNull(),
		occurredAt: unixTimestamp('occurred_at').notNull(),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('lead_activities_lead_id_idx').on(table.leadId, table.occurredAt),
		check(
			'lead_activities_type_check',
			sql`${table.activityType} IN ('call', 'whatsapp', 'email', 'meeting', 'survey', 'note')`,
		),
	],
);

/** Link between a lead and a document sent with it (DB-4). */
export const leadAttachments = projectSchema.table(
	'lead_attachments',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		leadId: uuid('lead_id')
			.notNull()
			.references(() => leads.id, { onDelete: 'restrict' }),
		/** Logical reference to document.documents.id — cross-module FK omitted. */
		documentId: uuid('document_id'),
		...timestamps,
	},
	(table) => [index('lead_attachments_lead_id_idx').on(table.leadId)],
);

/* ------------------------------------------------------------------------ *
 * project.warranties (was aftersales.warranty_certificates)
 * ------------------------------------------------------------------------ */

/** Surat Keterangan Garansi: one live certificate per project. */
export const warranties = projectSchema.table(
	'warranties',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 80 }).notNull(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'restrict' }),
		handoverId: uuid('handover_id')
			.notNull()
			.references(() => handover.id, { onDelete: 'restrict' }),
		/** Logical reference to customer.customers.id — cross-module FK omitted. */
		customerId: uuid('customer_id'),
		/** Logical reference to customer.companies.id — cross-module FK omitted. */
		companyId: uuid('company_id'),
		issueDate: date('issue_date').notNull(),
		startDate: date('start_date').notNull(),
		months: integer('months').notNull().default(12),
		endDate: date('end_date').notNull(),
		productSummary: varchar('product_summary', { length: 300 }).notNull(),
		projectName: varchar('project_name', { length: 300 }).notNull(),
		projectLocation: varchar('project_location', { length: 200 }),
		projectOwner: varchar('project_owner', { length: 200 }).notNull(),
		items: jsonb('items').$type<TDocumentItem[]>().notNull(),
		/** One item per line; `o ` / `- ` lines are sub-items; `**…**` is bold. */
		coverage: text('coverage').notNull(),
		exclusions: text('exclusions').notNull(),
		serviceTerms: text('service_terms').notNull(),
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('warranties_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		uniqueIndex('warranties_live_project_uq')
			.on(table.projectId)
			.where(sql`deleted_at IS NULL`),
		index('warranties_customer_id_idx').on(table.customerId),
		index('warranties_company_id_idx').on(table.companyId),
		// BE-1: default list sort, plus the issue date a user sorts by.
		index('warranties_created_at_idx').on(table.createdAt),
		index('warranties_issue_date_idx').on(table.issueDate),
		check('warranties_months_check', sql`${table.months} BETWEEN 1 AND 120`),
		check('warranties_dates_check', sql`${table.endDate} >= ${table.startDate}`),
	],
);

/* ------------------------------------------------------------------------ *
 * Licensing (was licensing.*)
 * ------------------------------------------------------------------------ */

export const licenseApplications = projectSchema.table(
	'license_applications',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 32 }).notNull(),
		name: text('name').notNull(),
		vendor: text('vendor'),
		source: text('source')
			.$type<ApplicationSource>()
			.notNull()
			.default('third_party'),
		description: text('description'),
		status: text('status')
			.$type<ApplicationStatus>()
			.notNull()
			.default('active'),
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('license_applications_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		check(
			'license_applications_source_check',
			sql`${table.source} IN ('third_party', 'own')`,
		),
		check(
			'license_applications_status_check',
			sql`${table.status} IN ('active', 'retired')`,
		),
	],
);

export const licenseContracts = projectSchema.table(
	'license_contracts',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar('code', { length: 32 }).notNull(),
		/** Logical reference to customer.customers.id — cross-module FK omitted. */
		customerId: uuid('customer_id'),
		/** Logical reference to customer.companies.id — cross-module FK omitted. */
		companyId: uuid('company_id'),
		customerName: text('customer_name').notNull(),
		licenseApplicationId: uuid('license_application_id')
			.notNull()
			.references(() => licenseApplications.id, { onDelete: 'restrict' }),
		packageName: varchar('package_name', { length: 200 }),
		/** Logical reference to sale.orders.id — billing stays in the sales flow. */
		orderId: uuid('order_id'),
		/** DB-3-4: the project the contract belongs to; required by the service, copied on renewal. */
		projectId: uuid('project_id').references((): AnyPgColumn => projects.id, { onDelete: 'restrict' }),
		startDate: date('start_date'),
		/** Null = perpetual. */
		endDate: date('end_date'),
		billingCycle: text('billing_cycle')
			.$type<BillingCycle>()
			.notNull()
			.default('annual'),
		contractValue: bigint('contract_value', { mode: 'number' })
			.notNull()
			.default(0),
		currencyCode: varchar('currency_code', { length: 3 })
			.notNull()
			.default('IDR'),
		status: text('status').$type<ContractStatus>().notNull().default('draft'),
		renewedFromContractId: uuid('renewed_from_contract_id').references(
			(): AnyPgColumn => licenseContracts.id,
			{ onDelete: 'set null' },
		),
		notes: text('notes'),
		createdBy: text('created_by'),
		activatedBy: text('activated_by'),
		activatedAt: unixTimestampNullable('activated_at'),
		terminatedBy: text('terminated_by'),
		terminatedAt: unixTimestampNullable('terminated_at'),
		terminationReason: text('termination_reason'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('license_contracts_code_uq')
			.on(table.code)
			.where(sql`deleted_at IS NULL`),
		index('license_contracts_customer_id_idx').on(table.customerId),
		index('license_contracts_project_id_idx').on(table.projectId),
		index('license_contracts_application_id_idx').on(
			table.licenseApplicationId,
		),
		index('license_contracts_status_idx').on(table.status),
		index('license_contracts_end_date_idx').on(table.endDate),
		check(
			'license_contracts_billing_cycle_check',
			sql`${table.billingCycle} IN ('monthly', 'quarterly', 'semi_annual', 'annual', 'one_time')`,
		),
		check(
			'license_contracts_status_check',
			sql`${table.status} IN ('draft', 'active', 'suspended', 'terminated', 'renewed')`,
		),
		check('license_contracts_value_check', sql`${table.contractValue} >= 0`),
		check(
			'license_contracts_dates_check',
			sql`${table.endDate} IS NULL OR ${table.startDate} IS NULL OR ${table.endDate} >= ${table.startDate}`,
		),
	],
);

export const licenseKeys = projectSchema.table(
	'license_keys',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		licenseContractId: uuid('license_contract_id')
			.notNull()
			.references(() => licenseContracts.id, { onDelete: 'restrict' }),
		/** Readable with `license:read_key`; masked otherwise. */
		licenseKey: text('license_key').notNull(),
		keySource: text('key_source')
			.$type<KeySource>()
			.notNull()
			.default('vendor'),
		maxActivations: integer('max_activations').notNull().default(1),
		expiresOn: date('expires_on'),
		status: text('status').$type<KeyStatus>().notNull().default('active'),
		notes: text('notes'),
		createdBy: text('created_by'),
		revokedBy: text('revoked_by'),
		revokedAt: unixTimestampNullable('revoked_at'),
		revokeReason: text('revoke_reason'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('license_keys_key_uq')
			.on(table.licenseKey)
			.where(sql`deleted_at IS NULL`),
		index('license_keys_contract_id_idx').on(table.licenseContractId),
		check(
			'license_keys_source_check',
			sql`${table.keySource} IN ('vendor', 'generated')`,
		),
		check(
			'license_keys_status_check',
			sql`${table.status} IN ('active', 'revoked')`,
		),
		check('license_keys_max_activations_check', sql`${table.maxActivations} > 0`),
	],
);

export const licenseApiKeys = projectSchema.table(
	'license_api_keys',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		licenseApplicationId: uuid('license_application_id')
			.notNull()
			.references(() => licenseApplications.id, { onDelete: 'restrict' }),
		/** Logical reference to auth.apikeys.id (config `licensing`). */
		apiKeyId: text('api_key_id'),
		name: varchar('name', { length: 100 }).notNull(),
		keyStart: varchar('key_start', { length: 20 }),
		status: text('status')
			.$type<ApiKeyStatus>()
			.notNull()
			.default('active'),
		createdBy: text('created_by'),
		revokedBy: text('revoked_by'),
		revokedAt: unixTimestampNullable('revoked_at'),
		lastUsedAt: unixTimestampNullable('last_used_at'),
		...timestamps,
	},
	(table) => [
		index('license_api_keys_application_id_idx').on(table.licenseApplicationId),
		uniqueIndex('license_api_keys_api_key_id_uq').on(table.apiKeyId),
		check(
			'license_api_keys_status_check',
			sql`${table.status} IN ('active', 'revoked')`,
		),
	],
);

export const licenseActivations = projectSchema.table(
	'license_activations',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		licenseKeyId: uuid('license_key_id')
			.notNull()
			.references(() => licenseKeys.id, { onDelete: 'restrict' }),
		instanceId: varchar('instance_id', { length: 200 }).notNull(),
		deviceName: varchar('device_name', { length: 200 }),
		activatedAt: unixTimestamp('activated_at').notNull(),
		lastSeenAt: unixTimestamp('last_seen_at').notNull(),
		lastIp: text('last_ip'),
		status: text('status')
			.$type<ActivationStatus>()
			.notNull()
			.default('active'),
		deactivatedAt: unixTimestampNullable('deactivated_at'),
		/** Null when the application released the seat itself. */
		deactivatedBy: text('deactivated_by'),
		...timestamps,
	},
	(table) => [
		index('license_activations_key_id_idx').on(table.licenseKeyId),
		uniqueIndex('license_activations_active_uq')
			.on(table.licenseKeyId, table.instanceId)
			.where(sql`status = 'active' AND deleted_at IS NULL`),
		check(
			'license_activations_status_check',
			sql`${table.status} IN ('active', 'deactivated')`,
		),
	],
);

export const licenseEvents = projectSchema.table(
	'license_events',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		licenseKeyId: uuid('license_key_id').references(() => licenseKeys.id, {
			onDelete: 'restrict',
		}),
		licenseContractId: uuid('license_contract_id').references(
			() => licenseContracts.id,
			{ onDelete: 'restrict' },
		),
		licenseApiKeyId: uuid('license_api_key_id').references(
			() => licenseApiKeys.id,
			{ onDelete: 'restrict' },
		),
		eventType: text('event_type').$type<LicenseEventType>().notNull(),
		/** `ok`, `grace`, or the rejection code. */
		result: text('result').notNull(),
		instanceId: varchar('instance_id', { length: 200 }),
		ipAddress: text('ip_address'),
		actorUserId: text('actor_user_id'),
		description: text('description'),
		eventAt: unixTimestamp('event_at').notNull(),
		...timestamps,
	},
	(table) => [
		index('license_events_key_id_idx').on(table.licenseKeyId),
		index('license_events_contract_id_idx').on(table.licenseContractId),
		index('license_events_event_at_idx').on(table.eventAt),
		check(
			'license_events_event_type_check',
			sql`${table.eventType} IN ('validated', 'activated', 'deactivated', 'renewed', 'suspended', 'reactivated', 'terminated', 'key_revoked')`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * project.settings / project.code_numberings
 * ------------------------------------------------------------------------ */

export const projectSettings = projectSchema.table(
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
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		updatedBy: text('updated_by'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('project_settings_scope_uq')
			.on(table.settingGroup, table.settingKey)
			.where(sql`deleted_at IS NULL`),
		check(
			'project_settings_value_type_check',
			sql`value_type IN ('string', 'number', 'boolean', 'json', 'date')`,
		),
	],
);

export const projectCodeNumberings = createCodeNumberingTable(projectSchema);

/**
 * Field attendance at a project site (employee portal, Phase B).
 *
 * @remarks
 * One row per employee per project per business date: check-in creates it,
 * check-out stamps the same row (`site_attendances_day_uq` enforces it). A day
 * spent on two sites is two rows; a break inside one visit is not.
 *
 * Written **only** by the employee themself through
 * `/projects/me/site-attendance/check-in`; `employee_id` is a logical reference
 * to `human_resource.employees.id` (cross-module) and
 * `latitude`/`longitude` are plain numeric columns - the distance is computed
 * by PostGIS in the query against the radius in force at check-in, then
 * snapshotted on the row so a later settings change cannot rewrite history.
 *
 * `selfie_key` is the object-storage key; the photo is mandatory, which is what
 * makes the GPS coordinates a claim worth keeping.
 */
export const siteAttendances = projectSchema.table(
	'site_attendances',
	{
		id: uuid('id')
			.primaryKey()
			.default(sql`uuidv7()`),
		organizationId: text('organization_id'),		/** Same-module reference to project.projects.id (no FK by design). */
		projectId: uuid('project_id').notNull(),
		/** DB-3-3: the nearest accepted site; `null` with `noSitePoint` or on unmatched old rows. */
		siteId: uuid('site_id').references(() => projectSites.id, { onDelete: 'restrict' }),
		/** Logical reference to human_resource.employees.id - cross-module FK omitted. */
		employeeId: uuid('employee_id').notNull(),
		/** Logical reference to auth.users.id - cross-module FK omitted. */
		userId: text('user_id').notNull(),
		businessDate: date('business_date').notNull(),
		checkInAt: unixTimestamp('check_in_at').notNull(),
		checkOutAt: unixTimestampNullable('check_out_at'),
		latitude: numeric('latitude', { precision: 10, scale: 7 }).notNull(),
		longitude: numeric('longitude', { precision: 10, scale: 7 }).notNull(),
		accuracyMeters: numeric('accuracy_meters', { precision: 8, scale: 2 }),
		checkOutLatitude: numeric('check_out_latitude', { precision: 10, scale: 7 }),
		checkOutLongitude: numeric('check_out_longitude', { precision: 10, scale: 7 }),
		/** Metres from the site at check-in, computed with PostGIS; `null` with `noSitePoint`. */
		distanceMeters: numeric('distance_meters', { precision: 10, scale: 2 }),
		/** Effective radius snapshot at check-in; `null` with `noSitePoint`. */
		radiusMeters: integer('radius_meters'),
		/** B-49: accepted without a site point, flagged for review. */
		noSitePoint: boolean('no_site_point').notNull().default(false),
		status: text('status').$type<SiteAttendanceStatus>().notNull(),
		selfieKey: text('selfie_key').notNull(),
		selfieContentType: varchar('selfie_content_type', { length: 100 }).notNull(),
		note: varchar('note', { length: 500 }),
		/**
		 * B-48 (BP-2): in town or out of town, chosen by the employee at check-in
		 * and correctable by the project PIC or the owner; `null` = not marked
		 * (rows from before B-48 stage 2), not counted for the meal allowance.
		 */
		mealZone: text('meal_zone').$type<MealZone>(),
		...timestamps,
	},
	(table) => [
		index('site_attendances_project_date_idx').on(table.projectId, table.businessDate),
		index('site_attendances_employee_date_idx').on(table.employeeId, table.businessDate),
		index('site_attendances_site_id_idx').on(table.siteId),
		index('site_attendances_organization_id_idx').on(table.organizationId),
		check(
			'site_attendances_status_check',
			sql`status IN ('verified', 'out_of_range')`,
		),
		check(
			'site_attendances_distance_check',
			sql`(distance_meters IS NULL OR distance_meters >= 0) AND (radius_meters IS NULL OR radius_meters > 0)`,
		),
		check(
			'site_attendances_no_site_point_check',
			sql`NOT no_site_point OR (site_id IS NULL AND distance_meters IS NULL AND radius_meters IS NULL)`,
		),
		check(
			'site_attendances_measured_check',
			sql`no_site_point OR (distance_meters IS NOT NULL AND radius_meters IS NOT NULL)`,
		),
		check(
			'site_attendances_times_check',
			sql`check_out_at IS NULL OR check_out_at >= check_in_at`,
		),
		check(
			'site_attendances_coordinates_check',
			sql`latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180`,
		),
		check(
			'site_attendances_meal_zone_check',
			sql`meal_zone IS NULL OR meal_zone IN ('in_town', 'out_of_town')`,
		),
		uniqueIndex('site_attendances_day_uq')
			.on(table.projectId, table.employeeId, table.businessDate)
			.where(sql`deleted_at IS NULL`),
	],);

export type TProjectSelect = typeof projects.$inferSelect;
export type TProjectInsert = typeof projects.$inferInsert;
export type TEvidenceSelect = typeof evidence.$inferSelect;
export type TEvidenceInsert = typeof evidence.$inferInsert;
export type TCostSelect = typeof costs.$inferSelect;
export type TCostInsert = typeof costs.$inferInsert;
export type THandoverSelect = typeof handover.$inferSelect;
export type THandoverInsert = typeof handover.$inferInsert;
export type TLeadSelect = typeof leads.$inferSelect;
export type TLeadInsert = typeof leads.$inferInsert;
export type TLeadActivitySelect = typeof leadActivities.$inferSelect;
export type TLeadActivityInsert = typeof leadActivities.$inferInsert;
export type TLeadItemSelect = typeof leadItems.$inferSelect;
export type TLeadItemInsert = typeof leadItems.$inferInsert;
export type TLeadAttachmentSelect = typeof leadAttachments.$inferSelect;
export type TLeadAttachmentInsert = typeof leadAttachments.$inferInsert;
export type TWarrantySelect = typeof warranties.$inferSelect;
export type TWarrantyInsert = typeof warranties.$inferInsert;
export type TLicenseApplicationSelect = typeof licenseApplications.$inferSelect;
export type TLicenseApplicationInsert = typeof licenseApplications.$inferInsert;
export type TLicenseContractSelect = typeof licenseContracts.$inferSelect;
export type TLicenseContractInsert = typeof licenseContracts.$inferInsert;
export type TLicenseKeySelect = typeof licenseKeys.$inferSelect;
export type TLicenseKeyInsert = typeof licenseKeys.$inferInsert;
export type TLicenseApiKeySelect = typeof licenseApiKeys.$inferSelect;
export type TLicenseApiKeyInsert = typeof licenseApiKeys.$inferInsert;
export type TLicenseActivationSelect = typeof licenseActivations.$inferSelect;
export type TLicenseActivationInsert = typeof licenseActivations.$inferInsert;
export type TLicenseEventSelect = typeof licenseEvents.$inferSelect;
export type TLicenseEventInsert = typeof licenseEvents.$inferInsert;
export type TProjectSettingSelect = typeof projectSettings.$inferSelect;
export type TProjectSettingInsert = typeof projectSettings.$inferInsert;
export type TProjectSiteSelect = typeof projectSites.$inferSelect;
export type TProjectSiteInsert = typeof projectSites.$inferInsert;
export type TSiteAttendanceSelect = typeof siteAttendances.$inferSelect;
export type TSiteAttendanceInsert = typeof siteAttendances.$inferInsert;
export type TProjectCodeNumberingSelect =
	typeof projectCodeNumberings.$inferSelect;
export type TProjectCodeNumberingInsert =
	typeof projectCodeNumberings.$inferInsert;
