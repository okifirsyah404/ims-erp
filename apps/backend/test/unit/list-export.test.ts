import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import type { TPaginationResult } from '@ims-erp/common';
import { CustomerService } from '../../src/app/customer/services/customer.service';
import { EmployeeService } from '../../src/app/human-resource/services/employee.service';
import { InvoiceService } from '../../src/app/sale/services/invoice.service';
import { CUSTOMER_EXPORT_COLUMNS } from '../../src/app/customer/utils/customer-export-columns';
import { EMPLOYEE_EXPORT_COLUMNS } from '../../src/app/human-resource/utils/employee-export-columns';
import { INVOICE_EXPORT_COLUMNS } from '../../src/app/sale/utils/invoice-export-columns';
import {
	collectPages,
	dayOf,
	EXPORT_ROW_LIMIT,
	exportDate,
	listWorkbook,
	type TExportColumn,
	xlsxDownload,
} from '../../src/shared/export/list-export';
import { recordExport } from '../../src/shared/export/record-export';
import type { TAuditWriterInput } from '../../src/shared/audit';

/** A paginated source of `total` numbered rows. */
function source(total: number) {
	const calls: number[] = [];
	const fetchPage = async (page: number, limit: number): Promise<TPaginationResult<{ n: number }>> => {
		calls.push(page);
		const start = (page - 1) * limit;
		const data = Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, i) => ({ n: start + i + 1 }));
		return { data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } } as TPaginationResult<{ n: number }>;
	};
	return { calls, fetchPage };
}

/** An audit writer double that records which path was taken. */
function auditDouble(fail = false) {
	const entries: { path: 'record' | 'tx'; entry: TAuditWriterInput }[] = [];
	return {
		entries,
		writer: {
			record: async (entry: TAuditWriterInput) => {
				entries.push({ path: 'record', entry });
			},
			recordInTx: async (entry: TAuditWriterInput) => {
				if (fail) throw new Error('audit insert failed');
				entries.push({ path: 'tx', entry });
			},
		},
	};
}

const runner = { run: <T>(work: (tx: never) => Promise<T>) => work({} as never) };
const actor = { userId: 'u-1', email: 'finance@example.test' };

describe('list export helpers (M12-16-D)', () => {
	test('collectPages reads every page', async () => {
		const { calls, fetchPage } = source(250);
		const rows = await collectPages(fetchPage);
		expect(rows).toHaveLength(250);
		expect(calls).toEqual([1, 2, 3]);
	});

	test('collectPages stops at the export limit', async () => {
		const { fetchPage } = source(EXPORT_ROW_LIMIT + 300);
		const rows = await collectPages(fetchPage);
		expect(rows).toHaveLength(EXPORT_ROW_LIMIT);
	});

	test('collectPages returns nothing for an empty list', async () => {
		const { calls, fetchPage } = source(0);
		expect(await collectPages(fetchPage)).toEqual([]);
		expect(calls).toEqual([1]);
	});

	test('listWorkbook writes translated headers and money as rupiah', async () => {
		const columns: TExportColumn<{ code: string; total: number; note: string | null }>[] = [
			{ header: 'export.column.code', value: (row) => row.code },
			{ header: 'export.column.grandTotal', value: (row) => row.total, money: true },
			{ header: 'export.column.status', value: (row) => row.note },
		];
		const bytes = await listWorkbook('Invoices', columns, [{ code: 'INV-1', total: 1_250_000_00, note: null }], (key) => `T(${key})`);
		const workbook = new ExcelJS.Workbook();
		await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
		const sheet = workbook.getWorksheet('Invoices')!;
		expect(sheet.getRow(1).values).toEqual([undefined, 'T(api:export.column.code)', 'T(api:export.column.grandTotal)', 'T(api:export.column.status)']);
		expect(sheet.getRow(2).getCell(1).value).toBe('INV-1');
		expect(sheet.getRow(2).getCell(2).value).toBe(1_250_000);
		expect(sheet.getRow(2).getCell(3).value).toBe('');
		expect(sheet.getColumn(2).numFmt).toBe('#,##0');
	});

	test('vocabulary codes show their translated label; unknown codes stay raw', async () => {
		const columns: TExportColumn<{ status: string }>[] = [{ header: 'export.column.status', value: (row) => row.status, labels: 'finance:status' }];
		const labels: Record<string, string> = { 'finance:status.paid': 'Lunas' };
		// i18next returns the key itself (without namespace) for a missing key.
		const t = (key: string) => labels[key] ?? key.replace(/^w+:/, '');
		const bytes = await listWorkbook('Invoices', columns, [{ status: 'paid' }, { status: 'overdue' }], t);
		const workbook = new ExcelJS.Workbook();
		await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
		const sheet = workbook.getWorksheet('Invoices')!;
		expect(sheet.getRow(2).getCell(1).value).toBe('Lunas');
		expect(sheet.getRow(3).getCell(1).value).toBe('overdue');
	});

	test('xlsxDownload names the file by list and date', () => {
		const response = xlsxDownload(new Uint8Array([1]), 'invoices', '2026-11-29');
		expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="invoices-2026-11-29.xlsx"');
		expect(response.headers.get('Content-Type')).toContain('spreadsheetml');
	});

	test('exportDate uses the Jakarta business date', () => {
		// 2026-11-29 18:30 UTC is already 30 November in Jakarta (UTC+7).
		expect(exportDate(new Date('2026-11-29T18:30:00Z'))).toBe('2026-11-30');
		expect(dayOf('2026-01-05T10:00:00.000Z')).toBe('2026-01-05');
		expect(dayOf(null)).toBeNull();
	});

	test('dayOf reads a Date in Jakarta (U-14: the employee export failed on Date.slice)', () => {
		// Jakarta midnight of 2026-03-01 is 2026-02-28T17:00Z.
		expect(dayOf(new Date('2026-02-28T17:00:00.000Z'))).toBe('2026-03-01');
		expect(dayOf('2026-02-28T17:00:00.000Z')).toBe('2026-03-01');
		expect(dayOf('2026-03-01')).toBe('2026-03-01');
	});

	test('employee columns accept the Date the service actually returns', () => {
		const hire = EMPLOYEE_EXPORT_COLUMNS.find((column) => column.header === 'export.column.hireDate');
		const row = { hireDate: new Date('2026-02-28T17:00:00.000Z') } as unknown as Parameters<NonNullable<typeof hire>['value']>[0];
		expect(hire?.value(row)).toBe('2026-03-01');
	});

	test('employee columns never carry identity numbers', () => {
		const headers = EMPLOYEE_EXPORT_COLUMNS.map((column) => column.header);
		expect(headers.some((header) => /nik|national|tax|bpjs/i.test(header))).toBe(false);
	});
});

