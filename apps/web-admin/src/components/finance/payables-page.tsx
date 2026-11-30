import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { AgingTable } from '@/components/finance/aging-table';
import { BillsTable } from '@/components/finance/bills-table';
import { PaymentsTable } from '@/components/finance/payments-table';
import { SupplierPaymentDialog } from '@/components/finance/supplier-payment-dialog';
import { apAgingQueryOptions } from '@/lib/finance-api';
import { supplierCompanyQueryOptions } from '@/lib/supplier-api';
import { usePermission } from '@/lib/use-permission';

/**
 * Supplier `code — name` for an aging row; one cached detail query per
 * supplier, so it works beyond the first 100 suppliers. Falls back to the id
 * (e.g. an archived supplier the API no longer returns).
 */
function SupplierLabel({ id }: { id: string }) {
	const { data, isError } = useQuery({ ...supplierCompanyQueryOptions(id), retry: false });
	if (data) return <>{`${data.code} — ${data.name}`}</>;
	return <span className={isError ? 'font-mono text-xs' : 'text-muted-foreground'}>{isError ? id : '…'}</span>;
}

/** `/finance/payables` - AP aging + supplier bills + supplier payments (F5, M09-3). */
export function PayablesPage() {
	const { t } = useTranslation(['finance', 'common']);
	const canRead = usePermission('bill.read');
	const canPay = usePermission('payment.create');
	const [asOf, setAsOf] = useState<string | undefined>(undefined);
	const [paying, setPaying] = useState(false);

	return (
		<div className='space-y-6'>
			<AgingTable
				title={t('finance:payables.title')}
				description={t('finance:payables.description')}
				partyLabel={t('finance:aging.party.supplier')}
				partyKey='supplierCompanyId'
				queryFor={apAgingQueryOptions}
				enabled={canRead}
				asOfDate={asOf}
				onAsOfChange={setAsOf}
				renderParty={(id) => <SupplierLabel id={id} />}
			/>
			<BillsTable />
			<PaymentsTable
				paymentType='supplier_payment'
				title={t('finance:payments.type.supplier_payment')}
				description={t('finance:supplierPayment.tableHint')}
				action={
					canPay ? (
						<Button size='sm' onClick={() => setPaying(true)} title={t('finance:supplierPayment.buttonHint')}>
							{t('finance:supplierPayment.open')}
						</Button>
					) : null
				}
			/>
			{paying ? <SupplierPaymentDialog onClose={() => setPaying(false)} /> : null}
		</div>
	);
}
