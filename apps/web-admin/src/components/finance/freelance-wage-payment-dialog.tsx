import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { RequiredLegend } from '@/components/form/field-label';
import { FormField } from '@/components/form/form-field';
import { MoneyInput } from '@/components/money-input';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { toast } from '@/components/toast';
import { cashBankAccountsQueryOptions, toMinor } from '@/lib/finance-api';
import { formatBusinessDate, formatIdr, todayBusinessDate } from '@/lib/format';
import { payFreelanceWage, type TFreelancePayRow, type TFreelanceWagePaymentFields } from '@/lib/hr-records-api';
import { projectsQueryOptions } from '@/lib/project-api';

const METHODS = ['bank_transfer', 'cash', 'e_wallet'] as const;

/**
 * Pays a freelance wage from the recap (M09-18, KL-4): finance picks the
 * cash/bank account and the date, and the server records the wage, books it
 * as a project cost and executes the payment in one step.
 *
 * @remarks
 * Daily: every valid day of the period not paid yet, at the employee's daily
 * rate (read-only, from the recap). Lump sum: one job of one project, with
 * the amount and what the job was. The rules are shown before the fields are
 * filled (RF-31); the server checks everything again.
 */
export function FreelanceWagePaymentDialog({
	row,
	from,
	to,
	onClose,
}: {
	row: TFreelancePayRow;
	from: string;
	to: string;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation(['finance', 'common']);
	const queryClient = useQueryClient();
	const daily = row.rateType === 'daily';
	const accounts = useQuery(cashBankAccountsQueryOptions());
	const projects = useQuery({ ...projectsQueryOptions({ status: 'active', limit: 100 }), enabled: !daily });
	const [accountId, setAccountId] = useState('');
	const [date, setDate] = useState(todayBusinessDate());
	const [method, setMethod] = useState<TFreelanceWagePaymentFields['paymentMethod']>('bank_transfer');
	const [notes, setNotes] = useState('');
	const [projectId, setProjectId] = useState('');
	const [value, setValue] = useState('');
	const [job, setJob] = useState('');
	const [touched, setTouched] = useState(false);

	const unpaidDays = row.days.filter((day) => day.reported && !day.paid);
	const amount = daily ? (row.unpaidAmount ?? 0) : toMinor(value);
	const errors = {
		account: accountId === '' ? t('finance:freelanceWage.error.account') : null,
		date: date === '' ? t('finance:freelanceWage.error.date') : null,
		project: !daily && projectId === '' ? t('finance:freelanceWage.error.project') : null,
		amount: !daily && !(amount > 0) ? t('finance:freelanceWage.error.amount') : null,
		job: !daily && job.trim() === '' ? t('finance:freelanceWage.error.job') : null,
	};
	const valid = Object.values(errors).every((error) => error === null) && amount > 0;
	const shown = (error: string | null) => (touched ? error : null);

	const save = useMutation({
		mutationFn: () => {
			const payment = { cashBankAccountId: accountId, paymentDate: date, paymentMethod: method, notes: notes.trim() || null };
			return payFreelanceWage(
				daily
					? { rateType: 'daily', employeeId: row.employeeId, from, to, ...payment }
					: { rateType: 'lump_sum', employeeId: row.employeeId, projectId, amount, description: job.trim(), ...payment },
			);
		},
		onSuccess: () => {
			toast.success(t('finance:freelanceWage.paid', { name: row.name, amount: formatIdr(amount) }));
			void queryClient.invalidateQueries({ queryKey: ['hr', 'freelance-pay'] });
			void queryClient.invalidateQueries({ queryKey: ['payments'] });
			void queryClient.invalidateQueries({ queryKey: ['projects'] });
			onClose();
		},
		onError: (error: Error) => toast.error(error.message),
	});

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-lg'>
				<form
					className='flex flex-col gap-4'
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						setTouched(true);
						if (valid) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('finance:freelanceWage.title', { name: row.name })}</DialogTitle>
						<DialogDescription>{t('finance:freelanceWage.description')}</DialogDescription>
					</DialogHeader>
					<RequiredLegend />
					{daily ? (
						<div className='rounded-md border bg-muted/40 p-3 text-sm'>
							<div className='flex justify-between gap-3'>
								<span>{t('finance:freelanceWage.dailySummary', { days: unpaidDays.length, rate: formatIdr(row.dailyRate ?? 0) })}</span>
								<span className='font-medium'>{formatIdr(amount)}</span>
							</div>
							<p className='mt-1 text-muted-foreground text-xs'>
								{unpaidDays.map((day) => `${formatBusinessDate(day.date, i18n.language)} (${day.projects.join(', ')})`).join(' · ')}
							</p>
							<p className='mt-1 text-muted-foreground text-xs'>{t('finance:freelanceWage.dailyRule')}</p>
						</div>
					) : (
						<>
							<FormField id='fw-project' label={t('finance:freelanceWage.project')} required description={t('finance:freelanceWage.projectHint')} error={shown(errors.project)}>
								<Select value={projectId} onValueChange={(next: string | null) => setProjectId(next ?? '')}>
									<SelectTrigger id='fw-project' aria-invalid={!!shown(errors.project)}>
										<SelectValue placeholder={t('finance:freelanceWage.projectPlaceholder')} />
									</SelectTrigger>
									<SelectContent>
										{(projects.data?.data ?? []).map((project) => (
											<SelectItem key={project.id} value={project.id}>
												{project.code} — {project.title}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</FormField>
							<FormField id='fw-amount' label={t('finance:freelanceWage.amount')} required description={t('finance:freelanceWage.amountHint')} error={shown(errors.amount)}>
								<MoneyInput id='fw-amount' value={value} onValueChange={setValue} aria-invalid={!!shown(errors.amount)} />
							</FormField>
							<FormField id='fw-job' label={t('finance:freelanceWage.job')} required description={t('finance:freelanceWage.jobHint')} error={shown(errors.job)}>
								<Input id='fw-job' maxLength={300} value={job} onChange={(event) => setJob(event.target.value)} aria-invalid={!!shown(errors.job)} />
							</FormField>
						</>
					)}
					<FormField id='fw-account' label={t('finance:cashBank.title')} required description={t('finance:freelanceWage.accountHint')} error={shown(errors.account)}>
						<Select value={accountId} onValueChange={(next: string | null) => setAccountId(next ?? '')}>
							<SelectTrigger id='fw-account' aria-invalid={!!shown(errors.account)}>
								<SelectValue placeholder={t('finance:freelanceWage.accountPlaceholder')} />
							</SelectTrigger>
							<SelectContent>
								{(accounts.data ?? [])
									.filter((account) => account.isActive)
									.map((account) => (
										<SelectItem key={account.id} value={account.id}>
											{account.code} — {account.name}
										</SelectItem>
									))}
							</SelectContent>
						</Select>
					</FormField>
					<div className='grid gap-3 sm:grid-cols-2'>
						<FormField id='fw-date' label={t('finance:common.date')} required description={t('finance:freelanceWage.dateHint')} error={shown(errors.date)}>
							<DatePicker id='fw-date' value={date} onChange={setDate} />
						</FormField>
						<FormField id='fw-method' label={t('finance:freelanceWage.method')} required>
							<Select value={method} onValueChange={(next: string | null) => setMethod((next ?? 'bank_transfer') as typeof method)}>
								<SelectTrigger id='fw-method'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{METHODS.map((item) => (
										<SelectItem key={item} value={item}>
											{t(`finance:freelanceWage.methods.${item}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
					</div>
					<FormField id='fw-notes' label={t('finance:freelanceWage.notes')} optional>
						<Input id='fw-notes' maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
					</FormField>
					<p className='text-muted-foreground text-xs'>{t('finance:freelanceWage.effect')}</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={save.isPending || (touched && !valid)}>
							{t('finance:freelanceWage.submit', { amount: formatIdr(amount > 0 ? amount : 0) })}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}
