import { AppError } from '@http/errors';
import type { ApiKey } from '@providers/i18n/translator';

/**
 * Domain errors of profit sharing, project-fund settlements and yearly
 * reports (ERP-0254, part B2). Every key is translated in
 * `packages/locales/src/{en,id}/api.ts`.
 */

/** A profit-sharing record that does not exist (or is soft-deleted). */
export class ProfitSharingNotFoundError extends AppError {
	constructor(what: 'period' | 'line' | 'settlement' | 'report') {
		const keys = {
			period: ['investor.profitSharing.notFound.period', 'Profit-sharing period not found'],
			line: ['investor.profitSharing.notFound.line', 'Profit-sharing line not found'],
			settlement: ['investor.profitSharing.notFound.settlement', 'Project-fund settlement not found'],
			report: ['investor.profitSharing.notFound.report', 'Investor report not found'],
		} as const satisfies Record<string, readonly [ApiKey, string]>;
		const [key, message] = keys[what];
		super(404, key, message);
	}
}

/** A settings version a period already uses cannot be replaced. */
export class ProfitSharingSettingsUsedError extends AppError {
	constructor() {
		super(409, 'investor.profitSharing.settings.used', 'A calculated period already uses the version this change would replace');
	}
}

/** A profit-sharing period cannot be calculated, approved, published or cancelled as asked. */
export class ProfitSharingPeriodError extends AppError {
	constructor(
		kind:
			| 'noSettings'
			| 'notNext'
			| 'previousDraft'
			| 'exists'
			| 'notDraft'
			| 'notApproved'
			| 'cancelled'
			| 'paidLine'
			| 'laterPeriod',
	) {
		const map = {
			noSettings: [422, 'investor.profitSharing.period.noSettings', 'No profit-sharing settings are in effect for this period'],
			notNext: [409, 'investor.profitSharing.period.notNext', 'Periods are calculated in order; this is not the next period'],
			previousDraft: [409, 'investor.profitSharing.period.previousDraft', 'Approve or cancel the previous period first'],
			exists: [409, 'investor.profitSharing.period.exists', 'This period was already calculated'],
			notDraft: [409, 'investor.profitSharing.period.notDraft', 'Only a draft period can be recalculated or approved'],
			notApproved: [409, 'investor.profitSharing.period.notApproved', 'Only an approved or paid period can be published'],
			cancelled: [409, 'investor.profitSharing.period.cancelled', 'The period is already cancelled'],
			paidLine: [409, 'investor.profitSharing.period.paidLine', 'A line of this period is already paid; it cannot be cancelled'],
			laterPeriod: [409, 'investor.profitSharing.period.laterPeriod', 'A later period exists; cancel it first'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}

/** Profit sharing only uses locked months (decision 7). */
export class ProfitSharingMonthsNotLockedError extends AppError {
	constructor(months: string[]) {
		super(409, 'investor.profitSharing.period.monthsNotLocked', 'Every month of the period must be locked first', {
			months: months.join(', '),
		});
	}
}

/** The profit-share line is not waiting to be paid. */
export class ProfitSharingLineError extends AppError {
	constructor() {
		super(409, 'investor.profitSharing.line.notPayable', 'This profit-share line is not waiting to be paid');
	}
}

/** A project-fund settlement cannot be created, approved, cancelled or paid as asked. */
export class ProjectSettlementError extends AppError {
	constructor(kind: 'notActiveFund' | 'projectMissing' | 'projectNotClosed' | 'exists' | 'notDraft' | 'notApproved') {
		const map = {
			notActiveFund: [409, 'investor.settlement.notActiveFund', 'Only an active project fund can be settled'],
			projectMissing: [422, 'investor.settlement.projectMissing', 'The project of the fund was not found'],
			projectNotClosed: [409, 'investor.settlement.projectNotClosed', 'The project is not closed yet'],
			exists: [409, 'investor.settlement.exists', 'This project fund already has a settlement'],
			notDraft: [409, 'investor.settlement.notDraft', 'Only a draft settlement can be approved or cancelled'],
			notApproved: [409, 'investor.settlement.notApproved', 'Only an approved settlement can be paid'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}

/** An investor report cannot change state as asked. */
export class InvestorReportStateError extends AppError {
	constructor(kind: 'notDraft' | 'notPublished' | 'published') {
		const map = {
			notDraft: [409, 'investor.report.notDraft', 'Only a draft report can be edited or refreshed'],
			notPublished: [409, 'investor.report.notPublished', 'Only a published report can be withdrawn'],
			published: [409, 'investor.report.published', 'The report is already published'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}
