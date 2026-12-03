/**
 * Tax postings (ERP-0140): Coretax XML builders, PPN period settlement and
 * tax payments.
 */
import 'reflect-metadata';
import { describe, expect, test } from 'bun:test';
import { buildBupotXml, buildFakturXml, normalizeTin, rupiah as xmlRupiah } from '../../src/app/tax/utils/coretax-xml';
import { TaxLedgerService, taxPaymentLiabilityOf } from '../../src/app/finance/services/tax-ledger.service';
import { ExportedTaxService } from '../../src/app/tax/services/exported-tax.service';
import {
	TaxPaymentAlreadyReversedError,
	TaxPaymentExceedsRemainingError,
	TaxPaymentKindNotPayableError,
	TaxPaymentRecordNotPayableError,
	TaxRecordNotFoundError,
} from '../../src/app/tax/errors/tax.errors';
import { rupiah } from '@ims-erp/common/money';

describe('Coretax XML', () => {
	test('amounts are rupiah with two decimals; NPWP is 16 digits', () => {
		expect(xmlRupiah(123_456)).toBe('1234.56');
		expect(xmlRupiah(100)).toBe('1.00');
		expect(normalizeTin('01.234.567.8-901.000')).toBe('0012345678901000');
		expect(normalizeTin('3201234567890001')).toBe('3201234567890001');
		expect(normalizeTin('123')).toBeNull();
	});

	test('faktur uses DPP nilai lain 11/12 at 12% and escapes text', () => {
		const xml = buildFakturXml('0012345678901000', [
			{
				date: '2026-11-10',
				reference: 'INV/001',
				buyerTin: '0098765432109000',
				buyerName: 'PT A & B',
				buyerAddress: 'Jl. Merdeka',
				buyerEmail: null,
				lines: [{ name: 'Controller', isService: false, quantity: 1, unitPrice: 1_200_000_00, discount: 0, taxBase: 1_200_000_00 }],
			},
		]);
		expect(xml).toContain('<TrxCode>04</TrxCode>');
		// M10-9 (D14): DPP, DPP nilai lain and PPN are whole rupiah.
		expect(xml).toContain('<TaxBase>1200000</TaxBase>');
		expect(xml).toContain('<OtherTaxBase>1100000</OtherTaxBase>');
		expect(xml).toContain('<VAT>132000</VAT>');
		expect(xml).toContain('<BuyerName>PT A &amp; B</BuyerName>');
		expect(xml).toContain('<SellerIDTKU>0012345678901000000000</SellerIDTKU>');
	});

	test('bukti potong carries object code, base and rate', () => {
		const xml = buildBupotXml('0012345678901000', [
			{
				periodYear: 2026,
				periodMonth: 11,
				counterpartyTin: '0098765432109000',
				taxObjectCode: '24-104-14',
				taxBase: 1_000_000_00,
				ratePercent: '2',
				documentType: 'PaymentProof',
				documentNumber: 'WHT-1',
				documentDate: '2026-11-20',
				withholdingDate: '2026-11-20',
			},
		]);
		expect(xml).toContain('<TaxObjectCode>24-104-14</TaxObjectCode>');
		expect(xml).toContain('<TaxBase>1000000</TaxBase>');
		expect(xml).toContain('<Rate>2</Rate>');
	});
});

