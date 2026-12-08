import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
// LK-5: only the owner scores work reports (same role as the K1 rule, P7-3).
import { OWNER_ROLE } from '@shared/approval/maker-checker';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { PROJECT_LOOKUP_SERVICE_TOKEN } from '@app/project/constants/di';
import type { ProjectLookupService } from '@app/project/services/project-lookup.service';
import { EXPORTED_TASK_SERVICE_TOKEN } from '@app/task/constants/di';
import type { ExportedTaskService } from '@app/task/services/exported-task.service';
import type { TEmployeeSelect, TWorkReportPhotoSelect, TWorkReportReviewSelect, TWorkReportSelect } from '@drizzle/schemas/human-resource.schema';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { businessDateOf } from '@utils/business-date.util';
import { sniffImageType } from '@utils/image.util';
import { inject, injectable } from 'tsyringe';
import {
	ATTENDANCE_REPOSITORY_TOKEN,
	EMPLOYEE_REPOSITORY_TOKEN,
	HR_PEOPLE_SERVICE_TOKEN,
	LEAVE_REPOSITORY_TOKEN,
	WORK_REPORT_REPOSITORY_TOKEN,
} from '../constants/di';
import type { IEmployeeRepository } from '../contracts/employee.repository.interface';
import type { THrScope } from '../contracts/hr-records.contract';
import type { IAttendanceRepository, ILeaveRepository } from '../contracts/hr-records.repository.interface';
import type { IWorkReportRepository, TWorkReportBody, TWorkReportReviewBody, TWorkReportSummaryBody } from '../contracts/work-report.contract';
import { HrNotFoundError, WorkReportPhotoError, WorkReportProjectError, WorkReportReviewForbiddenError, WorkReportWindowError } from '../errors/hr.errors';
import type { HrPeopleService } from './people.service';
import {
	filingWindow,
	periodRange,
	shiftDate,
	WORK_REPORT_MAX_PHOTOS,
	WORK_REPORT_PHOTO_MAX_BYTES,
	workingDays,
} from '../utils/work-report';

/** A daily report as the screens show it, photos with short-lived links. */
export type TWorkReportView = TWorkReportSelect & { photos: (TWorkReportPhotoSelect & { url: string })[] };

/** One working day of an employee: filed, missing and still catchable, or missing for good. */
export type TWorkReportDay = {
	date: string;
	status: 'filed' | 'catchUp' | 'missing' | 'leave';
	report: TWorkReportView | null;
};

/** The automatic figures of a weekly or monthly report (LK-4). */
export type TWorkReportFigures = {
	workingDays: number;
	filed: number;
	missing: number;
	late: number;
	hours: number;
	attendanceDays: number;
	leaveDays: number;
	overtimeHours: number;
	tasksDone: number;
	projectTasksDone: number;
};

export type TWorkReportPeriod = {
	employee: { id: string; employeeCode: string; fullName: string; placement: string; employmentType: string };
	periodType: 'week' | 'month';
	start: string;
	end: string;
	figures: TWorkReportFigures;
	days: TWorkReportDay[];
	review: TWorkReportReviewSelect | null;
};

/** Per employee in the HR recap: what was filed and which days are missing. */
/** U-22: the average of the four scores of a review, one decimal; null without a full score. */
export function averageScore(review: { scoreAttendance: number | null; scoreTimeliness: number | null; scoreQuality: number | null; scoreCompleteness: number | null } | undefined): number | null {
	if (!review) return null;
	const scores = [review.scoreAttendance, review.scoreTimeliness, review.scoreQuality, review.scoreCompleteness];
	if (scores.some((score) => score === null)) return null;
	return Math.round((scores.reduce((sum, score) => sum! + score!, 0)! / scores.length) * 10) / 10;
}

