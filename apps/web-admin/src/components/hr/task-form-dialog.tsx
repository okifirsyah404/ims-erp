import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@ims-erp/ui/components/button';
import { DatePicker } from '@ims-erp/ui/components/date-picker';
import { DialogFooter } from '@ims-erp/ui/components/dialog';
import { Field, FieldDescription, FieldError } from '@ims-erp/ui/components/field';
import { Input } from '@ims-erp/ui/components/input';
import { Textarea } from '@ims-erp/ui/components/textarea';
import { EmployeeCombobox } from '@/components/hr/employee-combobox';
import { FieldLabel, RequiredLegend } from '@/components/form/field-label';
import { FormDialog } from '@/components/form/form-dialog';
import { FormErrorSummary, type TSummaryItem } from '@/components/form/form-error-summary';
import { toast } from '@/components/toast';
import { focusControl } from '@/lib/form-validation';
import { createTask, type TTask, updateTask } from '@/lib/task-api';

/** Field errors of the task dialog, by control id. */
type TTaskErrors = Partial<Record<'task-title' | 'task-employee', string>>;

/** The API body of the dialog (`/tasks`, ADR-0035): trimmed text, empty fields as `null`. */
export function taskBody(values: { employeeId: string; title: string; description: string; dueDate: string }) {
	return {
		assigneeEmployeeId: values.employeeId,
		title: values.title.trim(),
		description: values.description.trim() || null,
		dueDate: values.dueDate || null,
	};
}

/**
 * Add or edit an HR task (U-15, decision RU-8): a wide two-column dialog,
 * no `/new` route.
 *
 * @remarks
 * Left: the title (a large input) and the details (a tall text area). Right:
 * the employee (searchable picker, U-18) and the due date (the app's date
 * picker). `employeeId` presets the employee when the dialog is opened from
 * an employee's detail page (RU-9). P7-6 form pattern: `*` on required
 * fields, Save never disabled, errors worded under each field and summed up
 * at the top, a server error kept on the form. Mounted only while open, so
 * every opening starts from `task` or empty.
 */
export function TaskFormDialog({ task, employeeId: presetEmployeeId, onClose }: { task?: TTask | null; employeeId?: string; onClose: () => void }) {
	const { t } = useTranslation(['hr', 'common']);
	const queryClient = useQueryClient();
	const [employeeId, setEmployeeId] = useState(task?.assigneeEmployeeId ?? presetEmployeeId ?? '');
	const [title, setTitle] = useState(task?.title ?? '');
	const [description, setDescription] = useState(task?.description ?? '');
	const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
	const [errors, setErrors] = useState<TTaskErrors>({});
	const [formMessage, setFormMessage] = useState<string | null>(null);

	const save = useMutation({
		mutationFn: () => {
			const body = taskBody({ employeeId, title, description, dueDate });
			return task ? updateTask(task.id, body) : createTask(body);
		},
		onSuccess: async () => {
			await queryClient.invalidateQueries({ queryKey: ['tasks'] });
			toast.success(task ? t('hr:tasks.updated') : t('hr:tasks.created'));
			onClose();
		},
		onError: (error: Error) => setFormMessage(error.message),
	});

	function validate(): TTaskErrors {
		const next: TTaskErrors = {};
		if (!title.trim()) next['task-title'] = t('common:formError.required', { label: t('hr:tasks.taskTitle') });
		if (!employeeId) next['task-employee'] = t('common:formError.required', { label: t('hr:field.employee') });
		return next;
	}

	const summary: TSummaryItem[] = Object.entries(errors).flatMap(([id, text]) => (text ? [{ id, text }] : []));

	return (
		<FormDialog open onOpenChange={(next) => !next && onClose()} title={task ? t('hr:tasks.edit') : t('hr:tasks.new')} className='sm:max-w-3xl'>
			<form
				noValidate
				className='flex flex-col gap-4 pt-2'
				onSubmit={(event) => {
					event.preventDefault();
					setFormMessage(null);
					const found = validate();
					setErrors(found);
					const first = Object.keys(found)[0];
					if (first) return focusControl(first);
					save.mutate();
				}}
			>
				<RequiredLegend />
				<FormErrorSummary items={summary} formMessage={formMessage} />
				<div className='grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem]'>
					<div className='flex flex-col gap-4'>
						<Field data-invalid={errors['task-title'] ? true : undefined}>
							<FieldLabel htmlFor='task-title' required>
								{t('hr:tasks.taskTitle')}
							</FieldLabel>
							<Input
								id='task-title'
								className='h-10 text-base'
								maxLength={200}
								placeholder={t('hr:tasks.titlePlaceholder')}
								aria-invalid={Boolean(errors['task-title'])}
								value={title}
								onChange={(event) => setTitle(event.target.value)}
							/>
							{errors['task-title'] && <FieldError>{errors['task-title']}</FieldError>}
						</Field>
						<Field>
							<FieldLabel htmlFor='task-detail' optional>
								{t('hr:tasks.detail')}
							</FieldLabel>
							<Textarea
								id='task-detail'
								rows={8}
								maxLength={2000}
								className='min-h-40'
								placeholder={t('hr:tasks.detailPlaceholder')}
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
							<FieldDescription>{t('hr:tasks.detailHint', { count: description.length })}</FieldDescription>
						</Field>
					</div>
					<div className='flex flex-col gap-4'>
						<Field data-invalid={errors['task-employee'] ? true : undefined}>
							<FieldLabel htmlFor='task-employee' required>
								{t('hr:field.employee')}
							</FieldLabel>
							<EmployeeCombobox id='task-employee' required value={employeeId} onChange={setEmployeeId} />
							{errors['task-employee'] && <FieldError>{errors['task-employee']}</FieldError>}
						</Field>
						<Field>
							<FieldLabel htmlFor='task-due' optional>
								{t('hr:tasks.due')}
							</FieldLabel>
							<DatePicker id='task-due' value={dueDate} onChange={setDueDate} />
							<FieldDescription>{t('hr:tasks.dueHint')}</FieldDescription>
						</Field>
					</div>
				</div>
				<DialogFooter>
					<Button type='button' variant='outline' onClick={onClose}>
						{t('common:action.cancel')}
					</Button>
					<Button type='submit' disabled={save.isPending}>
						{save.isPending ? t('common:action.saving') : t('common:action.save')}
					</Button>
				</DialogFooter>
			</form>
		</FormDialog>
	);
}
