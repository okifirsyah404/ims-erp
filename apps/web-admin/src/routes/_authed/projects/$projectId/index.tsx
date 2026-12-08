import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Check, EllipsisVertical, FolderKanban, Pencil, Repeat, TriangleAlert, UserPlus, XCircle } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Avatar, AvatarFallback } from '@ims-erp/ui/components/avatar';
import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DateTimePicker } from '@ims-erp/ui/components/datetime-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ims-erp/ui/components/dialog';
import { ScrollDialogContent } from '@/components/scroll-dialog-content';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@ims-erp/ui/components/dropdown-menu';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ims-erp/ui/components/tooltip';
import { ErrorState } from '@/components/empty-state';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { PageSkeleton } from '@/components/page-skeleton';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { ReasonDialog } from '@/components/procurement/reason-dialog';
import { ProjectCostsCard } from '@/components/projects/project-costs-card';
import { ProjectDocumentsCard } from '@/components/projects/project-documents-card';
import { ProjectEvidenceCard } from '@/components/projects/project-evidence-card';
import { ProjectKindBadge } from '@/components/projects/project-kind';
import { PROJECT_KIND_HINT, PROJECT_KIND_LABEL } from '@/components/projects/project-kind-meta';
import { ProjectMealAllowanceCard } from '@/components/projects/project-meal-allowance-card';
import { ProjectSalesSection } from '@/components/projects/project-sales-section';
import { ProjectTasksCard } from '@/components/projects/project-tasks-card';
import { ProjectTicketsCard } from '@/components/projects/project-tickets-card';
import { ProjectLicensesCard } from '@/components/projects/project-licenses-card';
import { ProjectSitesCard } from '@/components/projects/project-sites-card';
import { ProjectWarrantyCard } from '@/components/projects/project-warranty-card';
import { RadiusInput } from '@/components/projects/radius-input';
import { useRadiusErrorText } from '@/components/projects/use-radius-error-text';
import { formatRadius, radiusFromMeters, radiusToMeters, type TRadiusDraft, validateRadius } from '@/lib/attendance-radius';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { focusControl } from '@/lib/form-validation';
import { formatBusinessDate, formatDateTime, formatIdr, toDateTimeInput } from '@/lib/format';
import {
	cancelProject,
	closeProject,
	INSTALLATION_STAGES,
	PROJECT_STATUS_VARIANT,
	projectQueryOptions,
	projectSalesSummaryQueryOptions,
	projectStaffQueryOptions,
	type TProjectDetail,
	type TProjectInput,
	type TProjectKind,
	type TProjectStage,
	updateProject,
} from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/** `/projects/$projectId` — one project: the hub of its deal (WA-3-2). */
export const Route = createFileRoute('/_authed/projects/$projectId/')({
	component: ProjectDetailPage,
});

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{children || '—'}</div>
		</div>
	);
}

/** The editable fields of a project as `PUT /projects/:id` takes them. */
function inputOf(project: TProjectDetail): TProjectInput {
	return {
		picUserId: project.picUserId,
		targetStartDate: project.targetStartDate,
		targetEndDate: project.targetEndDate,
		notes: project.notes,
		// `warranty` is reached only by closing; an active project is at most at hand-over.
		stage: project.stage === 'warranty' ? 'handover' : project.stage,
	};
}

/** Initials for the PIC avatar. */
function initials(name: string): string {
	return name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((word) => word[0]?.toUpperCase() ?? '')
		.join('');
}

/**
 * BE-3-6: whether the project may go back to "without installation": no
 * function-test or training evidence, no evidence on an installation-stage
 * task, and still at preparation, delivery or hand-over. The server repeats
 * the check (`projects.kindChangeBlocked`).
 */
function backwardBlocked(project: TProjectDetail): boolean {
	if (INSTALLATION_STAGES.includes(project.stage) || project.stage === 'warranty') return true;
	const installationTasks = new Set(project.tasks.filter((task) => task.stage !== null && INSTALLATION_STAGES.includes(task.stage)).map((task) => task.id));
	return project.evidence.some((file) => file.kind === 'testing' || file.kind === 'training' || (file.taskId != null && installationTasks.has(file.taskId)));
}

type TDialog = 'edit' | 'close' | 'cancel' | 'kind' | null;

