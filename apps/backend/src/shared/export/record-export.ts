import { inTransaction, type ITransactionRunner } from '@providers/database/transaction-runner';
import type { AuditWriter, TAuditActor } from '@shared/audit';

/**
 * Writes the `export.performed` audit entry of a list export (OA6, P7-1):
 * which list, how many rows and with which filters, never the content. The
 * entry is mandatory (P7-1, OA5 b): it is written in a transaction and a
 * failed write fails the export. Without a runner (unit tests built by hand)
 * it falls back to the optional path.
 */
export async function recordExport(
	audit: Pick<AuditWriter, 'record' | 'recordInTx'> | undefined,
	transactions: ITransactionRunner | undefined,
	input: { actor: TAuditActor; list: string; rows: number; organizationId: string | null; filters: Record<string, unknown> },
): Promise<void> {
	if (!audit) return;
	const entry = {
		actor: input.actor,
		action: 'export.performed' as const,
		targetType: 'export' as const,
		targetId: input.list,
		organizationId: input.organizationId,
		meta: { list: input.list, rows: input.rows, filters: input.filters },
	};
	await inTransaction(transactions, (tx) => (tx ? audit.recordInTx(entry, tx) : audit.record(entry)));
}
