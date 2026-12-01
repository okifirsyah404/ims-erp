import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Checkbox } from '@ims-erp/ui/components/checkbox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Switch } from '@ims-erp/ui/components/switch';
import { EmptyState, ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, minorToRupiah, rupiahToMinor } from '@/lib/format';
import {
	leaveTypesQueryOptions,
	payrollDeductionsQueryOptions,
	payrollSettingsQueryOptions,
	payrollStatutoryQueryOptions,
	savePayrollDeductions,
	savePayrollSettings,
	savePayrollStatutory,
	type TPayrollDeductions,
	type TPayrollSettings,
	type TPayrollStatutory,
} from '@/lib/hr-records-api';
import { MoneyInput } from '@/components/money-input';
import { useIsAppAdmin } from '@/lib/use-is-app-admin';
import { usePermission } from '@/lib/use-permission';

/**
 * `/settings/payroll` — the company-wide payday of the daily payroll draft
 * run (ERP-0120). Application administrators only; the backend enforces it
 * too (`adminOrErpGuard` with `appAdminOnly`).
 */
export const Route = createFileRoute('/_authed/settings/payroll/')({
	component: PayrollSettingsPage,
});

function PayrollSettingsPage() {
	const { t } = useTranslation(['settings', 'common']);
	const { isAppAdmin, isPending: checking } = useIsAppAdmin();
	const query = useQuery({ ...payrollSettingsQueryOptions(), enabled: isAppAdmin });
	const statutory = useQuery({ ...payrollStatutoryQueryOptions(), enabled: isAppAdmin });
	// B-39: the owner (`payroll.approve`) sets the attendance deductions; the other cards stay admin-only.
	const canSetDeductions = usePermission('payroll.approve');
	const deductions = useQuery({ ...payrollDeductionsQueryOptions(), enabled: isAppAdmin || canSetDeductions });

	if (checking) return <PageSkeleton cards={1} />;
	if (!isAppAdmin && canSetDeductions) {
		return (
			<div className='mx-auto flex max-w-2xl flex-col gap-6 p-6'>
				<div>
					<h1 className='text-2xl font-bold'>{t('settings:payroll.title')}</h1>
					<p className='text-sm text-muted-foreground'>{t('settings:payroll.ownerDescription')}</p>
				</div>
				{deductions.isPending ? (
					<PageSkeleton cards={1} />
				) : deductions.isError ? (
					<ErrorState error={deductions.error} bordered />
				) : (
					<DeductionForm current={deductions.data} />
				)}
			</div>
		);
	}
	if (!isAppAdmin) {
		return (
			<div className='p-6'>
				<EmptyState title={t('settings:payroll.appAdminOnly')} bordered />
			</div>
		);
	}
	return (
		<div className='mx-auto flex max-w-2xl flex-col gap-6 p-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('settings:payroll.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('settings:payroll.description')}</p>
			</div>
			{query.isPending ? (
				<PageSkeleton cards={1} />
			) : query.isError ? (
				<ErrorState error={query.error} bordered />
			) : (
				<PayDayForm key={String(query.data.payDay)} current={query.data} />
			)}
			{statutory.isPending ? null : statutory.isError ? (
				<ErrorState error={statutory.error} bordered />
			) : (
				<StatutoryForm current={statutory.data} />
			)}
			{deductions.isPending ? null : deductions.isError ? (
				<ErrorState error={deductions.error} bordered />
			) : (
				<DeductionForm current={deductions.data} />
			)}
		</div>
	);
}

function PayDayForm({ current }: { current: TPayrollSettings }) {
	const { t, i18n } = useTranslation(['settings', 'common']);
	const queryClient = useQueryClient();
	const [enabled, setEnabled] = useState(current.payDay !== null);
	const [day, setDay] = useState(String(current.payDay ?? 25));
	const [busy, setBusy] = useState(false);
	const value = Number(day);
	const valid = !enabled || (Number.isInteger(value) && value >= 1 && value <= 31);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('settings:payroll.payDayTitle')}</CardTitle>
				<CardDescription>
					{current.nextRunDate
						? t('settings:payroll.nextRun', { date: formatBusinessDate(current.nextRunDate, i18n.language) })
						: t('settings:payroll.off')}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						setBusy(true);
						try {
							const saved = await savePayrollSettings({ payDay: enabled ? value : null });
							queryClient.setQueryData(payrollSettingsQueryOptions().queryKey, saved);
							toast.success(t('settings:payroll.saved'));
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				>
					<FieldGroup>
						<label className='flex items-center gap-2 text-sm' htmlFor='payroll-enabled'>
							<Switch id='payroll-enabled' checked={enabled} onCheckedChange={(checked: boolean) => setEnabled(checked)} />
							{t('settings:payroll.enabled')}
						</label>
						<Field>
							<FieldLabel htmlFor='payroll-day'>{t('settings:payroll.payDay')}</FieldLabel>
							<Input
								id='payroll-day'
								className='w-28'
								inputMode='numeric'
								maxLength={2}
								disabled={!enabled}
								value={day}
								onChange={(event) => setDay(event.target.value.replace(/\D/g, ''))}
							/>
							<FieldDescription>{t('settings:payroll.payDayHint')}</FieldDescription>
						</Field>
						<p className='text-sm text-muted-foreground'>{t('settings:payroll.runHint')}</p>
						<div>
							<Button type='submit' disabled={busy || !valid}>
								{t('common:action.save')}
							</Button>
						</div>
					</FieldGroup>
				</form>
			</CardContent>
		</Card>
	);
}

