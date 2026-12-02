import { createFileRoute } from '@tanstack/react-router';

import { InvestorReportsPage } from '@/components/investor/investor-reports-page';

/** `/finance/investors/reports` - yearly investor reports (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/reports/')({
	component: InvestorReportsPage,
});
