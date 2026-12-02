import { useTranslation } from 'react-i18next';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { StatusBadge } from '@/components/status-badge';
import { fundStatusTone } from '@/lib/status-tone';
import { formatAmount, formatBusinessDate, formatDateTime } from '@/lib/format';
import type { TFundTransaction } from '@/lib/portal-api';

/** The date that best describes a movement: effective, else transfer, else when it was filed. */
function FundDate({ fund }: { fund: TFundTransaction }) {
	const { i18n } = useTranslation();
	const date = fund.effectiveDate ?? fund.transferDate;
	return <>{date ? formatBusinessDate(date, i18n.language) : formatDateTime(fund.createdAt, i18n.language)}</>;
}

/**
 * Deposits and withdrawals, used by the dashboard history and the request
 * list. `action` renders an extra cell per row (the cancel button).
 */
export function FundTable({
	funds,
	action,
}: {
	funds: TFundTransaction[];
	action?: (fund: TFundTransaction) => React.ReactNode;
}) {
	const { t } = useTranslation(['investor', 'common']);

	return (
		<div className='overflow-x-auto'>
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>{t('fund.code')}</TableHead>
						<TableHead>{t('fund.date')}</TableHead>
						<TableHead>{t('fund.type')}</TableHead>
						<TableHead className='text-right'>{t('fund.amount')}</TableHead>
						<TableHead>{t('fund.state')}</TableHead>
						<TableHead>{t('fund.note')}</TableHead>
						{action ? <TableHead /> : null}
					</TableRow>
				</TableHeader>
				<TableBody>
					{funds.map((fund) => (
						<TableRow key={fund.id}>
							<TableCell className='font-medium'>{fund.code}</TableCell>
							<TableCell className='whitespace-nowrap'>
								<FundDate fund={fund} />
							</TableCell>
							<TableCell>
								<div className='flex flex-col'>
									<span>{t(`investor:direction.${fund.direction}`)}</span>
									<span className='text-xs text-muted-foreground'>
										{t(`investor:kind.${fund.agreementKind}`)} · {t(`investor:source.${fund.source}`)}
									</span>
								</div>
							</TableCell>
							<TableCell className='text-right font-medium tabular-nums'>{formatAmount(fund.amount)}</TableCell>
							<TableCell>
								<StatusBadge tone={fundStatusTone(fund.status)}>{t(`investor:fundStatus.${fund.status}`)}</StatusBadge>
								{fund.status === 'rejected' && fund.rejectionReason ? (
									<p className='mt-1 max-w-56 text-xs text-destructive'>
										{t('fund.rejectionReason', { reason: fund.rejectionReason })}
									</p>
								) : null}
							</TableCell>
							<TableCell className='max-w-64 text-sm text-muted-foreground'>{fund.note ?? '—'}</TableCell>
							{action ? <TableCell className='text-right'>{action(fund)}</TableCell> : null}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}
