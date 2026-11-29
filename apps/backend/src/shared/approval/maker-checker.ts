/**
 * The shared maker-checker rule (K1, ADR-0006 item 6 as amended by P7-2).
 *
 * @remarks
 * - Someone other than the document's creator approves it: allowed, the
 *   module's normal path.
 * - The creator approves their own document: allowed only when their
 *   membership role in the resolved organization includes `owner`; the
 *   service then writes the `*.approved` audit row with
 *   `meta.self_approved = true` on the approval's transaction
 *   (`AuditWriter.recordInTx`, P7-1), so the approval never succeeds
 *   unaudited.
 * - Anyone else approving their own document: refused; the service throws
 *   its module's domain error.
 * - A manual journal entry is always approved by a second person (K1a), the
 *   owner included.
 *
 * Pure: the caller passes the creator id and the approver's organization
 * roles (from the guard-resolved membership, never from client input).
 */

/** The membership role that may approve its own documents (K1). */
export const OWNER_ROLE = 'owner';

/** Who is approving: the user and their roles in the resolved organization. */
export type TApprover = { userId: string; roles: readonly string[] };

/** `other`: a second person; `self`: the owner approving their own document; `refused`: blocked. */
export type TMakerCheckerVerdict = 'other' | 'self' | 'refused';

export function decideMakerChecker(input: {
	/** The document's creator (null when unknown: treated as someone else). */
	makerUserId: string | null | undefined;
	approver: TApprover;
	/** K1a: a manual journal has no owner exception. */
	manualJournal?: boolean;
}): TMakerCheckerVerdict {
	if (!input.makerUserId || input.makerUserId !== input.approver.userId) return 'other';
	if (input.manualJournal) return 'refused';
	return input.approver.roles.includes(OWNER_ROLE) ? 'self' : 'refused';
}
