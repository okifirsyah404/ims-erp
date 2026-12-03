/**
 * Tax module schema — owns the `tax` Postgres schema (new; split out of
 * `accounting`, ADR-0024 Q19).
 *
 * @remarks
 * Effective-dated tax rates, the period recap workpaper, its signed corrections
 * and withholding records. Rates are `numeric(9,4)` percentages, never floats;
 * money is bigint IDR minor units. A rate change is a new row and the
 * no-overlap rule per code is enforced by the service, not the database.
 */
import {
	unixTimestamp,
	unixTimestampNullable,
} from '@drizzle/datatypes/unix-timestamp';
import { createCodeNumberingTable } from '@shared/numbering/table';
import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	check,
	date,
	index,
	integer,
	numeric,
	pgSchema,
	text,
	uniqueIndex,
	uuid,
	varchar,
} from 'drizzle-orm/pg-core';

export const taxSchema = pgSchema('tax');

/** Tax kinds. `ppn_input` / `ppn_output` are the two PPN directions. */
export const TAX_TYPE_KINDS = [
	'ppn',
	'pph',
	'ppn_input',
	'ppn_output',
	'other',
] as const;
export type TaxTypeKind = (typeof TAX_TYPE_KINDS)[number];

export const TAX_BASE_TYPES = ['gross', 'net', 'specific'] as const;
export type TaxBaseType = (typeof TAX_BASE_TYPES)[number];

/** Working-paper filing lifecycle. Filing itself happens outside the ERP. */
export const TAX_RECORD_STATUSES = [
	'draft',
	'verified',
	'filed',
	'corrected',
] as const;
export type TaxRecordStatus = (typeof TAX_RECORD_STATUSES)[number];

export const WITHHOLDING_STATUSES = [
	'recorded',
	'verified',
	'paid',
	'reversed',
] as const;
export type WithholdingStatus = (typeof WITHHOLDING_STATUSES)[number];

/**
 * Who withheld (ERP-0258, M09-17/M10-13). `withheld_by_us`: our bukti potong
 * to a supplier. `withheld_from_us`: a customer's bukti potong on a receipt,
 * our PPh 23 tax credit.
 */
export const WITHHOLDING_DIRECTIONS = ['withheld_by_us', 'withheld_from_us'] as const;
export type TWithholdingDirection = (typeof WITHHOLDING_DIRECTIONS)[number];

/** `counterparty_type` of a customer's bukti potong; `counterparty_id` is the customer id (ERP-0258). */
export const WITHHOLDING_CUSTOMER_COUNTERPARTY = 'customer';

const organizationId = () => text('organization_id');
const currencyCode = () =>
	varchar('currency_code', { length: 3 }).notNull().default('IDR');

const timestamps = {
	createdAt: unixTimestamp('created_at').notNull(),
	updatedAt: unixTimestamp('updated_at').notNull(),
	deletedAt: unixTimestampNullable('deleted_at'),
};

/* ------------------------------------------------------------------------ *
 * tax.taxes
 * ------------------------------------------------------------------------ */

