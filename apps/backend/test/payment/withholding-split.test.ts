/**
 * One bukti potong per allocated bill (ERP-0257, M10-9): DPP without VAT,
 * PPh split in whole rupiah with the rounding difference on the last bill.
 */
import { describe, expect, test } from 'bun:test';
import { allocatedTaxBase, splitWithholdingByBill } from '../../src/app/payment/utils/withholding-split';

const bill = (overrides: Partial<Parameters<typeof splitWithholdingByBill>[1][number]> = {}) => ({
	allocated: 305_250_000,
	code: 'BILL/0001',
	supplierInvoiceNumber: 'INV/HIT/0042',
	billDate: '2026-11-05',
	subtotal: 275_000_000,
	grandTotal: 305_250_000,
	...overrides,
});

describe('allocatedTaxBase', () => {
	test('the M09-3 case: Rp 3.052.500 incl. PPN has DPP Rp 2.750.000', () => {
		expect(allocatedTaxBase(bill())).toBe(275_000_000);
	});

	test('a partial payment takes the same DPP share', () => {
		expect(allocatedTaxBase(bill({ allocated: 152_625_000 }))).toBe(137_500_000);
	});

	test('a bill without VAT is all DPP', () => {
		expect(allocatedTaxBase(bill({ allocated: 1_000, subtotal: 5_000, grandTotal: 5_000 }))).toBe(1_000);
		expect(allocatedTaxBase(bill({ allocated: 1_000, subtotal: 0, grandTotal: 0 }))).toBe(1_000);
	});
});

describe('splitWithholdingByBill', () => {
	test('one row per bill; supplier invoice number, else the bill code; bill date, else the payment date', () => {
		const rows = splitWithholdingByBill(
			7_500_000,
			[bill(), bill({ code: 'BILL/0002', supplierInvoiceNumber: '  ', billDate: null, allocated: 100_000_000, subtotal: 100_000_000, grandTotal: 100_000_000 })],
			'2026-11-20',
		);
		expect(rows).toEqual([
			{
				baseAmount: 275_000_000,
				taxAmount: 5_500_000,
				referenceDocumentType: 'CommercialInvoice',
				referenceDocumentNumber: 'INV/HIT/0042',
				referenceDocumentDate: '2026-11-05',
			},
			{
				baseAmount: 100_000_000,
				taxAmount: 2_000_000,
				referenceDocumentType: 'CommercialInvoice',
				referenceDocumentNumber: 'BILL/0002',
				referenceDocumentDate: '2026-11-20',
			},
		]);
	});

	test('shares are whole rupiah; the last bill takes the difference so the sum matches the journal', () => {
		// Rp 1.000 over three equal bills: 333,33 + 333,33 + 333,34 -> 333 + 333 + 334.
		const equal = { allocated: 1_000, subtotal: 1_000, grandTotal: 1_000 };
		const rows = splitWithholdingByBill(100_000, [bill(equal), bill(equal), bill(equal)], '2026-11-20');
		expect(rows.map((row) => row.taxAmount)).toEqual([33_300, 33_300, 33_400]);
		expect(rows.reduce((sum, row) => sum + row.taxAmount, 0)).toBe(100_000);
	});

	test('a few sen that cannot be rounded keep the exact split', () => {
		const equal = { allocated: 1_000, subtotal: 1_000, grandTotal: 1_000 };
		const rows = splitWithholdingByBill(90, [bill(equal), bill(equal)], '2026-11-20');
		expect(rows.reduce((sum, row) => sum + row.taxAmount, 0)).toBe(90);
		expect(rows.every((row) => row.taxAmount >= 0)).toBe(true);
	});

	test('no bills, no rows', () => {
		expect(splitWithholdingByBill(1_000, [], '2026-11-20')).toEqual([]);
	});
});
