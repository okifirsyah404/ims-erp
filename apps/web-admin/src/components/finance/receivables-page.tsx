import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ExportListButton } from '@/components/export-list-button';
import { AgingTable } from '@/components/finance/aging-table';
import { PaymentsTable } from '@/components/finance/payments-table';
import { WriteOffRequests } from '@/components/finance/write-off-requests';
import { arAgingQueryOptions } from '@/lib/finance-api';
import { usePermission } from '@/lib/use-permission';

/** `/finance/receivables` - AR aging + customer payments (F4). */
export function ReceivablesPage() {
	const { t } = useTranslation(['finance', 'common']);
	const [asOf, setAsOf] = useState<string | undefined>(undefined);
	const canRead = usePermission('payment.read');
	const canExport = usePermission('payment.export');

	return (
		<div className='space-y-6'>
			<WriteOffRequests />
			{/* M12-16: one row per open invoice as of the chosen date, as .xlsx. */}
			{canRead && canExport && (
				<div className='flex justify-end'>
					<ExportListButton path='/finance/ar/aging/export' name='receivables' params={{ asOfDate: asOf }} />
				</div>
			)}
			<AgingTable
				title={t('finance:receivables.title')}
				description={t('finance:receivables.description')}
				partyLabel={t('finance:aging.party.customer')}
				partyKey='customerId'
				renderParty={(id, row) =>
					row.customerName ? (
						<div title={id}>
							<div>{row.customerName}</div>
							{row.customerCode && (
								<div className='text-muted-foreground text-xs'>{row.customerCode}</div>
							)}
						</div>
					) : (
						<span title={id}>—</span>
					)
				}
				queryFor={arAgingQueryOptions}
				enabled={canRead}
				asOfDate={asOf}
				onAsOfChange={setAsOf}
			/>
			<PaymentsTable
				paymentType='customer_payment'
				title={t('finance:payments.type.customer_payment')}
			/>
		</div>
	);
}
