import { z } from 'zod';
import {
	TAX_BASE_TYPES,
	TAX_TYPE_KINDS,
	WITHHOLDING_DIRECTIONS,
} from '@drizzle/schemas/tax.schema';

/** Shared `:id` param. */
export const taxIdParamSchema = z.object({ id: z.string().uuid().describe('Record id (uuid)') });

/** `numeric(9,4)` percentage, e.g. `11` or `2.5`. */
const rateSchema = z
	.string()
	.regex(/^\d{1,5}(\.\d{1,4})?$/, 'Rate must be a percentage with up to 4 decimals');

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

const minorAmount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const taxTypeCreateSchema = z
	.object({
		code: z.string().min(1).max(32).describe('Tax code shared by every rate row of the same tax, e.g. `PPN`'),
		name: z.string().min(1).describe('Display name'),
		taxType: z.enum(TAX_TYPE_KINDS).describe('Kind of tax'),
		rate: rateSchema.describe('Percentage with up to 4 decimals, e.g. `11` or `2.5`'),
		baseType: z.enum(TAX_BASE_TYPES).default('gross').describe('What the rate applies to (default `gross`)'),
		isInclusive: z.boolean().default(false).describe('True when prices already include this tax'),
		effectiveFrom: isoDate.describe('First day the rate is in force, `YYYY-MM-DD`'),
		effectiveTo: isoDate
			.nullish()
			.transform((value) => value ?? null)
			.describe('Last day the rate is in force; omit or null for open-ended'),
		isActive: z.boolean().default(true).describe('Inactive rows are never picked when resolving a rate'),
	})
	.refine((data) => !data.effectiveTo || data.effectiveTo >= data.effectiveFrom, {
		message: 'effectiveTo must not be before effectiveFrom',
	});

/**
 * Editable fields of a rate row (M10-1). `code`, `taxType` and
 * `effectiveFrom` are the row's identity and are rejected (strict object);
 * rate, base and inclusive flag are re-checked by the service lock rule.
 */
export const taxTypeUpdateSchema = z
	.strictObject({
		name: z.string().min(1).optional().describe('Display name'),
		isActive: z.boolean().optional().describe('Active flag'),
		effectiveTo: isoDate.nullable().optional().describe('New end date; null reopens the window'),
		rate: rateSchema.optional().describe('New percentage; refused when the row is in force or referenced'),
		baseType: z.enum(TAX_BASE_TYPES).optional().describe('New base; refused when the row is in force or referenced'),
		isInclusive: z.boolean().optional().describe('New inclusive flag; refused when the row is in force or referenced'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const taxTypeListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, at most 100'),
});

export const taxRecordListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, at most 100'),
	year: z.coerce.number().int().min(2000).max(2100).optional().describe('Only papers of this period year'),
	month: z.coerce.number().int().min(1).max(12).optional().describe('Only papers of this period month (1-12)'),
});

export const taxRecordCreateSchema = z.object({
	taxTypeId: z.string().uuid().describe('Tax rate row the paper is for'),
	periodYear: z.coerce.number().int().min(2000).max(2100).describe('Tax period year'),
	periodMonth: z.coerce.number().int().min(1).max(12).describe('Tax period month, 1-12'),
	taxableBase: minorAmount.describe('Taxable base in IDR minor units'),
	taxAmount: minorAmount.optional().describe('Ignored: the tax is always computed from the rate'),
	rateDate: isoDate.optional().describe('Date whose rate applies; defaults to the first day of the period'),
	notes: z.string().nullish().describe('Free-text notes'),
});

