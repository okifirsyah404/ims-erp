import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import { container } from 'tsyringe';
import { z } from 'zod';
import { ATTENDANCE_SERVICE_TOKEN } from '../constants/di';
import {
	attendanceDayRowSchema,
	attendanceDaySavedSchema,
	attendanceMonthRowSchema,
	attendanceRecordSchema as attendanceRowSchema,
	removedSchema,
} from '../contracts/attendance-response.contract';
import { employeeImportResultSchema } from '../contracts/employee-response.contract';
import type { TAttendanceDayRow, TAttendanceListRow, TAttendanceMonthRow } from '../services/attendance.service';
import type { TImportResult } from '@shared/import';
import {
	attendanceDayQuerySchema,
	attendanceDaySchema,
	attendanceListQuerySchema,
	attendanceMonthQuerySchema,
	attendanceRecordSchema,
	recordIdParamSchema,
} from '../contracts/hr-records.contract';
import { fileOf, xlsxResponse } from '@shared/import';
import { hrContext } from './hr-context';

/** Drift guard: the responses are the service's own types. */
export type TAttendanceDocs = [
	AssertDoc<DocFits<TAttendanceListRow, typeof attendanceRowSchema>>,
	AssertDoc<DocFits<TAttendanceDayRow, typeof attendanceDayRowSchema>>,
	AssertDoc<DocFits<TAttendanceMonthRow, typeof attendanceMonthRowSchema>>,
	AssertDoc<DocFits<TImportResult, typeof employeeImportResultSchema>>,
];

const attendanceIdSchema = z.object({ id: z.uuid().describe('Attendance row id') });
const EMPLOYEE_NOT_VISIBLE = 'The employee does not exist or is not visible to the caller (`hr.notFound.employee`)';
const TIMES = 'The check-out time is before the check-in time (`hr.attendanceTimes`)';
const LEAVE_OWNED = 'The day was written by an approved leave request and belongs to that leave: cancel the leave instead (`hr.attendance.leaveOwned`)';

/**
 * Attendance (`/hr/attendance`, M08). Reading needs `attendance:read`;
 * entering or importing `attendance:record`. Only employees the caller sees
 * (ERP-0034 scope) are listed or written.
 */
