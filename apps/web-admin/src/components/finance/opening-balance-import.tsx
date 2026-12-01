import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { OpeningImportButton } from '@/components/opening-import-button';
import { todayBusinessDate } from '@/lib/format';

/**
 * Opening balances from the template (PH-IMPOR, NM-2): the date the batch is
 * as of, then the shared Import button. The file replaces the unposted draft
 * rows (Dafrin 2026-12-01); posting stays the page's own button, which checks
 * that the batch balances.
 */
export function OpeningBalanceImport({ defaultDate, onDone }: { defaultDate: string | null; onDone: () => void }) {
	const { t } = useTranslation(['finance']);
	const [asOfDate, setAsOfDate] = useState(defaultDate ?? todayBusinessDate());
	return (
		<div className='flex flex-wrap items-center gap-2' title={t('finance:opening.importHint')}>
			<DatePicker className='w-40' aria-label={t('finance:opening.importDate')} value={asOfDate} onChange={setAsOfDate} />
			<OpeningImportButton kind='openingBalances' query={{ asOfDate }} onDone={onDone} />
		</div>
	);
}
