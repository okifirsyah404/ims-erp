import { createFileRoute } from '@tanstack/react-router';

import { ProfitSharingDetailPage } from '@/components/investor/profit-sharing-detail-page';

/** `/finance/investors/profit-sharing/$periodId` - one profit-sharing period (ERP-0254). */
export const Route = createFileRoute('/_authed/finance/investors/profit-sharing/$periodId/')({
	component: ProfitSharingDetailRoute,
});

function ProfitSharingDetailRoute() {
	const { periodId } = Route.useParams();
	return <ProfitSharingDetailPage periodId={periodId} />;
}
