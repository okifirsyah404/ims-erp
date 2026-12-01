import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useConfirm } from '@/components/confirm-dialog';
import type { TTravelLineFields } from '@/lib/finance-api';

/** Number of lines above the travel cost limit (M09-19, BP-4). */
export const countOverLimit = (items: TTravelLineFields[]) => items.filter((item) => item.isOverLimit).length;

/**
 * Before approving a claim or settlement: when any line is over the travel
 * limit, asks for a confirmation naming how many; resolves whether to go on.
 */
export function useConfirmOverLimit() {
	const { t } = useTranslation(['finance']);
	const confirm = useConfirm();
	return useCallback(
		async (items: TTravelLineFields[], confirmLabel: string): Promise<boolean> => {
			const lines = countOverLimit(items);
			return (
				lines === 0 ||
				confirm({
					title: t('finance:travel.approveOverLimitTitle'),
					description: t('finance:travel.approveOverLimitDescription', { lines }),
					confirmLabel,
				})
			);
		},
		[confirm, t],
	);
}
