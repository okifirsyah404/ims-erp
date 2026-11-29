import type { TExportColumn } from '@shared/export/list-export';
import type { TCustomerPersonRow } from '../services/customer.service';

/** Columns of the customer list export (M12-16-D): what the list screen shows. */
export const CUSTOMER_EXPORT_COLUMNS: readonly TExportColumn<TCustomerPersonRow>[] = [
	{ header: 'export.column.code', value: (row) => row.code, width: 16 },
	{ header: 'export.column.name', value: (row) => row.name, width: 30 },
	{ header: 'export.column.company', value: (row) => row.company?.name, width: 30 },
	{ header: 'export.column.email', value: (row) => row.account?.email, width: 30 },
	{ header: 'export.column.phone', value: (row) => row.phone, width: 18 },
	{ header: 'export.column.type', value: (row) => row.customerType, labels: 'crm:customerType', width: 18 },
	{ header: 'export.column.status', value: (row) => row.status, labels: 'crm:customerStatus', width: 12 },
];
