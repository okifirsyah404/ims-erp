import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CellData, ColumnDef } from '@tanstack/react-table';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Trash2, Upload } from 'lucide-react';

import { Badge } from '@ims-erp/ui/components/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field } from '@ims-erp/ui/components/field';
import { FieldLabel } from '@/components/form/field-label';
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableFeatures } from '@/components/data-table/data-table-features';
import { RowActions } from '@/components/data-table/row-actions';
import { ErrorState } from '@/components/empty-state';
import { SectionSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { downloadFile } from '@/lib/download';
import {
	discardOpeningSubledger,
	importOpeningSubledger,
	openingSubledgerQueryOptions,
	type TOpeningSubledgerImportResult,
	type TSubledger,
	type TSubledgerTie,
} from '@/lib/finance-api';
import { formatAmount } from '@/lib/format';

const rupiah = (minor: number) => formatAmount(minor);

/** Error codes of `OpeningSubledgerService.import`. */
type TImportErrorCode = 'partyUnknown' | 'documentInvalid' | 'dateInvalid' | 'afterAsOf' | 'dueDateInvalid' | 'amountInvalid' | 'duplicate';

/**
 * AR / AP detail behind the opening balance (ERP-0142): one CSV per ledger,
 * its total against the control account's opening row. The batch cannot be
 * posted until every ledger ties.
 */
export function OpeningSubledgerCard({ canEdit }: { canEdit: boolean }) {
	const { t } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const query = useQuery(openingSubledgerQueryOptions());
	const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
	const inputs = { ar: useRef<HTMLInputElement>(null), ap: useRef<HTMLInputElement>(null) };
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<{ ledger: TSubledger; outcome: TOpeningSubledgerImportResult } | null>(null);

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['opening-balances'] });
	const upload = async (ledger: TSubledger, file: File) => {
		setBusy(true);
		try {
			const outcome = await importOpeningSubledger(ledger, asOfDate, file);
			setResult({ ledger, outcome });
			if (outcome.errors.length === 0) {
				toast.success(t('finance:openingSubledger.imported', { count: outcome.imported }));
				await refresh();
			}
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
			const input = inputs[ledger].current;
			if (input) input.value = '';
		}
	};

	const columns: ColumnDef<DataTableFeatures, TSubledgerTie, CellData>[] = [
			{
				id: 'ledger',
				header: t('finance:openingSubledger.ledger'),
				cell: ({ row }) => t(`finance:openingSubledger.ledgerName.${row.original.ledger}`),
			},
			{
				id: 'items',
				header: t('finance:openingSubledger.items'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => row.original.items,
			},
			{
				id: 'total',
				header: t('finance:openingSubledger.detailTotal'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => rupiah(row.original.total),
			},
			{
				id: 'control',
				header: t('finance:openingSubledger.controlRow'),
				meta: { align: 'right', cellClassName: 'tabular-nums' },
				cell: ({ row }) => rupiah(row.original.control),
			},
			{
				id: 'tie',
				header: t('finance:openingSubledger.tie'),
				cell: ({ row }) =>
					row.original.posted > 0 ? (
						<Badge variant='secondary'>{t('finance:openingSubledger.posted')}</Badge>
					) : row.original.tied ? (
						<Badge>{t('finance:openingSubledger.tied')}</Badge>
					) : (
						<Badge variant='destructive'>{t('finance:openingSubledger.notTied')}</Badge>
					),
			},
			{
				id: 'actions',
				header: t('finance:common.actions'),
				meta: { align: 'right' },
				cell: ({ row }) => {
					const tie = row.original;
					return (
						<div className='flex items-center justify-end gap-1'>
							<input
								ref={inputs[tie.ledger]}
								type='file'
								accept='.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv'
								className='hidden'
								onChange={(event) => {
									const file = event.target.files?.[0];
									if (file) void upload(tie.ledger, file);
								}}
							/>
							<RowActions
								label={t('finance:common.actions')}
								disabled={busy}
								actions={[
									{
										key: 'template',
										label: t('finance:openingSubledger.template'),
										icon: Download,
										onSelect: () =>
											void downloadFile(
												`/finance/ledger/opening-balances/subledger/template?ledger=${tie.ledger}`,
												tie.ledger === 'ar' ? 'template-piutang-awal.xlsx' : 'template-utang-awal.xlsx',
											).catch((e: Error) => toast.error(e.message)),
									},
									{
										key: 'import',
										label: t('finance:openingSubledger.import'),
										icon: Upload,
										hidden: !(canEdit && tie.posted === 0),
										onSelect: () => inputs[tie.ledger].current?.click(),
									},
									{
										key: 'discard',
										label: t('finance:openingSubledger.discard'),
										icon: Trash2,
										destructive: true,
										hidden: !(canEdit && tie.posted === 0 && tie.items > 0),
										onSelect: () =>
											void discardOpeningSubledger(tie.ledger)
												.then(refresh)
												.catch((e: Error) => toast.error(e.message)),
									},
								]}
							/>
						</div>
					);
				},
			},
	];

	if (query.isPending) return <SectionSkeleton lines={5} />;
	if (query.isError) return <ErrorState error={query.error} bordered />;
	if (!query.data) return null;
	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:openingSubledger.title')}</CardTitle>
			</CardHeader>
			<CardContent className='space-y-3'>
			<div className='flex flex-wrap items-end justify-between gap-3'>
				<div>
					<p className='text-muted-foreground text-sm'>{t('finance:openingSubledger.hint')}</p>
				</div>
				<Field className='w-44'>
					<FieldLabel htmlFor='opening-subledger-date'>{t('finance:opening.importDate')}</FieldLabel>
					<DatePicker
						id='opening-subledger-date'
						value={asOfDate}
						onChange={setAsOfDate}
						disabled={!canEdit}
					/>
				</Field>
			</div>
			<DataTable columns={columns} data={query.data.ledgers} getRowId={(row) => row.ledger} />
			{result && result.outcome.errors.length > 0 ? (
				<div className='rounded-md border border-destructive/40 p-3 text-sm'>
					<p className='font-medium'>{t('finance:openingSubledger.rejected')}</p>
					<ul className='mt-2 list-disc space-y-1 pl-5'>
						{result.outcome.errors.slice(0, 50).map((error) => (
							<li key={`${error.row}-${error.code}-${error.value}`}>
								{t('finance:openingSubledger.row', { row: error.row })}{' '}
								{t(`finance:openingSubledger.error.${error.code as TImportErrorCode}`)}
								{error.value ? ` (${error.value})` : ''}
							</li>
						))}
					</ul>
				</div>
			) : null}
			<p className='text-muted-foreground text-xs'>{t('finance:openingSubledger.scopeNote')}</p>
			</CardContent>
		</Card>
	);
}
