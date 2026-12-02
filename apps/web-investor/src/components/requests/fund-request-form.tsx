import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Field, FieldDescription, FieldError, FieldGroup } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FieldLabel } from '@/components/form/field-label';
import { MoneyInput } from '@/components/money-input';
import { toast } from '@/components/toast';
import { checkRequestAmount, type TAmountProblem } from '@/lib/fund-request';
import { formatAmount, todayBusinessDate } from '@/lib/format';
import { PORTAL_QUERY_KEY, submitFundRequest } from '@/lib/portal-api';

type TValues = { amount: string; transferDate: string; note: string; proof: File | null };

/**
 * "Tambah modal" (`direction: 'in'`) or "Penarikan" (`direction: 'out'`) in one
 * TanStack Form: amount through `MoneyInput` → `toMinor` (shared money
 * module), the transfer date and the required proof for a deposit, an
 * optional note. A withdrawal is capped by `available` (decision 3); the
 * backend re-checks both rules.
 */
export function FundRequestForm({ direction, available }: { direction: 'in' | 'out'; available?: number }) {
	const { t } = useTranslation(['investor', 'common']);
	const queryClient = useQueryClient();
	const ceiling = direction === 'out' ? (available ?? 0) : undefined;

	const amountMessage = (problem: TAmountProblem): string => {
		switch (problem) {
			case 'required':
				return t('requests.error.required');
			case 'invalid':
				return t('requests.error.invalid');
			case 'notPositive':
				return t('requests.error.notPositive');
			case 'exceedsAvailable':
				return t('requests.error.exceedsAvailable', { amount: formatAmount(ceiling ?? 0) });
		}
	};

	const submit = useMutation({
		mutationFn: (value: TValues) => {
			const amount = checkRequestAmount(value.amount, ceiling);
			if (!amount.ok) throw new Error(amountMessage(amount.problem));
			const note = value.note.trim() || null;
			if (direction === 'out') return submitFundRequest({ direction, amount: amount.minor, note });
			if (!value.proof) throw new Error(t('requests.error.proofRequired'));
			return submitFundRequest({
				direction,
				amount: amount.minor,
				transferDate: value.transferDate,
				note,
				proof: value.proof,
			});
		},
		onSuccess: async () => {
			toast.success(t('requests.submitted'));
			form.reset();
			await queryClient.invalidateQueries({ queryKey: PORTAL_QUERY_KEY });
		},
		onError: (error) => toast.error(error instanceof Error ? error.message : t('common:error.failed')),
	});

	const form = useForm({
		defaultValues: { amount: '', transferDate: todayBusinessDate(), note: '', proof: null } as TValues,
		onSubmit: async ({ value }) => {
			await submit.mutateAsync(value).catch(() => undefined);
		},
	});

	const idPrefix = `fund-${direction}`;

	return (
		<form
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				void form.handleSubmit();
			}}
		>
			<FieldGroup>
				<form.Field
					name='amount'
					validators={{
						onChange: ({ value }) => {
							if (value === '') return undefined;
							const result = checkRequestAmount(value, ceiling);
							return result.ok ? undefined : amountMessage(result.problem);
						},
						onSubmit: ({ value }) => {
							const result = checkRequestAmount(value, ceiling);
							return result.ok ? undefined : amountMessage(result.problem);
						},
					}}
				>
					{(field) => (
						<Field data-invalid={field.state.meta.errors.length > 0 || undefined}>
							<FieldLabel htmlFor={`${idPrefix}-amount`}>{t('requests.amount')}</FieldLabel>
							<MoneyInput
								id={`${idPrefix}-amount`}
								value={field.state.value}
								onValueChange={field.handleChange}
								onBlur={field.handleBlur}
								aria-invalid={field.state.meta.errors.length > 0 || undefined}
							/>
							{direction === 'out' ? (
								<FieldDescription>
									{t('requests.available', { amount: formatAmount(ceiling ?? 0) })} · {t('requests.availableHint')}
								</FieldDescription>
							) : null}
							<FieldError>{field.state.meta.errors.map(String).join(' ')}</FieldError>
						</Field>
					)}
				</form.Field>

				{direction === 'in' ? (
					<>
						<form.Field
							name='transferDate'
							validators={{ onSubmit: ({ value }) => (value ? undefined : t('requests.error.dateRequired')) }}
						>
							{(field) => (
								<Field data-invalid={field.state.meta.errors.length > 0 || undefined}>
									<FieldLabel htmlFor={`${idPrefix}-date`}>{t('requests.transferDate')}</FieldLabel>
									<DatePicker
										id={`${idPrefix}-date`}
										value={field.state.value}
										onChange={field.handleChange}
										max={todayBusinessDate()}
										required
									/>
									<FieldError>{field.state.meta.errors.map(String).join(' ')}</FieldError>
								</Field>
							)}
						</form.Field>
						<form.Field
							name='proof'
							validators={{ onSubmit: ({ value }) => (value ? undefined : t('requests.error.proofRequired')) }}
						>
							{(field) => (
								<Field data-invalid={field.state.meta.errors.length > 0 || undefined}>
									<FieldLabel htmlFor={`${idPrefix}-proof`}>{t('requests.proof')}</FieldLabel>
									<Input
										// Re-mounted after a reset so the browser clears the chosen file.
										key={field.state.value ? 'chosen' : 'empty'}
										id={`${idPrefix}-proof`}
										type='file'
										accept='image/*,application/pdf'
										required
										onChange={(event) => field.handleChange(event.target.files?.[0] ?? null)}
									/>
									<FieldDescription>{t('requests.proofHint')}</FieldDescription>
									<FieldError>{field.state.meta.errors.map(String).join(' ')}</FieldError>
								</Field>
							)}
						</form.Field>
					</>
				) : null}

				<form.Field name='note'>
					{(field) => (
						<Field>
							<FieldLabel htmlFor={`${idPrefix}-note`} optional>
								{t('requests.note')}
							</FieldLabel>
							<Textarea
								id={`${idPrefix}-note`}
								rows={3}
								maxLength={500}
								value={field.state.value}
								onChange={(event) => field.handleChange(event.target.value)}
							/>
						</Field>
					)}
				</form.Field>

				<Button type='submit' disabled={submit.isPending}>
					{submit.isPending
						? t('requests.submitting')
						: direction === 'in'
							? t('requests.submitDeposit')
							: t('requests.submitWithdrawal')}
				</Button>
			</FieldGroup>
		</form>
	);
}
