import type { TExportColumn } from '@shared/export/list-export';
import type { TReceivableExportRow } from '../services/receivable-export.service';

/** Columns of the receivables export (M12-16): one row per open invoice. */
export const RECEIVABLE_EXPORT_COLUMNS: readonly TExportColumn<TReceivableExportRow>[] = [
	{ header: 'export.column.invoice', value: (row) => row.invoiceCode, width: 22 },
	{ header: 'export.column.customer', value: (row) => row.customerName, width: 32 },
	{ header: 'export.column.issueDate', value: (row) => row.invoiceDate, width: 14 },
	{ header: 'export.column.dueDate', value: (row) => row.dueDate, width: 14 },
	{ header: 'export.column.daysOverdue', value: (row) => row.daysOverdue, width: 14 },
	{ header: 'export.column.agingBucket', value: (row) => row.bucket, labels: 'finance:aging.bucket', width: 16 },
	{ header: 'export.column.outstandingTotal', value: (row) => row.outstandingAmount, money: true, width: 18 },
];
