import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState, errorMessage } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { formatBusinessDate, formatIdr, rupiahToMinor } from '@/lib/format';
import { cancelAdvance, myAdvancesQueryOptions, requestAdvance, type TMyAdvance } from '@/lib/portal-api';
import { myProjectsQueryOptions } from '@/lib/project-api';

/** No project picked: the advance is for any project the employee works on. */
const ANY_PROJECT = 'any';

const STATUS_VARIANT: Record<TMyAdvance['status'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
	draft: 'outline',
	submitted: 'secondary',
	approved: 'default',
	disbursed: 'default',
	settled: 'outline',
	cancelled: 'outline',
};

/**
 * `/advances` — the caller's cash advances (PH-PORTAL: RO6, OB13, KL-10).
 *
 * @remarks
 * The employee asks for an advance for themself; the request goes straight to
 * the owner (created and submitted in one step) and can be withdrawn until it
 * is approved. Only someone with an open task in an active project may hold
 * one (KL-10), and an unsettled advance blocks a new one (FU12): both are the
 * backend's checks, shown here as its message. The owner approves and pays it
 * out in the ERP; settling with receipts is M09-19.
 */
export function AdvancesPage() {
	const { t, i18n } = useTranslation('employee');
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [page, setPage] = useState(1);
	const advances = useQuery(myAdvancesQueryOptions(page));
	const projects = useQuery(myProjectsQueryOptions({ status: 'active' }));

	const [projectId, setProjectId] = useState(ANY_PROJECT);
	const [amount, setAmount] = useState('');
	const [purpose, setPurpose] = useState('');

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['employee-portal', 'advances'] });

	const amountMinor = amount.trim() === '' ? 0 : rupiahToMinor(amount);
	const canSubmit = amountMinor > 0 && purpose.trim() !== '';

	const submit = useMutation({
		mutationFn: () =>
			requestAdvance({
				projectId: projectId === ANY_PROJECT ? null : projectId,
				amount: amountMinor,
				purpose: purpose.trim(),
			}),
		onSuccess: async () => {
			toast.success(t('advances.submitted'));
			setAmount('');
			setPurpose('');
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const cancel = useMutation({
		mutationFn: (id: string) => cancelAdvance(id),
		onSuccess: async () => {
			toast.success(t('advances.cancelled'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const rows = advances.data?.data ?? [];
	const totalPages = advances.data?.pagination.totalPages ?? 1;
	const projectName = (id: string | null) =>
		id ? ((projects.data ?? []).find((project) => project.id === id)?.title ?? null) : null;

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<header className='space-y-1'>
				<h1 className='text-xl font-semibold md:text-2xl'>{t('advances.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('advances.subtitle')}</p>
			</header>

			<Card>
				<CardHeader>
					<CardTitle className='text-base'>{t('advances.request')}</CardTitle>
				</CardHeader>
				<CardContent>
					<form
						className='space-y-4'
						onSubmit={(event) => {
							event.preventDefault();
							if (canSubmit) submit.mutate();
						}}
					>
						<FieldGroup className='grid gap-4 sm:grid-cols-2'>
							<Field>
								<FieldLabel htmlFor='advance-project'>{t('advances.project')}</FieldLabel>
								<Select value={projectId} onValueChange={(value) => setProjectId(value ?? ANY_PROJECT)}>
									<SelectTrigger id='advance-project'>
										<SelectValue>
											{(value: string) => (value === ANY_PROJECT ? t('advances.projectAny') : (projectName(value) ?? value))}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={ANY_PROJECT}>{t('advances.projectAny')}</SelectItem>
										{(projects.data ?? []).map((project) => (
											<SelectItem key={project.id} value={project.id}>
												{project.code} · {project.title}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<FieldDescription>{t('advances.projectHint')}</FieldDescription>
							</Field>
							<Field>
								<FieldLabel htmlFor='advance-amount'>{t('advances.amount')}</FieldLabel>
								<Input
									id='advance-amount'
									type='number'
									inputMode='numeric'
									min={1}
									step={1}
									value={amount}
									onChange={(event) => setAmount(event.target.value)}
								/>
								<FieldDescription>{t('advances.amountHint')}</FieldDescription>
							</Field>
							<Field className='sm:col-span-2'>
								<FieldLabel htmlFor='advance-purpose'>{t('advances.purpose')}</FieldLabel>
								<Textarea
									id='advance-purpose'
									maxLength={500}
									value={purpose}
									onChange={(event) => setPurpose(event.target.value)}
								/>
								<FieldDescription>{t('advances.purposeHint')}</FieldDescription>
							</Field>
						</FieldGroup>
						<Button type='submit' disabled={!canSubmit || submit.isPending}>
							{t('advances.submit')}
						</Button>
					</form>
				</CardContent>
			</Card>

			{advances.isPending ? (
				<PageSkeleton cards={1} />
			) : advances.isError ? (
				<ErrorState error={advances.error} />
			) : rows.length === 0 ? (
				<EmptyState title={t('advances.empty')} description={t('advances.emptyHint')} bordered />
			) : (
				<>
					<ul className='divide-y rounded-lg border'>
						{rows.map((row) => (
							<li key={row.id} className='flex flex-wrap items-center justify-between gap-2 p-3 text-sm'>
								<div className='min-w-0 space-y-0.5'>
									<p className='font-medium'>
										{formatIdr(row.amount)} · <span className='font-mono text-xs'>{row.code}</span>
									</p>
									<p className='text-xs text-muted-foreground'>
										{formatBusinessDate(row.requestDate, i18n.language)}
										{projectName(row.projectId) ? ` · ${projectName(row.projectId)}` : ''}
									</p>
									<p className='text-xs text-muted-foreground'>{row.purpose}</p>
								</div>
								<div className='flex items-center gap-2'>
									<Badge variant={STATUS_VARIANT[row.status]} title={t(`advances.statusHint.${row.status}`)}>
										{t(`advances.status.${row.status}`)}
									</Badge>
									{row.status === 'draft' || row.status === 'submitted' ? (
										<Button
											size='sm'
											variant='outline'
											disabled={cancel.isPending}
											onClick={async () => {
												if (await confirm({ title: t('advances.cancelConfirm') })) cancel.mutate(row.id);
											}}
										>
											{t('advances.cancel')}
										</Button>
									) : null}
								</div>
							</li>
						))}
					</ul>
					{totalPages > 1 && (
						<div className='flex items-center justify-end gap-2'>
							<Button size='sm' variant='outline' disabled={page <= 1} onClick={() => setPage(page - 1)}>
								{t('wages.previous')}
							</Button>
							<span className='text-sm text-muted-foreground'>{t('wages.page', { page, total: totalPages })}</span>
							<Button size='sm' variant='outline' disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
								{t('wages.next')}
							</Button>
						</div>
					)}
				</>
			)}
		</div>
	);
}

export const Route = createFileRoute('/_authed/advances')({
	component: AdvancesPage,
});