const toRupiahText = (minor: number | null) => (minor === null ? '' : minorToRupiah(minor));
const toMinorOrNull = (text: string) => {
	const digits = text.replace(/[^\d.]/g, '');
	const value = Number(digits);
	return text.trim() === '' || !Number.isFinite(value) ? null : rupiahToMinor(digits);
};

/** PPh 21 and BPJS toggles and parameters (ERP-0138). */
function StatutoryForm({ current }: { current: TPayrollStatutory }) {
	const { t } = useTranslation(['settings', 'common']);
	const queryClient = useQueryClient();
	const [pph21, setPph21] = useState(current.pph21Enabled);
	const [health, setHealth] = useState(current.bpjsHealthEnabled);
	const [employment, setEmployment] = useState(current.bpjsEmploymentEnabled);
	const [jkkRate, setJkkRate] = useState(current.jkkRate);
	const [healthCap, setHealthCap] = useState(toRupiahText(current.healthWageCap));
	const [pensionCap, setPensionCap] = useState(toRupiahText(current.pensionWageCap));
	const [busy, setBusy] = useState(false);
	const jkkValid = /^\d(\.\d{1,4})?$/.test(jkkRate.trim());
	const healthMinor = toMinorOrNull(healthCap);
	const valid = jkkValid && healthMinor !== null;

	const toggle = (id: string, label: string, checked: boolean, set: (value: boolean) => void) => (
		<label className='flex items-center gap-2 text-sm' htmlFor={id}>
			<Switch id={id} checked={checked} onCheckedChange={(value: boolean) => set(value)} />
			{label}
		</label>
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('settings:payroll.statutoryTitle')}</CardTitle>
				<CardDescription>{t('settings:payroll.statutoryDescription')}</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (!valid || healthMinor === null) return;
						setBusy(true);
						try {
							const saved = await savePayrollStatutory({
								pph21Enabled: pph21,
								bpjsHealthEnabled: health,
								bpjsEmploymentEnabled: employment,
								jkkRate: jkkRate.trim(),
								healthWageCap: healthMinor,
								pensionWageCap: toMinorOrNull(pensionCap),
							});
							queryClient.setQueryData(payrollStatutoryQueryOptions().queryKey, saved);
							toast.success(t('settings:payroll.saved'));
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				>
					<FieldGroup>
						{toggle('pph21-enabled', t('settings:payroll.pph21Enabled'), pph21, setPph21)}
						{toggle('bpjs-health-enabled', t('settings:payroll.bpjsHealthEnabled'), health, setHealth)}
						{toggle('bpjs-employment-enabled', t('settings:payroll.bpjsEmploymentEnabled'), employment, setEmployment)}
						<Field>
							<FieldLabel htmlFor='jkk-rate'>{t('settings:payroll.jkkRate')}</FieldLabel>
							<Input id='jkk-rate' className='w-28' value={jkkRate} onChange={(event) => setJkkRate(event.target.value)} />
							<FieldDescription>{t('settings:payroll.jkkRateHint')}</FieldDescription>
						</Field>
						<Field>
							<FieldLabel htmlFor='health-cap'>{t('settings:payroll.healthWageCap')}</FieldLabel>
							<MoneyInput value={healthCap} onValueChange={setHealthCap} />
						</Field>
						<Field>
							<FieldLabel htmlFor='pension-cap'>{t('settings:payroll.pensionWageCap')}</FieldLabel>
							<MoneyInput value={pensionCap} onValueChange={setPensionCap} />
							<FieldDescription>{t('settings:payroll.pensionWageCapHint')}</FieldDescription>
						</Field>
						<p className='text-sm text-muted-foreground'>{t('settings:payroll.statutoryHint')}</p>
						<div>
							<Button type='submit' disabled={busy || !valid}>
								{t('common:action.save')}
							</Button>
						</div>
					</FieldGroup>
				</form>
			</CardContent>
		</Card>
	);
}

