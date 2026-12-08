import { AppError } from '@http/errors';

/** The task does not exist or is not visible to the caller. */
export class TaskNotFoundError extends AppError {
	constructor() {
		super(404, 'task.notFound', 'Task not found');
	}
}

/** The project of a project task does not exist or is not visible to the caller. */
export class TaskProjectNotFoundError extends AppError {
	constructor() {
		super(404, 'task.projectNotFound', 'Project not found');
	}
}

/** Project tasks change only on an active project. */
export class TaskProjectNotActiveError extends AppError {
	constructor() {
		super(422, 'task.projectNotActive', 'The project is closed or cancelled');
	}
}

/**
 * `assign`: a project task changed by someone who is neither allowed by
 * `task:assign` nor (for a status move) its assignee. `pic`: an employee
 * portal task write by someone who does not lead the project.
 */
export class TaskForbiddenError extends AppError {
	constructor(kind: 'assign' | 'pic') {
		const messages = {
			assign: 'Only the assignee or someone who can assign tasks can change this task',
			pic: 'Only the project person in charge can do this',
		};
		super(403, `task.forbidden.${kind}` as const, messages[kind]);
	}
}

/** The chosen assignee cannot take the task. */
export class TaskAssigneeError extends AppError {
	constructor(kind: 'notFound' | 'inactive' | 'noLogin' | 'required') {
		const messages = {
			notFound: 'The assigned employee was not found',
			inactive: 'The assigned employee is not active',
			noLogin: 'A project task can only go to an employee with a login',
			required: 'Choose the employee who does this task',
		};
		super(422, `task.assignee.${kind}` as const, messages[kind]);
	}
}

/** A project task needs a stage. */
export class TaskStageRequiredError extends AppError {
	constructor() {
		super(422, 'task.stageRequired', 'Choose the project stage of this task');
	}
}

/** DB-3-6: the stage is not one of the project's kind. */
export class TaskStageNotForKindError extends AppError {
	constructor(stage: string) {
		super(422, 'task.stageNotForKind', `The stage ${stage} is not used by this kind of project`, { stage });
	}
}

/** Stage and field start time belong to project tasks only. */
export class TaskProjectFieldsError extends AppError {
	constructor() {
		super(422, 'task.projectFields', 'Stage, position and field start time are only for project tasks');
	}
}
