import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@ims-erp/ui/components/native-select';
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
import { TravelItemsList } from '@/components/travel/travel-items-list';
import { TravelLinesForm } from '@/components/travel/travel-lines-form';
import {
	cancelSettlement,
	isWithdrawable,
	mySettlementQueryOptions,
	mySettlementsQueryOptions,
	myTravelLimitsQueryOptions,
	settleAdvance,
	type TMySettlement,
	type TTravelLimits,
} from '@/lib/finance-portal-api';
import { formatBusinessDate, formatIdr, rupiahToMinor } from '@/lib/format';
import { cancelAdvance, myAdvancesQueryOptions, requestAdvance, type TMyAdvance } from '@/lib/portal-api';
import { myProjectsQueryOptions, type TProject } from '@/lib/project-api';
import {
	newTravelLine,
	travelLinesPayload,
	travelLinesReady,
	travelLinesTotal,
	type TTravelLineDraft,
} from '@/lib/travel-lines';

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

const SETTLEMENT_VARIANT: Record<TMySettlement['status'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
	draft: 'outline',
	submitted: 'secondary',
	verified: 'secondary',
	approved: 'default',
	rejected: 'destructive',
	paid: 'default',
	cancelled: 'outline',
};

/** Settlements fetched to know which advance already has one waiting. */
const SETTLEMENT_LOOKUP_LIMIT = 100;

/**
 * `/advances` — the caller's cash advances (PH-PORTAL: RO6, OB13, KL-10) and
 * their settlements (M09-19, BP-1 a).
 *
 * @remarks
 * The employee asks for an advance for themself; the request goes straight to
 * the owner (created and submitted in one step) and can be withdrawn until it
 * is approved. Only someone with an open task in an active project may hold
 * one (KL-10), and an unsettled advance blocks a new one (FU12): both are the
 * backend's checks, shown here as its message. The owner approves and pays it
 * out in the ERP. A paid-out advance with no settlement waiting is accounted
 * for here with travel lines and a receipt per line (BP-3), warned against
 * the travel limits (BP-4); an advance without a project names one. The
 * settlement goes to the owner in one step and can be withdrawn until the
 * owner decides; the form shows what is left to return or still owed.
 */
