import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { okPaginated } from '@http/response';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import { auditQuerySchema } from '../contracts/audit.contract';
import { AUDIT_QUERY_SERVICE_TOKEN } from '../constants/di';
import type { AuditQueryService } from '../services/audit-query.service';
import { AUDIT_EXPORT_COLUMNS } from '../utils/audit-export-columns';

/**
 * Read-only HTTP surface over the audit ledger.
 *
 * @remarks
 * `GET /admin/audit` lists, `GET /admin/audit/export` downloads the same
 * filtered list as `.xlsx` (M12-16, `audit_log:export`). Writes are never
 * exposed over HTTP — each module's own service records the entries for its
 * actions; the export appends only its own `export.performed` entry.
 *
 * Sits under the `/admin` prefix alongside the other administration
 * surfaces, and rides the `erp` guard so the caller needs a validated
 * organization context plus `audit_log:read`.
 */
export class AuditController {
	/**
	 * Builds the Elysia plugin mounting the audit read route.
	 *
	 * @returns An Elysia instance with `/admin/audit` mounted
	 */
	static plugin() {
		const auditQuery = container.resolve<AuditQueryService>(
			AUDIT_QUERY_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'audit',
			prefix: '/admin',
			tags: ['Audit'],
			guards: 'erp',
		})
			.get(
				'/audit',
				async ({ query }) =>
					okPaginated(await auditQuery.list(auditQuerySchema.parse(query))),
				{ erp: { permission: ['audit_log:read'] } },
			)
			.get(
				'/audit/export',
				async ({ query, erp, request }) => {
					const { page: _page, limit: _limit, ...filters } = auditQuerySchema.parse(query);
					const rows = await auditQuery.exportEntries(
						{
							userId: erp.session.user.id,
							email: erp.session.user.email,
							ip: request.headers.get('x-forwarded-for'),
							userAgent: request.headers.get('user-agent'),
						},
						erp.organizationId,
						filters,
					);
					const bytes = await listWorkbook('Audit log', AUDIT_EXPORT_COLUMNS, rows, exportTranslator(request.headers));
					return xlsxDownload(bytes, 'audit-log', exportDate());
				},
				{
					erp: { permission: ['audit_log:export'] },
					detail: {
						description:
							'M12-16: the audit log with the same filters as an .xlsx file (up to 5000 rows, newest first, time in Asia/Jakarta). Audited as export.performed; a failed audit write fails the export.',
					},
				},
			);
	}
}
