import { z } from 'zod';
import { FREELANCE_WAGE_SERVICE_TOKEN, WORK_REPORT_SERVICE_TOKEN } from '../constants/di';
import { myFreelanceWageQuerySchema } from '../contracts/freelance-wage.contract';
import {
	myWorkReportQuerySchema,
	workReportBodySchema,
	workReportPeriodQuerySchema,
	workReportPhotoSchema,
	workReportSummarySchema,
} from '../contracts/work-report.contract';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import type { TLeaveTypeSelect } from '@drizzle/schemas/human-resource.schema';
import { EMPLOYEE_PORTAL_RESOLVER_TOKEN, type TPortalOrganization } from '@authorization/employee-portal-resolver';
import { EMPLOYEE_PORTAL_SERVICE_TOKEN } from '../constants/di';
import { recordIdParamSchema } from '../contracts/hr-records.contract';
import {
	myAttendanceListQuerySchema,
	myAttendanceMonthQuerySchema,
	myLeaveBodySchema,
	myLeaveListQuerySchema,
	myOvertimeBodySchema,
	myOvertimeListQuerySchema,
	myProfileUpdateSchema,
	myScheduleQuerySchema,
	myTaskListQuerySchema,
	myTaskStatusSchema,
} from '../contracts/employee-portal.contract';
import { attendanceMonthRowSchema } from '../contracts/attendance-response.contract';
import {
	hrPortalAccessSchema,
	hrPortalAttendanceRowSchema,
	hrPortalContextSchema,
	hrPortalFreelanceWageSchema,
	hrPortalLeaveBalanceSchema,
	hrPortalLeaveSchema,
	hrPortalLeaveTypeSchema,
	hrPortalOvertimeSchema,
	hrPortalProfileSchema,
	hrPortalTaskSchema,
	hrPortalTodaySchema,
	hrPortalWorkReportDaySchema,
	hrPortalWorkReportPeriodSchema,
	hrPortalWorkReportSchema,
} from '../contracts/employee-portal-response.contract';
import { scheduleWeekSchema } from '../contracts/schedule-response.contract';
import type { TFreelanceWageView } from '../contracts/freelance-wage.contract';
import type { TAttendanceMonthRow, TAttendanceView } from '../services/attendance.service';
import type { TMyPortalContext, TMyProfile, TMyToday } from '../services/employee-portal.service';
import type { TLeaveBalance, TLeaveView, TOvertimeView } from '../services/leave.service';
import type { TScheduleWeek } from '../services/schedule.service';
import type { TTaskView } from '../services/task.service';
import { leaveForm } from '../utils/leave-form';
import type { TWorkReportPeriod, TWorkReportView } from '../services/work-report.service';

/** Drift guard: the responses are the services' own types. */
export type TEmployeePortalDocs = [
	AssertDoc<DocFits<{ organizations: TPortalOrganization[] }, typeof hrPortalAccessSchema>>,
	AssertDoc<DocFits<TMyPortalContext, typeof hrPortalContextSchema>>,
	AssertDoc<DocFits<TMyProfile, typeof hrPortalProfileSchema>>,
	AssertDoc<DocFits<TMyToday, typeof hrPortalTodaySchema>>,
	AssertDoc<DocFits<TAttendanceView & { id: string; attendanceDate: string }, typeof hrPortalAttendanceRowSchema>>,
	AssertDoc<DocFits<TAttendanceMonthRow, typeof attendanceMonthRowSchema>>,
	AssertDoc<DocFits<TScheduleWeek, typeof scheduleWeekSchema>>,
	AssertDoc<DocFits<TLeaveTypeSelect, typeof hrPortalLeaveTypeSchema>>,
	AssertDoc<DocFits<TLeaveBalance, typeof hrPortalLeaveBalanceSchema>>,
	AssertDoc<DocFits<TLeaveView, typeof hrPortalLeaveSchema>>,
	AssertDoc<DocFits<TOvertimeView, typeof hrPortalOvertimeSchema>>,
	AssertDoc<DocFits<TTaskView, typeof hrPortalTaskSchema>>,
	AssertDoc<DocFits<TWorkReportView, typeof hrPortalWorkReportSchema>>,
	AssertDoc<DocFits<TWorkReportPeriod, typeof hrPortalWorkReportPeriodSchema>>,
	AssertDoc<DocFits<TFreelanceWageView, typeof hrPortalFreelanceWageSchema>>,
];

const WHO =
	'Any employee of the organization may call it (the guard needs their employee record); admin, investor and customer accounts are refused even when they hold an employee record. It only ever touches the caller\'s own record: no route takes an employee id.';
