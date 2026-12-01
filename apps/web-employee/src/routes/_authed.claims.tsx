import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldLabel } from '@ims-erp/ui/components/field';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { FolderKanban, ReceiptText } from 'lucide-react';
import { useConfirm } from '@/components/confirm-dialog';
import { EmptyState, ErrorState, errorMessage } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { TravelItemsList } from '@/components/travel/travel-items-list';
import { TravelLinesForm } from '@/components/travel/travel-lines-form';
import {
	cancelClaim,
	isWithdrawable,
	myClaimQueryOptions,
	myClaimsQueryOptions,
	myTravelLimitsQueryOptions,
	requestClaim,
	type TMyClaim,
} from '@/lib/finance-portal-api';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import { myProjectsQueryOptions } from '@/lib/project-api';
import { newTravelLine, travelLinesPayload, travelLinesReady, type TTravelLineDraft } from '@/lib/travel-lines';

const STATUS_VARIANT: Record<TMyClaim['status'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
	draft: 'outline',
	submitted: 'secondary',
	approved: 'default',
	rejected: 'destructive',
	paid: 'default',
	cancelled: 'outline',
};

/**
 * `/claims` — the caller's travel reimbursement claims (M09-19, BP-1 b).
 *
 * @remarks
 * For travel the employee paid themself: one line per expense with a receipt
 * photo (BP-3; meals excepted), warned against the travel limits before
 * sending (BP-4). The project is required and must be one where the employee
 * has a task, finished or not; the backend checks it and its message is
 * shown. The claim goes to the owner in one step and can be withdrawn until
 * the owner decides; finance pays it.
 */
