import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { ErrorState } from '@/components/empty-state';

import { Button } from '@ims-erp/ui/components/button';
import { QuotationDocument } from '@/components/sales/quotation-document';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { quotationQueryOptions } from '@/lib/quotation-api';

/** `/sales/quotes/$quotationId/print` — the printable SPH. */
export const Route = createFileRoute('/_authed/sales/quotes/$quotationId/print')({
	component: PrintQuotationPage,
});

function PrintQuotationPage() {
	const { t } = useTranslation(['sales', 'common']);
	const { quotationId } = Route.useParams();
	const quotation = useQuery(quotationQueryOptions(quotationId));
	const profile = useQuery(companyProfileQueryOptions());

	return (
		<div className='flex flex-col gap-4'>
			<div className='flex justify-between gap-2 print:hidden'>
				<Button
					variant='outline'
					render={<Link to='/sales/quotes/$quotationId' params={{ quotationId }} />}
					nativeButton={false}
				>
					{t('sales:detail.back')}
				</Button>
				<Button onClick={() => window.print()} disabled={!quotation.data}>
					{t('sales:detail.print')}
				</Button>
			</div>
			{quotation.isError ? (
				<ErrorState error={quotation.error} />
			) : quotation.data && !profile.isPending ? (
				// The preview is an A4 sheet: 210mm wide with the 18mm side margins of @page,
				// so the columns wrap on screen exactly as they will on paper.
				<div className='overflow-x-auto rounded-md border print:overflow-visible print:border-0'>
					<div className='mx-auto w-[210mm] bg-white px-[18mm] py-[16mm] print:w-auto print:p-0'>
						<QuotationDocument quotation={quotation.data} profile={profile.data} />
					</div>
				</div>
			) : null}
		</div>
	);
}