const EMPLOYEE_NOT_FOUND = 'The caller\'s employee record no longer exists (`hr.notFound.employee`)';
const idSchema = z.object({ id: z.uuid().describe('Record id') });
const photoParamSchema = z.object({ id: z.uuid().describe('Daily report id'), photoId: z.uuid().describe('Photo id') });
const FREELANCE = 'The caller is a freelance employee, who has no leave quota or overtime';
const WINDOW =
	'the report date is in the future (`hr.workReport.future`) or more than 2 days in the past (`hr.workReport.tooLate`)';
const PHOTO_FILE =
	'the file is larger than 10 MB (`hr.workReport.photo.size`), is not a JPG, PNG or WebP image (`hr.workReport.photo.type`), or the report already has 5 photos (`hr.workReport.photo.limit`)';

/**
 * Portal access probe (`/human-resources/me/access`).
 *
 * @remarks
 * Session only, no organization required: the portal calls it right after
 * sign-in to decide whether to keep the session. It answers which
 * organizations have an employee record for the caller; the client signs out
 * and shows the denial message when the list is empty.
 */
export class MyPortalAccessController {
	static plugin() {
		const resolver = container.resolve(EMPLOYEE_PORTAL_RESOLVER_TOKEN);

		return domainPlugin({ name: 'hr-portal-access', prefix: '/human-resources/me', tags: ['Human Resource'], guards: 'session' }).get(
			'/access',
			async ({ erp }) => ok({ organizations: await resolver.listOrganizationsForUser(erp.session.user.id) }),
			{
				erpSession: { session: true },
				detail: routeDoc({
					summary: 'Check portal access',
					description:
						'The portal login gate: the organizations where the caller has an employee record. Needs only a session, no organization (it runs right after sign-in, before one is chosen); any signed-in account may ask. The portal signs the user out and shows the denial message when the list is empty. This route itself does not refuse admin, investor or customer accounts: the other `/human-resources/me` routes do.',
					response: hrPortalAccessSchema,
				}),
			},
		);
	}
}

/**
 * Employee self-service (`/human-resources/me/*`).
 *
 * @remarks
 * Every route resolves the employee from the session through the
 * `employeePortal` guard; no route accepts an `employeeId`. Excluded app roles
 * (`admin`, `investor`, `customer`) are refused by the guard even when they
 * hold an employee record.
 */
