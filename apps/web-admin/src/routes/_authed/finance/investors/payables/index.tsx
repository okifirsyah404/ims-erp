import { createFileRoute } from '@tanstack/react-router';

import { InvestorPayablesPage } from '@/components/investor/investor-payables-page';

/** `/finance/investors/payables` - investor payouts finance pays (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/payables/')({
	component: InvestorPayablesPage,
});
