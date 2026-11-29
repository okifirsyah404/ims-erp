import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Button } from '@ims-erp/ui/components/button';
import { ErrorState } from '@/components/empty-state';
import { WorkReportDocument } from '@/components/hr/work-report-document';
import { todayBusinessDate } from '@/lib/format';
import { workReportPeriodQueryOptions } from '@/lib/hr-records-api';

const searchSchema = z.object({
	periodType: z.enum(['week', 'month']).catch('week'),
	date: z.string().catch(() => todayBusinessDate()),
});

/**
 * `/hr/work-reports/$employeeId/print` — one employee's weekly or monthly
 * work report on its own page, printed to PDF from the browser (B-44, LK-7).
 */
export const Route = createFileRoute('/_authed/hr/work-reports/$employeeId/print')({
	validateSearch: searchSchema,
	component: PrintWorkReportPage,
});

function PrintWorkReportPage() {
	const { t } = useTranslation(['hr', 'common']);
	const { employeeId } = Route.useParams();
	const { periodType, date } = Route.useSearch();
	const period = useQuery(workReportPeriodQueryOptions(employeeId, periodType, date));

	return (
		<div className='flex flex-col gap-4'>
			<div className='flex justify-between gap-2 print:hidden'>
				<Button variant='outline' render={<Link to='/hr/work-reports' />} nativeButton={false}>
					{t('hr:workReports.back')}
				</Button>
				<Button onClick={() => window.print()} disabled={!period.data}>
					{t('hr:workReports.print')}
				</Button>
			</div>
			{period.isError ? (
				<ErrorState error={period.error} />
			) : period.data ? (
				<div className='mx-auto w-full max-w-4xl rounded-md border p-12 print:max-w-none print:border-0 print:p-0'>
					<WorkReportDocument period={period.data} />
				</div>
			) : null}
		</div>
	);
}
