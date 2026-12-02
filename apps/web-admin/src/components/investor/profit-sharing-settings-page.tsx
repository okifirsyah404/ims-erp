import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ims-erp/ui/components/table';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { MoneyInput } from '@/components/money-input';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, minorToRupiah, todayBusinessDate } from '@/lib/format';
import {
	bpsToPercent,
	createProfitSharingSettings,
	formatBps,
	INVESTOR_KEY,
	nextPeriodStart,
	PROFIT_SHARING_FREQUENCIES,
	percentToBps,
	profitSharingSettingsQueryOptions,
	type TProfitSharingFrequency,
	type TProfitSharingSettingsInput,
	type TProfitSharingSettingsState,
} from '@/lib/investor-api';
import { usePermission } from '@/lib/use-permission';

import { moneyMinor } from './investor-form';
import { InvestorPageHeader, useActionError, useInvestorLabels } from './investor-shared';

/** Typed settings form: percentages as typed, cash in rupiah. */
export type TSettingsForm = {
	frequency: TProfitSharingFrequency;
	share: string;
	reserve: string;
	minCash: string;
	note: string;
};

/** Validates the settings form; percentages become basis points (30% → 3000). */
export function settingsInputFrom(form: TSettingsForm): {
	errors: { share: 'required' | 'invalid' | null; reserve: 'required' | 'invalid' | null; minCash: 'required' | null };
	input: TProfitSharingSettingsInput | null;
} {
	const share = percentToBps(form.share);
	const reserve = percentToBps(form.reserve);
	const errors = {
		share: form.share.trim() === '' ? ('required' as const) : share === null ? ('invalid' as const) : null,
		reserve: form.reserve.trim() === '' ? ('required' as const) : reserve === null ? ('invalid' as const) : null,
		minCash: form.minCash.trim() === '' ? ('required' as const) : null,
	};
	if (errors.share || errors.reserve || errors.minCash || share === null || reserve === null) return { errors, input: null };
	return {
		errors,
		input: {
			frequency: form.frequency,
			investorShareBps: share,
			reserveBps: reserve,
			minCashBalance: moneyMinor(form.minCash),
			note: form.note.trim() || null,
		},
	};
}

/**
 * Profit-sharing settings (`/finance/investors/profit-sharing/settings`):
 * the version history and a new version that takes effect at the start of
 * the next period of its frequency (G11) — never in the middle of a period.
 */
