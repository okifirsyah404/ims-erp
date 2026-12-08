import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@ims-erp/ui/components/badge';
import { Button } from '@ims-erp/ui/components/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@ims-erp/ui/components/card';
import { ErrorState } from '@/components/empty-state';
import { TaskFormDialog } from '@/components/hr/task-form-dialog';
import { SectionSkeleton } from '@/components/page-skeleton';
import { formatBusinessDate, formatDate, todayBusinessDate } from '@/lib/format';
import { isOpenTask, tasksQueryOptions, type TTask } from '@/lib/task-api';
import { usePermission } from '@/lib/use-permission';

/** How many open (to do or in progress) and done tasks the card lists. */
const OPEN_LIMIT = 200;
const DONE_LIMIT = 5;

/** Whether an open task is past its due date (business dates compare as text). */
export function isOverdue(task: Pick<TTask, 'status' | 'dueDate'>, today: string): boolean {
	return isOpenTask(task.status) && task.dueDate !== null && task.dueDate < today;
}

/**
 * "Tasks" section on the employee detail page (U-15, decision RU-9).
 *
 * @remarks
 * Counts open, overdue and done tasks, lists the open ones by due date
 * (overdue in red) and the latest done ones, and adds a task for this
 * employee through the shared dialog with the employee preset. Needs
 * `task.read`; the add button needs `task.create`. The employee sees their
 * own tasks in the employee portal ("Tugas saya").
 */
export function EmployeeTasksCard({ employeeId }: { employeeId: string }) {
	const { t, i18n } = useTranslation(['hr', 'common']);
	const canCreate = usePermission('task.create');
	const [adding, setAdding] = useState(false);
	const today = todayBusinessDate();
	// ADR-0035: the employee's tasks outside projects; open = to do or in progress.
	const open = useQuery(tasksQueryOptions({ assigneeEmployeeId: employeeId, hasProject: false, sort: 'dueDate', order: 'asc', limit: OPEN_LIMIT }));
	const done = useQuery(
		tasksQueryOptions({ assigneeEmployeeId: employeeId, hasProject: false, status: 'done', sort: 'createdAt', order: 'desc', limit: DONE_LIMIT }),
	);
	const openTasks = (open.data?.data ?? []).filter((task) => isOpenTask(task.status));
	const overdue = openTasks.filter((task) => isOverdue(task, today)).length;

	return (
		<Card className='lg:col-span-2'>
			<CardHeader>
				<CardTitle>{t('hr:tasks.employeeSection')}</CardTitle>
				<CardDescription className='flex flex-wrap gap-2 pt-1'>
					<Badge variant='secondary'>{t('hr:tasks.countOpen', { count: openTasks.length })}</Badge>
					<Badge variant={overdue > 0 ? 'destructive' : 'outline'}>{t('hr:tasks.countOverdue', { count: overdue })}</Badge>
					<Badge variant='outline'>{t('hr:tasks.countDone', { count: done.data?.meta.total ?? 0 })}</Badge>
				</CardDescription>
				{canCreate && (
					<CardAction>
						<Button size='sm' variant='outline' onClick={() => setAdding(true)}>
							<Plus className='size-4' data-icon='inline-start' />
							{t('hr:tasks.addForEmployee')}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent className='grid gap-4 text-sm md:grid-cols-2'>
				<section className='flex flex-col gap-2'>
					<h3 className='font-medium'>{t('hr:taskStatus.todo')}</h3>
					{open.isPending && <SectionSkeleton lines={3} />}
					{open.isError && <ErrorState error={open.error} size='sm' />}
					{!open.isPending && !open.isError && openTasks.length === 0 && <p className='text-muted-foreground'>{t('hr:tasks.noneOpen')}</p>}
					<ul className='flex flex-col divide-y'>
						{openTasks.map((task) => (
							<li key={task.id} className='flex items-start justify-between gap-3 py-2'>
								<div className='min-w-0'>
									<div className='font-medium'>{task.title}</div>
									{task.description && <div className='truncate text-xs text-muted-foreground'>{task.description}</div>}
								</div>
								<span className={isOverdue(task, today) ? 'shrink-0 text-destructive' : 'shrink-0 text-muted-foreground'}>
									{task.dueDate ? formatBusinessDate(task.dueDate, i18n.language) : t('hr:tasks.noDue')}
								</span>
							</li>
						))}
					</ul>
				</section>
				<section className='flex flex-col gap-2'>
					<h3 className='font-medium'>{t('hr:tasks.recentDone')}</h3>
					{done.isPending && <SectionSkeleton lines={2} />}
					{done.isError && <ErrorState error={done.error} size='sm' />}
					{!done.isPending && !done.isError && (done.data?.data.length ?? 0) === 0 && <p className='text-muted-foreground'>{t('hr:tasks.noneDone')}</p>}
					<ul className='flex flex-col divide-y'>
						{(done.data?.data ?? []).map((task) => (
							<li key={task.id} className='flex items-start justify-between gap-3 py-2'>
								<span className='min-w-0 truncate'>{task.title}</span>
								<span className='shrink-0 text-muted-foreground'>{task.doneAt ? formatDate(task.doneAt, i18n.language) : ''}</span>
							</li>
						))}
					</ul>
				</section>
			</CardContent>
			{adding && <TaskFormDialog employeeId={employeeId} onClose={() => setAdding(false)} />}
		</Card>
	);
}
