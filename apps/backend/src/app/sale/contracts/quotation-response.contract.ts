import { z } from 'zod';
import { QUOTATION_LOST_REASONS, QUOTATION_STATUSES } from '@drizzle/schemas/sale.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import {
	customerSnapshotSchema,
	paymentScheduleSchema,
	personSchema,
	projectBadgeSchema,
	projectColumnsShape,
	rowTimestampsShape,
	statusHistoryShape,
} from './sale-response.contract';

/** `data` of the quotation write routes: one quotation (SPH) row of `sale.quotations`. */
export const quotationSchema = z
	.object({
		id: docId('Quotation id'),
		code: z.string().describe('Document number, e.g. `SPH/IMS/2026/0001`; a revision carries `-R<n>`'),
		baseCode: z.string().describe('Number shared by every revision of the same SPH'),
		revision: z.number().int().describe('0 for the original, 1.. for revisions'),
		previousRevisionId: z.string().nullable().describe('The revision this one superseded'),
		title: z.string(),
		heading: z.string().nullable().describe('Title in the coloured bar of the print; null prints "QUOTATION"'),
		customerId: z.string().nullable().describe('Customer (person) the SPH is for'),
		companyId: z.string().nullable().describe('Company billed, when the customer acts for one'),
		customerSnapshot: customerSnapshotSchema,
		leadId: z.string().nullable().describe('Lead (project module) this SPH came from'),
		ticketId: z.string().nullable().describe('Paid service ticket this SPH bills'),
		...projectColumnsShape,
		projectId: z
			.string()
			.nullable()
			.describe('Existing project of the customer a renewal or add-on joins; null = the order creates a new project'),
		attention: z.string().nullable().describe('Attention person ("Up")'),
		status: z.enum(QUOTATION_STATUSES).describe('`draft → submitted → approved → sent`; `rejected`, `lost` ("Batal"), `superseded` by a revision, or `won` ("Deal") once a sales order exists'),
		quotationDate: docDate('Date printed on the SPH'),
		validUntil: docDate('Last day the offer is valid').nullable(),
		paymentTerms: z.string().nullable().describe('Printed payment line, e.g. "DP 50% - 50% BAST"'),
		paymentSchedule: paymentScheduleSchema.nullable(),
		guarantee: z.string().nullable(),
		vatEnabled: z.boolean(),
		vatRateBps: z.number().int().describe('VAT rate in basis points (1100 = 11%)'),
		vatRateReason: z.string().nullable().describe('Why the rate differs from the tax master’s; null when it does not'),
		subtotal: docMoney('Sum of quantity × unit price over every line, before any discount (stored cache)'),
		netDiscountRateBps: z.number().int().describe('Net discount on the sub total in basis points (500 = 5%), 0–10000'),
		netDiscountAmount: docMoney('Net discount: sectionsSubtotal × netDiscountRateBps, half-even to the sen'),
		discountTotal: docMoney('Line discounts plus the net discount'),
		taxTotal: docMoney('VAT on the total after discount'),
		grandTotal: docMoney('Total after discount plus VAT'),
		currencyCode: z.string().describe('Always `IDR`'),
		notes: z.string().nullable(),
		terms: z.string().nullable().describe('Terms and conditions printed on the SPH'),
		createdBy: docUserId('Salesperson who created it').nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		rejectedReason: z.string().nullable(),
		sentBy: docUserId().nullable(),
		sentAt: docTimestamp('When it was marked sent to the customer').nullable(),
		closedBy: docUserId('User who marked it lost').nullable(),
		closedAt: docTimestamp().nullable(),
		lostReason: z.enum(QUOTATION_LOST_REASONS).nullable().describe('Why the customer did not proceed ("Batal")'),
		lostNote: z.string().nullable(),
		...rowTimestampsShape,
	})
	.describe('A quotation (SPH)')
	.meta({ id: 'SalesQuotation' });

