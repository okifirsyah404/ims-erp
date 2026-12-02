import { createFileRoute } from '@tanstack/react-router';

import { InvestorRequestsPage } from '@/components/investor/investor-requests-page';

/** `/finance/investors/requests` - portal requests waiting for the owner (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/requests/')({
	component: InvestorRequestsPage,
});
