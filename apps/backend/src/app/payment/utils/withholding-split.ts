/**
 * Splits the PPh withheld on one supplier payment into one bukti potong per
 * allocated bill (ERP-0257, M10-9; grill 2026-12-02).
 *
 * @remarks
 * - The DPP of an allocation is its share without VAT:
 *   `allocation × subtotal / grand_total`, split exactly in sen (a bill whose
 *   grand total is not above its subtotal carries no VAT, so the whole
 *   allocation is DPP).
 * - The PPh is split over those DPPs, each share rounded half up to whole
 *   rupiah (finance gate D14); the last bill takes the rounding difference,
 *   so the shares always add up to the PPh posted in the single journal of
 *   the payment.
 * - The reference document is the supplier's own invoice number, or the bill
 *   code when the supplier gave none, dated on the bill date.
 */
import { allocate, rupiah, toWholeRupiah } from '@ims-erp/common/money';

export type TWithholdingSplitBill = {
	/** Amount of the payment allocated to this bill, IDR minor units. */
	allocated: number;
	code: string;
	supplierInvoiceNumber: string | null;
	billDate: string | null;
	subtotal: number;
	grandTotal: number;
};

export type TWithholdingSplitRow = {
	baseAmount: number;
	taxAmount: number;
	referenceDocumentType: 'CommercialInvoice';
	referenceDocumentNumber: string;
	referenceDocumentDate: string;
};

/** DPP (without VAT) of the amount allocated to one bill, in sen. */
export function allocatedTaxBase(bill: Pick<TWithholdingSplitBill, 'allocated' | 'subtotal' | 'grandTotal'>): number {
	const vat = bill.grandTotal - bill.subtotal;
	if (bill.subtotal <= 0 || vat <= 0) return bill.allocated;
	return allocate(bill.allocated, [bill.subtotal, vat])[0]!;
}

/**
 * One withholding row per bill; `fallbackDate` dates a bill without a bill
 * date (the payment's business date).
 */
export function splitWithholdingByBill(
	withheld: number,
	bills: readonly TWithholdingSplitBill[],
	fallbackDate: string,
): TWithholdingSplitRow[] {
	if (bills.length === 0) return [];
	const bases = bills.map(allocatedTaxBase);
	const weights = bases.some((base) => base > 0) ? bases : bills.map((bill) => bill.allocated);
	const exact = allocate(withheld, weights);
	const rounded = exact.map((share) => rupiah(toWholeRupiah(share)));
	const head = rounded.slice(0, -1).reduce((sum, share) => sum + share, 0);
	const last = withheld - head;
	// Rounding can only push the last share below zero on amounts of a few
	// sen; then the exact split is kept so the total still matches.
	const shares = last >= 0 ? [...rounded.slice(0, -1), last] : exact;
	return bills.map((bill, index) => ({
		baseAmount: bases[index]!,
		taxAmount: shares[index]!,
		referenceDocumentType: 'CommercialInvoice',
		referenceDocumentNumber: bill.supplierInvoiceNumber?.trim() || bill.code,
		referenceDocumentDate: bill.billDate ?? fallbackDate,
	}));
}
