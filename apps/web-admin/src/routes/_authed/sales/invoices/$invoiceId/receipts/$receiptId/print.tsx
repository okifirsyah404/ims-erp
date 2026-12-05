import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { PrintPage } from '@/components/documents/print-parts';
import { ReceiptDocument } from '@/components/finance/receipt-document';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { invoiceQueryOptions } from '@/lib/invoice-api';

/** `/sales/invoices/$invoiceId/receipts/$receiptId/print` - the printable receipt (kuitansi) of one payment (B-37). */
export const Route = createFileRoute('/_authed/sales/invoices/$invoiceId/receipts/$receiptId/print')({
	component: PrintPageRoute,
});

function PrintPageRoute() {
	const { t } = useTranslation('common');
	const { invoiceId, receiptId } = Route.useParams();
	const data = useQuery(invoiceQueryOptions(invoiceId));
	const profile = useQuery(companyProfileQueryOptions());
	// The receipt is one payment of the invoice detail (no receipt detail route).
	const receipt = data.data?.receipts.find((row) => row.id === receiptId);
	const ready = !!receipt && !profile.isPending;

	return (
		<PrintPage
			back={
				<Button variant='outline' render={<Link to='/sales/invoices/$invoiceId' params={{ invoiceId }} />} nativeButton={false}>
					{t('printDoc.back')}
				</Button>
			}
			ready={ready}
			error={data.error}
		>
			{data.data && receipt && <ReceiptDocument invoice={data.data} receipt={receipt} profile={profile.data} />}
		</PrintPage>
	);
}