export type TWorkReportRecapRow = {
	employeeId: string;
	employeeCode: string;
	fullName: string;
	placement: string;
	employmentType: string;
	filed: number;
	late: number;
	missingDates: string[];
	/** U-22: the working days of the period so far (the "y" of "filed x of y"). */
	workingDays: number;
	/** U-22: the average of the four scores of the latest review, one decimal; null when never scored. */
	lastScore: number | null;
};

/**
 * Daily work reports (B-44, LK-1 to LK-7).
 *
 * @remarks
 * - Every employee files one report per working day in the employee portal:
 *   what they did, an optional project/task, hours, photos, obstacles and
 *   tomorrow's plan (LK-2). A day may be caught up at most two days later;
 *   a catch-up is marked late (LK-3).
 * - Weekly and monthly reports are computed when read (reports, hours,
 *   attendance, lateness, leave, overtime, HR and project tasks); only the
 *   employee's summary/plan and the owner's 1 to 5 scores are stored (LK-4
 *   to LK-6). Only the owner scores (LK-5).
 * - A freelance valid working day needs a report (B-45, {@link reportDays}).
 * - The evening reminder notifies employees with a login and no report today.
 */
@injectable()
export class WorkReportService {
	constructor(
		@inject(WORK_REPORT_REPOSITORY_TOKEN) private readonly repository: IWorkReportRepository,
		@inject(EMPLOYEE_REPOSITORY_TOKEN) private readonly employees: Pick<IEmployeeRepository, 'findById' | 'listActiveWithLogin'>,
		@inject(HR_PEOPLE_SERVICE_TOKEN) private readonly people: Pick<HrPeopleService, 'require' | 'listVisible'>,
		@inject(ATTENDANCE_REPOSITORY_TOKEN) private readonly attendance: Pick<IAttendanceRepository, 'listBetween'>,
		@inject(LEAVE_REPOSITORY_TOKEN) private readonly leave: Pick<ILeaveRepository, 'approvedHours'>,
		@inject(OBJECT_STORAGE_TOKEN) private readonly storage: Pick<IObjectStorage, 'put' | 'presignGet'>,
		@inject(PROJECT_LOOKUP_SERVICE_TOKEN)
		private readonly projects: Pick<ProjectLookupService, 'getProject'>,
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN)
		private readonly notifications?: Pick<ExportedNotificationService, 'notify'>,
		/** ADR-0035: tasks done in a period (employee and project tasks), through the task module facade. */
		@inject(EXPORTED_TASK_SERVICE_TOKEN)
		private readonly tasks?: Pick<ExportedTaskService, 'doneCount'>,
	) {}

	// Portal (the caller's own reports) -------------------------------------

	private async requireEmployee(employeeId: string): Promise<TEmployeeSelect> {
		const employee = await this.employees.findById(employeeId);
		if (!employee) throw new HrNotFoundError('employee');
		return employee;
	}

	private async withPhotos(reports: TWorkReportSelect[]): Promise<TWorkReportView[]> {
		const photos = await this.repository.listPhotos(reports.map((report) => report.id));
		return reports.map((report) => ({
			...report,
			photos: photos
				.filter((photo) => photo.workReportId === report.id)
				.map((photo) => ({ ...photo, url: this.storage.presignGet(photo.storageKey, { fileName: photo.fileName, inline: true }) })),
		}));
	}

	/**
	 * Working days between two dates with their status: filed, missing but
	 * still catchable (LK-3, shown yellow), missing for good, or on leave.
	 */
	private async days(employeeId: string, from: string, to: string, today: string): Promise<TWorkReportDay[]> {
		const [reports, attendance] = await Promise.all([
			this.withPhotos(await this.repository.listBetween([employeeId], from, to)),
			this.attendance.listBetween(from, to),
		]);
		const leaveDays = new Set(attendance.filter((row) => row.employeeId === employeeId && row.status === 'leave').map((row) => row.attendanceDate));
		const byDate = new Map(reports.map((report) => [report.reportDate, report]));
		const dates = new Set([...workingDays(from, to, today), ...reports.map((report) => report.reportDate)]);
		return [...dates].sort().map((date) => {
			const report = byDate.get(date) ?? null;
			if (report) return { date, status: 'filed' as const, report };
			if (leaveDays.has(date)) return { date, status: 'leave' as const, report: null };
			return { date, status: filingWindow(date, today) === 'ok' ? ('catchUp' as const) : ('missing' as const), report: null };
		});
	}

	/** The caller's days, newest first (default: the last 14 days). */
	async myDays(employeeId: string, query: { from?: string; to?: string }, today = businessDateOf()): Promise<TWorkReportDay[]> {
		const to = query.to ?? today;
		const from = query.from ?? shiftDate(to, -13);
		return (await this.days(employeeId, from, to, today)).reverse();
	}

	/**
	 * Files or edits the caller's report of a date (LK-3: that day up to two
	 * days later; a catch-up is marked late).
	 *
	 * @throws {WorkReportWindowError} A future date, or past the catch-up window
	 * @throws {WorkReportProjectError} The project does not exist
	 */
	async save(employeeId: string, actorUserId: string, body: TWorkReportBody, today = businessDateOf()): Promise<TWorkReportView> {
		const employee = await this.requireEmployee(employeeId);
		const window = filingWindow(body.reportDate, today);
		if (window !== 'ok') throw new WorkReportWindowError(window);
		if (body.projectId && !(await this.projects.getProject(body.projectId))) throw new WorkReportProjectError();
		const saved = await this.repository.upsert({
			organizationId: employee.organizationId,
			employeeId,
			reportDate: body.reportDate,
			workDone: body.workDone,
			projectId: body.projectId ?? null,
			taskId: body.projectId ? (body.taskId ?? null) : null,
			hoursWorked: body.hoursWorked.toFixed(2),
			obstacles: body.obstacles,
			planTomorrow: body.planTomorrow,
			submittedAt: new Date(),
			isLate: body.reportDate < today,
			recordedBy: actorUserId,
		});
		const [view] = await this.withPhotos([saved]);
		return view;
	}

	private async ownReport(employeeId: string, reportId: string, today: string): Promise<TWorkReportSelect> {
		const report = await this.repository.findById(reportId);
		if (!report || report.employeeId !== employeeId) throw new HrNotFoundError('workReport');
		const window = filingWindow(report.reportDate, today);
		if (window !== 'ok') throw new WorkReportWindowError(window);
		return report;
	}

	/**
	 * Adds a photo (JPG, PNG or WebP, at most 10 MB, five per report).
	 *
	 * @throws {WorkReportPhotoError} Not an image, too large, or over the limit
	 */
	async addPhoto(employeeId: string, reportId: string, file: File, today = businessDateOf()): Promise<TWorkReportView> {
		const report = await this.ownReport(employeeId, reportId, today);
		if (file.size > WORK_REPORT_PHOTO_MAX_BYTES) throw new WorkReportPhotoError('size');
		const type = sniffImageType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
		if (type !== 'jpeg' && type !== 'png' && type !== 'webp') throw new WorkReportPhotoError('type');
		if ((await this.repository.countPhotos(reportId)) >= WORK_REPORT_MAX_PHOTOS) throw new WorkReportPhotoError('limit');
		const ext = type === 'jpeg' ? 'jpg' : type;
		const contentType = `image/${type}`;
		const storageKey = `hr/work-reports/${employeeId}/${reportId}/${crypto.randomUUID()}.${ext}`;
		await this.storage.put(storageKey, file, contentType);
		await this.repository.addPhoto({
			workReportId: reportId,
			storageKey,
			fileName: (file.name || `foto.${ext}`).replace(/[^\w.\- ]+/g, '_').slice(0, 200),
			contentType,
			sizeBytes: file.size,
		});
		const [view] = await this.withPhotos([report]);
		return view;
	}

	async removePhoto(employeeId: string, reportId: string, photoId: string, today = businessDateOf()): Promise<TWorkReportView> {
		const report = await this.ownReport(employeeId, reportId, today);
		if (!(await this.repository.removePhoto(reportId, photoId))) throw new HrNotFoundError('workReport');
		const [view] = await this.withPhotos([report]);
		return view;
	}

	// Weekly / monthly reports ----------------------------------------------

	/** LK-4: the automatic figures and the stored summary/scores of a period. */
	private async period(employee: TEmployeeSelect, periodType: 'week' | 'month', date: string, today: string): Promise<TWorkReportPeriod> {
		const { start, end } = periodRange(periodType, date);
		const [days, attendance, overtime, done, review] = await Promise.all([
			this.days(employee.id, start, end, today),
			this.attendance.listBetween(start, end),
			this.leave.approvedHours(start, end),
			this.tasks ? this.tasks.doneCount([employee.id], start, end) : Promise.resolve([]),
			this.repository.findReview(employee.id, periodType, start),
		]);
		const mine = attendance.filter((row) => row.employeeId === employee.id);
		const doneByMe = done.find((row) => row.employeeId === employee.id);
		const reports = days.flatMap((day) => (day.report ? [day.report] : []));
		// A report filed on a Sunday counts as filed but does not add a working day (B-44-F2).
		const scheduled = new Set(workingDays(start, end, today));
		return {
			employee: {
				id: employee.id,
				employeeCode: employee.employeeCode,
				fullName: employee.fullName,
				placement: employee.placement,
				employmentType: employee.employmentType,
			},
			periodType,
			start,
			end,
			figures: {
				workingDays: days.filter((day) => scheduled.has(day.date) && day.status !== 'leave').length,
				filed: reports.length,
				missing: days.filter((day) => day.status === 'missing' || day.status === 'catchUp').length,
				late: reports.filter((report) => report.isLate).length,
				hours: reports.reduce((sum, report) => sum + Number(report.hoursWorked), 0),
				attendanceDays: mine.filter((row) => row.status === 'present').length,
				leaveDays: mine.filter((row) => row.status === 'leave').length,
				overtimeHours: overtime.find((row) => row.employeeId === employee.id)?.hours ?? 0,
				tasksDone: doneByMe?.employeeTasks ?? 0,
				projectTasksDone: doneByMe?.projectTasks ?? 0,
			},
			days,
			review,
		};
	}

	/** The caller's weekly or monthly report. */
	async myPeriod(employeeId: string, periodType: 'week' | 'month', date: string, today = businessDateOf()): Promise<TWorkReportPeriod> {
		return this.period(await this.requireEmployee(employeeId), periodType, date, today);
	}

	/** LK-4: the employee adds their summary and plan to a period. */
	async saveSummary(employeeId: string, body: TWorkReportSummaryBody, today = businessDateOf()): Promise<TWorkReportPeriod> {
		const employee = await this.requireEmployee(employeeId);
		const { start, end } = periodRange(body.periodType, body.date);
		await this.repository.upsertReview(
			{ employeeId, organizationId: employee.organizationId, periodType: body.periodType, periodStart: start, periodEnd: end },
			{ employeeSummary: body.summary, employeePlan: body.plan },
		);
		return this.period(employee, body.periodType, body.date, today);
	}

	// HR / owner -------------------------------------------------------------

	/** Who filed and who did not, per visible active employee (LK-3: missed days are recorded). */
	async recap(scope: THrScope, from: string, to: string, today = businessDateOf()): Promise<TWorkReportRecapRow[]> {
		const people = (await this.people.listVisible(scope)).filter((employee) => employee.employmentStatus === 'active');
		const [reports, attendance, reviews] = await Promise.all([
			this.repository.listBetween(people.map((employee) => employee.id), from, to),
			this.attendance.listBetween(from, to),
			this.repository.latestReviews ? this.repository.latestReviews(people.map((employee) => employee.id)) : Promise.resolve([]),
		]);
		const lastReview = new Map<string, (typeof reviews)[number]>();
		for (const review of reviews) if (!lastReview.has(review.employeeId)) lastReview.set(review.employeeId, review);
		const days = workingDays(from, to, today);
		return people.map((employee) => {
			const own = reports.filter((report) => report.employeeId === employee.id);
			const filed = new Set(own.map((report) => report.reportDate));
			const leaveDays = new Set(attendance.filter((row) => row.employeeId === employee.id && row.status === 'leave').map((row) => row.attendanceDate));
			return {
				employeeId: employee.id,
				employeeCode: employee.employeeCode,
				fullName: employee.fullName,
				placement: employee.placement,
				employmentType: employee.employmentType,
				filed: own.length,
				late: own.filter((report) => report.isLate).length,
				missingDates: days.filter((day) => !filed.has(day) && !leaveDays.has(day)),
				workingDays: days.filter((day) => !leaveDays.has(day)).length,
				lastScore: averageScore(lastReview.get(employee.id)),
			};
		});
	}

	/** One employee's weekly or monthly report, with every daily report (screen and PDF). */
	async employeePeriod(scope: THrScope, employeeId: string, periodType: 'week' | 'month', date: string, today = businessDateOf()): Promise<TWorkReportPeriod> {
		return this.period(await this.people.require(scope, employeeId), periodType, date, today);
	}

	/**
	 * LK-5, LK-6: the owner scores a period 1 to 5 per aspect with a comment.
	 *
	 * @throws {WorkReportReviewForbiddenError} The reviewer is not the owner
	 */
	async review(
		scope: THrScope,
		reviewer: { userId: string; roles: readonly string[] },
		employeeId: string,
		body: TWorkReportReviewBody,
		today = businessDateOf(),
	): Promise<TWorkReportPeriod> {
		if (!reviewer.roles.includes(OWNER_ROLE)) throw new WorkReportReviewForbiddenError();
		const employee = await this.people.require(scope, employeeId);
		const { start, end } = periodRange(body.periodType, body.date);
		await this.repository.upsertReview(
			{ employeeId, organizationId: employee.organizationId, periodType: body.periodType, periodStart: start, periodEnd: end },
			{
				scoreAttendance: body.scores.attendance,
				scoreTimeliness: body.scores.timeliness,
				scoreQuality: body.scores.quality,
				scoreCompleteness: body.scores.completeness,
				reviewerComment: body.comment,
				reviewedBy: reviewer.userId,
				reviewedAt: new Date(),
			},
		);
		return this.period(employee, body.periodType, body.date, today);
	}

	// Other consumers ----------------------------------------------------------

	/** B-45 (KL-4): the days each employee filed a report, as `employeeId|date` keys. */
	async reportDays(employeeIds: string[], from: string, to: string): Promise<Set<string>> {
		const reports = await this.repository.listBetween(employeeIds, from, to);
		return new Set(reports.map((report) => `${report.employeeId}|${report.reportDate}`));
	}

	/**
	 * The evening reminder (LK-3): every active employee with a login and no
	 * report today gets an in-app notification. A working day only (not
	 * Sunday); the notification job id is deterministic per user and day.
	 */
	async remindMissing(today = businessDateOf()): Promise<{ reminded: number }> {
		if (workingDays(today, today).length === 0 || !this.notifications) return { reminded: 0 };
		const people = await this.employees.listActiveWithLogin();
		const filed = await this.reportDays(people.map((person) => person.id), today, today);
		const missing = people.filter((person) => !filed.has(`${person.id}|${today}`) && person.userId);
		for (const person of missing) {
			await this.notifications.notify({
				userIds: [person.userId!],
				templateCode: 'hr.work_report_missing',
				variables: { date: today },
				sourceType: 'work_report_reminder',
				sourceId: `${person.id}:${today}`,
				metadata: { path: '/reports' },
			});
		}
		return { reminded: missing.length };
	}
}