export class AttendanceController {
	static plugin() {
		const service = container.resolve(ATTENDANCE_SERVICE_TOKEN);
		const context = hrContext();
		const id = (params: unknown) => recordIdParamSchema.parse(params).id;

		return domainPlugin({ name: 'hr-attendance', prefix: '/human-resources/attendances', tags: ['Human Resource'], guards: 'erp' })
			.get('/day', async ({ query, erp }) => ok(await service.day((await context(erp)).scope, attendanceDayQuerySchema.parse(query).date)), {
				erp: { permission: ['attendance:read'] },
				detail: routeDoc({
					summary: 'Get the attendance day sheet',
					description:
						'The sheet of one day: every employee the caller sees who works that day (hired by then and active, or terminating after it) with that day\'s attendance record, or `record: null` when none was entered. Not paginated.',
					permission: ['attendance:read'],
					query: attendanceDayQuerySchema,
					response: attendanceDayRowSchema,
				}),
			})
			.put(
				'/day',
				async ({ body, erp }) => {
					const { date, entries } = attendanceDaySchema.parse(body);
					const ctx = await context(erp);
					return ok(await service.saveDay(ctx.scope, ctx.actorUserId, date, entries));
				},
				{
					erp: { permission: ['attendance:record'] },
					detail: routeDoc({
						summary: 'Save the attendance day sheet',
						description:
							'Saves one status per employee for a date (at most 500 entries), inserting or replacing each employee\'s row with source `manual`. Days written by an approved leave request are left as they are and counted in `skipped`. Times are `HH:MM` (Asia/Jakarta). The whole sheet is refused if any entry has a check-out before its check-in.',
						permission: ['attendance:record'],
						body: attendanceDaySchema,
						response: attendanceDaySavedSchema,
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							422: `${TIMES} in one of the entries`,
						},
					}),
				},
			)
			.get(
				'/month',
				async ({ query, erp }) => ok(await service.month((await context(erp)).scope, attendanceMonthQuerySchema.parse(query).period)),
				{
					erp: { permission: ['attendance:read'] },
					detail: routeDoc({
						summary: 'Get the monthly attendance summary',
						description: 'How many days each employee the caller sees had in each status (present, permit, sick, leave, absent, holiday) in a month; employees who work in that month are listed even when all counts are zero. Not paginated.',
						permission: ['attendance:read'],
						query: attendanceMonthQuerySchema,
						response: attendanceMonthRowSchema,
					}),
				},
			)
			.get('/template', async () => xlsxResponse(await service.template(), 'template-absensi.xlsx'), {
				erp: { permission: ['attendance:record'] },
				detail: routeDoc({
					summary: 'Download the attendance import template',
					description: 'The .xlsx template of the attendance import: columns employee code, date, status (Indonesian words such as hadir, izin, sakit, cuti, alpa, libur are accepted), check-in, check-out and notes, with two example rows.',
					permission: ['attendance:record'],
					response: { raw: { status: 200, description: 'The workbook `template-absensi.xlsx`', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } },
				}),
			})
			.post(
				'/import',
				async ({ body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.import(ctx.scope, ctx.actorUserId, fileOf(body)));
				},
				{
					erp: { permission: ['attendance:record'] },
					detail: routeDoc({
						summary: 'Import attendance from a spreadsheet',
						description:
							'Imports a filled template (.xlsx or .csv, `multipart/form-data`, at most 2 MB and 2000 rows). Every row is checked first: when any row has a problem nothing is imported and the answer is still 200 with `imported: 0` and every problem listed with its row (unknown or ambiguous employee code, inactive employee, bad date, status or time, duplicate row, day owned by a leave). Otherwise each row is inserted or replaces that employee\'s row of the day with source `import`. Only employees the caller sees are matched.',
						permission: ['attendance:record'],
						upload: { field: 'file', description: 'The filled .xlsx or .csv template' },
						response: employeeImportResultSchema,
						errors: { 422: 'The file is not an .xlsx or .csv, is larger than 2 MB, has no data rows or more than 2000 (`import.type`, `import.size`, `import.empty`, `import.tooMany`)' },
					}),
				},
			)
			.get('', async ({ query, erp }) => okPaginated(await service.list((await context(erp)).scope, attendanceListQuerySchema.parse(query))), {
				erp: { permission: ['attendance:read'] },
				detail: routeDoc({
					summary: 'List attendance rows',
					description: 'Attendance rows across dates, newest first, of the employees the caller sees; filter by employee, date range and status. Each row carries the employee\'s id, code and name (`null` when no longer visible).',
					permission: ['attendance:read'],
					query: attendanceListQuerySchema,
					response: attendanceRowSchema,
					paginated: true,
				}),
			})
			.post(
				'',
				async ({ body, erp, status }) => {
					const ctx = await context(erp);
					return status(201, created(await service.create(ctx.scope, ctx.actorUserId, attendanceRecordSchema.parse(body))));
				},
				{
					erp: { permission: ['attendance:record'] },
					detail: routeDoc({
						summary: 'Enter one attendance row',
						description: 'Enters one attendance row for an employee and date with source `manual`. An employee has at most one live row per day.',
						permission: ['attendance:record'],
						body: attendanceRecordSchema,
						response: attendanceRowSchema,
						status: 201,
						successDescription: 'The new row',
						errors: {
							404: EMPLOYEE_NOT_VISIBLE,
							409: 'The employee already has an attendance row on that date (`hr.attendance.duplicate`)',
							422: TIMES,
						},
					}),
				},
			)
			.put(
				'/:id',
				async ({ params, body, erp }) => {
					const ctx = await context(erp);
					return ok(await service.update(ctx.scope, ctx.actorUserId, id(params), attendanceRecordSchema.parse(body)));
				},
				{
					erp: { permission: ['attendance:record'] },
					detail: routeDoc({
						summary: 'Edit one attendance row',
						description: 'Replaces the employee, date, status, times and notes of one row. A row written by an approved leave cannot be edited: cancel the leave instead.',
						permission: ['attendance:record'],
						params: attendanceIdSchema,
						body: attendanceRecordSchema,
						response: attendanceRowSchema,
						successDescription: 'The updated row',
						errors: {
							404: 'The row does not exist or its employee is not visible to the caller (`hr.notFound.attendance`), or the target employee is not visible (`hr.notFound.employee`)',
							409: 'Moving the row onto an employee and date that already have a row (`hr.attendance.duplicate`)',
							422: `${TIMES}, or: ${LEAVE_OWNED}`,
						},
					}),
				},
			)
			.delete('/:id', async ({ params, erp }) => ok(await service.remove((await context(erp)).scope, id(params))), {
				erp: { permission: ['attendance:record'] },
				detail: routeDoc({
					summary: 'Delete one attendance row',
					description: 'Soft-deletes one row; the row is kept but no longer listed. A row written by an approved leave cannot be deleted: cancel the leave instead.',
					permission: ['attendance:record'],
					params: attendanceIdSchema,
					response: removedSchema,
					errors: {
						404: 'The row does not exist or its employee is not visible to the caller (`hr.notFound.attendance`)',
						422: LEAVE_OWNED,
					},
				}),
			});
	}
}