/**
 * Edit a project (U-7e, F49), P7-6 pattern: errors are worded under each
 * field and a refused save stays on the dialog. BE-3-6: the PIC may stay
 * empty until closing, and the stage list holds only the stages of the kind.
 * Mounted only while open, so every opening starts from the project.
 */
function ProjectEditDialog({
	project,
	focusPic,
	onClose,
	onSaved,
}: {
	project: TProjectDetail;
	/** Opened from "Assign PIC": the cursor starts in the PIC picker. */
	focusPic: boolean;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const { t } = useTranslation(['projects', 'common']);
	const staff = useQuery(projectStaffQueryOptions());
	const initial = inputOf(project);
	const [picUserId, setPicUserId] = useState(project.picUserId ?? '');
	const [stage, setStage] = useState<TProjectStage>(initial.stage);
	const [targetStartDate, setTargetStartDate] = useState(project.targetStartDate ?? '');
	const [targetEndDate, setTargetEndDate] = useState(project.targetEndDate ?? '');
	const [notes, setNotes] = useState(project.notes ?? '');
	const [radius, setRadius] = useState<TRadiusDraft>(() => radiusFromMeters(project.attendanceRadiusMeters));
	const initialStart = toDateTimeInput(project.installationStartedAt);
	const initialEnd = toDateTimeInput(project.installationFinishedAt);
	const [installStart, setInstallStart] = useState(initialStart);
	const [installEnd, setInstallEnd] = useState(initialEnd);
	const radiusError = useRadiusErrorText();
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const stages = project.stages.filter((option) => option !== 'warranty');

	useEffect(() => {
		if (focusPic) setTimeout(() => focusControl('edit-pic'), 0);
	}, [focusPic]);

	const pics = (staff.data?.pics ?? []).map((person) => ({ id: person.userId, label: person.name }));
	if (project.pic && !pics.some((person) => person.id === project.pic?.userId)) pics.unshift({ id: project.pic.userId, label: project.pic.name });

	function validate(): TFormErrors {
		return {
			'edit-end':
				targetStartDate && targetEndDate && targetEndDate < targetStartDate
					? t('common:formError.dateOrder', { label: t('projects:field.targetEnd'), other: t('projects:field.targetStart') })
					: undefined,
			'edit-radius': radiusError(validateRadius(radius), t('projects:field.attendanceRadius')),
			'edit-install-end':
				installStart && installEnd && installEnd < installStart
					? t('common:formError.dateOrder', { label: t('projects:field.installationEnd'), other: t('projects:field.installationStart') })
					: undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<ScrollDialogContent className='sm:max-w-xl'>
				<form
					noValidate
					className='flex flex-col gap-4'
					onSubmit={async (event) => {
						event.preventDefault();
						setFormMessage(null);
						if (!acceptOrFocus(validate(), setErrors)) return;
						setBusy(true);
						try {
							await updateProject(project.id, {
								picUserId: picUserId || null,
								targetStartDate: targetStartDate || null,
								targetEndDate: targetEndDate || null,
								stage,
								notes: notes.trim() || null,
								// Whole metres; the unit is never sent (DB-3-3).
								attendanceRadiusMeters: radiusToMeters(radius) ?? project.attendanceRadiusMeters,
								// Sent only when edited: the picker has minute precision, so an untouched value is left as stored.
								...(installStart !== initialStart ? { installationStartedAt: installStart ? new Date(installStart).toISOString() : null } : {}),
								...(installEnd !== initialEnd ? { installationFinishedAt: installEnd ? new Date(installEnd).toISOString() : null } : {}),
							});
							await onSaved();
						} catch (cause) {
							setFormMessage(causeMessage(cause, t('common:error.failed')));
						} finally {
							setBusy(false);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>{t('projects:detail.editTitle')}</DialogTitle>
					</DialogHeader>
					<RequiredLegend />
					<FormErrorSummary items={summaryItems(errors)} formMessage={formMessage} />
					<FieldGroup className='grid gap-4 sm:grid-cols-2'>
						<FormField id='edit-pic' label={t('projects:field.pic')} optional description={t('projects:detail.picHint')}>
							<OptionCombobox id='edit-pic' placeholder={t('projects:new.pickPic')} options={pics} value={picUserId} onChange={setPicUserId} />
						</FormField>
						<FormField id='edit-stage' label={t('projects:field.stage')} required>
							<Select value={stage} onValueChange={(value: string | null) => setStage(value as TProjectStage)}>
								<SelectTrigger id='edit-stage' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{stages.map((option) => (
										<SelectItem key={option} value={option}>
											{t(`projects:stage.${option}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='edit-start' label={t('projects:field.targetStart')} optional>
							<DatePicker id='edit-start' value={targetStartDate} onChange={setTargetStartDate} />
						</FormField>
						<FormField id='edit-end' label={t('projects:field.targetEnd')} optional error={errors['edit-end']}>
							<DatePicker id='edit-end' min={targetStartDate || undefined} value={targetEndDate} onChange={setTargetEndDate} />
						</FormField>
						<FormField
							id='edit-radius'
							label={t('projects:field.attendanceRadius')}
							required
							className='sm:col-span-2'
							description={t('projects:radius.projectHint')}
							error={errors['edit-radius']}
						>
							<RadiusInput id='edit-radius' value={radius} onChange={setRadius} invalid={Boolean(errors['edit-radius'])} />
						</FormField>
						<FormField id='edit-install-start' label={t('projects:field.installationStart')} optional>
							<DateTimePicker id='edit-install-start' value={installStart} onChange={setInstallStart} />
						</FormField>
						<FormField id='edit-install-end' label={t('projects:field.installationEnd')} optional error={errors['edit-install-end']}>
							<DateTimePicker id='edit-install-end' min={installStart ? installStart.slice(0, 10) : undefined} value={installEnd} onChange={setInstallEnd} />
						</FormField>
						<p className='text-sm text-muted-foreground sm:col-span-2'>{t('projects:installation.hint')}</p>
						<FormField id='edit-notes' label={t('projects:field.notes')} optional className='sm:col-span-2'>
							<Textarea id='edit-notes' rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
						</FormField>
					</FieldGroup>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={onClose}>
							{t('common:action.cancel')}
						</Button>
						<Button type='submit' disabled={busy}>
							{busy ? t('common:action.saving') : t('projects:detail.save')}
						</Button>
					</DialogFooter>
				</form>
			</ScrollDialogContent>
		</Dialog>
	);
}

/**
 * WA-3-2 "Change kind": a confirm dialog stating the effect. Going back to
 * "without installation" is disabled (tooltip with the reason) when the
 * project already has installation work; a server refusal stays on the dialog.
 */
function ProjectKindDialog({ project, onClose, onSaved }: { project: TProjectDetail; onClose: () => void; onSaved: () => Promise<void> }) {
	const { t } = useTranslation(['projects', 'common']);
	const target: TProjectKind = project.kind === 'with_installation' ? 'without_installation' : 'with_installation';
	const blocked = target === 'without_installation' && backwardBlocked(project);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const confirmButton = (
		<Button
			type='button'
			disabled={busy || blocked}
			onClick={async () => {
				setFormMessage(null);
				setBusy(true);
				try {
					await updateProject(project.id, { ...inputOf(project), kind: target });
					await onSaved();
				} catch (cause) {
					setFormMessage(causeMessage(cause, t('common:error.failed')));
				} finally {
					setBusy(false);
				}
			}}
		>
			{t('projects:detail.changeKindConfirm')}
		</Button>
	);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-lg'>
				<DialogHeader>
					<DialogTitle>{t('projects:detail.changeKindTitle', { kind: t(PROJECT_KIND_LABEL[target]) })}</DialogTitle>
					<DialogDescription>{t(PROJECT_KIND_HINT[target])}</DialogDescription>
				</DialogHeader>
				<FormErrorSummary items={[]} formMessage={formMessage} />
				<p className='text-sm'>
					{target === 'with_installation' ? t('projects:detail.changeKindAdd') : t('projects:detail.changeKindRemove')}
				</p>
				{blocked && (
					<p className='flex items-start gap-2 text-sm text-muted-foreground' role='status'>
						<TriangleAlert className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
						{t('projects:detail.changeKindBlocked')}
					</p>
				)}
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					{blocked ? (
						<Tooltip>
							<TooltipTrigger render={<span tabIndex={0} />}>{confirmButton}</TooltipTrigger>
							<TooltipContent>{t('projects:detail.changeKindBlocked')}</TooltipContent>
						</Tooltip>
					) : (
						confirmButton
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Close a project; a server refusal (missing PIC or evidence) stays on the dialog. */
function ProjectCloseDialog({ projectId, onClose, onClosed }: { projectId: string; onClose: () => void; onClosed: () => Promise<void> }) {
	const { t } = useTranslation(['projects', 'common']);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-xl'>
				<DialogHeader>
					<DialogTitle>{t('projects:detail.close')}</DialogTitle>
					<DialogDescription>{t('projects:detail.closeConfirm')}</DialogDescription>
				</DialogHeader>
				<FormErrorSummary items={[]} formMessage={formMessage} />
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button
						type='button'
						disabled={busy}
						onClick={async () => {
							setFormMessage(null);
							setBusy(true);
							try {
								await closeProject(projectId);
								await onClosed();
							} catch (cause) {
								setFormMessage(causeMessage(cause, t('common:error.failed')));
							} finally {
								setBusy(false);
							}
						}}
					>
						{t('projects:detail.close')}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/**
 * The stage bar (sticky under the header): only the stages of the kind, done
 * / current / next, and the close button enabled only when the close check
 * passes; otherwise a tooltip lists what is missing.
 */
function StageBar({ project, canClose, onClose }: { project: TProjectDetail; canClose: boolean; onClose: () => void }) {
	const { t } = useTranslation(['projects', 'common']);
	const current = project.stages.indexOf(project.stage);
	const missing = [
		...(project.picUserId ? [] : [t('projects:detail.missingPic')]),
		...project.requiredEvidence
			.filter((kind) => !(kind in project.evidenceComplete) || !project.evidenceComplete[kind as keyof TProjectDetail['evidenceComplete']])
			.map((kind) => t(`projects:evidenceKind.${kind}`)),
	];
	const reason = missing.length ? t('projects:detail.closeMissing', { items: missing.join(', ') }) : t('projects:detail.closeBlocked');
	const closeButton = (
		<Button size='sm' disabled={!project.canClose} onClick={onClose}>
			<Check data-icon='inline-start' />
			{t('projects:detail.close')}
		</Button>
	);

	return (
		<Card size='sm' className='sticky top-16 z-[5] bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80'>
			<CardContent className='flex flex-wrap items-center justify-between gap-3'>
				<ol aria-label={t('projects:detail.stages')} className='flex flex-wrap gap-2 text-xs'>
					{project.stages.map((stage, index) => {
						const done = index < current || project.status === 'closed';
						const isCurrent = index === current && project.status !== 'closed';
						return (
							<li
								key={stage}
								aria-current={isCurrent ? 'step' : undefined}
								className={`flex items-center gap-1 rounded-full border px-3 py-1 ${
									isCurrent ? 'border-primary bg-primary text-primary-foreground' : done ? 'bg-muted' : 'text-muted-foreground'
								}`}
							>
								{done ? <Check className='size-3' aria-hidden='true' /> : <span aria-hidden='true'>{index + 1}.</span>}
								{t(`projects:stage.${stage}`)}
							</li>
						);
					})}
				</ol>
				{canClose && project.status === 'active' && (
					project.canClose ? (
						closeButton
					) : (
						<Tooltip>
							<TooltipTrigger render={<span tabIndex={0} aria-label={reason} />}>{closeButton}</TooltipTrigger>
							<TooltipContent>{reason}</TooltipContent>
						</Tooltip>
					)
				)}
			</CardContent>
		</Card>
	);
}

function ProjectDetailPage() {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const { projectId } = Route.useParams();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const canUpdate = usePermission('project.update');
	const canClose = usePermission('project.close');
	const [dialog, setDialog] = useState<TDialog>(null);
	const [focusPic, setFocusPic] = useState(false);
	const { data, isPending, isError, error } = useQuery(projectQueryOptions(projectId));
	// The info card links the SPH of the creating order (same query as the sales section).
	const summary = useQuery(projectSalesSummaryQueryOptions(projectId));

	if (isPending) return <PageSkeleton />;
	if (isError) {
		return (
			<div className='flex flex-col gap-6'>
				<ErrorState error={error} bordered />
				<Link to='/projects' className='text-sm hover:underline'>
					{t('projects:detail.back')}
				</Link>
			</div>
		);
	}

	const active = data.status === 'active';
	const refresh = async (message: string) => {
		await queryClient.invalidateQueries({ queryKey: ['projects'] });
		toast.success(message);
		setDialog(null);
	};
	const openEdit = (pic: boolean) => {
		setFocusPic(pic);
		setDialog('edit');
	};
	const creating = summary.data?.orders.find((entry) => entry.isCreatingOrder) ?? null;

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/projects' className='text-sm text-muted-foreground hover:underline'>
				{t('projects:detail.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div className='flex flex-col gap-2'>
					<h1 className='flex items-center gap-2 text-2xl font-bold'>
						<FolderKanban className='size-6 text-muted-foreground' aria-hidden='true' />
						{data.code}
					</h1>
					<p className='text-sm text-muted-foreground'>
						{data.title} · {data.customerName}
					</p>
					<div className='flex flex-wrap items-center gap-2'>
						<Badge variant={PROJECT_STATUS_VARIANT[data.status]}>{t(`projects:status.${data.status}`)}</Badge>
						<ProjectKindBadge kind={data.kind} />
						<Badge variant='secondary'>{t(`projects:stage.${data.stage}`)}</Badge>
						{data.pic ? (
							<span className='flex items-center gap-2 text-sm'>
								<Avatar size='sm'>
									<AvatarFallback>{initials(data.pic.name)}</AvatarFallback>
								</Avatar>
								<span>
									<span className='sr-only'>{t('projects:field.pic')}: </span>
									{data.pic.name}
								</span>
							</span>
						) : (
							<Badge variant='outline' className='border-amber-500/50 text-amber-700 dark:text-amber-400'>
								<TriangleAlert data-icon='inline-start' aria-hidden='true' />
								{t('projects:detail.picNotSet')}
							</Badge>
						)}
					</div>
				</div>
				{active && (canUpdate || canClose) && (
					<div className='flex flex-wrap gap-2'>
						{canUpdate && !data.pic && (
							<Button onClick={() => openEdit(true)}>
								<UserPlus data-icon='inline-start' />
								{t('projects:detail.assignPic')}
							</Button>
						)}
						{canUpdate && (
							<Button variant='outline' onClick={() => openEdit(false)}>
								<Pencil data-icon='inline-start' />
								{t('projects:detail.edit')}
							</Button>
						)}
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant='outline' size='icon' aria-label={t('projects:detail.moreActions')} />}>
								<EllipsisVertical />
							</DropdownMenuTrigger>
							<DropdownMenuContent align='end' className='w-52'>
								{canUpdate && (
									<DropdownMenuItem onClick={() => setDialog('kind')}>
										<Repeat />
										{t('projects:detail.changeKind')}
									</DropdownMenuItem>
								)}
								{canClose && (
									<DropdownMenuItem variant='destructive' onClick={() => setDialog('cancel')}>
										<XCircle />
										{t('projects:detail.cancel')}
									</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				)}
			</div>
			{data.status === 'cancelled' && data.cancelReason && (
				<p className='text-sm text-muted-foreground'>
					{t('projects:detail.cancelReason')}: {data.cancelReason}
				</p>
			)}

			<Card>
				<CardHeader>
					<CardTitle className='flex items-center gap-2'>
						<FolderKanban className='size-4 text-muted-foreground' aria-hidden='true' />
						{t('projects:detail.info')}
					</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-3 text-sm sm:grid-cols-3'>
					<Detail label={t('projects:field.deal')}>
						{data.orderId ? (
							<Link to='/sales/orders/$orderId' params={{ orderId: data.orderId }} className='hover:underline'>
								{data.orderCode}
							</Link>
						) : (
							data.orderCode
						)}
					</Detail>
					<Detail label={t('projects:detail.quotation')}>
						{creating?.quotation ? (
							<Link to='/sales/quotes/$quotationId' params={{ quotationId: creating.quotation.id }} className='hover:underline'>
								{creating.quotation.code}
							</Link>
						) : (
							data.quotationCode
						)}
					</Detail>
					<Detail label={t('projects:detail.lead')}>
						{data.leadId ? (
							<Link to='/crm/leads/$leadId' params={{ leadId: data.leadId }} className='hover:underline'>
								{summary.data?.lead?.reference ?? t('projects:sales.openLead')}
							</Link>
						) : null}
					</Detail>
					<Detail label={t('projects:field.kind')}>
						<ProjectKindBadge kind={data.kind} />
					</Detail>
					<Detail label={t('projects:field.pic')}>
						{data.pic ? (
							data.pic.name
						) : (
							<span className='flex flex-wrap items-center gap-2'>
								<Badge variant='outline' className='border-amber-500/50 text-amber-700 dark:text-amber-400'>
									{t('projects:detail.picNotSet')}
								</Badge>
								{active && canUpdate && (
									<Button size='sm' variant='link' className='h-auto p-0' onClick={() => openEdit(true)}>
										{t('projects:detail.assignPic')}
									</Button>
								)}
							</span>
						)}
					</Detail>
					<Detail label={t('projects:field.targetStart')}>
						{data.targetStartDate ? formatBusinessDate(data.targetStartDate, i18n.language) : null}
					</Detail>
					<Detail label={t('projects:field.targetEnd')}>
						{data.targetEndDate ? formatBusinessDate(data.targetEndDate, i18n.language) : null}
					</Detail>
					<Detail label={t('projects:field.attendanceRadius')}>
						{formatRadius(data.attendanceRadiusMeters, i18n.language)}
						<div className='text-xs text-muted-foreground'>{t('projects:radius.infoHint')}</div>
					</Detail>
					<Detail label={t('projects:field.installationPeriod')}>
						{data.installationStartedAt || data.installationFinishedAt ? (
							<>
								{data.installationStartedAt ? formatDateTime(data.installationStartedAt, i18n.language) : '…'} –{' '}
								{data.installationFinishedAt ? formatDateTime(data.installationFinishedAt, i18n.language) : t('projects:installation.ongoing')}
							</>
						) : (
							t('projects:installation.notStarted')
						)}
					</Detail>
					{data.costs && <Detail label={t('projects:field.contractValue')}>{formatIdr(data.contractValue)}</Detail>}
					<div className='sm:col-span-3'>
						<Detail label={t('projects:field.notes')}>{data.notes}</Detail>
					</div>
				</CardContent>
			</Card>

			<StageBar project={data} canClose={canClose} onClose={() => setDialog('close')} />
			<ProjectSalesSection project={data} />
			<ProjectSitesCard project={data} />
			<ProjectTicketsCard project={data} />
			<ProjectTasksCard project={data} actorUserId={session?.user.id} />
			<ProjectEvidenceCard project={data} actorUserId={session?.user.id} />
			<ProjectDocumentsCard project={data} />
			<ProjectWarrantyCard project={data} />
			<ProjectLicensesCard project={data} />
			{data.costs && <ProjectCostsCard project={{ ...data, costs: data.costs }} />}
			{data.costs && <ProjectMealAllowanceCard projectId={data.id} allowance={data.costs.mealAllowance} />}

			{dialog === 'edit' && (
				<ProjectEditDialog project={data} focusPic={focusPic} onClose={() => setDialog(null)} onSaved={() => refresh(t('projects:detail.saved'))} />
			)}
			{dialog === 'kind' && (
				<ProjectKindDialog project={data} onClose={() => setDialog(null)} onSaved={() => refresh(t('projects:detail.kindChanged'))} />
			)}
			{dialog === 'close' && (
				<ProjectCloseDialog projectId={projectId} onClose={() => setDialog(null)} onClosed={() => refresh(t('projects:detail.closed'))} />
			)}
			{dialog === 'cancel' && (
				<ReasonDialog
					id='project-cancel-reason'
					title={t('projects:detail.cancel')}
					description={t('projects:detail.cancelHint')}
					label={t('projects:detail.cancelReason')}
					confirmLabel={t('projects:detail.cancel')}
					destructive
					onClose={() => setDialog(null)}
					onConfirm={async (reason) => {
						await cancelProject(projectId, reason);
						await refresh(t('projects:detail.cancelled'));
					}}
				/>
			)}
		</div>
	);
}
