import { z } from 'zod';
import {
	TAX_BASE_TYPES,
	TAX_PAYMENT_STATUSES,
	TAX_RECORD_STATUSES,
	TAX_TYPE_KINDS,
	WITHHOLDING_DIRECTIONS,
	WITHHOLDING_STATUSES,
} from '@drizzle/schemas/tax.schema';
import { WITHHOLDING_REFERENCE_DOCUMENT_TYPES } from './tax.contract';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';

/**
 * Response bodies of the tax module as `/docs` publishes them.
 *
 * @remarks
 * They describe what the services return (a drizzle row, JSON-encoded: dates
 * as ISO strings). The controller checks each against the service's return
 * type with `AssertDoc<DocFits<…>>`, so a column added to a table fails the
 * type check until it is documented here. Nothing here validates a response.
 */

/** A rate row of `tax.taxes` (one effective-dated rate of a tax code). */
export const taxTypeRowSchema = z.object({
	id: docId('Tax rate row id'),
	organizationId: z.string().nullable().describe('Owning organization'),
	code: z.string().describe('Tax code shared by every rate row of the same tax, e.g. `PPN`'),
	name: z.string().describe('Display name'),
	taxType: docEnum(TAX_TYPE_KINDS, 'Kind of tax'),
	rate: z.string().describe('Percentage with up to 4 decimals as a string, e.g. `11.0000`'),
	baseType: docEnum(TAX_BASE_TYPES, 'What the rate applies to'),
	isInclusive: z.boolean().describe('True when prices already include this tax'),
	effectiveFrom: docDate('First day this rate is in force'),
	effectiveTo: docDate('Last day this rate is in force; null while open-ended').nullable(),
	isActive: z.boolean().describe('Inactive rows are never picked when resolving a rate'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the row is soft-deleted').nullable(),
}).meta({ id: 'TaxRate' });

/** A rate row as the list returns it: the row plus its lock flag. */
export const taxTypeViewSchema = taxTypeRowSchema.extend({
	inUse: z
		.boolean()
		.describe('True when the rate is locked: already in force (start date reached) or referenced by a record, withholding, receipt or payment'),
}).meta({ id: 'TaxRateView' });

/** A period working paper (`tax.records`). */
export const taxRecordSchema = z.object({
	id: docId('Working paper id'),
	organizationId: z.string().nullable().describe('Owning organization'),
	code: z.string().describe('Generated code, `TR-<YYYYMM>-<8 hex>`'),
	taxTypeId: docId('Tax rate row the paper is for'),
	periodYear: z.number().int().describe('Tax period year'),
	periodMonth: z.number().int().describe('Tax period month, 1-12'),
	taxableBase: docMoney('Taxable base in minor units'),
	taxAmount: docMoney('Tax amount in minor units; never rewritten by a correction'),
	currencyCode: z.string().describe('Always `IDR`'),
	filingStatus: docEnum(TAX_RECORD_STATUSES, 'Working-paper lifecycle: draft → verified → filed; `corrected` once a correction was added'),
	filedOn: docDate('Date the return was filed (set on `filed`)').nullable(),
	verifiedBy: docUserId('User who verified the paper').nullable(),
	notes: z.string().nullable().describe('Free-text notes'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the paper is soft-deleted').nullable(),
}).meta({ id: 'TaxRecord' });

/** A signed correction against a working paper (`tax.corrections`). */
export const taxCorrectionSchema = z.object({
	id: docId('Correction id'),
	organizationId: z.string().nullable().describe('Owning organization'),
	taxRecordId: docId('Working paper the correction belongs to'),
	amount: docMoney('Signed correction in minor units; never zero'),
	currencyCode: z.string().describe('Always `IDR`'),
	reason: z.string().describe('Why the correction was made'),
	evidenceDocumentId: docId('Supporting document (document module)').nullable(),
	createdBy: docUserId('User who added the correction').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the correction is soft-deleted').nullable(),
}).meta({ id: 'TaxCorrection' });

/** A withholding (PPh) row (`tax.withholding_tax_records`). */
export const withholdingSchema = z.object({
	id: docId('Withholding id'),
	organizationId: z.string().nullable().describe('Owning organization'),
	code: z.string().describe('Document code, unique per organization'),
	taxTypeId: docId('Tax rate row withheld at'),
	counterpartyType: z.string().nullable().describe('Kind of counterparty (free text, not validated)'),
	counterpartyId: z.string().nullable().describe('Counterparty reference (free text, not validated)'),
	baseAmount: docMoney('Base the tax was withheld on, in minor units'),
	taxAmount: docMoney('Tax withheld in minor units'),
	currencyCode: z.string().describe('Always `IDR`'),
	transactionDate: docDate('Date of the underlying transaction').nullable(),
	periodYear: z.number().int().nullable().describe('Bupot period year (a Coretax export filters on it)'),
	periodMonth: z.number().int().nullable().describe('Bupot period month, 1-12'),
	status: docEnum(WITHHOLDING_STATUSES, 'Lifecycle: recorded → verified → paid; verified/paid → reversed'),
	taxObjectCode: z.string().nullable().describe('Coretax tax object code of the bukti potong'),
	withholdingSlipNumber: z.string().nullable().describe('Bukti-potong number'),
	counterpartyTaxId: z.string().nullable().describe('Counterparty NPWP / TIN'),
	sourceModule: z.string().nullable().describe('Module that produced the row, when it was not typed by hand'),
	sourceId: z.string().nullable().describe('Id of the source document in that module'),
	coretaxStatus: docEnum(['not_exported', 'exported', 'uploaded'], 'Progress of the manual Coretax upload'),
	referenceDocumentType: docEnum(WITHHOLDING_REFERENCE_DOCUMENT_TYPES, 'Kind of the document the bukti potong refers to in the Coretax export').nullable(),
	referenceDocumentNumber: z.string().nullable().describe('Number of that reference document'),
	referenceDocumentDate: docDate('Date of that reference document').nullable(),
	direction: docEnum(WITHHOLDING_DIRECTIONS, '`withheld_by_us`: our bukti potong to a supplier (exported to Coretax); `withheld_from_us`: a customer\u2019s bukti potong on a receipt, our PPh 23 credit (never paid by us, never exported)'),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp('Set when the row is soft-deleted').nullable(),
}).meta({ id: 'TaxWithholding' });

/** `data` of the rate preview. */
export const taxPreviewResultSchema = z.object({
	taxAmount: docMoney('Tax on the base, in minor units'),
	rate: z.string().describe('Percentage of the rate that applied'),
	effectiveFrom: docDate('Start date of the rate row that applied'),
});

/** One deposit shown under a recap line. */
export const taxRecapPaymentSchema = z.object({
	id: docId('Deposit id'),
	amount: docMoney('Amount paid to the state, in minor units'),
	paymentDate: docDate('Date of the deposit'),
	reference: z.string().describe('NTPN or bank reference'),
	status: docEnum(TAX_PAYMENT_STATUSES, '`posted` counts toward `paid`; `reversed` was cancelled'),
	reversalReason: z.string().nullable().describe('Why the deposit was cancelled'),
	cashBankTransactionId: z.string().nullable().describe('The cash/bank movement posted for the deposit'),
});

/** One line of the period recap. */
export const taxRecapLineSchema = z.object({
	taxRecordId: docId('Working paper'),
	taxTypeId: docId('Tax rate row'),
	code: z.string().describe('Tax code'),
	taxableBase: docMoney(),
	taxAmount: docMoney(),
	correctionTotal: docMoney('Sum of the corrections of the paper'),
	netPayable: docMoney('`taxAmount` + `correctionTotal`'),
	filingStatus: docEnum(TAX_RECORD_STATUSES, 'Status of the working paper'),
	taxCode: z.string().nullable().describe('Code of the tax type of the paper, e.g. `PPN`, `PPH23`'),
	taxKind: z.string().nullable().describe('Kind of the tax type: `ppn`, `ppn_output`, `pph`, ...'),
	paid: docMoney('Sum of the posted deposits (`POST /finance/tax/payments`) for this paper'),
	remaining: docMoney('`netPayable` minus `paid`; 0 for kinds that are never deposited'),
	paymentStatus: z.enum(['unpaid', 'partial', 'paid', 'not_payable']).describe('`paid` when nothing remains of a positive amount, `partial` when part is paid, `unpaid` otherwise, `not_payable` for kinds never deposited (PPN input, other)'),
	payments: z.array(taxRecapPaymentSchema).describe('The deposits behind `paid`, including cancelled ones'),
}).meta({ id: 'TaxRecapLine' });

/** `data` of the period recap. */
export const taxRecapSchema = z.object({
	lines: z.array(taxRecapLineSchema).describe('One line per working paper of the period'),
	totalNetPayable: docMoney('Sum of `netPayable` over all lines'),
	totalPaid: docMoney('Sum of `paid` over all lines'),
	totalRemaining: docMoney('Sum of `remaining` over all lines'),
});

/** `data` of the PPh 21 tables. */
export const pph21TablesSchema = z.object({
	ptkp: z
		.array(
			z.object({
				statusCode: z.string().describe('PTKP status, e.g. `TK/0`, `K/2`'),
				annualAmount: docMoney('Annual non-taxable income in minor units'),
				terCategory: z.string().describe('TER category (A, B or C) of the status'),
			}),
		)
		.describe('PTKP rows in force'),
	ptkpEffectiveFrom: docDate('Effective date of the PTKP set; null when none is in force').nullable(),
	ter: z
		.array(
			z.object({
				category: z.string().describe('TER category: A, B or C'),
				lowerBound: docMoney('Monthly gross from which the rate applies, in minor units'),
				rate: z.string().describe('Percentage as a string, e.g. `0.2500`'),
			}),
		)
		.describe('TER bands in force'),
	terEffectiveFrom: docDate('Effective date of the TER set; null when none is in force').nullable(),
	brackets: z
		.array(
			z.object({
				lowerBound: docMoney('Annual taxable income from which the rate applies, in minor units'),
				rate: z.string().describe('Percentage as a string'),
			}),
		)
		.describe('Pasal 17 brackets in force'),
	bracketsEffectiveFrom: docDate('Effective date of the bracket set; null when none is in force').nullable(),
	terVersions: z
		.array(
			z.object({
				effectiveFrom: docDate('Effective date of the stored TER table'),
				rows: z.number().int().describe('Number of rows in that version'),
			}),
		)
		.describe('Every stored TER version'),
});

/** `data` of the TER import. */
export const terImportResultSchema = z.object({
	imported: z.number().int().describe('Rows stored; 0 when the file had errors'),
	effectiveFrom: z.array(docDate()).describe('Effective dates carried by the file'),
	errors: z
		.array(
			z.object({
				row: z.number().int().describe('Line number in the file; 0 for a whole-group problem'),
				code: z.string().describe('`terCategoryInvalid`, `amountInvalid`, `rateInvalid`, `dateInvalid`, `duplicate` or `terStartMissing`'),
				value: z.string().describe('The offending value'),
			}),
		)
		.describe('Problems found; when not empty nothing was imported'),
});

/** `data` of the soft delete of a rate row. */
export const taxRemovedSchema = z.object({ removed: z.boolean().describe('Always true') });
