/**
 * Quotation delivery unit tests (ERP-0067): the SPH PDF of a sent quotation
 * and its `quotation.sent` event.
 *
 * @remarks
 * Every port is a fake: the rules under test are the service's (render token
 * scope and expiry, the PDF lands on the registry document with a link of the
 * configured lifetime, one event per sending, the last attempt goes out
 * without the PDF). Chromium and the real print view are checked by the live
 * verification recorded in `docs/plan/progress.md`.
 *
 * B-41: the same link is fetched from the quotation and invoice pages
 * (`shareLink`); it is made once and reused while it is valid.
 */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { appConfig } from '@config/providers/config';
import { createRenderToken, verifyRenderToken } from '../../src/providers/pdf/render-token';
import type { IPdfRenderer } from '../../src/providers/pdf/pdf-renderer';
import { QuotationDeliveryService } from '../../src/app/sale/services/quotation-delivery.service';
import { InvoiceDeliveryService } from '../../src/app/sale/services/invoice-delivery.service';
import { SalesNotShareableError, SalesPdfUnavailableError } from '../../src/app/sale/errors/pdf-link.errors';

const ID = '01930000-0000-7000-8000-0000000000aa';
const SECRET = 'render-secret-for-tests-only';
const SENT_AT = new Date('2026-11-17T03:00:00.000Z');

describe('render tokens', () => {
	test('valid only for the kind and id it was minted for', () => {
		const token = createRenderToken('quotation', ID, 60_000, SECRET);
		expect(verifyRenderToken('quotation', ID, token, SECRET)).toBe(true);
		expect(verifyRenderToken('quotation', 'other', token, SECRET)).toBe(false);
		expect(verifyRenderToken('invoice', ID, token, SECRET)).toBe(false);
		expect(verifyRenderToken('quotation', ID, token, 'another-secret')).toBe(false);
	});

	test('expired, tampered or malformed tokens are rejected', () => {
		expect(verifyRenderToken('quotation', ID, createRenderToken('quotation', ID, -1, SECRET), SECRET)).toBe(false);
		const [expiry, mac] = createRenderToken('quotation', ID, 60_000, SECRET).split('.');
		expect(verifyRenderToken('quotation', ID, `${Number(expiry) + 1000}.${mac}`, SECRET)).toBe(false);
		expect(verifyRenderToken('quotation', ID, 'garbage', SECRET)).toBe(false);
		expect(verifyRenderToken('quotation', ID, '', SECRET)).toBe(false);
	});
});

type TPublished = { topic: string; data: Record<string, unknown>; dedupeKey?: string };

let quotation: Record<string, unknown>;
let rendered: string[];
let attached: { source: unknown; file: File; actor: string | null }[];
let shares: { id: string; days: number; actor: string | null }[];
let published: TPublished[];
let renderer: IPdfRenderer & { fail: boolean };
let documentId: string | null;
/** The open link `findLiveShare` returns; set once a share exists, like the registry. */
let liveShare: { token: string; expiresAt: string | null; fileName: string } | null;
let documents: ConstructorParameters<typeof QuotationDeliveryService>[2];
let service: QuotationDeliveryService;
const savedPdf = { ...appConfig.pdf };
const savedUrl = appConfig.app.url;

beforeEach(() => {
	Object.assign(appConfig.pdf, { chromiumPath: '/usr/bin/chromium', renderBaseUrl: 'http://web.test/', linkDays: 30 });
	(appConfig.app as { url: string | null }).url = 'https://erp.test';
	quotation = {
		id: ID,
		code: '1376/QT/IMS/XI/26',
		title: 'Swing gate',
		status: 'sent',
		sentAt: SENT_AT,
		sentBy: 'sales-1',
		createdBy: 'sales-1',
		validUntil: '2026-12-17',
		grandTotal: 1_665_000_000,
		currencyCode: 'IDR',
		customerId: 'cust-1',
		customerSnapshot: { name: 'PT Maju', email: 'rina@maju.test', phone: '0215550100', whatsapp: '081234567890' },
	};
	rendered = [];
	attached = [];
	shares = [];
	published = [];
	documentId = 'doc-1';
	liveShare = null;
	renderer = {
		fail: false,
		get configured() {
			return true;
		},
		async render(url: string) {
			if (renderer.fail) throw new Error('chromium crashed');
			rendered.push(url);
			return new Uint8Array([37, 80, 68, 70]);
		},
	};
	documents = {
			findLiveShare: async () => liveShare,
			attachGeneratedFile: async (source, file, actor) => {
				attached.push({ source, file, actor });
				return documentId
					? { id: documentId, fileName: 'penawaran_pt_maju_25_11_2026_143205.pdf' }
					: null;
			},
			createShare: async (id, days, actor) => {
				shares.push({ id, days, actor });
				liveShare = { token: 'tok-1', expiresAt: '2026-12-17T03:00:00.000Z', fileName: 'penawaran_pt_maju_25_11_2026_143205.pdf' };
				return { id: 'share-1', token: 'tok-1', sharedAt: '', expiresAt: '2026-12-17T03:00:00.000Z', isRevoked: false };
			},
	};
	service = new QuotationDeliveryService(
		{ get: async () => quotation as never },
		{ get: async () => ({ name: 'PT Entragate' }) as never },
		documents,
		renderer,
		{ getUser: async (id: string) => ({ id, name: 'Sari', phone: '0811', email: 'sari@erp.test' }) as never },
		{
			publish: async (topic: string, _aggregate: unknown, data: Record<string, unknown>, options?: { dedupeKey?: string }) => {
				published.push({ topic, data, dedupeKey: options?.dedupeKey });
				return {} as never;
			},
		} as never,
	);
});

