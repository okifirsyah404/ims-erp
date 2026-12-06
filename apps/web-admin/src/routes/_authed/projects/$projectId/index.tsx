import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@ims-erp/ui/components/dialog';
import { FieldGroup } from '@ims-erp/ui/components/field';
import { RequiredLegend } from '@/components/form/field-label';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { acceptOrFocus, causeMessage, summaryItems, type TFormErrors } from '@/components/procurement/form-utils';
import { ReasonDialog } from '@/components/procurement/reason-dialog';
import { Input } from '@ims-erp/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ims-erp/ui/components/select';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { ProjectCostsCard } from '@/components/projects/project-costs-card';
import { ProjectMealAllowanceCard } from '@/components/projects/project-meal-allowance-card';
import { ProjectDocumentsCard } from '@/components/projects/project-documents-card';
import { ProjectEvidenceCard } from '@/components/projects/project-evidence-card';
import { ProjectTasksCard } from '@/components/projects/project-tasks-card';
import { ErrorState } from '@/components/empty-state';
import { PageSkeleton } from '@/components/page-skeleton';
import { toast } from '@/components/toast';
import { authClient } from '@/lib/auth-client';
import { formatBusinessDate, formatIdr } from '@/lib/format';
import {
	cancelProject,
	closeProject,
	PROJECT_STAGES,
	PROJECT_STATUS_VARIANT,
	projectQueryOptions,
	projectStaffQueryOptions,
	type TProjectDetail,
	type TProjectStage,
	updateProject,
} from '@/lib/project-api';
import { usePermission } from '@/lib/use-permission';

/** `/projects/$projectId` — one project: stages, tasks, evidence, costs. */
export const Route = createFileRoute('/_authed/projects/$projectId/')({
	component: ProjectDetailPage,
});

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<div>
			<div className='text-muted-foreground'>{label}</div>
			<div className='whitespace-pre-line'>{value || '—'}</div>
		</div>
	);
}

type TDialog = 'edit' | 'close' | 'cancel' | null;

/**
 * Edit a project (U-7e, F49), P7-6 pattern: the PIC is required and checked
 * on submit (Save is never disabled, not even before a change), errors are
 * worded under each field, and a refused save stays on the dialog. Mounted
 * only while open, so every opening starts from the project.
 */