describe('TaxLedgerService', () => {
	const accounts: Record<string, string> = {
		vat_output: 'acc-out',
		vat_input: 'acc-in',
		vat_payable: 'acc-payable',
		vat_overpaid: 'acc-overpaid',
		wht_payable: 'acc-wht23',
	};
	function harness(activity: Array<{ accountId: string; debit: number; credit: number }>) {
		const posted: Array<{ lines: Array<{ accountId: string; debit: number; credit: number }>; idempotencyKey: string }> = [];
		const movements: Array<Record<string, unknown>> = [];
		const reversals: Array<{ id: string; reason: string; fromSource?: string }> = [];
		const tax = taxFake();
		const taxRepo = tax.repo;
		const service = new TaxLedgerService(
			{ run: <T>(work: (tx: never) => Promise<T>) => work({} as never) } as never,
			{ findPeriodByMonth: async () => ({ id: 'per', startDate: '2026-11-01', endDate: '2026-11-30' }) as never },
			{
				listAccountActivity: async () => activity,
				findPostedEntryByIdempotencyKey: async (_org: string, key: string) =>
					posted.some((entry) => entry.idempotencyKey === key) ? ({ id: 'je-ppn' } as never) : null,
				findLinesByEntryId: async () => posted[0].lines as never,
			},
			{
				resolveAccountId: async (_org: string, lookup: { role: string; discriminatorValue?: string | null }) =>
					lookup.discriminatorValue === 'PPH4_2' ? 'acc-wht42' : accounts[lookup.role],
			},
			{
				post: async (_tx: unknown, input: never) => {
					posted.push(input);
					return { entry: { id: 'je-ppn' } } as never;
				},
			} as never,
			{
				postMovement: async (_ctx: unknown, input: Record<string, unknown>) => {
					movements.push(input);
					return { id: `cb-${movements.length}` } as never;
				},
				reverseInTx: async (_ctx: unknown, id: string, reason: string, _tx: unknown, fromSource?: string) => {
					reversals.push({ id, reason, fromSource });
					return { id } as never;
				},
			},
			new ExportedTaxService(taxRepo as never, { next: async () => 'WHT' } as never),
		);
		return { service, posted, movements, reversals, tax };
	}
	const ctx = { organizationId: 'org-1', actorUserId: 'acc' };

	test('output above input: the difference goes to Utang PPN', async () => {
		const h = harness([
			{ accountId: 'acc-out', debit: 0, credit: 1_100_000 },
			{ accountId: 'acc-in', debit: 400_000, credit: 0 },
		]);
		const result = await h.service.settlePpn(ctx, 2026, 11);
		expect(result).toMatchObject({ output: 1_100_000, input: 400_000, net: 700_000, journalEntryId: 'je-ppn' });
		expect(h.posted[0].lines).toEqual([
			{ accountId: 'acc-out', debit: 1_100_000, credit: 0 },
			{ accountId: 'acc-in', debit: 0, credit: 400_000 },
			{ accountId: 'acc-payable', debit: 0, credit: 700_000 },
		]);
		expect(h.posted[0].idempotencyKey).toBe('ppn_settlement:2026-11');
		const again = await h.service.settlePpn(ctx, 2026, 11);
		expect(again).toMatchObject({ output: 1_100_000, input: 400_000, net: 700_000, journalEntryId: 'je-ppn' });
		expect(h.posted).toHaveLength(1);
	});

	test('input above output: the difference is PPN lebih bayar', async () => {
		const h = harness([
			{ accountId: 'acc-out', debit: 0, credit: 100_000 },
			{ accountId: 'acc-in', debit: 300_000, credit: 0 },
		]);
		await h.service.settlePpn(ctx, 2026, 11);
		expect(h.posted[0].lines[2]).toEqual({ accountId: 'acc-overpaid', debit: 200_000, credit: 0 });
	});

	test('a month without PPN posts nothing', async () => {
		const h = harness([]);
		expect((await h.service.settlePpn(ctx, 2026, 11)).journalEntryId).toBeNull();
		expect(h.posted).toEqual([]);
	});

	const pay = (taxRecordId: string, amount: number, reference = 'NTPN-1') => ({
		taxRecordId,
		cashBankAccountId: 'bca',
		paymentDate: '2026-12-10',
		amount,
		reference,
	});

	test('a PPh payment goes out against the payable of its tax code', async () => {
		const h = harness([]);
		await h.service.payTax(ctx, pay('rec-pph42', 50_000));
		expect(h.movements[0]).toMatchObject({
			direction: 'out',
			amount: 50_000,
			counterpartAccountId: 'acc-wht42',
			sourceType: 'tax_payment',
		});
	});

	test('M10-11 UAT: PPh 23 November Rp 600.000 paid in full leaves nothing and marks our withholdings paid', async () => {
		const h = harness([]);
		const result = await h.service.payTax(ctx, pay('rec-pph23', rupiah(600_000), 'NTPN-UAT'));
		expect(h.movements[0]).toMatchObject({
			amount: rupiah(600_000),
			counterpartAccountId: 'acc-wht23',
			sourceType: 'tax_payment',
			sourceId: result.taxPayment.paymentId,
			referenceNumber: 'NTPN-UAT',
		});
		expect(result.taxPayment).toMatchObject({ taxCode: 'PPH23', remaining: 0, withholdingsPaid: 2 });
		// The deposit is linked to its cash movement.
		expect(h.tax.payments[0]).toMatchObject({ amount: rupiah(600_000), status: 'posted', cashBankTransactionId: 'cb-1' });
		// Ours of the period are paid; a customer's credit and another month are untouched.
		expect(h.tax.withholdings.map((row) => [row.id, row.status])).toEqual([
			['wht-nov-1', 'paid'],
			['wht-nov-2', 'paid'],
			['wht-nov-credit', 'verified'],
			['wht-dec', 'verified'],
		]);
	});

	test('a partial payment leaves the rest owed and the withholdings unpaid', async () => {
		const h = harness([]);
		const result = await h.service.payTax(ctx, pay('rec-pph23', rupiah(250_000)));
		expect(result.taxPayment).toMatchObject({ remaining: rupiah(350_000), withholdingsPaid: 0 });
		expect(h.tax.withholdings.filter((row) => row.status === 'paid')).toHaveLength(0);
		const rest = await h.service.payTax(ctx, pay('rec-pph23', rupiah(350_000), 'NTPN-2'));
		expect(rest.taxPayment).toMatchObject({ remaining: 0, withholdingsPaid: 2 });
	});

	test('corrections count in what is owed', async () => {
		const h = harness([]);
		h.tax.corrections.push({ taxRecordId: 'rec-pph23', amount: rupiah(-100_000) });
		await expect(h.service.payTax(ctx, pay('rec-pph23', rupiah(600_000)))).rejects.toThrow(TaxPaymentExceedsRemainingError);
		const result = await h.service.payTax(ctx, pay('rec-pph23', rupiah(500_000)));
		expect(result.taxPayment.remaining).toBe(0);
	});

	test('more than the remaining tax is refused (422) and nothing moves', async () => {
		const h = harness([]);
		await expect(h.service.payTax(ctx, pay('rec-pph23', rupiah(600_001)))).rejects.toThrow(TaxPaymentExceedsRemainingError);
		expect(h.movements).toHaveLength(0);
		expect(h.tax.payments).toHaveLength(0);
	});

	test('a draft recap or a PPN input recap is not paid', async () => {
		const h = harness([]);
		await expect(h.service.payTax(ctx, pay('rec-draft', 1_000))).rejects.toThrow(TaxPaymentRecordNotPayableError);
		await expect(h.service.payTax(ctx, pay('rec-ppn-in', 1_000))).rejects.toThrow(TaxPaymentKindNotPayableError);
		await expect(h.service.payTax(ctx, pay('rec-missing', 1_000))).rejects.toThrow(TaxRecordNotFoundError);
		expect(h.movements).toHaveLength(0);
	});

	test('liabilities follow the tax kind', async () => {
		const h = harness([]);
		await h.service.payTax(ctx, pay('rec-ppn', 70_000));
		expect(h.movements[0]).toMatchObject({ counterpartAccountId: 'acc-payable' });
		expect(taxPaymentLiabilityOf('ppn_output', 'PPN')).toEqual({ role: 'vat_payable', taxCode: null });
		expect(taxPaymentLiabilityOf('pph', 'PPH21')).toEqual({ role: 'pph21_payable', taxCode: null });
		expect(taxPaymentLiabilityOf('pph', 'PPH25')).toEqual({ role: 'pph25_payable', taxCode: null });
		expect(taxPaymentLiabilityOf('pph', 'PPH23')).toEqual({ role: 'wht_payable', taxCode: 'PPH23' });
	});

	test('cancelling a deposit owes the period again, reverses the cash movement and reopens the withholdings', async () => {
		const h = harness([]);
		const result = await h.service.payTax(ctx, pay('rec-pph23', rupiah(600_000)));
		const reversed = await h.service.reverseTaxPayment(ctx, result.taxPayment.paymentId, 'NTPN salah ketik, setor ulang');
		expect(reversed).toMatchObject({ cashBankTransactionId: 'cb-1', withholdingsReopened: 2 });
		expect(h.reversals).toEqual([{ id: 'cb-1', reason: 'NTPN salah ketik, setor ulang', fromSource: 'tax_payment' }]);
		expect(h.tax.payments[0]).toMatchObject({ status: 'reversed', reversalReason: 'NTPN salah ketik, setor ulang' });
		expect(h.tax.withholdings.slice(0, 2).every((row) => row.status === 'verified')).toBe(true);
		await expect(h.service.reverseTaxPayment(ctx, result.taxPayment.paymentId, 'sekali lagi dibatalkan')).rejects.toThrow(
			TaxPaymentAlreadyReversedError,
		);
		// The full amount is owed again.
		const again = await h.service.payTax(ctx, pay('rec-pph23', rupiah(600_000), 'NTPN-3'));
		expect(again.taxPayment.remaining).toBe(0);
	});
});

