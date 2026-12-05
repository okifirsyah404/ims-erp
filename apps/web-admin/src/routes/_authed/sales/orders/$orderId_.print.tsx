import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { PrintPage } from '@/components/documents/print-parts';
import { SalesOrderDocument } from '@/components/documents/goods-documents';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { salesOrderQueryOptions } from '@/lib/sales-order-api';

/** `/sales/orders/$orderId/print` - the printable sales order (B-37). */
export const Route = createFileRoute('/_authed/sales/orders/$orderId_/print')({
	component: PrintPageRoute,
});

function PrintPageRoute() {
	const { t } = useTranslation('common');
	const { orderId } = Route.useParams();
	const data = useQuery(salesOrderQueryOptions(orderId));
	const profile = useQuery(companyProfileQueryOptions());

	return (
		<PrintPage
			back={
				<Button variant='outline' render={<Link to='/sales/orders/$orderId' params={{ orderId }} />} nativeButton={false}>
					{t('printDoc.back')}
				</Button>
			}
			ready={!!data.data && !profile.isPending}
			error={data.error}
		>
			{data.data && <SalesOrderDocument order={data.data} profile={profile.data} />}
		</PrintPage>
	);
}