describe('export audit (P7-1 mandatory path)', () => {
	test('writes export.performed on the transaction', async () => {
		const audit = auditDouble();
		await recordExport(audit.writer, runner, { actor, list: 'invoices', rows: 3, organizationId: 'org-1', filters: { status: 'paid' } });
		expect(audit.entries).toEqual([
			{
				path: 'tx',
				entry: {
					actor,
					action: 'export.performed',
					targetType: 'export',
					targetId: 'invoices',
					organizationId: 'org-1',
					meta: { list: 'invoices', rows: 3, filters: { status: 'paid' } },
				},
			},
		]);
	});

	test('a failed audit write fails the export', async () => {
		const audit = auditDouble(true);
		await expect(
			recordExport(audit.writer, runner, { actor, list: 'customers', rows: 1, organizationId: 'org-1', filters: {} }),
		).rejects.toThrow('audit insert failed');
	});

	test('without a runner it falls back to the optional path', async () => {
		const audit = auditDouble();
		await recordExport(audit.writer, undefined, { actor, list: 'employees', rows: 0, organizationId: null, filters: {} });
		expect(audit.entries[0]?.path).toBe('record');
	});
});

/** A service instance with only the fields an export touches. */
function bare<T extends object>(proto: T, fields: Record<string, unknown>): T {
	return Object.assign(Object.create(proto), fields);
}

describe('module exports reuse the list with its filters', () => {
	test('customers: every page, filters audited', async () => {
		const audit = auditDouble();
		const requests: unknown[] = [];
		const service = bare(CustomerService.prototype, { audit: audit.writer, transactions: runner });
		service.listCustomers = async (request) => {
			requests.push(request);
			return { data: [{ code: 'CUS-1' }], meta: { page: 1, limit: 100, total: 1, totalPages: 1 } } as never;
		};
		const rows = await service.exportCustomers(actor, 'org-1', { search: 'budi' } as never);
		expect(rows).toHaveLength(1);
		expect(requests).toEqual([{ search: 'budi', page: 1, limit: 100 }]);
		expect(audit.entries[0]?.entry.meta).toEqual({ list: 'customers', rows: 1, filters: { search: 'budi' } });
		expect(CUSTOMER_EXPORT_COLUMNS[0]?.value({ code: 'CUS-1' } as never)).toBe('CUS-1');
	});

	test('invoices: the organization scopes the list and is not a filter', async () => {
		const audit = auditDouble();
		const requests: unknown[] = [];
		const service = bare(InvoiceService.prototype, { audit: audit.writer, transactions: runner });
		service.list = async (request) => {
			requests.push(request);
			return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } } as never;
		};
		await service.exportInvoices(actor, { organizationId: 'org-1', status: 'overdue' } as never);
		expect(requests).toEqual([{ organizationId: 'org-1', status: 'overdue', page: 1, limit: 100 }]);
		expect(audit.entries[0]?.entry).toMatchObject({ organizationId: 'org-1', meta: { filters: { status: 'overdue' } } });
		expect(INVOICE_EXPORT_COLUMNS.find((column) => column.header === 'export.column.grandTotal')?.money).toBe(true);
	});

	test('employees: the caller context (masking) is passed to the list', async () => {
		const audit = auditDouble();
		const contexts: unknown[] = [];
		const service = bare(EmployeeService.prototype, { audit: audit.writer, transactions: runner });
		service.list = async (ctx) => {
			contexts.push(ctx);
			return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } } as never;
		};
		const ctx = { actor, organizationId: 'org-1', isPlatformAdmin: false, canManage: true, canReadPrivate: false };
		await service.exportEmployees(ctx, { scope: 'all' } as never);
		expect(contexts).toEqual([ctx]);
		expect(audit.entries[0]?.entry).toMatchObject({ targetId: 'employees', organizationId: 'org-1' });
	});
});
