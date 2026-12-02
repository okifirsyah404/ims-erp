import { createFileRoute } from '@tanstack/react-router';

import { ProfitSharingPage } from '@/components/investor/profit-sharing-page';

/** `/finance/investors/profit-sharing` - profit-sharing periods (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/profit-sharing/')({
	component: ProfitSharingPage,
});
