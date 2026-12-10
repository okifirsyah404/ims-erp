/**
 * Daily work reports (B-44, LK-1 to LK-6): the filing window (that day up to
 * two days later, a catch-up is late), the day statuses (filed, catch-up,
 * missing, leave), photos (type, size, five per report), the weekly figures,
 * the employee's summary, only the owner scores, the recap of missing days,
 * the evening reminder, and the pure period rules.
 */
import { beforeEach, describe, expect, test } from 'bun:test';
import type { TAttendanceSelect, TEmployeeSelect, TWorkReportPhotoSelect, TWorkReportReviewSelect, TWorkReportSelect } from '@drizzle/schemas/human-resource.schema';
import { workReportBodySchema } from '../../src/app/human-resource/contracts/work-report.contract';
import { WorkReportPhotoError, WorkReportReviewForbiddenError, WorkReportWindowError } from '../../src/app/human-resource/errors/hr.errors';
import { WorkReportService } from '../../src/app/human-resource/services/work-report.service';
import { filingWindow, periodRange, weekStart, workingDays } from '../../src/app/human-resource/utils/work-report';

const E1 = '0190a1b2-0000-7000-8000-0000000000e1';
const E2 = '0190a1b2-0000-7000-8000-0000000000e2';
const PROJECT = '0190a1b2-0000-7000-8000-0000000000f1';
const scope = { organizationId: 'org-1', all: false };
// Wednesday 25 November 2026.
const TODAY = '2026-11-25';

let reports: TWorkReportSelect[];
let photos: TWorkReportPhotoSelect[];
let reviews: TWorkReportReviewSelect[];
let attendance: TAttendanceSelect[];
let stored: string[];
let notified: { userIds: string[]; templateCode: string; variables?: Record<string, string> }[];
let service: WorkReportService;

const person = (id: string, code: string, extra: Partial<TEmployeeSelect> = {}) =>
	({
		id,
		organizationId: 'org-1',
		employeeCode: code,
		fullName: `Person ${code}`,
		employmentStatus: 'active',
		employmentType: 'permanent',
		placement: 'office',
		userId: `user-${code}`,
		...extra,
	}) as TEmployeeSelect;
const staff = [person(E1, 'EMP-1'), person(E2, 'EMP-2', { placement: 'field', employmentType: 'freelance' })];

const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])], 'bukti.png', { type: 'image/png' });

beforeEach(() => {
	reports = [];
	photos = [];
	reviews = [];
	attendance = [];
	stored = [];
	notified = [];
	service = new WorkReportService(
		{
			listBetween: async (ids, from, to) => reports.filter((row) => ids.includes(row.employeeId) && row.reportDate >= from && row.reportDate <= to),
			findByDay: async (employeeId, date) => reports.find((row) => row.employeeId === employeeId && row.reportDate === date) ?? null,
			findById: async (id) => reports.find((row) => row.id === id) ?? null,
			async upsert(data) {
				const existing = reports.find((row) => row.employeeId === data.employeeId && row.reportDate === data.reportDate);
				if (existing) return Object.assign(existing, data);
				const row = { ...data, id: crypto.randomUUID() } as TWorkReportSelect;
				reports.push(row);
				return row;
			},
			listPhotos: async (ids) => photos.filter((photo) => ids.includes(photo.workReportId)),
			countPhotos: async (id) => photos.filter((photo) => photo.workReportId === id).length,
			async addPhoto(data) {
				const row = { ...data, id: crypto.randomUUID() } as TWorkReportPhotoSelect;
				photos.push(row);
				return row;
			},
			removePhoto: async () => true,
			latestReviews: async (ids) => reviews.filter((row) => ids.includes(row.employeeId) && row.scoreQuality !== null).sort((a, b) => b.periodStart.localeCompare(a.periodStart)),
			findReview: async (employeeId, type, start) =>
				reviews.find((row) => row.employeeId === employeeId && row.periodType === type && row.periodStart === start) ?? null,
			async upsertReview(key, patch) {
				const existing = reviews.find((row) => row.employeeId === key.employeeId && row.periodType === key.periodType && row.periodStart === key.periodStart);
				if (existing) return Object.assign(existing, patch);
				const row = { ...key, ...patch, id: crypto.randomUUID() } as TWorkReportReviewSelect;
				reviews.push(row);
				return row;
			},
		},
		{ findById: async (id) => staff.find((row) => row.id === id) ?? null, listActiveWithLogin: async () => staff },
		{
			require: async (_scope, id) => staff.find((row) => row.id === id)!,
			listVisible: async () => staff,
		},
		{ listBetween: async (from, to) => attendance.filter((row) => row.attendanceDate >= from && row.attendanceDate <= to) },
		{ approvedHours: async () => [{ employeeId: E1, hours: 3 }] },
		{ put: async (key) => void stored.push(key), presignGet: (key) => `https://files/${key}` },
		{ getProject: async (id) => (id === PROJECT ? ({ id } as never) : null) },
		{ notify: async (input) => void notified.push(input) },
		// ADR-0035: tasks done in the period, employee vs project tasks, from the task module.
		{ doneCount: async () => [{ employeeId: E1, employeeTasks: 2, projectTasks: 1 }] },
	);
});

