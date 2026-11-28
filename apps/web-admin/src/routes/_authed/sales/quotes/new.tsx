import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { QuotationForm } from '@/components/sales/quotation-form';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { companyProfileQueryOptions } from '@/lib/company-api';
import { createQuotation } from '@/lib/quotation-api';
import { ticketQueryOptions } from '@/lib/service-ticket-api';

/** A quotation may start from a customer, or from a converted lead. */
const newQuotationSearchSchema = z.object({
	customerId: z.string().optional(),
	leadId: z.string().optional(),
	/** B-31: an SPH for a paid service ticket. */
	ticketId: z.string().optional(),
});

/** `/sales/quotes/new` — a new draft quotation (SPH). */
export const Route = createFileRoute('/_authed/sales/quotes/new')({
	validateSearch: newQuotationSearchSchema,
	component: NewQuotationPage,
});

function NewQuotationPage() {
	const { t } = useTranslation(['sales', 'common']);
	const search = Route.useSearch();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [submitting, setSubmitting] = useState(false);
	const profile = useQuery(companyProfileQueryOptions());
	const ticket = useQuery({ ...ticketQueryOptions(search.ticketId ?? ''), enabled: Boolean(search.ticketId) });
	const source = search.ticketId ? ticket.data : undefined;

	return (
		<div className='flex flex-col gap-6'>
			<h1 className='text-2xl font-bold'>{t('sales:quotations.new')}</h1>
			{profile.isPending || (search.ticketId && ticket.isPending) ? (
				<SectionSkeleton lines={6} />
			) : (
				<QuotationForm
					quotation={null}
					initialCustomerId={search.customerId ?? source?.customerId ?? undefined}
					leadId={search.leadId}
					initialTicket={
						source
							? {
									id: source.id,
									title: t('sales:freeInvoice.ticketTitle', { code: source.code }),
									lineName: t('sales:freeInvoice.ticketLine', { code: source.code, device: source.deviceDescription ?? '' }).trim(),
									unitPriceMinor: source.serviceCost,
								}
							: undefined
					}
					defaultTerms={profile.data?.defaultQuotationTerms ?? null}
					submitting={submitting}
					onCancel={() => void navigate({ to: '/sales/quotes' })}
					onSubmit={async (input) => {
						setSubmitting(true);
						try {
							const created = await createQuotation(input);
							await queryClient.invalidateQueries({ queryKey: ['sales', 'quotations'] });
							toast.success(t('sales:quotations.saved'));
							void navigate({ to: '/sales/quotes/$quotationId', params: { quotationId: created.id } });
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setSubmitting(false);
						}
					}}
				/>
			)}
		</div>
	);
}
