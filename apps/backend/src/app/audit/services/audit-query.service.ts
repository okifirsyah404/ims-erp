import { inject, injectable } from 'tsyringe';
import type { TPaginationResult } from '@ims-erp/common';
import { TRANSACTION_RUNNER_TOKEN, type ITransactionRunner } from '@providers/database/transaction-runner';
import type { AuditWriter, TAuditActor } from '@shared/audit';
import { collectPages } from '@shared/export/list-export';
import { recordExport } from '@shared/export/record-export';
import type { TAdminAudit, TAuditQuery } from '../contracts/audit.contract';
import { AUDIT_EXPORT_WRITER_TOKEN, AUDIT_REPOSITORY_TOKEN } from '../constants/di';
import type { IAuditRepository } from '../contracts/audit.repository.interface';
import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';

/**
 * Read-only view over the audit ledger (phase 4, decision D12).
 *
 * @remarks
 * The audit table is insert-only; this service can only list, filter and
 * export. Nothing here ever mutates an audit row; an export only appends its
 * own `export.performed` entry (M12-16, OA6).
 */
@injectable()
export class AuditQueryService {
	constructor(
		@inject(AUDIT_REPOSITORY_TOKEN)
		private readonly repository: IAuditRepository,
		/** M12-16: the export is itself audited; optional for unit tests built by hand. */
		@inject(AUDIT_EXPORT_WRITER_TOKEN)
		private readonly audit?: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(TRANSACTION_RUNNER_TOKEN)
		private readonly transactions?: ITransactionRunner,
		/** U-3: actor display names, read through the `user` module contract. */
		@inject(EXPORTED_USER_SERVICE_TOKEN)
		private readonly users?: Pick<ExportedUserService, 'summaries'>,
	) {}

	/**
	 * M12-16 (OA6): every entry matching the list filters, newest first, up to
	 * the export limit. Writes `export.performed` (list `audit-log`, row
	 * count, filters) before the file is built; a failed write fails the export.
	 *
	 * @param actor - Who exports, from the session
	 * @param organizationId - The caller's organization, stored on the entry
	 * @param filters - The Audit Log screen filters (paging ignored)
	 */
	async exportEntries(
		actor: TAuditActor,
		organizationId: string | null,
		filters: Omit<TAuditQuery, 'page' | 'limit'>,
	): Promise<TAdminAudit[]> {
		const rows = await collectPages((page, limit) => this.list({ ...filters, page, limit }));
		await recordExport(this.audit, this.transactions, {
			actor,
			list: 'audit-log',
			rows: rows.length,
			organizationId,
			filters,
		});
		return rows;
	}

	/**
	 * Lists audit entries, newest first.
	 *
	 * @param query validated filters (page/limit/action/actor/target/org/range)
	 */
	async list(query: TAuditQuery): Promise<TPaginationResult<TAdminAudit>> {
		const result = await this.repository.paginate({
			action: query.action,
			actorUserId: query.actorUserId,
			targetType: query.targetType,
			organizationId: query.organizationId,
			from: query.from ? new Date(query.from) : undefined,
			to: query.to ? new Date(query.to) : undefined,
			page: query.page,
			limit: query.limit,
		});
		const people = this.users
			? await this.users.summaries(result.data.map((row) => row.actorUserId).filter((id): id is string => !!id))
			: new Map<string, { name: string }>();

		return {
			data: result.data.map((row) => ({
				id: row.id,
				actorUserId: row.actorUserId,
				actorEmail: row.actorEmail,
				actorName: row.actorUserId ? (people.get(row.actorUserId)?.name ?? null) : null,
				action: row.action,
				targetType: row.targetType,
				targetId: row.targetId,
				organizationId: row.organizationId,
				meta: row.meta,
				ipAddress: row.ipAddress,
				userAgent: row.userAgent,
				apiKeyId: row.apiKeyId,
				createdAt: row.createdAt,
			})),
			meta: result.meta,
		};
	}
}
