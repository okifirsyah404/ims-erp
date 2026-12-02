import { createFileRoute } from '@tanstack/react-router';

import { InvestorRegistryPage } from '@/components/investor/investor-registry-page';

/** `/finance/investors/registry` - investor directory (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/registry/')({
	component: InvestorRegistryPage,
});
