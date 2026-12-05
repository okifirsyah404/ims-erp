import { beforeAll, describe, expect, test } from 'bun:test';
import i18n from 'i18next';
import { renderToString } from 'react-dom/server';
import { initReactI18next } from 'react-i18next';
import { en } from '@ims-erp/locales/en';
import { id } from '@ims-erp/locales/id';

import { ReceiptDocument } from '@/components/finance/receipt-document';
import type { TInvoiceDetail, TReceipt } from '@/lib/invoice-api';

beforeAll(async () => {
	await i18n.use(initReactI18next).init({
		lng: 'en',
		fallbackLng: 'en',
		resources: { en, id },
		defaultNS: 'common',
		keySeparator: false,
		interpolation: { escapeValue: false },
	});
});

const invoice = {
	code: 'INV/2026/0001',
	title: 'Pemasangan akses pintu',
	description: 'Pelunasan',
	customerSnapshot: { code: 'C1', name: 'PT Contoh Jaya', type: 'company', email: null, phone: null, whatsapp: null, taxId: null, addressLine: null, postalCode: null },
	receipts: [],
} as unknown as TInvoiceDetail;

const receipt = (over: Partial<TReceipt> = {}): TReceipt => ({
	id: 'r1',
	code: 'KW/2026/0001',
	invoiceId: 'i1',
	receivedDate: '2026-12-04',
	amount: 1_000_000_00,
	withholdingAmount: 0,
	withholdingSlipNumber: null,
	method: 'bank_transfer',
	reference: null,
	notes: null,
	status: 'posted',
	reversalReason: null,
	...over,
});

const render = (r: TReceipt) =>
	renderToString(<ReceiptDocument invoice={invoice} receipt={r} profile={{ legalName: 'PT IMS', signatoryName: 'Aqim' } as never} />);

describe('ReceiptDocument (B-37)', () => {
	test('prints in Indonesian with the amount in words and the invoice it pays', () => {
		const html = render(receipt());
		expect(html).toContain('KUITANSI');
		expect(html).toContain('Telah terima dari');
		expect(html).toContain('PT Contoh Jaya');
		expect(html).toContain('Satu juta rupiah');
		expect(html).toContain('Faktur INV/2026/0001');
		expect(html).toContain('Aqim');
	});

	test('duty stamp box only from Rp5.000.000', () => {
		expect(render(receipt({ amount: 4_999_999_00 }))).not.toContain('Materai');
		expect(render(receipt({ amount: 5_000_000_00 }))).toContain('Materai Rp10.000');
	});

	test('PPh 23 withheld: received + withheld = settled, with the slip number', () => {
		const html = render(receipt({ amount: 980_000_00, withholdingAmount: 20_000_00, withholdingSlipNumber: 'BP-77' }));
		expect(html).toContain('PPh 23 dipotong pelanggan');
		expect(html).toContain('BP-77');
		expect(html).toContain('Jumlah pelunasan');
	});

	test('a reversed receipt is stamped DIBATALKAN with the reason', () => {
		const html = render(receipt({ status: 'reversed', reversalReason: 'Salah input' }));
		expect(html).toContain('DIBATALKAN');
		expect(html).toContain('Salah input');
	});
});
