import type { TExportColumn } from '@shared/export/list-export';
import type { TAdminAudit } from '../contracts/audit.contract';

/** Jakarta wall time `YYYY-MM-DD HH:mm:ss` of an audit entry. */
function jakartaTime(at: Date): string {
	return new Intl.DateTimeFormat('sv-SE', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	}).format(at);
}

/**
 * Columns of the audit log export (M12-16, OA6): what the Audit Log screen
 * shows, with the time in Asia/Jakarta and the metadata as JSON text.
 */
export const AUDIT_EXPORT_COLUMNS: readonly TExportColumn<TAdminAudit>[] = [
	{ header: 'export.column.time', value: (row) => jakartaTime(new Date(row.createdAt)), width: 20 },
	{ header: 'export.column.actor', value: (row) => row.actorEmail ?? row.actorUserId ?? 'system', width: 30 },
	{ header: 'export.column.action', value: (row) => row.action, labels: 'admin:audit.actions', width: 28 },
	{ header: 'export.column.target', value: (row) => row.targetType, width: 18 },
	{ header: 'export.column.targetId', value: (row) => row.targetId, width: 38 },
	{ header: 'export.column.ipAddress', value: (row) => row.ipAddress, width: 16 },
	{ header: 'export.column.details', value: (row) => (row.meta ? JSON.stringify(row.meta) : null), width: 60 },
];
