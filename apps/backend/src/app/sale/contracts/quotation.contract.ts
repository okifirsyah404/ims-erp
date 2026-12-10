import { z } from 'zod';
import { quantityToMilli } from '@utils/money.util';
import { catalogItemTypeSchema } from '@shared/catalog/catalog-item';
import { ITEM_UNITS } from '@drizzle/schemas/product.schema';
import { QUOTATION_LOST_REASONS, QUOTATION_STATUSES, SALE_PROJECT_KINDS } from '@drizzle/schemas/sale.schema';

/**
 * Request schemas for the quotation (SPH) endpoints (`/sales/quotations`,
 * ADR-0011 step 3c).
 *
 * @remarks
 * Money is integer IDR minor units (ADR-0002); quantities carry at most three
 * decimals; business dates are Jakarta `YYYY-MM-DD` strings.
 */

const optionalText = (max: number) =>
	z
		.string()
		.trim()
		.max(max)
		.nullish()
		.transform((value) => (value ? value : null));

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const businessDate = z.iso.date();

/** Quantity as number or decimal string; normalised to a string. */
const quantity = z
	.union([z.number(), z.string().trim()])
	.transform(String)
	.refine((value) => {
		try {
			const milli = quantityToMilli(value);
			return milli > 0n && milli <= 1_000_000_000n;
		} catch {
			return false;
		}
	}, 'Quantity must be above 0 with at most three decimals');

/**
 * One line: a catalog item (`itemType` + `itemId`; name, unit and price default to the
 * item's) or a custom line (name, unit and unitPrice required).
 */
export const quotationLineSchema = z
	.object({
		itemType: catalogItemTypeSchema.nullish(),
		itemId: z.uuid().nullish().describe('Catalog item of `itemType`; name, unit and price default to the item’s. Omit both for a custom line'),
		name: optionalText(300).describe('Line name; required for a custom line'),
		specification: optionalText(4000).describe('Free-text specification printed under the name'),
		/** DB-11-1: the DETAIL column of the SPH, e.g. "optional", "Civil material". */
		note: optionalText(200).describe('Detail/note printed in the DETAIL column (up to 200 characters), e.g. "optional"'),
		unit: z.enum(ITEM_UNITS).nullish().describe('Unit of measure; required for a custom line'),
		quantity: quantity.describe('Above 0, at most three decimals (number or decimal string)'),
		unitPrice: money.nullish().describe('Price per unit in IDR minor units; required for a custom line, defaults to the item’s selling price'),
		discountAmount: money.default(0).describe('Discount on the whole line, in IDR minor units; cannot exceed the line amount'),
	})
	.refine((line) => !line.itemType === !line.itemId, { message: 'itemType and itemId go together', path: ['itemId'] })
	.refine((line) => !!line.itemId || (!!line.name && !!line.unit && line.unitPrice != null), {
		message: 'A custom line needs a name, a unit and a unit price',
	});

/** Most lines of one quotation, over all its sections. */
export const QUOTATION_MAX_LINES = 200;
/** Most sections of one quotation. */
export const QUOTATION_MAX_SECTIONS = 50;

/**
 * DB-11-1 (ERP-0329): a titled group of lines ("SOFTWARE PARKING SYSTEM").
 * A quotation without titles sends one section with an empty title.
 */
export const quotationSectionSchema = z.object({
	id: z
		.uuid()
		.nullish()
		.describe('Id of an existing section of this quotation, to keep it on update; omit for a new section'),
	title: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((value) => value ?? '')
		.describe('Section title printed as a bar above its lines; empty for an untitled section'),
	sortOrder: z
		.number()
		.int()
		.min(0)
		.nullish()
		.describe('Position of the section (ascending); defaults to its position in the array'),
	items: z.array(quotationLineSchema).min(1).max(QUOTATION_MAX_LINES).describe('Lines of the section, in print order'),
});

