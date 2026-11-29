import { dayOf, type TExportColumn } from '@shared/export/list-export';
import type { TEmployeeDto } from '../contracts/hr.contract';

/**
 * Columns of the employee list export (M12-16-D). Identity numbers (NIK,
 * NPWP, BPJS) are never exported, whatever the caller's private-data grant.
 */
export const EMPLOYEE_EXPORT_COLUMNS: readonly TExportColumn<TEmployeeDto>[] = [
	{ header: 'export.column.code', value: (row) => row.employeeCode, width: 16 },
	{ header: 'export.column.name', value: (row) => row.fullName, width: 30 },
	{ header: 'export.column.email', value: (row) => row.email, width: 30 },
	{ header: 'export.column.phone', value: (row) => row.phone, width: 18 },
	{ header: 'export.column.employmentType', value: (row) => row.employmentType, labels: 'hr:employmentType', width: 18 },
	{ header: 'export.column.workType', value: (row) => row.workType, labels: 'hr:workType', width: 14 },
	{ header: 'export.column.status', value: (row) => row.employmentStatus, labels: 'hr:status', width: 14 },
	{ header: 'export.column.hireDate', value: (row) => dayOf(row.hireDate), width: 14 },
];