function ProjectEditDialog({ project, onClose, onSaved }: { project: TProjectDetail; onClose: () => void; onSaved: () => Promise<void> }) {
	const { t } = useTranslation(['projects', 'common']);
	const staff = useQuery(projectStaffQueryOptions());
	const [picUserId, setPicUserId] = useState(project.picUserId ?? '');
	const [stage, setStage] = useState<TProjectStage>(project.stage === 'warranty' ? 'handover' : project.stage);
	const [siteName, setSiteName] = useState(project.siteName ?? '');
	const [targetStartDate, setTargetStartDate] = useState(project.targetStartDate ?? '');
	const [targetEndDate, setTargetEndDate] = useState(project.targetEndDate ?? '');
	const [notes, setNotes] = useState(project.notes ?? '');
	const [errors, setErrors] = useState<TFormErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const pics = (staff.data?.pics ?? []).map((person) => ({ id: person.userId, label: person.name }));
	if (project.pic && !pics.some((person) => person.id === project.pic?.userId)) pics.unshift({ id: project.pic.userId, label: project.pic.name });

	function validate(): TFormErrors {
		return {
			'edit-pic': picUserId ? undefined : t('common:formError.required', { label: t('projects:field.pic') }),
			'edit-end':
				targetStartDate && targetEndDate && targetEndDate < targetStartDate
					? t('common:formError.dateOrder', { label: t('projects:field.targetEnd'), other: t('projects:field.targetStart') })
					: undefined,
		};
	}

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className='sm:max-w-xl'>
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
								picUserId,
								siteName: siteName.trim() || null,
								targetStartDate: targetStartDate || null,
								targetEndDate: targetEndDate || null,
								stage,
								notes: notes.trim() || null,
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
						<FormField id='edit-pic' label={t('projects:field.pic')} required error={errors['edit-pic']}>
							<OptionCombobox
								id='edit-pic'
								placeholder={t('projects:new.pickPic')}
								invalid={Boolean(errors['edit-pic'])}
								options={pics}
								value={picUserId}
								onChange={setPicUserId}
							/>
						</FormField>
						<FormField id='edit-stage' label={t('projects:field.stage')} required>
							<Select value={stage} onValueChange={(value: string | null) => setStage(value as TProjectStage)}>
								<SelectTrigger id='edit-stage' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{PROJECT_STAGES.filter((option) => option !== 'warranty').map((option) => (
										<SelectItem key={option} value={option}>
											{t(`projects:stage.${option}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='edit-site' label={t('projects:field.site')} optional className='sm:col-span-2'>
							<Input id='edit-site' maxLength={200} value={siteName} onChange={(event) => setSiteName(event.target.value)} />
						</FormField>
						<FormField id='edit-start' label={t('projects:field.targetStart')} optional>
							<DatePicker id='edit-start' value={targetStartDate} onChange={setTargetStartDate} />
						</FormField>
						<FormField id='edit-end' label={t('projects:field.targetEnd')} optional error={errors['edit-end']}>
							<DatePicker id='edit-end' min={targetStartDate || undefined} value={targetEndDate} onChange={setTargetEndDate} />
						</FormField>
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
			</DialogContent>
		</Dialog>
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
	const [busy, setBusy] = useState(false);
	const { data, isPending, isError, error } = useQuery(projectQueryOptions(projectId));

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
	const stageIndex = PROJECT_STAGES.indexOf(data.stage);
	const closeNow = async () => {
		setBusy(true);
		try {
			await closeProject(projectId);
			await queryClient.invalidateQueries({ queryKey: ['projects'] });
			toast.success(t('projects:detail.closed'));
			setDialog(null);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className='flex flex-col gap-6'>
			<Link to='/projects' className='text-sm text-muted-foreground hover:underline'>
				{t('projects:detail.back')}
			</Link>
			<div className='flex flex-wrap items-start justify-between gap-4'>
				<div>
					<h1 className='text-2xl font-bold'>{data.code}</h1>
					<p className='text-sm text-muted-foreground'>
						{data.title} · {data.customerName}
					</p>
					<div className='mt-2'>
						<Badge variant={PROJECT_STATUS_VARIANT[data.status]}>{t(`projects:status.${data.status}`)}</Badge>
					</div>
				</div>
				{active && (
					<div className='flex flex-wrap gap-2'>
						{canUpdate && (
							<Button variant='outline' onClick={() => setDialog('edit')}>
								{t('projects:detail.edit')}
							</Button>
						)}
						{canClose && (
							<>
								<Button variant='outline' onClick={() => setDialog('cancel')}>
									{t('projects:detail.cancel')}
								</Button>
								<Button disabled={!data.canClose} title={data.canClose ? undefined : t('projects:detail.closeHint')} onClick={() => setDialog('close')}>
									{t('projects:detail.close')}
								</Button>
							</>
						)}
					</div>
				)}
			</div>
			{data.status === 'cancelled' && data.cancelReason && (
				<p className='text-sm text-muted-foreground'>
					{t('projects:detail.cancelReason')}: {data.cancelReason}
				</p>
			)}

			<ol aria-label={t('projects:detail.stages')} className='flex flex-wrap gap-2 text-xs'>
				{PROJECT_STAGES.map((stage, index) => (
					<li
						key={stage}
						aria-current={index === stageIndex ? 'step' : undefined}
						className={`rounded-full border px-3 py-1 ${
							index === stageIndex ? 'border-primary bg-primary text-primary-foreground' : index < stageIndex ? 'bg-muted' : 'text-muted-foreground'
						}`}
					>
						{index + 1}. {t(`projects:stage.${stage}`)}
					</li>
				))}
			</ol>

			<Card>
				<CardHeader>
					<CardTitle>{t('projects:detail.info')}</CardTitle>
				</CardHeader>
				<CardContent className='grid gap-3 text-sm sm:grid-cols-3'>
					<div>
						<div className='text-muted-foreground'>{t('projects:field.deal')}</div>
						{data.orderId ? (
							<Link to='/sales/orders/$orderId' params={{ orderId: data.orderId }} className='hover:underline'>
								{data.orderCode}
							</Link>
						) : (
							<span>{data.orderCode ?? '-'}</span>
						)}
						{data.quotationCode && <div className='text-xs text-muted-foreground'>{data.quotationCode}</div>}
					</div>
					<Detail label={t('projects:field.pic')} value={data.pic?.name} />
					<Detail label={t('projects:field.site')} value={data.siteName} />
					<Detail label={t('projects:field.targetStart')} value={data.targetStartDate ? formatBusinessDate(data.targetStartDate, i18n.language) : null} />
					<Detail label={t('projects:field.targetEnd')} value={data.targetEndDate ? formatBusinessDate(data.targetEndDate, i18n.language) : null} />
					{data.costs && <Detail label={t('projects:field.contractValue')} value={formatIdr(data.contractValue)} />}
					<div className='sm:col-span-3'>
						<Detail label={t('projects:field.notes')} value={data.notes} />
					</div>
				</CardContent>
			</Card>

			<ProjectTasksCard project={data} actorUserId={session?.user.id} />
			<ProjectEvidenceCard project={data} actorUserId={session?.user.id} />
			<ProjectDocumentsCard project={data} />
			{data.costs && <ProjectCostsCard project={{ ...data, costs: data.costs }} />}
			{data.costs && <ProjectMealAllowanceCard projectId={data.id} allowance={data.costs.mealAllowance} />}


			{dialog === 'edit' && (
				<ProjectEditDialog
					project={data}
					onClose={() => setDialog(null)}
					onSaved={async () => {
						await queryClient.invalidateQueries({ queryKey: ['projects'] });
						toast.success(t('projects:detail.saved'));
						setDialog(null);
					}}
				/>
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
						await queryClient.invalidateQueries({ queryKey: ['projects'] });
						toast.success(t('projects:detail.cancelled'));
						setDialog(null);
					}}
				/>
			)}
			<Dialog open={dialog === 'close'} onOpenChange={(open) => !open && setDialog(null)}>
				<DialogContent className='sm:max-w-xl'>
					<DialogHeader>
						<DialogTitle>{t('projects:detail.close')}</DialogTitle>
					</DialogHeader>
					<p className='py-4 text-sm text-muted-foreground'>{t('projects:detail.closeConfirm')}</p>
					<DialogFooter>
						<Button type='button' variant='outline' onClick={() => setDialog(null)}>
							{t('common:action.cancel')}
						</Button>
						<Button type='button' disabled={busy} onClick={() => void closeNow()}>
							{t('projects:detail.close')}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
