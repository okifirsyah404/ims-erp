import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Switch } from '@ims-erp/ui/components/switch';
import { ErrorState } from '@/components/empty-state';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import {
	saveTravelSettings,
	TRAVEL_CATEGORIES,
	TRAVEL_LIMIT_UNITS,
	travelSettingsQueryOptions,
	type TTravelCategory,
	type TTravelLimitUnit,
	type TTravelSettings,
} from '@/lib/finance-api';
import { formatDateTime, minorToRupiah, rupiahToMinor } from '@/lib/format';
import { usePermission } from '@/lib/use-permission';

/**
 * `/settings/travel` — M09-19 (BP-2, BP-4): the daily meal allowance in and
 * out of town and the travel cost limit per category. Finance reads it
 * (`travel_setting:read`), the owner changes it (`travel_setting:update`);
 * the backend enforces both and validates the limits again.
 */
export const Route = createFileRoute('/_authed/settings/travel/')({
	component: TravelSettingsPage,
});

function TravelSettingsPage() {
	const { t } = useTranslation(['settings', 'common']);
	const query = useQuery(travelSettingsQueryOptions());
	const canUpdate = usePermission('travel_setting.update');

	return (
		<div className='mx-auto flex max-w-3xl flex-col gap-6 p-6'>
			<div>
				<h1 className='text-2xl font-bold'>{t('settings:travel.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('settings:travel.description')}</p>
			</div>
			{query.isPending ? (
				<PageSkeleton cards={2} />
			) : query.isError ? (
				<ErrorState error={query.error} bordered />
			) : (
				<TravelSettingsForm key={query.data.updatedAt ?? 'new'} current={query.data} canUpdate={canUpdate} />
			)}
		</div>
	);
}

type TLimitRow = { enabled: boolean; unit: TTravelLimitUnit; amount: string };

const toRupiahText = (minor: number | null) => (minor === null ? '' : minorToRupiah(minor));
/** Canonical rupiah text from `MoneyInput` → sen, or null when empty or unreadable. */
const toMinorOrNull = (text: string): number | null => {
	if (text.trim() === '') return null;
	try {
		return rupiahToMinor(text);
	} catch {
		return null;
	}
};
/** `per_night` is only offered (and accepted by the server) for accommodation. */
const unitsFor = (category: TTravelCategory) =>
	TRAVEL_LIMIT_UNITS.filter((unit) => unit !== 'per_night' || category === 'accommodation');

function TravelSettingsForm({ current, canUpdate }: { current: TTravelSettings; canUpdate: boolean }) {
	const { t, i18n } = useTranslation(['settings', 'finance', 'common']);
	const queryClient = useQueryClient();
	const [mealInTown, setMealInTown] = useState(toRupiahText(current.mealAllowanceInTown));
	const [mealOutOfTown, setMealOutOfTown] = useState(toRupiahText(current.mealAllowanceOutOfTown));
	const [rows, setRows] = useState<Record<TTravelCategory, TLimitRow>>(() => {
		const initial = {} as Record<TTravelCategory, TLimitRow>;
		for (const category of TRAVEL_CATEGORIES) {
			const limit = current.limits.find((row) => row.travelCategory === category);
			initial[category] = limit
				? { enabled: true, unit: limit.unit, amount: minorToRupiah(limit.limitAmount) }
				: { enabled: false, unit: category === 'accommodation' ? 'per_night' : 'per_line', amount: '' };
		}
		return initial;
	});
	const [busy, setBusy] = useState(false);
	const update = (category: TTravelCategory, patch: Partial<TLimitRow>) =>
		setRows((previous) => ({ ...previous, [category]: { ...previous[category], ...patch } }));
	const limitsValid = TRAVEL_CATEGORIES.every((category) => {
		const row = rows[category];
		if (!row.enabled) return true;
		const minor = toMinorOrNull(row.amount);
		return minor !== null && minor > 0;
	});
	const disabled = !canUpdate || busy;

	return (
		<form
			className='flex flex-col gap-6'
			onSubmit={async (event) => {
				event.preventDefault();
				if (!canUpdate || !limitsValid) return;
				setBusy(true);
				try {
					const saved = await saveTravelSettings({
						mealAllowanceInTown: toMinorOrNull(mealInTown),
						mealAllowanceOutOfTown: toMinorOrNull(mealOutOfTown),
						limits: TRAVEL_CATEGORIES.filter((category) => rows[category].enabled).map((category) => ({
							travelCategory: category,
							unit: rows[category].unit,
							limitAmount: toMinorOrNull(rows[category].amount) ?? 0,
						})),
					});
					queryClient.setQueryData(travelSettingsQueryOptions().queryKey, saved);
					await queryClient.invalidateQueries({ queryKey: travelSettingsQueryOptions().queryKey });
					toast.success(t('settings:travel.saved'));
				} catch (cause) {
					toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
				} finally {
					setBusy(false);
				}
			}}
		>
			{!canUpdate ? (
				<p className='rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground'>{t('settings:travel.ownerOnly')}</p>
			) : null}
			<p className='text-xs text-muted-foreground'>
				{current.updatedAt
					? t('settings:travel.lastUpdated', { date: formatDateTime(current.updatedAt, i18n.language) })
					: t('settings:travel.notSetYet')}
			</p>

			<Card>
				<CardHeader>
					<CardTitle>{t('settings:travel.mealTitle')}</CardTitle>
					<CardDescription>{t('settings:travel.mealDescription')}</CardDescription>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						<div className='grid gap-3 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='meal-in-town' optional>
									{t('settings:travel.mealInTown')}
								</FieldLabel>
								<MoneyInput id='meal-in-town' disabled={disabled} value={mealInTown} onValueChange={setMealInTown} />
							</Field>
							<Field>
								<FieldLabel htmlFor='meal-out-of-town' optional>
									{t('settings:travel.mealOutOfTown')}
								</FieldLabel>
								<MoneyInput id='meal-out-of-town' disabled={disabled} value={mealOutOfTown} onValueChange={setMealOutOfTown} />
							</Field>
						</div>
						<FieldDescription>{t('settings:travel.mealHint')}</FieldDescription>
					</FieldGroup>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>{t('settings:travel.limitsTitle')}</CardTitle>
					<CardDescription>{t('settings:travel.limitsDescription')}</CardDescription>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						<FieldDescription>{t('settings:travel.limitHint')}</FieldDescription>
						{TRAVEL_CATEGORIES.map((category) => {
							const row = rows[category];
							const label = t(`finance:travelCategory.${category}`);
							const minor = toMinorOrNull(row.amount);
							const invalid = row.enabled && (minor === null || minor <= 0);
							return (
								<div key={category} className='grid items-end gap-3 border-b pb-3 last:border-0 sm:grid-cols-[12rem_10rem_1fr]'>
									<label className='flex items-center gap-2 self-center text-sm font-medium' htmlFor={`limit-${category}`}>
										<Switch
											id={`limit-${category}`}
											checked={row.enabled}
											disabled={disabled}
											aria-label={`${t('settings:travel.limitEnabled')} ${label}`}
											onCheckedChange={(checked: boolean) => update(category, { enabled: checked })}
										/>
										{label}
									</label>
									{row.enabled ? (
										<>
											<Field>
												<FieldLabel htmlFor={`limit-unit-${category}`}>{t('settings:travel.unit')}</FieldLabel>
												<Select
													value={row.unit}
													disabled={disabled}
													onValueChange={(value: string | null) => value && update(category, { unit: value as TTravelLimitUnit })}
												>
													<SelectTrigger id={`limit-unit-${category}`} className='w-full'>
														<SelectValue>{(value: string) => t(`settings:travel.unit.${value as TTravelLimitUnit}`)}</SelectValue>
													</SelectTrigger>
													<SelectContent>
														{unitsFor(category).map((unit) => (
															<SelectItem key={unit} value={unit}>
																{t(`settings:travel.unit.${unit}`)}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</Field>
											<Field data-invalid={invalid || undefined}>
												<FieldLabel htmlFor={`limit-amount-${category}`} required>
													{t('settings:travel.amount')}
												</FieldLabel>
												<MoneyInput
													id={`limit-amount-${category}`}
													disabled={disabled}
													aria-invalid={invalid || undefined}
													value={row.amount}
													onValueChange={(value) => update(category, { amount: value })}
												/>
											</Field>
										</>
									) : (
										<p className='text-sm text-muted-foreground sm:col-span-2'>{t('settings:travel.noLimit')}</p>
									)}
								</div>
							);
						})}
						{!limitsValid ? <p className='text-sm text-destructive'>{t('settings:travel.invalid')}</p> : null}
					</FieldGroup>
				</CardContent>
			</Card>

			{canUpdate ? (
				<div>
					<Button type='submit' disabled={busy || !limitsValid}>
						{t('common:action.save')}
					</Button>
				</div>
			) : null}
		</form>
	);
}
