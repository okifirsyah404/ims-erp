import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { FormErrorSummary } from '@/components/form/form-error-summary';
import { FormField } from '@/components/form/form-field';
import { OptionCombobox } from '@/components/form/option-combobox';
import { causeMessage } from '@/components/procurement/form-utils';
import { focusControl } from '@/lib/form-validation';
import { Input } from '@ims-erp/ui/components/input';
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@ims-erp/ui/components/select';
import { useConfirm } from '@/components/confirm-dialog';
import { toast } from '@/components/toast';
import { formatBusinessDate } from '@/lib/format';
import { projectStaffQueryOptions, type TProjectDetail, type TProjectStage, type TProjectTask, type TWorker } from '@/lib/project-api';
import { createTask, removeTask, setTaskStatus, TASK_STATUSES, type TTaskStatus, updateTask } from '@/lib/task-api';
import { usePermission } from '@/lib/use-permission';

/**
 * The project checklist. `task:assign` holders assign, reschedule and
 * remove tasks and move any of them; assignees move their own (the server
 * enforces the same rule). WA-3-1 (ADR-0035): writes go to the task module
 * (`/tasks`) and the assignee is an employee with a login (`employeeId` of
 * the worker list).
 */
export function ProjectTasksCard({ project, actorUserId }: { project: TProjectDetail; actorUserId: string | undefined }) {
	const { t, i18n } = useTranslation(['projects', 'common']);
	const queryClient = useQueryClient();
	const canAssign = usePermission('task.assign');
	const canCreate = usePermission('task.create');
	const active = project.status === 'active';
	// The worker list also tells which employee is the caller (their own tasks).
	const staff = useQuery({ ...projectStaffQueryOptions(), enabled: active });
	/** Assignee choices: employees with a login (ADR-0035, B-45). */
	const workers = (staff.data?.workers ?? []).filter((person): person is TWorker & { employeeId: string } => !!person.employeeId);
	const actorEmployeeId = workers.find((person) => person.userId === actorUserId)?.employeeId;
	const [title, setTitle] = useState('');
	// BE-3-6: only the stages of the project kind (warranty is reached by closing).
	const kindStages = project.stages.filter((value) => value !== 'warranty');
	const [stage, setStage] = useState<TProjectStage>(kindStages.includes('installation') ? 'installation' : (kindStages[0] ?? 'preparation'));
	const [assigneeEmployeeId, setAssigneeEmployeeId] = useState('');
	const [fieldStartTime, setFieldStartTime] = useState('');
	// B-50: the due date drives the "due tomorrow" reminder (B-35).
	const [dueDate, setDueDate] = useState('');
	/** B-45 (KL-9): "Name · Office" / "Name · Field" / "Name · Freelance". */
	const workerLabel = (person: TWorker) => {
		const label =
			person.employmentType === 'freelance'
				? t('projects:worker.freelance')
				: person.placement
					? t(`projects:worker.${person.placement}`)
					: null;
		return label ? `${person.name} · ${label}` : person.name;
	};
	const [busy, setBusy] = useState(false);
	const [titleError, setTitleError] = useState<string | null>(null);
	const [formMessage, setFormMessage] = useState<string | null>(null);
	const confirm = useConfirm();

	const run = async (work: () => Promise<unknown>, done?: string) => {
		setBusy(true);
		try {
			await work();
			await Promise.all([queryClient.invalidateQueries({ queryKey: ['projects'] }), queryClient.invalidateQueries({ queryKey: ['tasks'] })]);
			if (done) toast.success(done);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : t('common:error.failed'));
		} finally {
			setBusy(false);
		}
	};
	const input = (task: TProjectTask, patch: Partial<{ assigneeEmployeeId: string | null; dueDate: string | null; fieldStartTime: string | null }>) => ({
		title: task.title,
		description: task.description,
		stage: task.stage,
		assigneeEmployeeId: task.assigneeEmployeeId,
		dueDate: task.dueDate,
		fieldStartTime: task.fieldStartTime ?? null,
		...patch,
	});

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t('projects:tasks.title')}</CardTitle>
			</CardHeader>
			<CardContent className='flex flex-col gap-3'>
				<ul className='flex flex-col divide-y text-sm'>
					{project.tasks.map((task) => {
						const mine = !!actorEmployeeId && task.assigneeEmployeeId === actorEmployeeId;
						return (
							<li key={task.id} className='flex flex-wrap items-center gap-3 py-2'>
								<div className='min-w-48 flex-1'>
									<div className={task.status === 'done' ? 'text-muted-foreground line-through' : 'font-medium'}>{task.title}</div>
									<div className='text-xs text-muted-foreground'>
										{task.stage ? t(`projects:stage.${task.stage}`) : ''}
										{task.dueDate ? ` · ${t('projects:tasks.due')} ${formatBusinessDate(task.dueDate, i18n.language)}` : ''}
										{task.fieldStartTime ? ` · ${t('projects:tasks.fieldStartAt', { time: task.fieldStartTime })}` : ''}
									</div>
								</div>
								{active && canAssign && (
									<DatePicker
										className='w-40'
										aria-label={t('projects:tasks.dueOf', { task: task.title })}
										disabled={busy}
										value={task.dueDate ?? ''}
										onChange={(next) => {
											const value = next || null;
											if (value !== (task.dueDate ?? null)) void run(() => updateTask(task.id, input(task, { dueDate: value })));
										}}
									/>
								)}
								{active && canAssign && (
									<Input
										type='time'
										className='w-36'
										aria-label={t('projects:tasks.fieldStartOf', { task: task.title })}
										title={t('projects:tasks.fieldStartHint')}
										disabled={busy}
										defaultValue={task.fieldStartTime ?? ''}
										onBlur={(event) => {
											const value = event.target.value || null;
											if (value !== (task.fieldStartTime ?? null)) void run(() => updateTask(task.id, input(task, { fieldStartTime: value })));
										}}
									/>
								)}
								{active && canAssign ? (
									<Select
										value={task.assigneeEmployeeId ?? 'none'}
										disabled={busy}
										onValueChange={(value: string | null) =>
											void run(() => updateTask(task.id, input(task, { assigneeEmployeeId: value == null || value === 'none' ? null : value })))
										}
									>
										<SelectTrigger aria-label={t('projects:tasks.assigneeOf', { task: task.title })}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value='none'>{t('projects:tasks.unassigned')}</SelectItem>
											{workers.map((person) => (
												<SelectItem key={person.employeeId} value={person.employeeId}>
													{workerLabel(person)}
												</SelectItem>
											))}
											{task.assignee && !workers.some((person) => person.employeeId === task.assigneeEmployeeId) && (
												<SelectItem value={task.assignee.id}>{task.assignee.name}</SelectItem>
											)}
										</SelectContent>
									</Select>
								) : (
									<span className='text-muted-foreground'>{task.assignee?.name ?? t('projects:tasks.unassigned')}</span>
								)}
								{active && (canAssign || mine) ? (
									<Select
										value={task.status}
										disabled={busy}
										onValueChange={(value: string | null) =>
											void run(() => setTaskStatus(task.id, value as TTaskStatus))
										}
									>
										<SelectTrigger aria-label={t('projects:tasks.statusOf', { task: task.title })}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{TASK_STATUSES.map((status) => (
												<SelectItem key={status} value={status}>
													{t(`projects:taskStatus.${status}`)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								) : (
									<span className='text-xs'>{t(`projects:taskStatus.${task.status}`)}</span>
								)}
								{active && canAssign && (
									<Button
										variant='ghost'
										size='sm'
										disabled={busy}
										onClick={async () => {
											if (
												!(await confirm({
													title: t('projects:tasks.removeConfirmTitle', { task: task.title }),
													description: t('projects:tasks.removeConfirmBody'),
													confirmLabel: t('projects:tasks.remove'),
													destructive: true,
												}))
											)
												return;
											void run(() => removeTask(task.id), t('projects:tasks.removed'));
										}}
									>
										{t('projects:tasks.remove')}
									</Button>
								)}
							</li>
						);
					})}
				</ul>
				{active && canCreate && (
					<form
						noValidate
						className='grid gap-3 rounded-md border p-3 sm:grid-cols-2 sm:items-start xl:grid-cols-[2fr_1fr_1fr_10rem_8rem_auto]'
						onSubmit={async (event) => {
							event.preventDefault();
							setFormMessage(null);
							if (!title.trim()) {
								setTitleError(t('common:formError.required', { label: t('projects:tasks.newTitle') }));
								focusControl('task-title');
								return;
							}
							setTitleError(null);
							setBusy(true);
							try {
								await createTask({
									projectId: project.id,
									title: title.trim(),
									stage,
									assigneeEmployeeId: assigneeEmployeeId || null,
									dueDate: dueDate || null,
									fieldStartTime: fieldStartTime || null,
								});
								await queryClient.invalidateQueries({ queryKey: ['projects'] });
								toast.success(t('projects:tasks.added'));
								setTitle('');
								setAssigneeEmployeeId('');
								setDueDate('');
								setFieldStartTime('');
							} catch (cause) {
								setFormMessage(causeMessage(cause, t('common:error.failed')));
							} finally {
								setBusy(false);
							}
						}}
					>
						{formMessage && (
							<div className='sm:col-span-2 xl:col-span-6'>
								<FormErrorSummary items={[]} formMessage={formMessage} />
							</div>
						)}
						<FormField id='task-title' label={t('projects:tasks.newTitle')} required error={titleError}>
							<Input
								id='task-title'
								maxLength={200}
								aria-invalid={Boolean(titleError)}
								value={title}
								onChange={(event) => setTitle(event.target.value)}
							/>
						</FormField>
						<FormField id='task-stage' label={t('projects:field.stage')} required>
							<Select value={stage} onValueChange={(value: string | null) => setStage(value as TProjectStage)}>
								<SelectTrigger id='task-stage' className='w-full'>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{kindStages.map((value) => (
										<SelectItem key={value} value={value}>
											{t(`projects:stage.${value}`)}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</FormField>
						<FormField id='task-assignee' label={t('projects:tasks.assignee')} optional>
							<OptionCombobox
								id='task-assignee'
								placeholder={t('projects:tasks.unassigned')}
								options={workers.map((person) => ({ id: person.employeeId, label: workerLabel(person) }))}
								value={assigneeEmployeeId}
								onChange={setAssigneeEmployeeId}
							/>
						</FormField>
						<FormField id='task-due' label={t('projects:tasks.dueDate')} optional description={t('projects:tasks.dueHint')}>
							<DatePicker id='task-due' value={dueDate} onChange={setDueDate} />
						</FormField>
						<FormField id='task-field-start' label={t('projects:tasks.fieldStart')} optional>
							<Input id='task-field-start' type='time' value={fieldStartTime} onChange={(event) => setFieldStartTime(event.target.value)} />
						</FormField>
						<Button type='submit' className='xl:mt-6' disabled={busy}>
							{t('projects:tasks.add')}
						</Button>
					</form>
				)}
			</CardContent>
		</Card>
	);
}
