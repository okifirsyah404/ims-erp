import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';

/** Where on the website a marked field shows up (literal keys keep the dead-key guard honest). */
const WHERE = {
	name: 'website.where.name',
	category: 'website.where.category',
	price: 'website.where.price',
	photos: 'website.where.photos',
	specification: 'website.where.specification',
	categoryCard: 'website.where.categoryCard',
} as const;

export type TWebsiteFieldWhere = keyof typeof WHERE;

/**
 * ERP-0333 (WP-8): marks a product or category field that the public website
 * and the customer portal read, so whoever fills the form knows the text is
 * public. Placed inside a field label; `where` names the spot on the website
 * (shown as the tooltip and read by screen readers).
 */
export function WebsiteFieldBadge({ where }: { where?: TWebsiteFieldWhere }) {
	const { t } = useTranslation('integrations');
	const label = where ? t('website.badgeWhere', { where: t(WHERE[where]) }) : t('website.badgeHint');
	return (
		<Badge variant='secondary' className='ml-1 gap-1 font-normal' title={label} aria-label={label}>
			<Globe aria-hidden='true' className='size-3' />
			{t('website.badge')}
		</Badge>
	);
}