/** B-39 (PG-1, PG-4, KF-H2): attendance deductions, late rule, overtime pay and the unpaid leave types. */
function DeductionForm({ current }: { current: TPayrollDeductions }) {
	const { t } = useTranslation(['settings', 'common']);
	const queryClient = useQueryClient();
	const leaveTypes = useQuery(leaveTypesQueryOptions());
	const [absence, setAbsence] = useState(current.absenceEnabled);
	const [unpaidLeave, setUnpaidLeave] = useState(current.unpaidLeaveEnabled);
	const [late, setLate] = useState(current.lateEnabled);
	const [prorate, setProrate] = useState(current.prorateEnabled);
	const [tolerance, setTolerance] = useState(String(current.lateToleranceMinutes));
	const [lateAmount, setLateAmount] = useState(toRupiahText(current.lateDeductionAmount));
	const [overtime, setOvertime] = useState(current.overtimePayEnabled);
	const [hourlyRate, setHourlyRate] = useState(toRupiahText(current.overtimeHourlyRate));
	const [unpaidTypes, setUnpaidTypes] = useState<string[]>(current.unpaidLeaveTypeIds);
	const [busy, setBusy] = useState(false);
	const toleranceValue = Number(tolerance);
	const valid = tolerance.trim() !== '' && Number.isInteger(toleranceValue) && toleranceValue >= 0 && toleranceValue <= 240;

	const toggle = (id: string, label: string, hint: string, checked: boolean, set: (value: boolean) => void) => (
		<div className='flex flex-col gap-1'>
			<label className='flex items-center gap-2 text-sm' htmlFor={id}>
				<Switch id={id} checked={checked} onCheckedChange={(value: boolean) => set(value)} />
				{label}
			</label>
			<p className='pl-11 text-xs text-muted-foreground'>{hint}</p>
		</div>
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('settings:payroll.deductionTitle')}</CardTitle>
				<CardDescription>{t('settings:payroll.deductionDescription')}</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (!valid) return;
						setBusy(true);
						try {
							const saved = await savePayrollDeductions({
								absenceEnabled: absence,
								unpaidLeaveEnabled: unpaidLeave,
								lateEnabled: late,
								prorateEnabled: prorate,
								lateToleranceMinutes: toleranceValue,
								lateDeductionAmount: toMinorOrNull(lateAmount) ?? 0,
								overtimePayEnabled: overtime,
								overtimeHourlyRate: toMinorOrNull(hourlyRate),
								unpaidLeaveTypeIds: unpaidTypes,
							});
							queryClient.setQueryData(payrollDeductionsQueryOptions().queryKey, saved);
							toast.success(t('settings:payroll.saved'));
						} catch (cause) {
							toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
						} finally {
							setBusy(false);
						}
					}}
				>
					<FieldGroup>
						{toggle('deduction-absence', t('settings:payroll.absenceEnabled'), t('settings:payroll.absenceHint'), absence, setAbsence)}
						{toggle('deduction-unpaid-leave', t('settings:payroll.unpaidLeaveEnabled'), t('settings:payroll.unpaidLeaveHint'), unpaidLeave, setUnpaidLeave)}
						<Field>
							<FieldLabel>{t('settings:payroll.unpaidLeaveTypes')}</FieldLabel>
							<div className='flex flex-col gap-2'>
								{(leaveTypes.data ?? []).map((type) => (
									<label key={type.id} className='flex items-center gap-2 text-sm' htmlFor={`unpaid-${type.id}`}>
										<Checkbox
											id={`unpaid-${type.id}`}
											checked={unpaidTypes.includes(type.id)}
											onCheckedChange={(checked: boolean) =>
												setUnpaidTypes(checked ? [...unpaidTypes, type.id] : unpaidTypes.filter((id) => id !== type.id))
											}
										/>
										{type.name}
									</label>
								))}
							</div>
							<FieldDescription>{t('settings:payroll.unpaidLeaveTypesHint')}</FieldDescription>
						</Field>
						{toggle('deduction-late', t('settings:payroll.lateEnabled'), t('settings:payroll.lateHint'), late, setLate)}
						<div className='grid gap-3 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='late-tolerance'>{t('settings:payroll.lateTolerance')}</FieldLabel>
								<Input
									id='late-tolerance'
									type='number'
									min={0}
									max={240}
									className='w-28'
									value={tolerance}
									onChange={(event) => setTolerance(event.target.value)}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor='late-amount'>{t('settings:payroll.lateAmount')}</FieldLabel>
								<MoneyInput id='late-amount' value={lateAmount} onValueChange={setLateAmount} />
							</Field>
						</div>
						{toggle('deduction-prorate', t('settings:payroll.prorateEnabled'), t('settings:payroll.prorateHint'), prorate, setProrate)}
						{toggle('overtime-pay', t('settings:payroll.overtimeEnabled'), t('settings:payroll.overtimeHint'), overtime, setOvertime)}
						<Field>
							<FieldLabel htmlFor='overtime-rate' optional>
								{t('settings:payroll.overtimeRate')}
							</FieldLabel>
							<MoneyInput id='overtime-rate' value={hourlyRate} onValueChange={setHourlyRate} />
							<FieldDescription>{t('settings:payroll.overtimeRateHint')}</FieldDescription>
						</Field>
						<p className='text-sm text-muted-foreground'>{t('settings:payroll.deductionHint')}</p>
						<div>
							<Button type='submit' disabled={busy || !valid}>
								{t('common:action.save')}
							</Button>
						</div>
					</FieldGroup>
				</form>
			</CardContent>
		</Card>
	);
}