export class EmployeePortalController {
	static plugin() {
		const service = container.resolve(EMPLOYEE_PORTAL_SERVICE_TOKEN);
		const workReports = container.resolve(WORK_REPORT_SERVICE_TOKEN);
		const freelanceWages = container.resolve(FREELANCE_WAGE_SERVICE_TOKEN);
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({
			name: 'hr-employee-portal',
			prefix: '/human-resources/me',
			tags: ['Human Resource'],
			guards: 'employee-portal',
		})
			.get('/context', async ({ erp }) => ok(await service.context(erp.session.user.id, erp.employee.id, erp.organizationId)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Get my portal context',
					description: `The caller's employee identity, the organization the request acts in, every organization where they have an employee record, their placement (office or field), employment type (\`freelance\` hides leave, overtime, schedule and payslips) and the active projects where they hold an open task. ${WHO}`,
					response: hrPortalContextSchema,
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.get('/profile', async ({ erp }) => ok(await service.profile(erp.employee.id)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Get my profile',
					description: `The caller's own profile: editable fields (nickname, phone, primary address) and read-only HR facts (code, email, employment status, type, work type, hire date). NIK, NPWP, BPJS numbers, salary and bank account are never shown here. ${WHO}`,
					response: hrPortalProfileSchema,
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.patch('/profile', async ({ body, erp }) => ok(await service.updateProfile(erp.employee.id, myProfileUpdateSchema.parse(body))), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Update my profile',
					description: `Updates the whitelisted self-service fields only: nickname, phone and the primary residence address (replaced when \`address\` is sent). NIK, NPWP, BPJS, email, employment data, salary and bank stay HR-owned and are not reachable here. An empty nickname or phone clears it. ${WHO}`,
					body: myProfileUpdateSchema,
					response: hrPortalProfileSchema,
					successDescription: 'The profile after the update',
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.get('/attendance/today', async ({ erp }) => ok(await service.today(erp.employee.id)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: "Get today's attendance",
					description: `Today's business date (Asia/Jakarta) and the caller's attendance row for it, or \`record: null\` before the first check-in. ${WHO}`,
					response: hrPortalTodaySchema,
				}),
			})
			.post('/attendance/check-in', async ({ erp }) => ok(await service.checkIn(erp.employee.id, erp.session.user.id)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Check in for today',
					description: `Self check-in: stamps the server time as today's check-in and sets the status \`present\` with source \`self\` (an existing row of today, for example one HR entered without a check-in, is updated instead of duplicated). ${WHO}`,
					response: hrPortalTodaySchema,
					successDescription: "Today's attendance after the check-in",
					errors: {
						404: EMPLOYEE_NOT_FOUND,
						409: 'The caller already checked in today (`hr.attendance.alreadyCheckedIn`)',
						422: 'The caller\'s employment status is not active (`hr.attendance.notActive`), or today is a day written by an approved leave (`hr.attendance.leaveOwned`)',
					},
				}),
			})
			.post('/attendance/check-out', async ({ erp }) => ok(await service.checkOut(erp.employee.id)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Check out for today',
					description: `Self check-out: stamps the server time as today's check-out. Needs a check-in today and no earlier check-out. ${WHO}`,
					response: hrPortalTodaySchema,
					successDescription: "Today's attendance after the check-out",
					errors: {
						409: 'The caller already checked out today (`hr.attendance.alreadyCheckedOut`)',
						422: 'There is no check-in today (`hr.attendance.notCheckedIn`)',
					},
				}),
			})
			.get('/attendance', async ({ query, erp }) => {
				const { period } = myAttendanceListQuerySchema.parse(query);
				return okPaginated(await service.attendanceList(erp.employee.id, period));
			}, {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List my attendance',
					description: `The caller's attendance rows, newest first, of one month (\`period\`) or of all time. Despite the envelope the list is not paged: every matching row is returned in one page and \`page\` and \`limit\` are ignored. ${WHO}`,
					query: myAttendanceListQuerySchema,
					response: hrPortalAttendanceRowSchema,
					paginated: true,
				}),
			})
			.get('/attendance/month', async ({ query, erp }) => ok(await service.attendanceMonth(erp.employee.id, myAttendanceMonthQuerySchema.parse(query).period)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Get my monthly attendance summary',
					description: `How many days the caller had in each status (present, permit, sick, leave, absent, holiday) in a month. ${WHO}`,
					query: myAttendanceMonthQuerySchema,
					response: attendanceMonthRowSchema,
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.get('/schedule', async ({ query, erp }) => ok(await service.schedule(erp.employee.id, myScheduleQuerySchema.parse(query).start)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Get my schedule',
					description: `The caller's own shifts for the seven days from \`start\`, in the same grid shape HR uses (a single row, one cell per date, \`null\` where nothing is scheduled). ${WHO}`,
					query: myScheduleQuerySchema,
					response: scheduleWeekSchema,
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.get('/leave-types', async () => ok(await service.listLeaveTypes()), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List leave types',
					description: `The active leave types a request can use, with whether they count against the annual quota and whether they are paid. Not paginated. ${WHO}`,
					response: z.array(hrPortalLeaveTypeSchema),
				}),
			})
			.get('/leave', async ({ query, erp }) =>
				okPaginated(await service.leaveList(erp.employee.id, erp.organizationId, myLeaveListQuerySchema.parse(query))),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List my leave requests',
					description: `The caller's own leave requests, optionally of one month. Each carries its status and, once HR decided, who decided it and the decision note. ${WHO}`,
					query: myLeaveListQuerySchema,
					response: hrPortalLeaveSchema,
					paginated: true,
				}),
			})
			.get('/leave-balances', async ({ erp }) => ok(await service.leaveBalances(erp.employee.id, erp.organizationId)), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Get my leave balances',
					description: `The caller's balance per quota leave type for the current year: approved days, pending (submitted) days and what remains. Types without a quota are not listed. Not paginated. ${WHO}`,
					response: z.array(hrPortalLeaveBalanceSchema),
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			.post('/leave', async ({ body, erp, status }) => {
				const { fields, file } = leaveForm(body);
				return status(201, created(await service.requestLeave(erp.employee.id, erp.organizationId, erp.session.user.id, myLeaveBodySchema.parse(fields), file)));
			},
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Request leave',
					description: `Submits a leave request for the caller (\`submitted\`; HR still approves or rejects it). The days counted are the range without Sundays; a quota type refuses a request beyond the year's remaining balance, counting pending requests too. Approving writes the days as attendance. ${WHO}`,
					body: myLeaveBodySchema,
					response: hrPortalLeaveSchema,
					status: 201,
					successDescription: 'The submitted request',
					errors: {
						404: 'The leave type does not exist (`hr.notFound.leaveType`)',
						409: 'The caller already has leave in these dates (`hr.leave.overlap`)',
						422: `${FREELANCE} (\`hr.freelance.leave\`), the caller is not active (\`hr.employeeState.inactive\`), the leave type is not active (\`hr.leave.typeInactive\`), the end date is before the start date (\`hr.leave.dates\`), the range has no working day (\`hr.leave.noWorkingDays\`), or the quota is not enough (\`hr.leave.quota\`), or a sick leave has no doctor's letter (\`hr.leave.attachmentRequired\`; send \`multipart/form-data\` with the field \`file\`)`,
					},
				}),
			})
			.post('/leave/:id/cancel', async ({ params, erp }) =>
				ok(await service.cancelLeave(erp.employee.id, erp.organizationId, erp.session.user.id, id(params))),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Cancel my leave request',
					description: `Cancels one of the caller's own leave requests while it is \`submitted\` or \`approved\`; cancelling an approved one removes the attendance days it wrote. Someone else's request is reported as not found. ${WHO}`,
					params: idSchema,
					response: hrPortalLeaveSchema,
					successDescription: 'The cancelled request',
					errors: {
						404: 'The request does not exist or is not the caller\'s (`hr.notFound.leave`)',
						422: 'The request is already rejected or cancelled (`hr.requestState.cancel`)',
					},
				}),
			})
			.get('/overtime', async ({ query, erp }) =>
				okPaginated(await service.overtimeList(erp.employee.id, erp.organizationId, myOvertimeListQuerySchema.parse(query))),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List my overtime records',
					description: `The caller's own overtime records, optionally of one month, with their approval status. ${WHO}`,
					query: myOvertimeListQuerySchema,
					response: hrPortalOvertimeSchema,
					paginated: true,
				}),
			})
			.post('/overtime', async ({ body, erp, status }) =>
				status(201, created(await service.requestOvertime(erp.employee.id, erp.organizationId, erp.session.user.id, myOvertimeBodySchema.parse(body)))),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Request overtime',
					description: `Submits an overtime record for the caller (\`submitted\`; HR still decides). Hours are in steps of 0.25, at most 24. ${WHO}`,
					body: myOvertimeBodySchema,
					response: hrPortalOvertimeSchema,
					status: 201,
					successDescription: 'The submitted record',
					errors: {
						422: 'The caller is a freelance employee, who has no overtime: field days are paid as freelance days (`hr.freelance.overtime`), or the caller is not active (`hr.employeeState.inactive`)',
					},
				}),
			})
			.get('/tasks', async ({ query, erp }) =>
				okPaginated(await service.taskList(erp.employee.id, erp.organizationId, myTaskListQuerySchema.parse(query))),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List my tasks',
					description: `The tasks HR assigned to the caller (HR tasks, not project tasks), optionally of one status. ${WHO}`,
					query: myTaskListQuerySchema,
					response: hrPortalTaskSchema,
					paginated: true,
				}),
			})
			.post('/tasks/:id/status', async ({ params, body, erp }) =>
				ok(await service.setTaskStatus(erp.employee.id, erp.organizationId, id(params), myTaskStatusSchema.parse(body).status)),
			{
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Set the status of my task',
					description: `Marks one of the caller's own tasks \`open\`, \`done\` or \`cancelled\`; \`done\` stamps the completion time, any other status clears it. Someone else's task is reported as not found. ${WHO}`,
					params: idSchema,
					body: myTaskStatusSchema,
					response: hrPortalTaskSchema,
					successDescription: 'The updated task',
					errors: { 404: 'The task does not exist or is not the caller\'s (`hr.notFound.task`)' },
				}),
			})
			// B-44 (LK-1 to LK-4): the caller's daily work reports.
			.get('/work-reports', async ({ query, erp }) => ok(await workReports.myDays(erp.employee.id, myWorkReportQuerySchema.parse(query))), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'List my daily work reports',
					description: `The caller's working days between \`from\` and \`to\` (default: the last 14 days up to today), newest first, each with the status of its daily report: \`filed\` (with the report and its photos), \`catchUp\` (missing but still fileable), \`missing\` (past the 2-day catch-up window) or \`leave\`. Not paginated. ${WHO}`,
					query: myWorkReportQuerySchema,
					response: z.array(hrPortalWorkReportDaySchema),
				}),
			})
			.put('/work-reports', async ({ body, erp }) => ok(await workReports.save(erp.employee.id, erp.session.user.id, workReportBodySchema.parse(body))), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'File or edit my daily work report',
					description: `Files the caller's daily report of a date, or replaces it when one exists (one per employee and date). Allowed for that day and up to 2 days later; a catch-up is marked \`isLate\`. A task is kept only together with a project. ${WHO}`,
					body: workReportBodySchema,
					response: hrPortalWorkReportSchema,
					successDescription: 'The saved report with its photos',
					errors: {
						404: EMPLOYEE_NOT_FOUND,
						422: `The ${WINDOW}, or the project does not exist (\`hr.workReport.project\`)`,
					},
				}),
			})
			.post(
				'/work-reports/:id/photos',
				async ({ params, body, erp, status }) =>
					status(201, created(await workReports.addPhoto(erp.employee.id, id(params), workReportPhotoSchema.parse(body).file))),
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Attach a photo to my daily report',
						description: `Attaches a JPG, PNG or WebP photo (\`multipart/form-data\`, field \`file\`, at most 10 MB, at most 5 per report) to one of the caller's own daily reports, which must still be inside its filing window (that day up to 2 days later). The type is checked on the file's content, not its name. ${WHO}`,
						params: idSchema,
						upload: { field: 'file', description: 'A JPG, PNG or WebP image of at most 10 MB' },
						response: hrPortalWorkReportSchema,
						status: 201,
						successDescription: 'The report with its photos',
						errors: {
							404: 'The report does not exist or is not the caller\'s (`hr.notFound.workReport`)',
							422: `The ${WINDOW}, or ${PHOTO_FILE}`,
						},
					}),
				},
			)
			.delete(
				'/work-reports/:id/photos/:photoId',
				async ({ params, erp }) => {
					const { id: reportId, photoId } = photoParamSchema.parse(params);
					return ok(await workReports.removePhoto(erp.employee.id, reportId, photoId));
				},
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Remove a photo of my daily report',
						description: `Removes one photo of one of the caller's own daily reports, while the report is still inside its filing window. ${WHO}`,
						params: photoParamSchema,
						response: hrPortalWorkReportSchema,
						successDescription: 'The report with its remaining photos',
						errors: {
							404: 'The report is not the caller\'s or does not exist, or the photo is not on it (`hr.notFound.workReport`)',
							422: `The ${WINDOW}`,
						},
					}),
				},
			)
			.get(
				'/work-reports/period',
				async ({ query, erp }) => {
					const { periodType, date } = workReportPeriodQuerySchema.parse(query);
					return ok(await workReports.myPeriod(erp.employee.id, periodType, date));
				},
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'Get my weekly or monthly report',
						description: `The caller's weekly (Monday to Sunday) or monthly report of the period holding \`date\`: automatic figures computed when read (days filed, missing, late, hours, attendance, leave, overtime, HR and project tasks done), every day with its daily report, and the stored summary, plan and the owner's scores (\`review\`, \`null\` until either exists). ${WHO}`,
						query: workReportPeriodQuerySchema,
						response: hrPortalWorkReportPeriodSchema,
						errors: { 404: EMPLOYEE_NOT_FOUND },
					}),
				},
			)
			.put('/work-reports/period/summary', async ({ body, erp }) => ok(await workReports.saveSummary(erp.employee.id, workReportSummarySchema.parse(body))), {
				employeePortal: { enabled: true },
				detail: routeDoc({
					summary: 'Save my period summary and plan',
					description: `The caller adds a summary and a plan to the weekly or monthly report of the period holding \`date\`; only these two fields are written, the owner's scores are not touched. ${WHO}`,
					body: workReportSummarySchema,
					response: hrPortalWorkReportPeriodSchema,
					successDescription: 'The period report after the update',
					errors: { 404: EMPLOYEE_NOT_FOUND },
				}),
			})
			// M09-18 (KL-4): a freelancer sees their wages and whether each is paid.
			.get(
				'/freelance-wages',
				async ({ query, erp }) => {
					const { page, limit } = myFreelanceWageQuerySchema.parse(query);
					return okPaginated(await freelanceWages.mine(erp.employee.id, page, limit));
				},
				{
					employeePortal: { enabled: true },
					detail: routeDoc({
						summary: 'List my freelance wages',
						description: `The caller's freelance wages, newest first, each with its pay status (\`recorded\`, \`paid\` or \`void\`) and, for a daily wage, the paid days. Empty for an employee who is not a freelancer. ${WHO}`,
						query: myFreelanceWageQuerySchema,
						response: hrPortalFreelanceWageSchema,
						paginated: true,
					}),
				},
			);
	}
}
