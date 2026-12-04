import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { PrintPage } from '@/components/documents/print-parts';
import { GoodsReceiptDocument } from '@/components/documents/goods-documents';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { goodsReceiptQueryOptions } from '@/lib/goods-receipt-api';

/** `/procurement/receipts/$receiptId/print` - the printable goods receipt (BPB) (B-37). */
export const Route = createFileRoute('/_authed/procurement/receipts/$receiptId_/print')({
	component: PrintPageRoute,
});

function PrintPageRoute() {
	const { t } = useTranslation('common');
	const { receiptId } = Route.useParams();
	const data = useQuery(goodsReceiptQueryOptions(receiptId));
	const profile = useQuery(companyProfileQueryOptions());

	return (
		<PrintPage
			back={
				<Button variant='outline' render={<Link to='/procurement/receipts/$receiptId' params={{ receiptId }} />} nativeButton={false}>
					{t('printDoc.back')}
				</Button>
			}
			ready={!!data.data && !profile.isPending}
			error={data.error}
		>
			{data.data && <GoodsReceiptDocument receipt={data.data} profile={profile.data} />}
		</PrintPage>
	);
}
