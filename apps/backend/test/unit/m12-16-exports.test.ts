import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { appConfig } from '@config/providers/config';
import ExcelJS from 'exceljs';
import { AuditQueryService } from '../../src/app/audit/services/audit-query.service';
import { AUDIT_EXPORT_COLUMNS } from '../../src/app/audit/utils/audit-export-columns';
import type { TAdminAudit } from '../../src/app/audit/contracts/audit.contract';
import type { IAuditRepository } from '../../src/app/audit/contracts/audit.repository.interface';
import { ReceivableExportService } from '../../src/app/finance/services/receivable-export.service';
import { FinancialReportExportService } from '../../src/app/finance/services/financial-report-export.service';
import { ReportPdfUnavailableError } from '../../src/app/finance/errors/report.errors';
import { RECEIVABLE_EXPORT_COLUMNS } from '../../src/app/finance/utils/receivable-export-columns';
import { agingBucketOf, daysOverdue } from '../../src/app/finance/utils/aging';
import { createRenderToken } from '../../src/providers/pdf/render-token';
import { listWorkbook } from '../../src/shared/export/list-export';
import type { TAuditWriterInput } from '../../src/shared/audit';

/**
 * M12-16 (KF-R5, KF-R6, OA6): audit log and receivables exports, financial
 * statement PDFs with the letterhead, and the audit entry every download
 * writes. Repositories, the invoice contract, the company profile and the
 * PDF renderer are fakes; no database, Redis or Chromium is used.
 */

function auditDouble(fail = false) {
	const entries: TAuditWriterInput[] = [];
	return {
		entries,
		writer: {
			record: async (entry: TAuditWriterInput) => {
				entries.push(entry);
			},
			recordInTx: async (entry: TAuditWriterInput) => {
				if (fail) throw new Error('audit insert failed');
				entries.push(entry);
			},
		},
	};
}

const runner = { run: <T>(work: (tx: never) => Promise<T>) => work({} as never) };
const actor = { userId: 'u-1', email: 'owner@example.test' };

/** Cell values of the first sheet, header row first. */
async function sheetRows(bytes: Uint8Array): Promise<unknown[][]> {
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(bytes as never);
	const rows: unknown[][] = [];
	workbook.worksheets[0]!.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
	return rows;
}

const idT = (key: string) =>
	({
		'api:export.column.time': 'Waktu',
		'api:export.column.invoice': 'Faktur',
		'finance:aging.bucket.d31_60': '31–60 hari',
	})[key] ?? key;

describe('aging helpers', () => {
	test('days overdue and bucket follow the due date', () => {
		expect(daysOverdue(null, '2026-12-01')).toBe(0);
		expect(daysOverdue('2026-12-05', '2026-12-01')).toBe(0);
		expect(daysOverdue('2026-11-01', '2026-12-01')).toBe(30);
		expect(agingBucketOf('2026-12-05', '2026-12-01')).toBe('current');
		expect(agingBucketOf('2026-11-01', '2026-12-01')).toBe('d1_30');
		expect(agingBucketOf('2026-10-15', '2026-12-01')).toBe('d31_60');
		expect(agingBucketOf('2026-09-15', '2026-12-01')).toBe('d61_90');
		expect(agingBucketOf('2026-01-01', '2026-12-01')).toBe('d90plus');
	});
});

