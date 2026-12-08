/**
 * Pure quotation money rules. Amounts are integer IDR minor units
 * (ADR-0002); line products and VAT use BigInt and round half-up (the rule
 * orders and invoices share), the net discount rounds half-even to the sen
 * through `@ims-erp/common/money` (ADR-0032).
 */
import { percentOf } from '@ims-erp/common/money';
import { bpsShare, quantityTimesPrice } from '@utils/money.util';

/** Default VAT rate: 11% effective (12% × DPP 11/12), owner decision 2026-10-31. */
export const DEFAULT_VAT_RATE_BPS = 1100;

export type TLineAmounts = {
	/** Up to three decimals, e.g. `"12.5"`. */
	quantity: string;
	unitPrice: number;
	discountAmount: number;
};

export type TQuotationTotals = {
	/** Stored `subtotal`: sum of round(quantity × unit price), before any discount. */
	subtotal: number;
	/** DB-11-1: sum of the line totals (= sum of the section totals), the printed "Sub total". */
	sectionsSubtotal: number;
	/** DB-11-1: sectionsSubtotal × net discount rate, half-even to the sen. */
	netDiscountAmount: number;
	/** Line discounts plus the net discount. */
	discountTotal: number;
	/** Tax base (DPP) = sectionsSubtotal − netDiscountAmount = subtotal − discountTotal. */
	taxBase: number;
	taxTotal: number;
	grandTotal: number;
};

/** round(quantity × unitPrice): the line before its discount. */
export function lineGross(line: Pick<TLineAmounts, 'quantity' | 'unitPrice'>): number {
	return quantityTimesPrice(line.quantity, line.unitPrice);
}

/** lineGross − discountAmount. */
export function lineTotal(line: TLineAmounts): number {
	return lineGross(line) - line.discountAmount;
}

/**
 * BE-12-1 (ERP-0329): line total = quantity × unit price − line discount;
 * sub total = sum of the lines (of every section); net discount = sub total ×
 * rate (one amount, never spread over the lines); total after discount = sub
 * total − net discount; VAT on the total after discount (when on); grand total
 * = total after discount + VAT.
 */
export function computeTotals(
	lines: TLineAmounts[],
	vat: { enabled: boolean; rateBps: number },
	netDiscountRateBps = 0,
): TQuotationTotals {
	const subtotal = lines.reduce((sum, line) => sum + lineGross(line), 0);
	const lineDiscounts = lines.reduce((sum, line) => sum + line.discountAmount, 0);
	const sectionsSubtotal = subtotal - lineDiscounts;
	const netDiscountAmount = netDiscountRateBps > 0 ? percentOf(sectionsSubtotal, netDiscountRateBps) : 0;
	const taxBase = sectionsSubtotal - netDiscountAmount;
	const taxTotal = vat.enabled ? bpsShare(taxBase, vat.rateBps) : 0;
	return {
		subtotal,
		sectionsSubtotal,
		netDiscountAmount,
		discountTotal: lineDiscounts + netDiscountAmount,
		taxBase,
		taxTotal,
		grandTotal: taxBase + taxTotal,
	};
}

/** The printed summary of a stored quotation (DB-11-1), derived from its cached totals. */
export function quotationSummary(quotation: {
	subtotal: number;
	discountTotal: number;
	netDiscountAmount: number;
}): { sectionsSubtotal: number; totalAfterDiscount: number } {
	const lineDiscounts = quotation.discountTotal - quotation.netDiscountAmount;
	const sectionsSubtotal = quotation.subtotal - lineDiscounts;
	return { sectionsSubtotal, totalAfterDiscount: sectionsSubtotal - quotation.netDiscountAmount };
}

/** Sum of the line totals of one section. */
export function sectionTotal(items: readonly { lineTotal: number }[]): number {
	return items.reduce((sum, item) => sum + item.lineTotal, 0);
}
