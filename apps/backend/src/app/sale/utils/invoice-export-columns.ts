import type { TInvoiceSelect } from '@drizzle/schemas/sale.schema';
import type { TExportColumn } from '@shared/export/list-export';

/** Columns of the invoice list export (M12-16-D); amounts in rupiah. */
export const INVOICE_EXPORT_COLUMNS: readonly TExportColumn<TInvoiceSelect>[] = [
	{ header: 'export.column.code', value: (row) => row.code, width: 20 },
	{ header: 'export.column.issueDate', value: (row) => row.issueDate, width: 14 },
	{ header: 'export.column.dueDate', value: (row) => row.dueDate, width: 14 },
	{ header: 'export.column.customer', value: (row) => row.customerSnapshot?.name, width: 30 },
	{ header: 'export.column.status', value: (row) => row.status, labels: 'finance:status', width: 16 },
	{ header: 'export.column.grandTotal', value: (row) => row.grandTotal, money: true, width: 18 },
	{ header: 'export.column.paidTotal', value: (row) => row.paidTotal, money: true, width: 18 },
	{ header: 'export.column.outstandingTotal', value: (row) => row.outstandingTotal, money: true, width: 18 },
];