describe('audit log export (M12-16, OA6)', () => {
	const entry = (n: number): TAdminAudit => ({
		id: `a-${n}`,
		actorUserId: 'u-9',
		actorEmail: 'bella@example.test',
		actorName: 'Bella',
		action: 'member.roleChanged',
		targetType: 'member',
		targetId: `m-${n}`,
		organizationId: 'org-1',
		meta: { oldRoles: ['member'], newRoles: ['member', 'sales'] },
		ipAddress: '10.0.0.1',
		userAgent: null,
		apiKeyId: null,
		createdAt: new Date('2026-12-01T03:00:00Z'),
	});
	const repository = (total: number) => {
		const seen: Record<string, unknown>[] = [];
		return {
			seen,
			repo: {
				paginate: async (query: { page: number; limit: number }) => {
					seen.push(query);
					const start = (query.page - 1) * query.limit;
					const data = Array.from({ length: Math.max(0, Math.min(query.limit, total - start)) }, (_, i) => entry(start + i));
					return { data, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) || 1 } };
				},
			} as unknown as IAuditRepository,
		};
	};

	test('collects every page with the filters and writes export.performed', async () => {
		const { repo, seen } = repository(130);
		const audit = auditDouble();
		const service = new AuditQueryService(repo, audit.writer as never, runner as never);
		const rows = await service.exportEntries(actor, 'org-1', { action: 'member.roleChanged', from: '2026-11-01T00:00:00.000Z' } as never);
		expect(rows).toHaveLength(130);
		expect(seen.every((q) => q.action === 'member.roleChanged')).toBe(true);
		expect(audit.entries).toHaveLength(1);
		expect(audit.entries[0]).toMatchObject({
			action: 'export.performed',
			targetType: 'export',
			targetId: 'audit-log',
			organizationId: 'org-1',
			meta: { list: 'audit-log', rows: 130 },
		});
	});

	test('a failed audit write fails the export', async () => {
		const { repo } = repository(3);
		const service = new AuditQueryService(repo, auditDouble(true).writer as never, runner as never);
		await expect(service.exportEntries(actor, 'org-1', {} as never)).rejects.toThrow('audit insert failed');
	});

	test('columns: Jakarta time, actor email, metadata as JSON', async () => {
		const bytes = await listWorkbook('Audit log', AUDIT_EXPORT_COLUMNS, [entry(1)], idT);
		const [header, row] = await sheetRows(bytes);
		expect(header![0]).toBe('Waktu');
		expect(row![0]).toBe('2026-12-01 10:00:00');
		expect(row![1]).toBe('bella@example.test');
		expect(String(row![6])).toContain('"newRoles"');
	});
});

describe('receivables export (M12-16)', () => {
	const item = (n: number, dueDate: string | null, outstanding: number, invoiceId: string | null = `inv-${n}`) => ({
		id: `oi-${n}`,
		invoiceId,
		customerId: 'c-1',
		invoiceDate: '2026-09-01',
		dueDate,
		outstandingAmount: outstanding,
	});

	function serviceWith(items: ReturnType<typeof item>[], audit = auditDouble()) {
		const filtersSeen: unknown[] = [];
		const service = new ReceivableExportService(
			{
				listArOpenItemsForAging: async (organizationId: string, customerId?: string) => {
					filtersSeen.push({ organizationId, customerId });
					return items as never;
				},
			},
			{
				findById: async (_org: string, id: string) =>
					({ id, code: `INV/${id}`, customerSnapshot: { name: `Customer of ${id}` } }) as never,
			},
			audit.writer as never,
			runner as never,
		);
		return { service, audit, filtersSeen };
	}

	test('one row per open invoice, oldest due first, with number, customer and bucket', async () => {
		const { service, audit, filtersSeen } = serviceWith([
			item(1, '2026-11-20', 500_000_00),
			item(2, '2026-10-15', 200_000_00),
			item(3, '2026-11-01', 0),
		]);
		const rows = await service.exportOpenItems(actor, 'org-1', { asOfDate: '2026-12-01', customerId: 'c-1' });
		expect(filtersSeen).toEqual([{ organizationId: 'org-1', customerId: 'c-1' }]);
		expect(rows.map((r) => r.invoiceCode)).toEqual(['INV/inv-2', 'INV/inv-1']);
		expect(rows[0]).toMatchObject({ customerName: 'Customer of inv-2', daysOverdue: 47, bucket: 'd31_60', outstandingAmount: 200_000_00 });
		expect(audit.entries[0]).toMatchObject({ targetId: 'receivables', meta: { list: 'receivables', rows: 2 } });
	});

	test('an open item without its invoice keeps empty cells', async () => {
		const { service } = serviceWith([item(4, null, 10_000, null)]);
		const [row] = await service.exportOpenItems(actor, 'org-1', { asOfDate: '2026-12-01' });
		expect(row).toMatchObject({ invoiceCode: null, customerName: null, bucket: 'current' });
	});

	test('columns translate the bucket and show whole rupiah', async () => {
		const { service } = serviceWith([item(2, '2026-10-15', 200_000_00)]);
		const rows = await service.exportOpenItems(actor, 'org-1', { asOfDate: '2026-12-01' });
		const [header, row] = await sheetRows(await listWorkbook('Receivables', RECEIVABLE_EXPORT_COLUMNS, rows, idT));
		expect(header![0]).toBe('Faktur');
		expect(row![5]).toBe('31–60 hari');
		expect(row![6]).toBe(200_000);
	});
});

