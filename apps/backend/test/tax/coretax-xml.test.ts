/**
 * Coretax XML after M10-9 (ERP-0257): the BPPU element set and order of the
 * DJP template, the reference document of each row, and whole-rupiah tax
 * bases and VAT (finance gate D14). The real proof is the import by finance
 * in the DJP Coretax test environment (UAT M10-9 step 1); these tests pin the
 * file shape we hand over.
 */
import { describe, expect, test } from 'bun:test';
import { buildBupotXml, buildFakturXml, type TCoretaxWithholding } from '../../src/app/tax/utils/coretax-xml';

const SELLER = '0012345678901000';

const row = (overrides: Partial<TCoretaxWithholding> = {}): TCoretaxWithholding => ({
	periodYear: 2026,
	periodMonth: 11,
	counterpartyTin: '0098765432109000',
	taxObjectCode: '24-104-14',
	taxBase: 275_000_000,
	ratePercent: '2',
	documentType: 'CommercialInvoice',
	documentNumber: 'INV/HIT/0042',
	documentDate: '2026-11-05',
	withholdingDate: '2026-11-20',
	...overrides,
});

/** Element names of the first `<Bpu>` in document order. */
function bpuElements(xml: string): string[] {
	const body = xml.slice(xml.indexOf('<Bpu>') + 5, xml.indexOf('</Bpu>'));
	return [...body.matchAll(/<([A-Za-z0-9]+)(?:\/>|>)/g)].map((match) => match[1]!);
}

describe('buildBupotXml (BPPU template, M10-9)', () => {
	test('elements follow the DJP BPPU column order', () => {
		expect(bpuElements(buildBupotXml(SELLER, [row()]))).toEqual([
			'TaxPeriodMonth',
			'TaxPeriodYear',
			'CounterpartTin',
			'IDPlaceOfBusinessActivityOfIncomeRecipient',
			'TaxCertificate',
			'TaxObjectCode',
			'TaxBase',
			'Rate',
			'Document',
			'DocumentNumber',
			'DocumentDate',
			'IDPlaceOfBusinessActivity',
			'GovTreasurerOpt',
			'SP2DNumber',
			'WithholdingDate',
		]);
	});

	test('a company withholder: payment option N/A, no SP2D number', () => {
		const xml = buildBupotXml(SELLER, [row()]);
		expect(xml).toContain('<GovTreasurerOpt>N/A</GovTreasurerOpt>');
		expect(xml).toContain('<SP2DNumber/>');
		expect(xml).toContain('<TaxCertificate>N/A</TaxCertificate>');
	});

	test('reference document of the row: bill as CommercialInvoice', () => {
		const xml = buildBupotXml(SELLER, [row()]);
		expect(xml).toContain('<Document>CommercialInvoice</Document>');
		expect(xml).toContain('<DocumentNumber>INV/HIT/0042</DocumentNumber>');
		expect(xml).toContain('<DocumentDate>2026-11-05</DocumentDate>');
		expect(xml).toContain('<WithholdingDate>2026-11-20</WithholdingDate>');
	});

	test('DPP is whole rupiah, rounded half up', () => {
		expect(buildBupotXml(SELLER, [row()])).toContain('<TaxBase>2750000</TaxBase>');
		expect(buildBupotXml(SELLER, [row({ taxBase: 150 })])).toContain('<TaxBase>2</TaxBase>');
		expect(buildBupotXml(SELLER, [row({ taxBase: 149 })])).toContain('<TaxBase>1</TaxBase>');
	});

	test('NPWP and NITKU of both parties are 16 + 6 digits', () => {
		const xml = buildBupotXml('01.234.567.8-901.000', [row()]);
		expect(xml).toContain('<TIN>0012345678901000</TIN>');
		expect(xml).toContain('<CounterpartTin>0098765432109000</CounterpartTin>');
		expect(xml).toContain('<IDPlaceOfBusinessActivityOfIncomeRecipient>0098765432109000000000</IDPlaceOfBusinessActivityOfIncomeRecipient>');
		expect(xml).toContain('<IDPlaceOfBusinessActivity>0012345678901000000000</IDPlaceOfBusinessActivity>');
	});

	test('a row without NPWP keeps empty elements (grill M10-9 Q3: finance fills it first)', () => {
		const xml = buildBupotXml(SELLER, [row({ counterpartyTin: null })]);
		expect(xml).toContain('<CounterpartTin/>');
		expect(xml).toContain('<IDPlaceOfBusinessActivityOfIncomeRecipient/>');
	});

	test('escapes text and keeps one <Bpu> per row', () => {
		const xml = buildBupotXml(SELLER, [row({ documentNumber: 'A&B/1' }), row({ documentType: 'PaymentProof', documentNumber: 'WHT-2' })]);
		expect(xml).toContain('<DocumentNumber>A&amp;B/1</DocumentNumber>');
		expect(xml.match(/<Bpu>/g)).toHaveLength(2);
		expect(xml).toContain('<Document>PaymentProof</Document>');
	});
});

