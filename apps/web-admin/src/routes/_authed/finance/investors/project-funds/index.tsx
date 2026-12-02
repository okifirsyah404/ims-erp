import { createFileRoute } from '@tanstack/react-router';

import { InvestorProjectFundsPage } from '@/components/investor/investor-project-funds-page';

/** `/finance/investors/project-funds` - project funds and their settlements (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/project-funds/')({
	component: InvestorProjectFundsPage,
});