/**
 * In-memory tax repository for the deposit tests (ERP-0259): recaps of
 * November 2026 (PPh 23 Rp 600.000 verified, PPh 4(2), PPN output, PPN input,
 * a draft) and withholdings of PPh 23 (two of ours in November, a customer's
 * credit in November, one of ours in December).
 */
function taxFake() {
	const types = new Map([
		['tt-pph23', { code: 'PPH23', taxType: 'pph' }],
		['tt-pph23-old', { code: 'PPH23', taxType: 'pph' }],
		['tt-pph42', { code: 'PPH4_2', taxType: 'pph' }],
		['tt-ppn', { code: 'PPN', taxType: 'ppn_output' }],
		['tt-ppn-in', { code: 'PPN_IN', taxType: 'ppn_input' }],
	]);
	const records = new Map(
		[
			{ id: 'rec-pph23', taxTypeId: 'tt-pph23', taxAmount: rupiah(600_000), filingStatus: 'verified' },
			{ id: 'rec-pph42', taxTypeId: 'tt-pph42', taxAmount: 50_000, filingStatus: 'filed' },
			{ id: 'rec-ppn', taxTypeId: 'tt-ppn', taxAmount: 70_000, filingStatus: 'verified' },
			{ id: 'rec-ppn-in', taxTypeId: 'tt-ppn-in', taxAmount: 10_000, filingStatus: 'verified' },
			{ id: 'rec-draft', taxTypeId: 'tt-ppn', taxAmount: 10_000, filingStatus: 'draft' },
		].map((row) => [row.id, { ...row, code: row.id.toUpperCase(), periodYear: 2026, periodMonth: 11 }]),
	);
	const corrections: Array<{ taxRecordId: string; amount: number }> = [];
	const payments: Array<Record<string, unknown> & { id: string; taxRecordId: string; amount: number; status: string }> = [];
	const withholdings = [
		{ id: 'wht-nov-1', taxTypeId: 'tt-pph23', periodYear: 2026, periodMonth: 11, status: 'verified', direction: 'withheld_by_us' },
		{ id: 'wht-nov-2', taxTypeId: 'tt-pph23-old', periodYear: 2026, periodMonth: 11, status: 'recorded', direction: 'withheld_by_us' },
		{ id: 'wht-nov-credit', taxTypeId: 'tt-pph23', periodYear: 2026, periodMonth: 11, status: 'verified', direction: 'withheld_from_us' },
		{ id: 'wht-dec', taxTypeId: 'tt-pph23', periodYear: 2026, periodMonth: 12, status: 'verified', direction: 'withheld_by_us' },
	];
	const repo = {
		lockTaxRecordForPayment: async (_org: string, id: string) => {
			const record = records.get(id);
			const type = record ? types.get(record.taxTypeId) : null;
			return record && type ? { ...record, taxCode: type.code, taxKind: type.taxType } : null;
		},
		correctionTotal: async (_org: string, taxRecordId: string) =>
			corrections.filter((row) => row.taxRecordId === taxRecordId).reduce((sum, row) => sum + row.amount, 0),
		sumPostedTaxPayments: async (_org: string, ids: string[]) => {
			const totals = new Map<string, number>();
			for (const payment of payments) {
				if (payment.status !== 'posted' || !ids.includes(payment.taxRecordId)) continue;
				totals.set(payment.taxRecordId, (totals.get(payment.taxRecordId) ?? 0) + payment.amount);
			}
			return totals;
		},
		insertTaxPayment: async (row: { taxRecordId: string; amount: number }) => {
			const created = { ...row, id: `pay-${payments.length + 1}`, status: 'posted', cashBankTransactionId: null as string | null };
			payments.push(created);
			return created;
		},
		setTaxPaymentMovement: async (_org: string, id: string, cashBankTransactionId: string) => {
			const row = payments.find((payment) => payment.id === id);
			if (row) row.cashBankTransactionId = cashBankTransactionId;
		},
		lockTaxPayment: async (_org: string, id: string) => payments.find((payment) => payment.id === id) ?? null,
		markTaxPaymentReversed: async (_org: string, id: string, patch: { reason: string }) => {
			const row = payments.find((payment) => payment.id === id && payment.status === 'posted');
			if (!row) return null;
			Object.assign(row, { status: 'reversed', reversalReason: patch.reason });
			return row;
		},
		moveWithholdingsOfPeriod: async (
			_org: string,
			filter: { taxCode: string; periodYear: number; periodMonth: number; fromStatuses: readonly string[]; to: string },
		) => {
			let moved = 0;
			for (const row of withholdings) {
				if (
					row.direction === 'withheld_by_us' &&
					types.get(row.taxTypeId)?.code === filter.taxCode &&
					row.periodYear === filter.periodYear &&
					row.periodMonth === filter.periodMonth &&
					filter.fromStatuses.includes(row.status)
				) {
					row.status = filter.to;
					moved += 1;
				}
			}
			return moved;
		},
	};
	return { repo, payments, withholdings, corrections };
}
