/**
 * Shared audit plumbing for every module that records audited events.
 *
 * @remarks
 * A thin adapter over the audit module's {@link AuditService}: the module
 * services construct entries, this helper fills the boilerplate (actor
 * fields, request context). Master-data entries carry before/after snapshots
 * in `meta` (hardening plan D3).
 *
 * Two paths (P7-1): {@link AuditWriter.record} never throws (optional
 * events); {@link AuditWriter.recordInTx} writes on the caller's transaction
 * and throws, so a failed audit aborts the business change (self-approvals,
 * exports).
 *
 * Each module registers its own instance under its own token so the token
 * never crosses a module boundary; the class lives here only because many
 * modules need the identical adapter (ADR-0026).
 */
import type { AuditAction, TAuditTargetType } from '@app/audit/contracts/audit.repository.interface';
import type { AuditService } from '@app/audit/services/audit.service';
import type { TTx } from '@drizzle/types';
import type { TAuditActor } from './actor';

/** One entry as module services describe it. */
export type TAuditWriterInput = {
	actor: TAuditActor;
	action: AuditAction;
	targetType: TAuditTargetType;
	targetId: string;
	organizationId?: string | null;
	meta?: Record<string, unknown>;
};

/** Adapter bundling an {@link AuditService} with entry-building helpers. */
export class AuditWriter {
	constructor(private readonly audit: AuditService) {}

	/** Writes one optional entry; never throws. */
	async record(input: TAuditWriterInput): Promise<void> {
		await this.audit.record(AuditWriter.toEntry(input));
	}

	/**
	 * Writes one mandatory entry on the caller's transaction.
	 *
	 * @param tx - The transaction holding the business change
	 * @throws When the audit row cannot be written; the caller's transaction
	 * then rolls back (OA5 b)
	 */
	async recordInTx(input: TAuditWriterInput, tx: TTx): Promise<void> {
		await this.audit.recordInTx(AuditWriter.toEntry(input), tx);
	}

	/** Builds a before/after snapshot for a master-data update. */
	static snapshot(
		before: Record<string, unknown>,
		after: Record<string, unknown>,
	): Record<string, unknown> {
		return {
			before,
			after,
			changed: Object.keys(after).filter(
				(key) => before[key] !== after[key],
			),
		};
	}

	/**
	 * Marks an approval made by the document's own creator (OA7 form a, K1).
	 *
	 * @remarks
	 * The action stays the ordinary `*.approved`; only `meta.self_approved`
	 * tells a self-approval apart, so the audit log filters it by meta, not
	 * by a second action.
	 */
	static selfApproved(meta: Record<string, unknown> = {}): Record<string, unknown> {
		return { ...meta, self_approved: true };
	}

	private static toEntry(input: TAuditWriterInput) {
		return {
			actorUserId: input.actor.userId,
			actorEmail: input.actor.email ?? null,
			action: input.action,
			targetType: input.targetType,
			targetId: input.targetId,
			organizationId: input.organizationId ?? null,
			meta: input.meta,
			request: {
				ip: input.actor.ip ?? null,
				userAgent: input.actor.userAgent ?? null,
			},
		};
	}
}