/** Effective-dated tax rate (was `accounting.tax_types`). */
export const taxes = taxSchema.table(
	'taxes',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		organizationId: organizationId(),
		code: varchar('code', { length: 32 }).notNull(),
		name: text('name').notNull(),
		taxType: text('tax_type').notNull(),
		/** Percentage, e.g. 11.0000 for 11%. */
		rate: numeric('rate', { precision: 9, scale: 4 }).notNull().default('0'),
		baseType: text('base_type').notNull().default('gross'),
		isInclusive: boolean('is_inclusive').notNull().default(false),
		effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
		effectiveTo: date('effective_to', { mode: 'string' }),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps,
	},
	(table) => [
		uniqueIndex('taxes_org_code_effective_uq')
			.on(table.organizationId, table.code, table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		index('taxes_effective_from_idx').on(table.effectiveFrom),
		check(
			'taxes_tax_type_check',
			sql`tax_type IN ('ppn', 'pph', 'ppn_input', 'ppn_output', 'other')`,
		),
		check(
			'taxes_base_type_check',
			sql`base_type IN ('gross', 'net', 'specific')`,
		),
		check('taxes_rate_check', sql`rate >= 0`),
		check(
			'taxes_effective_range_check',
			sql`effective_to IS NULL OR effective_to >= effective_from`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * tax.records / tax.corrections
 * ------------------------------------------------------------------------ */

/** Period recap workpaper for one tax type (was `accounting.tax_records`). */
export const taxRecords = taxSchema.table(
	'records',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		organizationId: organizationId(),
		code: varchar('code', { length: 32 }).notNull(),
		taxTypeId: uuid('tax_type_id')
			.notNull()
			.references(() => taxes.id, { onDelete: 'restrict' }),
		periodYear: integer('period_year').notNull(),
		periodMonth: integer('period_month').notNull(),
		taxableBase: bigint('taxable_base', { mode: 'number' })
			.notNull()
			.default(0),
		taxAmount: bigint('tax_amount', { mode: 'number' }).notNull().default(0),
		currencyCode: currencyCode(),
		filingStatus: text('filing_status').notNull().default('draft'),
		filedOn: date('filed_on', { mode: 'string' }),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		verifiedBy: text('verified_by'),
		notes: text('notes'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('tax_records_org_code_uq')
			.on(table.organizationId, table.code)
			.where(sql`deleted_at IS NULL`),
		uniqueIndex('tax_records_org_type_period_uq')
			.on(
				table.organizationId,
				table.taxTypeId,
				table.periodYear,
				table.periodMonth,
			)
			.where(sql`deleted_at IS NULL`),
		index('tax_records_tax_type_id_idx').on(table.taxTypeId),
		index('tax_records_period_idx').on(
			table.organizationId,
			table.periodYear,
			table.periodMonth,
		),
		check('tax_records_period_month_check', sql`period_month BETWEEN 1 AND 12`),
		check('tax_records_taxable_base_check', sql`taxable_base >= 0`),
		check('tax_records_tax_amount_check', sql`tax_amount >= 0`),
		check(
			'tax_records_filing_status_check',
			sql`filing_status IN ('draft', 'verified', 'filed', 'corrected')`,
		),
	],
);

/** Signed correction against a recap; the recap itself is never edited. */
export const taxCorrections = taxSchema.table(
	'corrections',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		organizationId: organizationId(),
		taxRecordId: uuid('tax_record_id')
			.notNull()
			.references(() => taxRecords.id, { onDelete: 'restrict' }),
		/** Signed IDR minor units. Zero is not a correction. */
		amount: bigint('amount', { mode: 'number' }).notNull(),
		currencyCode: currencyCode(),
		reason: text('reason').notNull(),
		/** Logical reference to document.documents.id — cross-module FK omitted. */
		evidenceDocumentId: uuid('evidence_document_id'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('tax_corrections_tax_record_id_idx').on(table.taxRecordId),
		index('tax_corrections_evidence_document_id_idx').on(
			table.evidenceDocumentId,
		),
		check('tax_corrections_amount_check', sql`amount <> 0`),
		check('tax_corrections_reason_check', sql`char_length(trim(reason)) > 0`),
	],
);

/* ------------------------------------------------------------------------ *
 * tax.withholding_tax_records
 * ------------------------------------------------------------------------ */

/** Withholding (PPh) collected on a payment. */
export const withholdingTaxRecords = taxSchema.table(
	'withholding_tax_records',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		organizationId: organizationId(),
		code: varchar('code', { length: 32 }).notNull(),
		taxTypeId: uuid('tax_type_id')
			.notNull()
			.references(() => taxes.id, { onDelete: 'restrict' }),
		counterpartyType: text('counterparty_type'),
		counterpartyId: text('counterparty_id'),
		baseAmount: bigint('base_amount', { mode: 'number' }).notNull().default(0),
		taxAmount: bigint('tax_amount', { mode: 'number' }).notNull().default(0),
		currencyCode: currencyCode(),
		transactionDate: date('transaction_date', { mode: 'string' }),
		periodYear: integer('period_year'),
		periodMonth: integer('period_month'),
		status: text('status').notNull().default('recorded'),
		/** Bukti potong data for Coretax (ERP-0140). */
		taxObjectCode: varchar('tax_object_code', { length: 20 }),
		withholdingSlipNumber: varchar('withholding_slip_number', { length: 40 }),
		counterpartyTaxId: varchar('counterparty_tax_id', { length: 32 }),
		sourceModule: text('source_module'),
		sourceId: text('source_id'),
		coretaxStatus: text('coretax_status').notNull().default('not_exported'),
		/** Coretax reference document of the bukti potong (ERP-0257, M10-9). */
		referenceDocumentType: varchar('reference_document_type', { length: 32 }),
		referenceDocumentNumber: varchar('reference_document_number', { length: 100 }),
		referenceDocumentDate: date('reference_document_date', { mode: 'string' }),
		/**
		 * Who withheld (ERP-0258, M09-17/M10-13): we withheld from a supplier
		 * (our bukti potong, Coretax export) or a customer withheld PPh 23 from
		 * our income on a receipt (their bukti potong, our tax credit).
		 */
		direction: text('direction').notNull().default('withheld_by_us'),
		...timestamps,
	},
	(table) => [
		uniqueIndex('withholding_tax_records_org_code_uq')
			.on(table.organizationId, table.code)
			.where(sql`deleted_at IS NULL`),
		index('withholding_tax_records_tax_type_id_idx').on(table.taxTypeId),
		index('withholding_tax_records_counterparty_idx').on(
			table.counterpartyType,
			table.counterpartyId,
		),
		index('withholding_tax_records_direction_idx').on(table.organizationId, table.direction),
		// ERP-0258: one customer bukti potong per receipt.
		uniqueIndex('withholding_tax_records_credit_source_uq')
			.on(table.organizationId, table.sourceModule, table.sourceId)
			.where(sql`direction = 'withheld_from_us' AND deleted_at IS NULL`),
		check('withholding_base_amount_check', sql`base_amount >= 0`),
		check('withholding_tax_amount_check', sql`tax_amount >= 0`),
		check(
			'withholding_status_check',
			sql`status IN ('recorded', 'verified', 'paid', 'reversed')`,
		),
		check(
			'withholding_coretax_status_check',
			sql`coretax_status IN ('not_exported', 'exported', 'uploaded')`,
		),
		check(
			'withholding_reference_document_type_check',
			sql`reference_document_type IS NULL OR reference_document_type IN ('CommercialInvoice', 'PaymentProof', 'Contract', 'TaxInvoice', 'Other')`,
		),
		check(
			'withholding_direction_check',
			sql`direction IN ('withheld_by_us', 'withheld_from_us')`,
		),
		// A customer's bukti potong is our credit: never paid by us, never exported.
		check(
			'withholding_credit_state_check',
			sql`direction = 'withheld_by_us' OR (status <> 'paid' AND coretax_status = 'not_exported')`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * tax.tax_payments
 * ------------------------------------------------------------------------ */

/** Lifecycle of a tax deposit (ERP-0259). */
export const TAX_PAYMENT_STATUSES = ['posted', 'reversed'] as const;
export type TTaxPaymentStatus = (typeof TAX_PAYMENT_STATUSES)[number];

/**
 * A tax deposit to the state against one period recap (ERP-0259, M10-11).
 * Finance posts the cash/bank movement and records the row through the Tax
 * contract in the same transaction; paid = sum of posted rows.
 */
export const taxPayments = taxSchema.table(
	'tax_payments',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		organizationId: organizationId(),
		taxRecordId: uuid('tax_record_id')
			.notNull()
			.references(() => taxRecords.id, { onDelete: 'restrict' }),
		/** IDR minor units paid to the state. */
		amount: bigint('amount', { mode: 'number' }).notNull(),
		currencyCode: currencyCode(),
		paymentDate: date('payment_date', { mode: 'string' }).notNull(),
		/** NTPN or bank reference. */
		reference: varchar('reference', { length: 100 }).notNull(),
		/** Logical reference to finance.cash_bank_transactions.id — cross-module FK omitted. */
		cashBankTransactionId: uuid('cash_bank_transaction_id'),
		status: text('status').notNull().default('posted'),
		reversalReason: text('reversal_reason'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		reversedBy: text('reversed_by'),
		reversedAt: unixTimestampNullable('reversed_at'),
		/** Logical reference to auth.users.id — cross-module FK omitted. */
		createdBy: text('created_by'),
		...timestamps,
	},
	(table) => [
		index('tax_payments_tax_record_id_idx').on(table.taxRecordId),
		index('tax_payments_cash_bank_transaction_id_idx').on(table.cashBankTransactionId),
		index('tax_payments_org_status_idx').on(table.organizationId, table.status),
		check('tax_payments_amount_check', sql`amount > 0`),
		check('tax_payments_status_check', sql`status IN ('posted', 'reversed')`),
		check(
			'tax_payments_reversal_reason_check',
			sql`status = 'posted' OR char_length(trim(reversal_reason)) > 0`,
		),
	],
);

/* ------------------------------------------------------------------------ *
 * PPh 21 statutory tables (ERP-0138): global reference data, no tenant column
 * ------------------------------------------------------------------------ */

export const PTKP_STATUSES = ['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'] as const;
export type TPtkpStatus = (typeof PTKP_STATUSES)[number];
export const TER_CATEGORIES = ['A', 'B', 'C'] as const;
export type TTerCategory = (typeof TER_CATEGORIES)[number];

/** PTKP per status and its TER category; the set in force has the latest effective_from. */
export const pph21Ptkp = taxSchema.table(
	'pph21_ptkp',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		statusCode: varchar('status_code', { length: 5 }).$type<TPtkpStatus>().notNull(),
		annualAmount: bigint('annual_amount', { mode: 'number' }).notNull(),
		terCategory: varchar('ter_category', { length: 1 }).$type<TTerCategory>().notNull(),
		effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
		...timestamps,
	},
	(table) => [
		uniqueIndex('pph21_ptkp_status_effective_uq')
			.on(table.statusCode, table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		check(
			'pph21_ptkp_status_code_check',
			sql`status_code IN ('TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3')`,
		),
		check('pph21_ptkp_ter_category_check', sql`ter_category IN ('A', 'B', 'C')`),
		check('pph21_ptkp_annual_amount_check', sql`annual_amount >= 0`),
	],
);

/** Monthly TER rates (PP 58/2023). Imported by finance, never seeded. */
export const pph21TerRates = taxSchema.table(
	'pph21_ter_rates',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		category: varchar('category', { length: 1 }).$type<TTerCategory>().notNull(),
		/** Monthly gross (minor units) from which the rate applies, up to the next row. */
		lowerBound: bigint('lower_bound', { mode: 'number' }).notNull(),
		rate: numeric('rate', { precision: 7, scale: 4 }).notNull(),
		effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
		...timestamps,
	},
	(table) => [
		uniqueIndex('pph21_ter_rates_category_bound_uq')
			.on(table.category, table.lowerBound, table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		check('pph21_ter_rates_category_check', sql`category IN ('A', 'B', 'C')`),
		check('pph21_ter_rates_lower_bound_check', sql`lower_bound >= 0`),
		check('pph21_ter_rates_rate_check', sql`rate >= 0 AND rate <= 100`),
	],
);

/** Pasal 17 progressive rates for the annual reconciliation (UU HPP). */
export const pph21Brackets = taxSchema.table(
	'pph21_brackets',
	{
		id: uuid('id').primaryKey().default(sql`uuidv7()`),
		/** Annual PKP (minor units) from which the rate applies, up to the next row. */
		lowerBound: bigint('lower_bound', { mode: 'number' }).notNull(),
		rate: numeric('rate', { precision: 7, scale: 4 }).notNull(),
		effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
		...timestamps,
	},
	(table) => [
		uniqueIndex('pph21_brackets_bound_effective_uq')
			.on(table.lowerBound, table.effectiveFrom)
			.where(sql`deleted_at IS NULL`),
		check('pph21_brackets_lower_bound_check', sql`lower_bound >= 0`),
		check('pph21_brackets_rate_check', sql`rate >= 0 AND rate <= 100`),
	],
);

export const taxCodeNumberings = createCodeNumberingTable(taxSchema);

export type TTaxSelect = typeof taxes.$inferSelect;
export type TTaxInsert = typeof taxes.$inferInsert;
export type TTaxRecordSelect = typeof taxRecords.$inferSelect;
export type TTaxRecordInsert = typeof taxRecords.$inferInsert;
export type TTaxCorrectionSelect = typeof taxCorrections.$inferSelect;
export type TTaxCorrectionInsert = typeof taxCorrections.$inferInsert;
export type TWithholdingTaxRecordSelect =
	typeof withholdingTaxRecords.$inferSelect;
export type TWithholdingTaxRecordInsert =
	typeof withholdingTaxRecords.$inferInsert;
export type TTaxPaymentSelect = typeof taxPayments.$inferSelect;
export type TTaxPaymentInsert = typeof taxPayments.$inferInsert;
export type TPph21PtkpSelect = typeof pph21Ptkp.$inferSelect;
export type TPph21PtkpInsert = typeof pph21Ptkp.$inferInsert;
export type TPph21TerRateSelect = typeof pph21TerRates.$inferSelect;
export type TPph21TerRateInsert = typeof pph21TerRates.$inferInsert;
export type TPph21BracketSelect = typeof pph21Brackets.$inferSelect;
export type TPph21BracketInsert = typeof pph21Brackets.$inferInsert;
export type TTaxCodeNumberingSelect = typeof taxCodeNumberings.$inferSelect;
export type TTaxCodeNumberingInsert = typeof taxCodeNumberings.$inferInsert;
