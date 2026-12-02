import { createFileRoute } from '@tanstack/react-router';

import { InvestorDetailPage } from '@/components/investor/investor-detail-page';

/** `/finance/investors/registry/$investorId` - one investor (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/registry/$investorId/')({
	component: InvestorDetailRoute,
});

function InvestorDetailRoute() {
	const { investorId } = Route.useParams();
	return <InvestorDetailPage investorId={investorId} />;
}
