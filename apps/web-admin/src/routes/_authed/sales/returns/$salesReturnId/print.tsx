import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { PrintPage } from '@/components/documents/print-parts';
import { SalesReturnDocument } from '@/components/documents/goods-documents';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { salesReturnQueryOptions } from '@/lib/sales-return-api';

/** `/sales/returns/$salesReturnId/print` - the receipt for goods a customer returned (B-37). */
export const Route = createFileRoute('/_authed/sales/returns/$salesReturnId/print')({
	component: PrintPageRoute,
});

function PrintPageRoute() {
	const { t } = useTranslation('common');
	const { salesReturnId } = Route.useParams();
	const data = useQuery(salesReturnQueryOptions(salesReturnId));
	const profile = useQuery(companyProfileQueryOptions());

	return (
		<PrintPage
			back={
				<Button variant='outline' render={<Link to='/sales/returns/$salesReturnId' params={{ salesReturnId }} />} nativeButton={false}>
					{t('printDoc.back')}
				</Button>
			}
			ready={!!data.data && !profile.isPending}
			error={data.error}
		>
			{data.data && <SalesReturnDocument salesReturn={data.data} profile={profile.data} />}
		</PrintPage>
	);
}
