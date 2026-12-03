import { container } from 'tsyringe';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { okPaginated } from '@http/response';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import { auditQuerySchema } from '../contracts/audit.contract';
import { auditEntrySchema } from '../contracts/audit-response.contract';
import { AUDIT_QUERY_SERVICE_TOKEN } from '../constants/di';
import type { AuditQueryService } from '../services/audit-query.service';
import { AUDIT_EXPORT_COLUMNS } from '../utils/audit-export-columns';

/** Drift guard: the documented `data` schema must equal what the service returns. */
export type TAuditDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<AuditQueryService['list']>>['data'][number], typeof auditEntrySchema>>,
];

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
				{
					erp: { permission: ['audit_log:read'] },
					detail: routeDoc({
						summary: 'List audit log entries',
						description:
							"Read-only, newest first. Filters are ANDed. **Not limited to the caller's organization:** without `organizationId` the list holds entries of every organization plus global and system entries, so the permission is the only gate. Each entry exposes the actor's id and email, the caller's IP address (`x-forwarded-for`) and `User-Agent`, and the action's `meta` payload. The ledger is insert-only: nothing here can change or delete an entry. `audit_log:read` is held by the owner role only.",
						permission: ['audit_log:read'],
						query: auditQuerySchema,
						response: auditEntrySchema,
						paginated: true,
					}),
				},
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
					detail: routeDoc({
						summary: 'Export the audit log as a spreadsheet',
						description:
							"The audit log with the same filters as `GET /admin/audit` (`page` and `limit` are ignored) as an `.xlsx` file: up to 5000 rows, newest first, time in Asia/Jakarta, headers in the request language. Columns: time, actor (email, else user id, else `system`), action, target type, target id, IP address and the `meta` payload as JSON text (the `User-Agent` is not exported). Like the list, it is not limited to the caller's organization unless `organizationId` is given. The export is itself audited: an `export.performed` entry (list `audit-log`, row count, filters, the caller's IP and `User-Agent`) is written BEFORE the file is built, and if that write fails the export fails.",
						permission: ['audit_log:export'],
						query: auditQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The workbook (`audit-log-<date>.xlsx`)',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
					}),
				},
			);
	}
}