export function ProfitSharingSettingsPage() {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const canRead = usePermission('profit_distribution.read');
	const canChange = usePermission('profit_distribution.calculate');
	const query = useQuery({ ...profitSharingSettingsQueryOptions(), enabled: canRead });

	if (!canRead) return <EmptyState icon={Settings2} title={t('finance:investor.settings.title')} bordered />;
	if (query.isPending) return <PageSkeleton />;
	if (query.isError) return <ErrorState error={query.error} bordered />;
	const { versions, current } = query.data;
	const language = i18n.language;

	return (
		<div className='space-y-4'>
			<InvestorPageHeader title={t('finance:investor.settings.title')} description={t('finance:investor.settings.description')} />
			{canChange ? <NewVersionCard state={query.data} /> : null}
			<Card>
				<CardHeader>
					<CardTitle>{t('finance:investor.settings.history')}</CardTitle>
					<CardDescription>{t('finance:investor.settings.historyHint')}</CardDescription>
				</CardHeader>
				<CardContent>
					{versions.length === 0 ? (
						<EmptyState size='sm' title={t('finance:investor.settings.empty')} />
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t('finance:investor.settings.effectiveFrom')}</TableHead>
									<TableHead>{t('finance:investor.settings.frequency')}</TableHead>
									<TableHead className='text-right'>{t('finance:investor.settings.share')}</TableHead>
									<TableHead className='text-right'>{t('finance:investor.settings.reserve')}</TableHead>
									<TableHead className='text-right'>{t('finance:investor.settings.minCash')}</TableHead>
									<TableHead>{t('finance:investor.settings.note')}</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{versions.map((version) => (
									<TableRow key={version.id}>
										<TableCell>
											<span className='inline-flex items-center gap-2'>
												{formatBusinessDate(version.effectiveFrom, language)}
												{current?.id === version.id ? <Badge>{t('finance:investor.settings.current')}</Badge> : null}
												{version.effectiveFrom > todayBusinessDate() ? (
													<Badge variant='outline'>{t('finance:investor.settings.upcoming')}</Badge>
												) : null}
											</span>
										</TableCell>
										<TableCell>{labels.frequency(version.frequency)}</TableCell>
										<TableCell className='text-right'>{formatBps(version.investorShareBps, language)}</TableCell>
										<TableCell className='text-right'>{formatBps(version.reserveBps, language)}</TableCell>
										<TableCell className='text-right tabular-nums'>{formatIdr(version.minCashBalance)}</TableCell>
										<TableCell className='max-w-72 whitespace-normal text-xs'>{version.note ?? '—'}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

function NewVersionCard({ state }: { state: TProfitSharingSettingsState }) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const labels = useInvestorLabels();
	const confirm = useConfirm();
	const actionError = useActionError();
	const queryClient = useQueryClient();
	const current = state.current;
	const [form, setForm] = useState<TSettingsForm>({
		frequency: current?.frequency ?? 'quarterly',
		share: current ? bpsToPercent(current.investorShareBps) : '',
		reserve: current ? bpsToPercent(current.reserveBps) : '',
		minCash: current ? minorToRupiah(current.minCashBalance) : '',
		note: '',
	});
	const [touched, setTouched] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const { errors, input } = settingsInputFrom(form);
	const effectiveFrom = state.nextEffectiveFrom[form.frequency] ?? nextPeriodStart(todayBusinessDate(), form.frequency);
	const set = <K extends keyof TSettingsForm>(key: K, value: TSettingsForm[K]) => {
		setForm((previous) => ({ ...previous, [key]: value }));
		setMessage(null);
	};
	const errorText = (key: 'share' | 'reserve' | 'minCash', label: string) => {
		const error = touched ? errors[key] : null;
		if (!error) return null;
		return error === 'required' ? t('common:formError.required', { label }) : t('finance:investor.settings.percentInvalid');
	};
	const save = useMutation({
		mutationFn: (body: TProfitSharingSettingsInput) => createProfitSharingSettings(body),
		onSuccess: (version) => {
			toast.success(t('finance:investor.settings.saved', { date: formatBusinessDate(version.effectiveFrom, i18n.language) }));
			void queryClient.invalidateQueries({ queryKey: INVESTOR_KEY });
			setForm((previous) => ({ ...previous, note: '' }));
			setTouched(false);
		},
		onError: (cause) => setMessage(actionError(cause)),
	});

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('finance:investor.settings.newVersion')}</CardTitle>
				<CardDescription>{t('finance:investor.settings.newVersionHint')}</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={async (event) => {
						event.preventDefault();
						setTouched(true);
						if (!input) return;
						const ok = await confirm({
							title: t('finance:investor.settings.confirm'),
							description: t('finance:investor.settings.confirmEffect', { date: formatBusinessDate(effectiveFrom, i18n.language) }),
						});
						if (ok) save.mutate(input);
					}}
				>
					<RequiredLegend />
					<FormErrorSummary items={[]} formMessage={message} />
					<div className='grid gap-4 sm:grid-cols-2'>
						<FormField id='pss-frequency' label={t('finance:investor.settings.frequency')} required description={t('finance:investor.settings.frequencyHelp')}>
							<Select value={form.frequency} onValueChange={(value: string | null) => set('frequency', (value ?? 'quarterly') as TProfitSharingFrequency)}>
								<SelectTrigger id='pss-frequency' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{PROFIT_SHARING_FREQUENCIES.map((value) => (
										<SelectItem key={value} value={value}>
											{labels.frequency(value)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<div className='flex flex-col justify-center rounded-md border bg-muted/40 p-3 text-sm'>
							<span className='text-muted-foreground text-xs'>{t('finance:investor.settings.effectiveFrom')}</span>
							<span className='font-medium'>{formatBusinessDate(effectiveFrom, i18n.language)}</span>
							<span className='text-muted-foreground text-xs'>{t('finance:investor.settings.effectiveHelp')}</span>
						</div>
					</div>
					<div className='grid gap-4 sm:grid-cols-3'>
						<FormField id='pss-share' label={t('finance:investor.settings.share')} required description={t('finance:investor.settings.shareHelp')} error={errorText('share', t('finance:investor.settings.share'))}>
							<Input id='pss-share' inputMode='decimal' placeholder={t('finance:investor.loan.rateExample')} value={form.share} onChange={(event) => set('share', event.target.value)} aria-invalid={Boolean(errorText('share', '')) || undefined} />
						</FormField>
						<FormField id='pss-reserve' label={t('finance:investor.settings.reserve')} required description={t('finance:investor.settings.reserveHelp')} error={errorText('reserve', t('finance:investor.settings.reserve'))}>
							<Input id='pss-reserve' inputMode='decimal' placeholder={t('finance:investor.loan.rateExample')} value={form.reserve} onChange={(event) => set('reserve', event.target.value)} aria-invalid={Boolean(errorText('reserve', '')) || undefined} />
						</FormField>
						<FormField id='pss-min-cash' label={t('finance:investor.settings.minCash')} required description={t('finance:investor.settings.minCashHelp')} error={errorText('minCash', t('finance:investor.settings.minCash'))}>
							<MoneyInput id='pss-min-cash' value={form.minCash} onValueChange={(value) => set('minCash', value)} aria-invalid={Boolean(errorText('minCash', '')) || undefined} />
						</FormField>
					</div>
					<FormField id='pss-note' label={t('finance:investor.settings.note')} optional>
						<Textarea id='pss-note' rows={2} maxLength={500} value={form.note} onChange={(event) => set('note', event.target.value)} />
					</FormField>
					<div className='flex justify-end'>
						<Button type='submit' disabled={save.isPending}>
							{save.isPending ? t('common:action.saving') : t('finance:investor.settings.save')}
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