/** `data` rows of `GET /sales/quotations`: the quotation with its validity. */
export const quotationViewSchema = quotationSchema
	.extend({
		expiresAt: z.number().nullable().describe('Unix milliseconds of 23:59:59.999 WIB on `validUntil`; null = open-ended'),
		expired: z.boolean().describe('Past `expiresAt` while still open (informational, not a status)'),
		sectionsSubtotal: docMoney('Sum of the section totals (line totals after their discounts): the printed "Sub total"'),
		totalAfterDiscount: docMoney('`sectionsSubtotal − netDiscountAmount`: the VAT base'),
	})
	.describe('A quotation as listed, with its validity')
	.meta({ id: 'SalesQuotationView' });

/** One priced line of a quotation. */
export const quotationItemSchema = z
	.object({
		id: docId('Line id'),
		quotationId: docId(),
		sectionId: docId('Section the line is grouped in'),
		itemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for a line without a catalog item'),
		itemId: z.string().nullable().describe('Catalog item id of `itemType`; null for a line without a catalog item'),
		sku: z.string().nullable(),
		name: z.string(),
		specification: z.string().nullable(),
		note: z.string().nullable().describe('Detail/note printed in the DETAIL column'),
		imageObjectKey: z.string().nullable().describe('Storage key of the snapshotted photo'),
		unit: z.string(),
		quantity: z.string().describe('Decimal string with up to three decimals'),
		unitPrice: docMoney('Price per unit, in minor units'),
		discountAmount: docMoney('Discount on the whole line'),
		lineTotal: docMoney('`quantity × unitPrice − discountAmount`'),
		sortOrder: z.number().int().describe('Print position over the whole quotation'),
		...rowTimestampsShape,
		imageUrl: z.string().nullable().describe('Short-lived URL of the line photo'),
	})
	.describe('A quotation line')
	.meta({ id: 'SalesQuotationLine' });

/** DB-11-1: a titled group of lines with its computed total. */
export const quotationSectionSchema = z
	.object({
		id: docId('Section id'),
		quotationId: docId(),
		title: z.string().describe('Section title; empty for an untitled section'),
		sortOrder: z.number().int().describe('Position of the section'),
		...rowTimestampsShape,
		total: docMoney('Sum of the line totals of the section (computed, never stored)'),
		items: z.array(quotationItemSchema).describe('Lines of the section, in print order'),
	})
	.describe('A quotation section')
	.meta({ id: 'SalesQuotationSection' });

/** `data` of `GET /sales/quotations/:id`. */
export const quotationDetailSchema = quotationViewSchema
	.extend({
		sections: z
			.array(quotationSectionSchema)
			.describe('Sections in print order, each with its lines and total (a quotation without titles has one untitled section)'),
		revisions: z
			.array(
				z.object({
					id: docId(),
					code: z.string(),
					revision: z.number().int(),
					status: z.enum(QUOTATION_STATUSES),
					grandTotal: docMoney(),
					createdAt: docTimestamp(),
				}),
			)
			.describe('Every revision of this SPH, oldest first'),
		history: z.array(z.object({ quotationId: docId(), ...statusHistoryShape })).describe('Status changes, oldest first'),
		creator: personSchema.nullable(),
		approver: personSchema.nullable(),
		salesOrder: z
			.object({ id: docId(), code: z.string(), status: z.string() })
			.nullable()
			.describe('The live sales order of a Deal (`won`) SPH'),
		project: projectBadgeSchema
			.nullable()
			.describe('The project of the live order of a Deal (`won`) SPH; before that, the existing project the SPH names (`projectId`); null otherwise'),
	})
	.describe('A quotation with its sections and lines, revisions and status history')
	.meta({ id: 'SalesQuotationDetail' });

/** `data` of `GET /sales/quotations/vat-rate`. */
export const quotationVatRateSchema = z.object({
	rateBps: z.number().int().describe('PPN rate in basis points (1100 = 11%)'),
	fromMaster: z.boolean().describe('False = the tax master has no rate for the date, so the standard rate is returned'),
});