/**
 * Planned billing schedule: 1–6 terms whose shares (basis points) add up to
 * exactly 10000, e.g. DP 30% / Siap Kirim 40% / Terpasang 30%.
 */
export const paymentScheduleSchema = z
	.array(
		z.object({
			label: z.string().trim().min(1).max(60).describe('Term name, e.g. "DP"'),
			percentBps: z.number().int().min(1).max(10_000).describe('Share in basis points (3000 = 30%)'),
		}),
	)
	.min(1)
	.max(6)
	.refine((items) => items.reduce((sum, item) => sum + item.percentBps, 0) === 10_000, {
		message: 'Payment schedule shares must add up to 100%',
	});

export const quotationBodySchema = z
	.object({
		customerId: z.uuid().describe('Active customer (person) the SPH is for'),
		companyId: z.uuid().nullish().describe('Active company billed, when the customer acts for one'),
		leadId: z.uuid().nullish().describe('Lead the SPH comes from'),
		/** DB-3-6: the kind of the project the order creates (or joins). */
		projectKind: z
			.enum(SALE_PROJECT_KINDS)
			.default('with_installation')
			.describe('Project kind: `with_installation` (installation, function test and training stages) or `without_installation` (preparation, delivery, handover); both carry goods and service lines. Default `with_installation`'),
		/** DB-3-6: a renewal or add-on joins this existing project of the customer. */
		projectId: z
			.uuid()
			.nullish()
			.describe('Existing live project of the same customer that the order of this SPH joins (a renewal or an add-on); empty = the order creates a new project'),
		title: z.string().trim().min(1).max(200).describe('SPH title'),
		/** Title in the coloured bar of the print; null prints "QUOTATION". */
		heading: optionalText(120).describe('Title in the coloured bar of the print; empty prints "QUOTATION"'),
		/** Attention person ("Up"); defaults to the chosen contact's name. */
		attention: optionalText(200).describe('Attention person ("Up"); defaults to the customer’s name'),
		/** e.g. "DP 50% - 50% BAST"; defaults to the schedule's description. */
		paymentTerms: optionalText(300).describe('Printed payment line, e.g. "DP 50% - 50% BAST"; defaults to the schedule’s description'),
		paymentSchedule: paymentScheduleSchema.nullish().describe('Planned billing terms (1–6) whose shares add up to exactly 10000 basis points'),
		guarantee: optionalText(300).describe('Guarantee text printed on the SPH'),
		/** Defaults to today (Jakarta). */
		quotationDate: businessDate.nullish().describe('Date printed on the SPH (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
		/** FU3: required; the form fills the quotation date + 14 days. */
		validUntil: businessDate.describe('Last day the offer is valid (`YYYY-MM-DD`); not before the quotation date'),
		vatEnabled: z.boolean().default(true).describe('Whether VAT is added'),
		/**
		 * Basis points (1100 = 11%). Empty = the tax master's dated PPN rate on the
		 * quotation date (OC4); a different rate needs `vatRateReason`.
		 */
		vatRateBps: z.number().int().min(0).max(10_000).nullish().describe('VAT rate in basis points (1100 = 11%). Empty = the tax master’s PPN rate on the quotation date; a different rate needs `vatRateReason`'),
		/** OC4: why this document uses a VAT rate other than the master's. */
		vatRateReason: optionalText(500).describe('Why the VAT rate differs from the tax master’s'),
		notes: optionalText(4000).describe('Internal notes'),
		terms: optionalText(8000).describe('Terms and conditions printed on the SPH'),
		/** B-31: the paid service ticket this SPH bills (set on create only). */
		ticketId: z.uuid().nullish().describe('Paid service ticket this SPH bills; used on create only'),
		/** DB-11-1: one percentage on the sub total, in basis points (500 = 5%). */
		netDiscountRateBps: z
			.number()
			.int()
			.min(0)
			.max(10_000)
			.default(0)
			.describe('Net discount on the sub total in basis points (500 = 5%), 0–10000; one amount, never spread over the lines. Default 0'),
		sections: z
			.array(quotationSectionSchema)
			.min(1)
			.max(QUOTATION_MAX_SECTIONS)
			.describe(`1–${QUOTATION_MAX_SECTIONS} sections holding 1–${QUOTATION_MAX_LINES} lines in total; a quotation without titles sends one section with an empty title`),
	})
	.superRefine((body, ctx) => {
		const lineCount = body.sections.reduce((sum, section) => sum + section.items.length, 0);
		if (lineCount > QUOTATION_MAX_LINES) {
			ctx.addIssue({
				code: 'custom',
				path: ['sections'],
				message: `At most ${QUOTATION_MAX_LINES} lines in total`,
			});
		}
		// TF-1: the shared `dateOrder` key, so the message names the quotation date.
		if (body.quotationDate && body.validUntil < body.quotationDate) {
			ctx.addIssue({
				code: 'custom',
				path: ['validUntil'],
				message: 'Valid until cannot be before the quotation date',
				params: { key: 'dateOrder', other: body.quotationDate },
			});
		}
	});

export const quotationDecisionSchema = z
	.object({
		decision: z.enum(['approve', 'reject']).describe('`approve` or `reject`'),
		reason: z.string().trim().max(1000).optional().describe('Required when rejecting'),
	})
	.refine((value) => value.decision === 'approve' || (value.reason?.length ?? 0) > 0, {
		message: 'A reason is required when rejecting',
		path: ['reason'],
	});

/** "Batal": the customer did not proceed; `other` needs a note. */
export const quotationLostSchema = z
	.object({
		reason: z.enum(QUOTATION_LOST_REASONS).describe('Why the customer did not proceed'),
		note: z.string().trim().max(1000).optional().describe('Required when `reason` is `other`'),
	})
	.refine((value) => value.reason !== 'other' || (value.note?.length ?? 0) > 0, {
		message: 'A note is required for reason "other"',
		path: ['note'],
	});

/** Server-side sort of the list endpoint (whitelisted columns, id tie-breaker). */
const quotationSortSchema = z
	.enum(['code', 'status', 'quotationDate', 'validUntil', 'createdAt'])
	.default('createdAt');
const quotationOrderSchema = z.enum(['asc', 'desc']).default('desc');

export const quotationListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1–100'),
	search: z.string().trim().max(100).optional().describe('Matches code, title or customer name'),
	status: z.enum(QUOTATION_STATUSES).optional().describe('Only quotations in this status'),
	customerId: z.uuid().optional().describe('Only quotations of this customer'),
	sort: quotationSortSchema.describe('Sort column'),
	order: quotationOrderSchema.describe('Sort direction'),
	/** FU3: only quotations past their valid-until date that are still open. */
	expired: z
		.enum(['true', 'false'])
		.transform((value) => value === 'true')
		.optional()
		.describe('`true` = only quotations past their valid-until date that are still open'),
});

/** The master VAT rate on a date (OC4), for the quotation form. */
export const quotationVatRateQuerySchema = z.object({
	date: businessDate.optional().describe('Business date to look the rate up for (`YYYY-MM-DD`); defaults to today (Asia/Jakarta)'),
});

export const quotationIdParamSchema = z.object({ id: z.uuid().describe('Quotation id') });

export type TQuotationLineRequest = z.output<typeof quotationLineSchema>;
export type TQuotationSectionRequest = z.output<typeof quotationSectionSchema>;
export type TQuotationBodyRequest = z.output<typeof quotationBodySchema>;
export type TQuotationDecisionRequest = z.output<typeof quotationDecisionSchema>;
export type TQuotationListQuery = z.output<typeof quotationListQuerySchema>;
export type TQuotationLostRequest = z.output<typeof quotationLostSchema>;

/** Statuses of a quotation that is still being worked (not won, lost or expired). */
export const QUOTATION_OPEN_STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'sent'] as const;
