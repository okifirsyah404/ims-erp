import { createFileRoute } from '@tanstack/react-router';

import { ProfitSharingSettingsPage } from '@/components/investor/profit-sharing-settings-page';

/** `/finance/investors/profit-sharing/settings` - versioned profit-sharing settings (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/profit-sharing/settings/')({
	component: ProfitSharingSettingsPage,
});
