import type { TQuotationSelect } from '@drizzle/schemas/sale.schema';

/**
 * Data of the quotation status events (ADR-0034 Q33): `quotation.submitted`,
 * `quotation.approved`, `quotation.won`, `quotation.lost`.
 *
 * @remarks
 * Only what `quotation:read` covers: code, revision, customer and the
 * document totals. Never cost prices or margins. Amounts are integer IDR
 * minor units, as everywhere in the API.
 */
export function quotationStatusEvent(quotation: TQuotationSelect, extra: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		code: quotation.code,
		revision: quotation.revision,
		status: quotation.status,
		title: quotation.title,
		validUntil: quotation.validUntil,
		customer: { id: quotation.customerId, name: quotation.customerSnapshot?.name ?? null },
		totals: {
			subtotal: quotation.subtotal,
			discountTotal: quotation.discountTotal,
			taxTotal: quotation.taxTotal,
			grandTotal: quotation.grandTotal,
			currencyCode: quotation.currencyCode,
		},
		...extra,
	};
}
