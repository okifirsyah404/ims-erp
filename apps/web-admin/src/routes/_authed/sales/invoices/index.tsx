import { createFileRoute } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { InvoiceList } from '@/components/finance/invoice-list';
import { InvoiceCreateDialog } from '@/components/sales/invoice-form';
import { Can } from '@/lib/use-permission';

/** `/sales/invoices` — every invoice (ADR-0011 step 3d-2), plus invoices without a sales order (B-42). */
export const Route = createFileRoute('/_authed/sales/invoices/')({
	validateSearch: (search: Record<string, unknown>): { create?: boolean } =>
		search.create === true || search.create === '1' || search.create === 1
			? { create: true }
			: {},
	component: InvoicesPage,
});

function InvoicesPage() {
	const { t } = useTranslation(['finance', 'sales']);
	const { create } = Route.useSearch();
	const [createOpen, setCreateOpen] = useState(Boolean(create));
	return (
		<>
			<InvoiceList
				title={t('finance:invoices.title')}
				description={t('finance:invoices.description')}
				actions={
					<Can permission='invoice.create'>
						<Button onClick={() => setCreateOpen(true)}>
							<Plus data-icon='inline-start' />
							{t('sales:freeInvoice.newButton')}
						</Button>
					</Can>
				}
			/>
			<InvoiceCreateDialog open={createOpen} onOpenChange={setCreateOpen} />
		</>
	);
}