const body = (extra: Record<string, unknown> = {}) =>
	workReportBodySchema.parse({ reportDate: TODAY, workDone: 'Pasang reader lantai 2', hoursWorked: 7.5, planTomorrow: 'Lantai 3', ...extra });

describe('filing a daily report (LK-1 to LK-3)', () => {
	test('today is filed on time; two days back is a late catch-up; three days back or tomorrow is refused', async () => {
		const today = await service.save(E1, 'user-EMP-1', body(), TODAY);
		expect(today).toMatchObject({ reportDate: TODAY, isLate: false, hoursWorked: '7.50', photos: [] });
		expect((await service.save(E1, 'user-EMP-1', body({ reportDate: '2026-11-23' }), TODAY)).isLate).toBe(true);
		await expect(service.save(E1, 'user-EMP-1', body({ reportDate: '2026-11-22' }), TODAY)).rejects.toMatchObject({ key: 'hr.workReport.tooLate' });
		await expect(service.save(E1, 'user-EMP-1', body({ reportDate: '2026-11-26' }), TODAY)).rejects.toBeInstanceOf(WorkReportWindowError);
	});

	test('saving the same date again edits the one report; an unknown project is refused', async () => {
		await service.save(E1, 'user-EMP-1', body(), TODAY);
		await service.save(E1, 'user-EMP-1', body({ workDone: 'Diedit', projectId: PROJECT }), TODAY);
		expect(reports).toHaveLength(1);
		expect(reports[0]).toMatchObject({ workDone: 'Diedit', projectId: PROJECT });
		await expect(service.save(E1, 'user-EMP-1', body({ projectId: '0190a1b2-0000-7000-8000-0000000000ff' }), TODAY)).rejects.toMatchObject({
			key: 'hr.workReport.project',
		});
	});

	test('the days list: filed, yesterday still catchable (yellow), older missing, Sunday skipped, leave shown', async () => {
		await service.save(E1, 'user-EMP-1', body(), TODAY);
		attendance.push({ employeeId: E1, attendanceDate: '2026-11-20', status: 'leave' } as TAttendanceSelect);
		const days = await service.myDays(E1, { from: '2026-11-19', to: TODAY }, TODAY);
		expect(days.map((day) => [day.date, day.status])).toEqual([
			['2026-11-25', 'filed'],
			['2026-11-24', 'catchUp'],
			['2026-11-23', 'catchUp'],
			['2026-11-21', 'missing'],
			['2026-11-20', 'leave'],
			['2026-11-19', 'missing'],
		]);
	});
});

describe('photos (LK-2)', () => {
	test('an image is stored under the report; not an image or the sixth photo is refused', async () => {
		const report = await service.save(E1, 'user-EMP-1', body(), TODAY);
		const withPhoto = await service.addPhoto(E1, report.id, png(), TODAY);
		expect(withPhoto.photos).toHaveLength(1);
		expect(withPhoto.photos[0]!.url).toContain(`hr/work-reports/${E1}/${report.id}/`);
		await expect(service.addPhoto(E1, report.id, new File(['%PDF-1.7'], 'x.pdf'), TODAY)).rejects.toMatchObject({ key: 'hr.workReport.photo.type' });
		for (let i = 0; i < 4; i += 1) await service.addPhoto(E1, report.id, png(), TODAY);
		await expect(service.addPhoto(E1, report.id, png(), TODAY)).rejects.toBeInstanceOf(WorkReportPhotoError);
		// Someone else's report is not found.
		await expect(service.addPhoto(E2, report.id, png(), TODAY)).rejects.toMatchObject({ key: 'hr.notFound.workReport' });
	});
});

