import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { PrintPage } from '@/components/documents/print-parts';
import { PurchaseReturnDocument } from '@/components/documents/goods-documents';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { purchaseReturnQueryOptions } from '@/lib/purchase-return-api';

/** `/procurement/purchase-returns/$purchaseReturnId/print` - the purchase return letter to the supplier (B-37). */
export const Route = createFileRoute('/_authed/procurement/purchase-returns/$purchaseReturnId/print')({
	component: PrintPageRoute,
});

function PrintPageRoute() {
	const { t } = useTranslation('common');
	const { purchaseReturnId } = Route.useParams();
	const data = useQuery(purchaseReturnQueryOptions(purchaseReturnId));
	const profile = useQuery(companyProfileQueryOptions());

	return (
		<PrintPage
			back={
				<Button variant='outline' render={<Link to='/procurement/purchase-returns/$purchaseReturnId' params={{ purchaseReturnId }} />} nativeButton={false}>
					{t('printDoc.back')}
				</Button>
			}
			ready={!!data.data && !profile.isPending}
			error={data.error}
		>
			{data.data && <PurchaseReturnDocument purchaseReturn={data.data} profile={profile.data} />}
		</PrintPage>
	);
}