describe('quotation delivery', () => {
	test('renders the print view, files the PDF, shares it for 30 days, publishes once per sending', async () => {
		await service.deliver(ID, false);

		expect(rendered).toHaveLength(1);
		expect(rendered[0]).toStartWith(`http://web.test/print/quotations/${ID}?token=`);
		expect(attached[0]).toMatchObject({ source: { module: 'sale', sourceType: 'quotation', sourceId: ID }, actor: 'sales-1' });
		expect(attached[0].file.type).toBe('application/pdf');
		expect(shares).toEqual([{ id: 'doc-1', days: 30, actor: 'sales-1' }]);
		expect(published).toHaveLength(1);
		expect(published[0].topic).toBe('quotation.sent');
		expect(published[0].dedupeKey).toBe(`quotation.sent:${ID}:${SENT_AT.getTime()}`);
		expect(published[0].data).toMatchObject({
			code: '1376/QT/IMS/XI/26',
			customer: { name: 'PT Maju', whatsapp: '081234567890' },
			owner: { userId: 'sales-1', name: 'Sari' },
			pdf: {
				url: 'https://erp.test/documents/public/v1/shares/tok-1/file',
				// The stored document file name, not one the caller invents.
				fileName: 'penawaran_pt_maju_25_11_2026_143205.pdf',
				expiresAt: '2026-12-17T03:00:00.000Z',
			},
		});
	});

	test('the render URL carries a token the render endpoint accepts', async () => {
		await service.deliver(ID, false);
		const token = decodeURIComponent(new URL(rendered[0]).searchParams.get('token')!);
		expect(await service.renderData(ID, token)).toMatchObject({ quotation: { id: ID }, profile: { name: 'PT Entragate' } });
		expect(await service.renderData(ID, 'wrong')).toBeNull();
		expect(await service.renderData('other-id', token)).toBeNull();
	});

	test('a render failure is retried; the last attempt publishes without the PDF', async () => {
		renderer.fail = true;
		await expect(service.deliver(ID, false)).rejects.toThrow('chromium crashed');
		expect(published).toHaveLength(0);

		await service.deliver(ID, true);
		expect(published).toHaveLength(1);
		expect(published[0].data.pdf).toBeNull();
	});

	test('PDFs not configured: the event goes out without a link and nothing renders', async () => {
		appConfig.pdf.chromiumPath = null;
		Object.defineProperty(renderer, 'configured', { get: () => false });
		await service.deliver(ID, false);
		expect(rendered).toHaveLength(0);
		expect(published[0].data.pdf).toBeNull();
	});

	test('an unregistered quotation (seeded data) is sent without a link', async () => {
		documentId = null;
		await service.deliver(ID, false);
		expect(shares).toHaveLength(0);
		expect(published[0].data.pdf).toBeNull();
	});

	test('a quotation no longer sent (won, lost, superseded) is skipped', async () => {
		quotation.status = 'won';
		await service.deliver(ID, true);
		expect(rendered).toHaveLength(0);
		expect(published).toHaveLength(0);
	});
});

const CTX = { actorUserId: 'sales-1', canViewAll: true, canViewDeals: true };

