import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import type { TLead } from '@/lib/lead-api';

/**
 * Confirms converting a lead. The customer already exists on the lead
 * (customer-first, DB-4), so this only marks the lead won.
 */
export function ConvertLeadDialog({
	lead,
	submitting,
	onClose,
	onConvert,
}: {
	lead: TLead;
	submitting: boolean;
	onClose: () => void;
	onConvert: () => void;
}) {
	const { t } = useTranslation(['crm', 'common']);
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-lg'>
				<DialogHeader>
					<DialogTitle>{t('crm:convert.title')}</DialogTitle>
					<DialogDescription>
						{t('crm:convert.customerFirst', { name: lead.customer?.name ?? '' })}
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='button' disabled={submitting} onClick={onConvert}>
						{submitting ? t('common:action.saving') : t('crm:leads.convert')}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