export const taxRecordUpdateSchema = z
	.object({
		taxableBase: minorAmount.optional().describe('New base in minor units; the tax is recomputed from it'),
		taxAmount: minorAmount.optional().describe('Ignored: the tax is always computed from the rate'),
		notes: z.string().nullable().optional().describe('Free-text notes'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	});

export const taxRecordTransitionSchema = z.object({
	to: z.enum(['verified', 'filed']).describe('Target status'),
	filedOn: isoDate
		.nullish()
		.transform((value) => value ?? null)
		.describe('Filing date when moving to `filed`; defaults to today'),
});

export const taxCorrectionCreateSchema = z.object({
	/** Signed IDR minor units. Zero is not a correction. */
	amount: z
		.number()
		.int()
		.refine((value) => value !== 0, 'Amount must not be zero')
		.refine((value) => Number.isSafeInteger(value))
		.describe('Signed correction in IDR minor units; never zero'),
	reason: z.string().trim().min(1).describe('Why the correction is made'),
	evidenceDocumentId: z
		.string()
		.uuid()
		.nullish()
		.transform((value) => value ?? null)
		.describe('Supporting document id, if any'),
});

export const recapQuerySchema = z.object({
	year: z.coerce.number().int().min(2000).max(2100).describe('Period year'),
	month: z.coerce.number().int().min(1).max(12).describe('Period month, 1-12'),
});

/** Body of `POST /tax/records/preview`. Nothing is persisted. */
export const taxPreviewSchema = z.object({
	taxTypeId: z.string().uuid().describe('Tax rate row whose code is previewed'),
	taxableBase: minorAmount.describe('Base in IDR minor units'),
	date: isoDate.describe('Date whose effective rate applies'),
});

/** Query of `GET /taxes/pph21/tables`. */
export const pph21TablesQuerySchema = z.object({
	date: z.iso.date().optional().describe('Date the tables must be in force on, `YYYY-MM-DD`; default today'),
});

/** Body of `PATCH /taxes/withholdings/:id/coretax`. */
export const coretaxPatchSchema = z
	.object({
		coretaxStatus: z.enum(['not_exported', 'exported', 'uploaded']).optional().describe('Progress of the manual Coretax upload'),
		withholdingSlipNumber: z.string().trim().max(40).nullable().optional().describe('Bukti-potong number'),
		counterpartyTaxId: z.string().trim().max(32).nullable().optional().describe('Counterparty NPWP / TIN'),
		taxObjectCode: z.string().trim().max(20).nullable().optional().describe('Coretax tax object code'),
	})
	.refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

/**
 * M10-3 (OC3): a bupot period is both parts or neither. Half a period is
 * rejected instead of being completed silently from the date.
 */
const periodPairRefine: [
	(data: { periodYear?: number | null; periodMonth?: number | null }) => boolean,
	{ message: string; path: string[] },
] = [
	(data) => (data.periodYear == null) === (data.periodMonth == null),
	{ message: 'periodYear and periodMonth must be sent together', path: ['periodMonth'] },
];

/**
 * Coretax reference document kinds of a bukti potong (ERP-0257, M10-9), the
 * exact codes of the DJP BPPU template. Mirrors the
 * `withholding_reference_document_type_check` constraint.
 */
export const WITHHOLDING_REFERENCE_DOCUMENT_TYPES = ['CommercialInvoice', 'PaymentProof', 'Contract', 'TaxInvoice', 'Other'] as const;
export type TWithholdingReferenceDocumentType = (typeof WITHHOLDING_REFERENCE_DOCUMENT_TYPES)[number];

const referenceDocumentType = z.enum(WITHHOLDING_REFERENCE_DOCUMENT_TYPES);
const referenceDocumentNumber = z.string().trim().min(1).max(100);

/**
 * Period omitted: the service fills it from `transactionDate`, or from the
 * current Asia/Jakarta month when the date is omitted too (M10-3). The
 * reference document is optional: the Coretax export falls back to
 * PaymentProof, the record code and the transaction date (M10-9).
 */
export const withholdingCreateSchema = z
	.object({
		code: z.string().min(1).max(32).describe('Document code, unique per organization'),
		taxTypeId: z.string().uuid().describe('Tax rate row withheld at'),
		counterpartyType: z
			.string()
			.min(1)
			.nullish()
			.transform((value) => value ?? null)
			.describe('Kind of counterparty (free text)'),
		counterpartyId: z
			.string()
			.min(1)
			.nullish()
			.transform((value) => value ?? null)
			.describe('Counterparty reference (free text)'),
		baseAmount: minorAmount.describe('Base in IDR minor units'),
		taxAmount: minorAmount.describe('Tax withheld in IDR minor units'),
		transactionDate: isoDate
			.nullish()
			.transform((value) => value ?? null)
			.describe('Transaction date; the bupot period defaults to its month'),
		periodYear: z.coerce
			.number()
			.int()
			.min(2000)
			.max(2100)
			.nullish()
			.transform((value) => value ?? null)
			.describe('Bupot period year; send together with `periodMonth`'),
		periodMonth: z.coerce
			.number()
			.int()
			.min(1)
			.max(12)
			.nullish()
			.transform((value) => value ?? null)
			.describe('Bupot period month; send together with `periodYear`'),
		referenceDocumentType: referenceDocumentType
			.nullish()
			.transform((value) => value ?? null)
			.describe('Kind of the document the withholding refers to (Coretax reference document)'),
		referenceDocumentNumber: referenceDocumentNumber
			.nullish()
			.transform((value) => value ?? null)
			.describe('Number of that reference document'),
		referenceDocumentDate: isoDate
			.nullish()
			.transform((value) => value ?? null)
			.describe('Date of that reference document'),
	})
	.refine(...periodPairRefine);

export const withholdingTransitionSchema = z.object({
	to: z.enum(['verified', 'paid', 'reversed']).describe('Target status'),
});

/**
 * Edits are allowed only while the row is `recorded`; checked in the service.
 * A new `transactionDate` without a period re-derives the period (M10-3).
 */
export const withholdingPatchSchema = z
	.object({
		counterpartyType: z.string().min(1).nullable().optional().describe('Kind of counterparty (free text)'),
		counterpartyId: z.string().min(1).nullable().optional().describe('Counterparty reference (free text)'),
		baseAmount: minorAmount.optional().describe('Base in IDR minor units'),
		taxAmount: minorAmount.optional().describe('Tax withheld in IDR minor units'),
		transactionDate: isoDate.nullable().optional().describe('Transaction date; without a period it re-derives the period'),
		periodYear: z.coerce.number().int().min(2000).max(2100).optional().describe('Bupot period year; send together with `periodMonth`'),
		periodMonth: z.coerce.number().int().min(1).max(12).optional().describe('Bupot period month; send together with `periodYear`'),
		referenceDocumentType: referenceDocumentType.nullable().optional().describe('Kind of the reference document; null clears it'),
		referenceDocumentNumber: referenceDocumentNumber.nullable().optional().describe('Number of the reference document; null clears it'),
		referenceDocumentDate: isoDate.nullable().optional().describe('Date of the reference document; null clears it'),
		/** ERP-0258: the customer's bukti potong number, once it arrives. */
		withholdingSlipNumber: z.string().trim().min(1).max(40).nullable().optional().describe('The customer’s bukti potong number, once it arrives; null clears it'),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: 'At least one field is required',
	})
	.refine(...periodPairRefine);

/**
 * ERP-0258: `direction` filters by who withheld; omitted lists both
 * (`withheld_from_us` = the customer's bukti potong, our PPh 23 credit).
 */
export const withholdingListQuerySchema = taxTypeListQuerySchema.extend({
	direction: z.enum(WITHHOLDING_DIRECTIONS).optional().describe('Who withheld: withheld_by_us or withheld_from_us (the customer’s bukti potong, our PPh 23 credit); omitted lists both'),
});