describe('quotation share link (B-41)', () => {
	test('made once: the first call renders and shares, the next reuses the open link', async () => {
		const first = await service.shareLink(CTX, ID);
		const second = await service.shareLink(CTX, ID);
		expect(rendered).toHaveLength(1);
		expect(shares).toEqual([{ id: 'doc-1', days: 30, actor: 'sales-1' }]);
		expect(first).toEqual({
			url: 'https://erp.test/documents/public/v1/shares/tok-1/file',
			fileName: 'penawaran_pt_maju_25_11_2026_143205.pdf',
			expiresAt: '2026-12-17T03:00:00.000Z',
		});
		expect(second).toEqual(first);
	});

	test('the queued delivery reuses a link already opened from the page', async () => {
		await service.shareLink(CTX, ID);
		await service.deliver(ID, false);
		expect(rendered).toHaveLength(1);
		expect(published[0].data.pdf).toMatchObject({ url: 'https://erp.test/documents/public/v1/shares/tok-1/file' });
	});

	test('a won quotation can be shared; draft, approved, lost or superseded cannot', async () => {
		quotation.status = 'won';
		await expect(service.shareLink(CTX, ID)).resolves.toMatchObject({ url: expect.stringContaining('/shares/tok-1/file') });
		for (const status of ['draft', 'approved', 'lost', 'superseded']) {
			quotation.status = status;
			await expect(service.shareLink(CTX, ID)).rejects.toBeInstanceOf(SalesNotShareableError);
		}
	});

	test('no renderer is a 503, an unregistered quotation a 422; nothing is shared', async () => {
		Object.defineProperty(renderer, 'configured', { get: () => false, configurable: true });
		await expect(service.shareLink(CTX, ID)).rejects.toMatchObject({ status: 503 });
		Object.defineProperty(renderer, 'configured', { get: () => true, configurable: true });
		documentId = null;
		const error = await service.shareLink(CTX, ID).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(SalesPdfUnavailableError);
		expect(error).toMatchObject({ status: 422 });
		expect(shares).toHaveLength(0);
	});
});

describe('invoice share link (B-41)', () => {
	const INVOICE_ID = '01930000-0000-7000-8000-0000000000bb';
	const ORG = 'org-1';
	const FINANCE = { organizationId: ORG, actorUserId: 'finance-1' };
	let invoice: Record<string, unknown>;
	let invoices: InvoiceDeliveryService;

	beforeEach(() => {
		invoice = { id: INVOICE_ID, code: '0001/INV/IMS/XI/26', status: 'issued' };
		invoices = new InvoiceDeliveryService(
			{
				get: async (organizationId: string) => {
					if (organizationId !== ORG) throw new Error('not found');
					return { invoice, items: [{ id: 'line-1' }] } as never;
				},
			},
			{ detail: async () => ({ ...invoice, receipts: [], order: null }) as never },
			{ get: async () => ({ name: 'PT Entragate' }) as never },
			documents,
			renderer,
			{ invoiceBankAccounts: async () => ({ vat: { bankName: 'BCA', accountNumber: '123', accountHolder: 'PT Entragate' }, nonVat: null }) },
		);
	});

	test('renders the invoice print view with the organization, files and shares it once', async () => {
		const link = await invoices.shareLink(FINANCE, INVOICE_ID);
		await invoices.shareLink(FINANCE, INVOICE_ID);
		expect(rendered).toHaveLength(1);
		const url = new URL(rendered[0]!);
		expect(url.pathname).toBe(`/print/invoices/${INVOICE_ID}`);
		expect(url.searchParams.get('org')).toBe(ORG);
		expect(attached[0]).toMatchObject({ source: { module: 'sale', sourceType: 'invoice', sourceId: INVOICE_ID }, actor: 'finance-1' });
		expect(link.url).toBe('https://erp.test/documents/public/v1/shares/tok-1/file');
	});

	test('the render token is valid only for that organization and invoice', async () => {
		await invoices.shareLink(FINANCE, INVOICE_ID);
		const token = new URL(rendered[0]!).searchParams.get('token')!;
		expect(await invoices.renderData(INVOICE_ID, ORG, token)).toMatchObject({
			invoice: { id: INVOICE_ID, items: [{ id: 'line-1' }] },
			profile: { name: 'PT Entragate' },
			// The accounts the finance facade picks for printing.
			banks: { vat: { bankName: 'BCA', accountNumber: '123', accountHolder: 'PT Entragate' }, nonVat: null },
		});
		expect(await invoices.renderData(INVOICE_ID, 'org-2', token)).toBeNull();
		expect(await invoices.renderData(ID, ORG, token)).toBeNull();
		expect(await service.renderData(INVOICE_ID, token)).toBeNull();
	});

	test('draft, void and cancelled invoices are not shared', async () => {
		for (const status of ['draft', 'void', 'cancelled']) {
			invoice.status = status;
			await expect(invoices.shareLink(FINANCE, INVOICE_ID)).rejects.toBeInstanceOf(SalesNotShareableError);
		}
		expect(rendered).toHaveLength(0);
	});
});

afterAll(() => {
	Object.assign(appConfig.pdf, savedPdf);
	(appConfig.app as { url: string | null }).url = savedUrl ?? null;
});