export function ClaimsPage() {
	const { t, i18n } = useTranslation('employee');
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const formRef = useRef<HTMLDivElement>(null);
	const [page, setPage] = useState(1);
	const [openId, setOpenId] = useState<string | null>(null);
	const claims = useQuery(myClaimsQueryOptions(page));
	const projects = useQuery(myProjectsQueryOptions());
	const limits = useQuery(myTravelLimitsQueryOptions);

	const [projectId, setProjectId] = useState('');
	const [notes, setNotes] = useState('');
	const [lines, setLines] = useState<TTravelLineDraft[]>(() => [newTravelLine()]);

	const refresh = () => queryClient.invalidateQueries({ queryKey: ['employee-portal', 'claims'] });
	const ready = projectId !== '' && travelLinesReady(lines, limits.data);

	const submit = useMutation({
		mutationFn: () =>
			requestClaim({
				projectId,
				notes: notes.trim() === '' ? null : notes.trim(),
				...travelLinesPayload(lines, limits.data),
			}),
		onSuccess: async () => {
			toast.success(t('claims.submitted'));
			setNotes('');
			setLines([newTravelLine()]);
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const cancel = useMutation({
		mutationFn: (id: string) => cancelClaim(id),
		onSuccess: async () => {
			toast.success(t('claims.cancelled'));
			await refresh();
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const projectList = projects.data ?? [];
	const rows = claims.data?.data ?? [];
	const totalPages = claims.data?.pagination.totalPages ?? 1;
	const projectName = (id: string | null) => (id ? (projectList.find((project) => project.id === id)?.title ?? null) : null);
	const startClaim = () => {
		formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		formRef.current?.querySelector<HTMLElement>('select, input, textarea')?.focus();
	};

	return (
		<div className='flex flex-col gap-4 md:gap-6'>
			<header className='space-y-1'>
				<h1 className='text-xl font-semibold md:text-2xl'>{t('claims.title')}</h1>
				<p className='text-sm text-muted-foreground'>{t('claims.subtitle')}</p>
			</header>

			<Card size='sm'>
				<CardHeader>
					<CardTitle className='text-sm'>{t('claims.howTitle')}</CardTitle>
				</CardHeader>
				<CardContent>
					<ol className='list-decimal space-y-1 pl-5 text-sm text-muted-foreground'>
						<li>{t('claims.how1')}</li>
						<li>{t('claims.how2')}</li>
						<li>{t('claims.how3')}</li>
						<li>{t('claims.how4')}</li>
					</ol>
				</CardContent>
			</Card>

			<div ref={formRef}>
				{projects.isPending ? (
					<PageSkeleton cards={1} />
				) : projects.isError ? (
					<ErrorState error={projects.error} />
				) : projectList.length === 0 ? (
					<EmptyState icon={FolderKanban} title={t('claims.noProjects')} description={t('claims.noProjectsHint')} bordered />
				) : (
					<Card>
						<CardHeader>
							<CardTitle className='text-base'>{t('claims.new')}</CardTitle>
						</CardHeader>
						<CardContent>
							<form
								className='space-y-4'
								onSubmit={(event) => {
									event.preventDefault();
									if (ready) submit.mutate();
								}}
							>
								<Field>
									<FieldLabel htmlFor='claim-project'>{t('travel.project')}</FieldLabel>
									<NativeSelect
										id='claim-project'
										className='w-full'
										required
										value={projectId}
										onChange={(event) => setProjectId(event.target.value)}
									>
										<NativeSelectOption value=''>{t('travel.projectPlaceholder')}</NativeSelectOption>
										{projectList.map((project) => (
											<NativeSelectOption key={project.id} value={project.id}>
												{project.code} · {project.title}
											</NativeSelectOption>
										))}
									</NativeSelect>
									<FieldDescription>{t('claims.projectHint')}</FieldDescription>
								</Field>

								<TravelLinesForm
									idPrefix='claim'
									lines={lines}
									onChange={setLines}
									limits={limits.data}
									limitsFailed={limits.isError}
								/>

								<Field>
									<FieldLabel htmlFor='claim-notes'>{t('travel.notes')}</FieldLabel>
									<Textarea
										id='claim-notes'
										rows={2}
										maxLength={1000}
										value={notes}
										onChange={(event) => setNotes(event.target.value)}
									/>
									<FieldDescription>{t('travel.notesHint')}</FieldDescription>
								</Field>

								<Button type='submit' className='w-full sm:w-auto' disabled={!ready || submit.isPending}>
									{t('claims.submit')}
								</Button>
								{!ready ? <p className='text-xs text-muted-foreground'>{t('travel.incomplete')}</p> : null}
							</form>
						</CardContent>
					</Card>
				)}
			</div>

			<section className='space-y-3'>
				<h2 className='text-base font-semibold'>{t('claims.listTitle')}</h2>
				{claims.isPending ? (
					<PageSkeleton cards={1} />
				) : claims.isError ? (
					<ErrorState error={claims.error} />
				) : rows.length === 0 ? (
					<EmptyState
						icon={ReceiptText}
						title={t('claims.empty')}
						description={t('claims.emptyHint')}
						action={
							projectList.length > 0 ? (
								<Button size='sm' onClick={startClaim}>
									{t('claims.emptyAction')}
								</Button>
							) : undefined
						}
						bordered
					/>
				) : (
					<>
						<ul className='divide-y rounded-lg border'>
							{rows.map((row) => (
								<li key={row.id} className='space-y-3 p-3 text-sm'>
									<div className='flex flex-wrap items-center justify-between gap-2'>
										<div className='min-w-0 space-y-0.5'>
											<p className='font-medium'>
												{formatIdr(row.totalAmount)} · <span className='font-mono text-xs'>{row.code}</span>
											</p>
											<p className='text-xs text-muted-foreground'>
												{formatBusinessDate(row.claimDate, i18n.language)}
												{projectName(row.projectId) ? ` · ${projectName(row.projectId)}` : ''}
											</p>
											{row.notes ? <p className='text-xs text-muted-foreground'>{row.notes}</p> : null}
										</div>
										<div className='flex flex-wrap items-center gap-2'>
											<Badge variant={STATUS_VARIANT[row.status]} title={t(`claims.statusHint.${row.status}`)}>
												{t(`claims.status.${row.status}`)}
											</Badge>
											<Button size='sm' variant='ghost' onClick={() => setOpenId(openId === row.id ? null : row.id)}>
												{openId === row.id ? t('travel.hideLines') : t('travel.showLines')}
											</Button>
											{isWithdrawable(row.status) ? (
												<Button
													size='sm'
													variant='outline'
													disabled={cancel.isPending}
													onClick={async () => {
														if (await confirm({ title: t('claims.cancelConfirm') })) cancel.mutate(row.id);
													}}
												>
													{t('claims.cancel')}
												</Button>
											) : null}
										</div>
									</div>
									{openId === row.id ? <ClaimLines id={row.id} /> : null}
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
			</section>
		</div>
	);
}

/** The lines of one claim, loaded when it is opened. */
function ClaimLines({ id }: { id: string }) {
	const detail = useQuery(myClaimQueryOptions(id));
	if (detail.isPending) return <PageSkeleton cards={1} />;
	if (detail.isError) return <ErrorState error={detail.error} size='sm' />;
	return <TravelItemsList items={detail.data.items} />;
}

export const Route = createFileRoute('/_authed/claims')({
	component: ClaimsPage,
});
