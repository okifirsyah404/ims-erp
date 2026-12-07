import { inject, injectable } from 'tsyringe';
import type { TTx } from '@drizzle/types';
import { currentApiKeyId } from '@http/request-context';
import { pinoLogger } from '@providers/logger/logger';
import { AUDIT_REPOSITORY_TOKEN } from '../constants/di';
import type {
	IAuditRepository,
	TAuditEntry,
} from '../contracts/audit.repository.interface';

export type { TAuditEntry };

/**
 * Append-only audit writer for every audited domain.
 *
 * @remarks
 * Two write paths (P7-1, OA5):
 *
 * - {@link record} - fire-and-forget: callers never block on audit
 *   persistence, and an audit failure is logged, never thrown into the
 *   business flow. Member role changes, member removal and account
 *   activation/deactivation use this path (OA5/OA6 revision 2026-11-29).
 * - {@link recordInTx} - mandatory: written on the caller's transaction and
 *   throws on failure, so a failed audit write rolls the business change
 *   back. Used for self-approvals (`meta.self_approved`, P7-3) and exports
 *   (M12-16).
 *
 * Persistence goes through {@link IAuditRepository} — this service holds no
 * Drizzle handle and issues no SQL. Every entry carries the personal API key of
 * the request, if any (ADR-0034, BE-5-3), taken from the request context.
 */
@injectable()
export class AuditService {
	constructor(
		@inject(AUDIT_REPOSITORY_TOKEN)
		private readonly repository: IAuditRepository,
	) {}

	/**
	 * Writes one entry. Never throws - audit failures are logged and
	 * swallowed so they cannot fail the guarded business operation.
	 */
	async record(entry: TAuditEntry): Promise<void> {
		try {
			await this.repository.insert(withApiKey(entry));
		} catch (error) {
			pinoLogger.error(
				{ err: error, action: entry.action },
				'audit write failed',
			);
		}
	}

	/**
	 * Writes one mandatory entry on the caller's transaction.
	 *
	 * @param tx - The transaction holding the business change
	 * @throws The repository error, unchanged, so the transaction aborts
	 */
	async recordInTx(entry: TAuditEntry, tx: TTx): Promise<void> {
		await this.repository.insert(withApiKey(entry), tx);
	}
}

/** The entry with the request's API key unless the caller already set one. */
function withApiKey(entry: TAuditEntry): TAuditEntry {
	return entry.apiKeyId !== undefined ? entry : { ...entry, apiKeyId: currentApiKeyId() };
}