describe('weekly report, summary and review (LK-4 to LK-6)', () => {
	test('figures of the week; the employee adds a summary; only the owner scores', async () => {
		await service.save(E1, 'user-EMP-1', body({ reportDate: '2026-11-23', hoursWorked: 8 }), TODAY);
		await service.save(E1, 'user-EMP-1', body({ hoursWorked: 6 }), TODAY);
		attendance.push({ employeeId: E1, attendanceDate: '2026-11-23', status: 'present' } as TAttendanceSelect);
		const week = await service.myPeriod(E1, 'week', TODAY, TODAY);
		expect(week).toMatchObject({ periodType: 'week', start: '2026-11-23', end: '2026-11-29' });
		// Mon–Wed so far: 3 working days, 2 filed (one late), 1 catchable.
		expect(week.figures).toMatchObject({ workingDays: 3, filed: 2, missing: 1, late: 1, hours: 14, attendanceDays: 1, overtimeHours: 3, tasksDone: 2, projectTasksDone: 1 });

		const summarized = await service.saveSummary(E1, { periodType: 'week', date: TODAY, summary: 'Lantai 2 selesai', plan: 'Lantai 3' }, TODAY);
		expect(summarized.review).toMatchObject({ employeeSummary: 'Lantai 2 selesai', employeePlan: 'Lantai 3', periodStart: '2026-11-23' });

		const review = { periodType: 'week' as const, date: TODAY, scores: { attendance: 5, timeliness: 4, quality: 4, completeness: 3 }, comment: 'Bagus' };
		await expect(service.review(scope, { userId: 'hr', roles: ['hr', 'finance'] }, E1, review, TODAY)).rejects.toBeInstanceOf(WorkReportReviewForbiddenError);
		const scored = await service.review(scope, { userId: 'aqim', roles: ['owner', 'hr'] }, E1, review, TODAY);
		expect(scored.review).toMatchObject({ scoreAttendance: 5, scoreCompleteness: 3, reviewerComment: 'Bagus', reviewedBy: 'aqim', employeeSummary: 'Lantai 2 selesai' });
	});

	test('a report filed on a Sunday counts as filed but not as a working day (B-44-F2)', async () => {
		const sunday = '2026-11-29';
		await service.save(E1, 'user-EMP-1', body({ reportDate: '2026-11-28' }), sunday);
		await service.save(E1, 'user-EMP-1', body({ reportDate: sunday }), sunday);
		const week = await service.myPeriod(E1, 'week', sunday, sunday);
		// Mon–Sat: 6 working days, 2 filed (the Sunday one included), 5 missing.
		expect(week.figures).toMatchObject({ workingDays: 6, filed: 2 });
	});
});

describe('HR recap and reminder', () => {
	test('the recap lists missing working days per employee', async () => {
		await service.save(E1, 'user-EMP-1', body(), TODAY);
		const rows = await service.recap(scope, '2026-11-23', TODAY, TODAY);
		expect(rows.map((row) => [row.employeeCode, row.filed, row.missingDates])).toEqual([
			['EMP-1', 1, ['2026-11-23', '2026-11-24']],
			['EMP-2', 0, ['2026-11-23', '2026-11-24', '2026-11-25']],
		]);
	});

	test('the evening reminder notifies only who has not filed today, not on Sunday', async () => {
		await service.save(E1, 'user-EMP-1', body(), TODAY);
		expect(await service.remindMissing(TODAY)).toEqual({ reminded: 1 });
		expect(notified).toEqual([expect.objectContaining({ userIds: ['user-EMP-2'], templateCode: 'hr.work_report_missing', variables: { date: TODAY } })]);
		expect(await service.remindMissing('2026-11-29')).toEqual({ reminded: 0 });
	});

	test('freelance valid days come from the reports (B-45)', async () => {
		await service.save(E2, 'user-EMP-2', body(), TODAY);
		expect(await service.reportDays([E1, E2], '2026-11-23', TODAY)).toEqual(new Set([`${E2}|${TODAY}`]));
	});
});

describe('period rules (pure)', () => {
	test('filing window, week start, month range, working days', () => {
		expect([filingWindow('2026-11-25', TODAY), filingWindow('2026-11-23', TODAY), filingWindow('2026-11-22', TODAY), filingWindow('2026-11-26', TODAY)]).toEqual([
			'ok',
			'ok',
			'tooLate',
			'future',
		]);
		expect(weekStart('2026-11-29')).toBe('2026-11-23');
		expect(weekStart('2026-11-23')).toBe('2026-11-23');
		expect(periodRange('month', '2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
		expect(workingDays('2026-11-23', '2026-11-29')).toHaveLength(6);
		expect(workingDays('2026-11-23', '2026-11-29', '2026-11-24')).toEqual(['2026-11-23', '2026-11-24']);
	});
});
