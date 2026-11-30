import { useTranslation } from 'react-i18next';
import { useConfirm } from '@/components/confirm-dialog';
import { useActiveOrganizationId } from './use-active-organization';
import { useCallerOrgRoles } from './use-caller-org-roles';

/** The documents the K1 confirmation can name. */
export type TSelfApprovalDocument =
	| 'purchaseRequest'
	| 'purchaseOrder'
	| 'purchaseReturn'
	| 'quotation'
	| 'salesReturn'
	| 'leave'
	| 'overtime'
	| 'stockAdjustment'
	// M09-7 (OB9): employee advances and their settlements.
	| 'advance'
	| 'settlement';

/**
 * K1 maker-checker on the approval buttons (P7-3, ADR-0006 item 6): the
 * creator of a document may approve it only as the owner, after confirming
 * that the approval is recorded in the audit log.
 *
 * @remarks
 * UX only: the server applies the same rule and writes the audit row. The
 * owner check reads the caller's membership roles in the active
 * organization (never the global admin role).
 */
export function useSelfApproval() {
	const { t } = useTranslation(['common']);
	const confirm = useConfirm();
	const { callerRoles } = useCallerOrgRoles(useActiveOrganizationId());
	const isOwner = callerRoles.includes('owner');
	return {
		isOwner,
		/** The creator is not the owner: the approve/reject buttons stay hidden. */
		blocked: (own: boolean) => own && !isOwner,
		/** Before approving: asks the K1 confirmation for one's own document; resolves whether to go on. */
		confirmOwn: async (own: boolean, document: TSelfApprovalDocument): Promise<boolean> =>
			!own ||
			confirm({
				title: t('common:approval.selfTitle'),
				description: t('common:approval.selfDescription', { document: t(`common:approval.document.${document}`) }),
				confirmLabel: t('common:approval.selfConfirm'),
			}),
	};
}