export function AdvancesPage() {
	const { t, i18n } = useTranslation('employee');
	const queryClient = useQueryClient();
	const confirm = useConfirm();
	const [page, setPage] = useState(1);
	const [settlementPage, setSettlementPage] = useState(1);
	const [settlingId, setSettlingId] = useState<string | null>(null);
	const [openSettlementId, setOpenSettlementId] = useState<string | null>(null);
	const advances = useQuery(myAdvancesQueryOptions(page));
	const projects = useQuery(myProjectsQueryOptions({ status: 'active' }));
	const allProjects = useQuery(myProjectsQueryOptions());
	const settlements = useQuery(mySettlementsQueryOptions(settlementPage));
	const settlementLookup = useQuery(mySettlementsQueryOptions(1, SETTLEMENT_LOOKUP_LIMIT));
	const limits = useQuery(myTravelLimitsQueryOptions);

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

	const cancelOwnSettlement = useMutation({
		mutationFn: (id: string) => cancelSettlement(id),
		onSuccess: async () => {
			toast.success(t('settlements.cancelled'));
			await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['employee-portal', 'settlements'] })]);
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const rows = advances.data?.data ?? [];
	const totalPages = advances.data?.pagination.totalPages ?? 1;
	const settlementRows = settlements.data?.data ?? [];
	const settlementPages = settlements.data?.pagination.totalPages ?? 1;
	const knownProjects = [...(allProjects.data ?? []), ...(projects.data ?? [])];
	const projectName = (id: string | null) => (id ? (knownProjects.find((project) => project.id === id)?.title ?? null) : null);
	const waiting = new Set(
		(settlementLookup.data?.data ?? [])
			.filter((settlement) => isWithdrawable(settlement.status) && settlement.employeeAdvanceId)
			.map((settlement) => settlement.employeeAdvanceId),
	);
	const advanceCode = (id: string | null) => (id ? (rows.find((row) => row.id === id)?.code ?? null) : null);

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
						{rows.map((row) => {
							const canSettle = row.status === 'disbursed' && !settlementLookup.isPending && !waiting.has(row.id);
							return (
								<li key={row.id} className='space-y-3 p-3 text-sm'>
									<div className='flex flex-wrap items-center justify-between gap-2'>
										<div className='min-w-0 space-y-0.5'>
											<p className='font-medium'>
												{formatIdr(row.amount)} · <span className='font-mono text-xs'>{row.code}</span>
											</p>
											<p className='text-xs text-muted-foreground'>
												{formatBusinessDate(row.requestDate, i18n.language)}
												{projectName(row.projectId) ? ` · ${projectName(row.projectId)}` : ''}
											</p>
											<p className='text-xs text-muted-foreground'>{row.purpose}</p>
											{row.status === 'disbursed' && row.settledAmount > 0 ? (
												<p className='text-xs text-muted-foreground'>
													{t('settlements.openBalance', { amount: formatIdr(row.amount - row.settledAmount) })}
												</p>
											) : null}
											{row.status === 'disbursed' && waiting.has(row.id) ? (
												<p className='text-xs text-muted-foreground'>{t('settlements.waiting')}</p>
											) : null}
										</div>
										<div className='flex flex-wrap items-center gap-2'>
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
											{canSettle && settlingId !== row.id ? (
												<Button size='sm' title={t('settlements.settleHint')} onClick={() => setSettlingId(row.id)}>
													{t('settlements.settle')}
												</Button>
											) : null}
										</div>
									</div>
									{canSettle && settlingId === row.id ? (
										<SettlementForm
											advance={row}
											projects={allProjects.data ?? []}
											limits={limits.data}
											limitsFailed={limits.isError}
											onClose={() => setSettlingId(null)}
										/>
									) : null}
								</li>
							);
						})}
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

			<section className='space-y-3'>
				<header className='space-y-1'>
					<h2 className='text-base font-semibold'>{t('settlements.title')}</h2>
					<p className='text-sm text-muted-foreground'>{t('settlements.subtitle')}</p>
				</header>
				{settlements.isPending ? (
					<PageSkeleton cards={1} />
				) : settlements.isError ? (
					<ErrorState error={settlements.error} />
				) : settlementRows.length === 0 ? (
					<EmptyState title={t('settlements.empty')} description={t('settlements.emptyHint')} bordered />
				) : (
					<>
						<ul className='divide-y rounded-lg border'>
							{settlementRows.map((row) => (
								<li key={row.id} className='space-y-3 p-3 text-sm'>
									<div className='flex flex-wrap items-center justify-between gap-2'>
										<div className='min-w-0 space-y-0.5'>
											<p className='font-medium'>
												{formatIdr(row.totalAmount)} · <span className='font-mono text-xs'>{row.code}</span>
											</p>
											<p className='text-xs text-muted-foreground'>
												{formatBusinessDate(row.settlementDate, i18n.language)}
												{advanceCode(row.employeeAdvanceId) ? ` · ${advanceCode(row.employeeAdvanceId)}` : ''}
												{projectName(row.projectId) ? ` · ${projectName(row.projectId)}` : ''}
											</p>
											{row.payableAmount > 0 ? (
												<p className='text-xs text-muted-foreground'>
													{t('settlements.payable', { amount: formatIdr(row.payableAmount), paid: formatIdr(row.paidAmount) })}
												</p>
											) : null}
										</div>
										<div className='flex flex-wrap items-center gap-2'>
											<Badge variant={SETTLEMENT_VARIANT[row.status]} title={t(`settlements.statusHint.${row.status}`)}>
												{t(`settlements.status.${row.status}`)}
											</Badge>
											<Button
												size='sm'
												variant='ghost'
												onClick={() => setOpenSettlementId(openSettlementId === row.id ? null : row.id)}
											>
												{openSettlementId === row.id ? t('travel.hideLines') : t('travel.showLines')}
											</Button>
											{isWithdrawable(row.status) ? (
												<Button
													size='sm'
													variant='outline'
													disabled={cancelOwnSettlement.isPending}
													onClick={async () => {
														if (await confirm({ title: t('settlements.cancelConfirm') })) cancelOwnSettlement.mutate(row.id);
													}}
												>
													{t('settlements.cancel')}
												</Button>
											) : null}
										</div>
									</div>
									{openSettlementId === row.id ? <SettlementLines id={row.id} /> : null}
								</li>
							))}
						</ul>
						{settlementPages > 1 && (
							<div className='flex items-center justify-end gap-2'>
								<Button
									size='sm'
									variant='outline'
									disabled={settlementPage <= 1}
									onClick={() => setSettlementPage(settlementPage - 1)}
								>
									{t('wages.previous')}
								</Button>
								<span className='text-sm text-muted-foreground'>
									{t('wages.page', { page: settlementPage, total: settlementPages })}
								</span>
								<Button
									size='sm'
									variant='outline'
									disabled={settlementPage >= settlementPages}
									onClick={() => setSettlementPage(settlementPage + 1)}
								>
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

/** The lines of one settlement, loaded when it is opened. */
function SettlementLines({ id }: { id: string }) {
	const detail = useQuery(mySettlementQueryOptions(id));
	if (detail.isPending) return <PageSkeleton cards={1} />;
	if (detail.isError) return <ErrorState error={detail.error} size='sm' />;
	return <TravelItemsList items={detail.data.items} />;
}

/**
 * Accounting for one paid-out advance (M09-19, BP-1 a): travel lines with
 * receipts, a project when the advance has none, and the difference against
 * the advance's open balance.
 */
function SettlementForm({
	advance,
	projects,
	limits,
	limitsFailed,
	onClose,
}: {
	advance: TMyAdvance;
	projects: TProject[];
	limits: TTravelLimits | undefined;
	limitsFailed: boolean;
	onClose: () => void;
}) {
	const { t } = useTranslation('employee');
	const queryClient = useQueryClient();
	const [lines, setLines] = useState<TTravelLineDraft[]>(() => [newTravelLine()]);
	const [projectId, setProjectId] = useState('');
	const [notes, setNotes] = useState('');

	const needsProject = advance.projectId === null;
	const open = advance.amount - advance.settledAmount;
	const total = travelLinesTotal(lines);
	const ready = travelLinesReady(lines, limits) && (!needsProject || projectId !== '');

	const submit = useMutation({
		mutationFn: () =>
			settleAdvance(advance.id, {
				projectId: needsProject ? projectId : null,
				notes: notes.trim() === '' ? null : notes.trim(),
				...travelLinesPayload(lines, limits),
			}),
		onSuccess: async () => {
			toast.success(t('settlements.submitted'));
			onClose();
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: ['employee-portal', 'advances'] }),
				queryClient.invalidateQueries({ queryKey: ['employee-portal', 'settlements'] }),
			]);
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	return (
		<Card>
			<CardHeader>
				<CardTitle className='text-base'>{t('settlements.formTitle', { code: advance.code })}</CardTitle>
				<p className='text-sm text-muted-foreground'>{t('settlements.formHint')}</p>
			</CardHeader>
			<CardContent>
				<form
					className='space-y-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (ready) submit.mutate();
					}}
				>
					{needsProject ? (
						<Field>
							<FieldLabel htmlFor={`settle-${advance.id}-project`}>{t('travel.project')}</FieldLabel>
							<NativeSelect
								id={`settle-${advance.id}-project`}
								className='w-full'
								required
								value={projectId}
								onChange={(event) => setProjectId(event.target.value)}
							>
								<NativeSelectOption value=''>{t('travel.projectPlaceholder')}</NativeSelectOption>
								{projects.map((project) => (
									<NativeSelectOption key={project.id} value={project.id}>
										{project.code} · {project.title}
									</NativeSelectOption>
								))}
							</NativeSelect>
							<FieldDescription>{t('settlements.projectHint')}</FieldDescription>
						</Field>
					) : null}

					<TravelLinesForm
						idPrefix={`settle-${advance.id}`}
						lines={lines}
						onChange={setLines}
						limits={limits}
						limitsFailed={limitsFailed}
					/>

					<div className='space-y-1 rounded-md border bg-muted/40 p-3 text-sm'>
						<p>
							{t('settlements.openBalance', { amount: formatIdr(open) })} · {t('travel.total')}: {formatIdr(total)}
						</p>
						<p className='font-medium'>
							{total < open
								? t('settlements.refund', { amount: formatIdr(open - total) })
								: total > open
									? t('settlements.shortfall', { amount: formatIdr(total - open) })
									: t('settlements.even')}
						</p>
					</div>

					<Field>
						<FieldLabel htmlFor={`settle-${advance.id}-notes`}>{t('travel.notes')}</FieldLabel>
						<Textarea
							id={`settle-${advance.id}-notes`}
							rows={2}
							maxLength={1000}
							value={notes}
							onChange={(event) => setNotes(event.target.value)}
						/>
						<FieldDescription>{t('travel.notesHint')}</FieldDescription>
					</Field>

					<div className='flex flex-wrap items-center gap-2'>
						<Button type='submit' disabled={!ready || submit.isPending}>
							{t('settlements.submit')}
						</Button>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('travel.close')}
						</Button>
					</div>
					{!ready ? <p className='text-xs text-muted-foreground'>{t('travel.incomplete')}</p> : null}
				</form>
			</CardContent>
		</Card>
	);
}

export const Route = createFileRoute('/_authed/advances')({
	component: AdvancesPage,
});