describe('buildFakturXml whole rupiah (D14, M10-9)', () => {
	test('DPP, DPP nilai lain and PPN are whole rupiah per line', () => {
		const xml = buildFakturXml(SELLER, [
			{
				date: '2026-11-10',
				reference: 'INV/002',
				buyerTin: null,
				buyerName: 'Toko',
				buyerAddress: null,
				buyerEmail: null,
				// Rp 1.234,56 -> DPP 1.235, DPP lain round(1.235 x 11/12) = 1.132, PPN 12% = 135,84 -> 136.
				lines: [{ name: 'Kabel', isService: false, quantity: 1, unitPrice: 123_456, discount: 0, taxBase: 123_456 }],
			},
		]);
		expect(xml).toContain('<Price>1234.56</Price>');
		expect(xml).toContain('<TaxBase>1235</TaxBase>');
		expect(xml).toContain('<OtherTaxBase>1132</OtherTaxBase>');
		expect(xml).toContain('<VAT>136</VAT>');
		expect(xml).toContain('<STLG>0</STLG>');
	});
});

describe('CoretaxExportService.bupotXml (M10-9 fallback)', () => {
	test('a row with a reference exports it; a manual row without one falls back to PaymentProof, its code and date', async () => {
		const { CoretaxExportService } = await import('../../src/app/tax/services/coretax-export.service');
		const base = { taxTypeId: 'tt-1', counterpartyTaxId: '0098765432109000', taxObjectCode: '24-104-14', baseAmount: 275_000_000, transactionDate: '2026-11-20' };
		const service = new CoretaxExportService(
			{
				listWithholdingsForPeriod: async () => [
					{ ...base, code: 'WHT/1', referenceDocumentType: 'CommercialInvoice', referenceDocumentNumber: 'INV/HIT/0042', referenceDocumentDate: '2026-11-05' },
					{ ...base, code: 'WHT/2', referenceDocumentType: null, referenceDocumentNumber: null, referenceDocumentDate: null },
				],
				findTaxTypeById: async () => ({ rate: '2.0000' }),
			} as never,
			{} as never,
			{ getLetterhead: async () => ({ taxId: SELLER }) } as never,
			{} as never,
		);
		const { xml, count } = await service.bupotXml('org-1', 2026, 11);
		expect(count).toBe(2);
		const [first, second] = xml.split('<Bpu>').slice(1);
		expect(first).toContain('<Document>CommercialInvoice</Document>');
		expect(first).toContain('<DocumentNumber>INV/HIT/0042</DocumentNumber>');
		expect(first).toContain('<DocumentDate>2026-11-05</DocumentDate>');
		expect(second).toContain('<Document>PaymentProof</Document>');
		expect(second).toContain('<DocumentNumber>WHT/2</DocumentNumber>');
		expect(second).toContain('<DocumentDate>2026-11-20</DocumentDate>');
		expect(first).toContain('<Rate>2</Rate>');
	});
});