describe('financial report PDF with the letterhead (M12-16, KF-R6)', () => {
	// CI has no PDF_RENDER_BASE_URL / WEB_ADMIN_URL while a developer's .env
	// usually does: pin one so the printed URL is absolute in both.
	const savedRenderBaseUrl = appConfig.pdf.renderBaseUrl;
	beforeAll(() => {
		appConfig.pdf.renderBaseUrl = 'http://print.test/';
	});
	afterAll(() => {
		appConfig.pdf.renderBaseUrl = savedRenderBaseUrl;
	});

	const reports = {
		profitAndLoss: async (_ctx: unknown, startDate: string, endDate: string) => ({ startDate, endDate, netIncome: 1 }),
		balanceSheet: async (_ctx: unknown, asOfDate: string) => ({ asOfDate, totalAssets: 2 }),
		cashFlow: async (_ctx: unknown, startDate: string, endDate: string) => ({ startDate, endDate, netChangeInCash: 3 }),
	};
	const company = { get: async () => ({ legalName: 'PT Entragate' }) };

	function serviceWith(configured: boolean, audit = auditDouble()) {
		const urls: string[] = [];
		const renderer = {
			configured,
			render: async (url: string) => {
				urls.push(url);
				return new Uint8Array([37, 80, 68, 70]);
			},
		};
		const service = new FinancialReportExportService(reports as never, company as never, renderer, audit.writer as never, runner as never);
		return { service, urls, audit };
	}

	test('without Chromium the PDF answers 503 and nothing is audited', async () => {
		const { service, audit } = serviceWith(false);
		const error = await service.pdf(actor, 'org-1', 'balance-sheet', { asOfDate: '2026-11-30' }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ReportPdfUnavailableError);
		expect((error as ReportPdfUnavailableError).status).toBe(503);
		expect(audit.entries).toHaveLength(0);
	});

	test('prints the web-admin print view with org, dates and a token, then audits the download', async () => {
		const { service, urls, audit } = serviceWith(true);
		const bytes = await service.pdf(actor, 'org-1', 'profit-and-loss', { startDate: '2026-11-01', endDate: '2026-11-30' });
		expect(bytes[0]).toBe(37);
		const url = new URL(urls[0]!);
		expect(url.pathname).toBe('/print/financial-reports/profit-and-loss');
		expect(url.searchParams.get('org')).toBe('org-1');
		expect(url.searchParams.get('startDate')).toBe('2026-11-01');
		expect(url.searchParams.get('token')).toBeTruthy();
		expect(audit.entries[0]).toMatchObject({ targetId: 'report-profit-and-loss', meta: { filters: { format: 'pdf' } } });
	});

	test('the print data needs the token minted for that report, organization and dates', async () => {
		const { service, urls } = serviceWith(true);
		await service.pdf(actor, 'org-1', 'cash-flow', { startDate: '2026-11-01', endDate: '2026-11-30' });
		const token = new URL(urls[0]!).searchParams.get('token')!;
		const params = { startDate: '2026-11-01', endDate: '2026-11-30' };
		const data = await service.renderData('cash-flow', 'org-1', params, token);
		expect(data).toMatchObject({ kind: 'cash-flow', report: { netChangeInCash: 3 }, profile: { legalName: 'PT Entragate' } });
		// Another organization, other dates or another report: no data.
		expect(await service.renderData('cash-flow', 'org-2', params, token)).toBeNull();
		expect(await service.renderData('cash-flow', 'org-1', { ...params, endDate: '2026-12-31' }, token)).toBeNull();
		expect(await service.renderData('profit-and-loss', 'org-1', params, token)).toBeNull();
		expect(await service.renderData('cash-flow', 'org-1', params, 'garbage')).toBeNull();
	});

	test('a balance sheet token only opens the balance sheet', async () => {
		const { service } = serviceWith(true);
		const token = createRenderToken('financial-report', 'balance-sheet|org-1|2026-11-30');
		expect(await service.renderData('balance-sheet', 'org-1', { asOfDate: '2026-11-30' }, token)).toMatchObject({
			report: { asOfDate: '2026-11-30' },
		});
		const plToken = createRenderToken('financial-report', 'profit-and-loss|org-1|2026-11-30');
		expect(await service.renderData('profit-and-loss', 'org-1', { asOfDate: '2026-11-30' }, plToken)).toBeNull();
	});

	test('a CSV download is audited with its format', async () => {
		const { service, audit } = serviceWith(false);
		await service.recordCsv(actor, 'org-1', 'balance-sheet', { asOfDate: '2026-11-30' });
		expect(audit.entries[0]).toMatchObject({ targetId: 'report-balance-sheet', meta: { rows: 1, filters: { asOfDate: '2026-11-30', format: 'csv' } } });
	});
});
