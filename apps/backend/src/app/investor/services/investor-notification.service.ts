import { EXPORTED_NOTIFICATION_SERVICE_TOKEN } from '@app/notification/constants/di';
import type { ExportedNotificationService } from '@app/notification/services/exported-notification.service';
import { EXPORTED_ORGANIZATION_SERVICE_TOKEN } from '@app/organization/constants/di';
import type { ExportedOrganizationService } from '@app/organization/services/exported-organization.service';
import { type IPermissionResolver, PERMISSION_RESOLVER_TOKEN } from '@authorization/permission-resolver';
import type { TFundTransactionSelect, TInvestorSelect } from '@drizzle/schemas/investor.schema';
import { type ErpPermissionRequest, parseRoleList } from '@ims-erp/common';
import { formatIdr } from '@ims-erp/common/money';
import { pinoLogger } from '@providers/logger/logger';
import { businessDateOf } from '@utils/business-date.util';
import { DateTime } from 'luxon';
import { inject, injectable } from 'tsyringe';
import { INVESTOR_DECISION_MAILER_TOKEN, INVESTOR_INSTALLMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { ILoanInstallmentRepository, TInstallmentRow } from '../contracts/investor.repository.interface';

/** The decisions an investor is emailed about (decision 16). */
export type TInvestorFundDecision = 'received' | 'rejected' | 'approved' | 'paid';

/** Sends one decision email; injectable so tests never render or enqueue mail. */
export type TInvestorDecisionMailer = (input: {
	to: string;
	name: string;
	decision: TInvestorFundDecision;
	code: string;
	amount: string;
	date: string;
	reason: string | null;
}) => Promise<void>;

/**
 * Default mailer (registered as `INVESTOR_DECISION_MAILER_TOKEN`): renders the
 * decision email with a link to the investor portal (`WEB_INVESTOR_URL`) and
 * puts it on the mail queue.
 */
export const queueInvestorDecisionMail: TInvestorDecisionMailer = async (input) => {
	const [{ renderInvestorFundDecisionEmail }, { dispatchMail }, { appConfig }] = await Promise.all([
		import('@providers/mailer/mailer.templates'),
		import('@providers/mailer/mailer.queue'),
		import('@config/providers/config'),
	]);
	const rendered = await renderInvestorFundDecisionEmail({ ...input, url: appConfig.app.investorWebUrl ?? '' });
	await dispatchMail({ to: input.to, ...rendered });
};

/** Who is told about a portal request and about due installments. */
const REQUEST_DECIDERS: ErpPermissionRequest = { capital_deposit: ['verify'] };
const INSTALLMENT_PAYERS: ErpPermissionRequest = { capital_deposit: ['post'] };

/**
 * Investor notices (ERP-0254, decision 16).
 *
 * @remarks
 * - {@link requestSubmitted}: in-app `investor.request_submitted` to the
 *   members who decide requests (`capital_deposit:verify`, the owner); the
 *   portal (B3) reaches it through `InvestorFundService.requestFromPortal`.
 * - {@link remindInstallmentsDue}: the daily run (queue
 *   `investor-installment-due`): `investor.installment_due` to the members who
 *   pay (`capital_deposit:post`, owner and finance) seven days before and on
 *   the due date; `reminder_sent_at` keeps a rerun from doubling the notice.
 * - {@link fundDecision}: one email to the investor per decision (received,
 *   rejected, approved, paid), linking to the investor portal.
 *
 * Never throws into the business flow: a queue or mail outage is logged.
 */
@injectable()
export class InvestorNotificationService {
	constructor(
		@inject(EXPORTED_NOTIFICATION_SERVICE_TOKEN) private readonly notifications: Pick<ExportedNotificationService, 'notify'>,
		@inject(EXPORTED_ORGANIZATION_SERVICE_TOKEN) private readonly organizations: Pick<ExportedOrganizationService, 'listMemberRoles'>,
		@inject(PERMISSION_RESOLVER_TOKEN) private readonly permissions: Pick<IPermissionResolver, 'hasPermission'>,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN)
		private readonly installments: Pick<ILoanInstallmentRepository, 'listScheduledBetween' | 'markReminded'>,
		/** The decision email sender; tests pass a double. */
		@inject(INVESTOR_DECISION_MAILER_TOKEN) private readonly mailDecision: TInvestorDecisionMailer,
	) {}

	/** Members of any live organization whose roles grant `request`. */
	async holders(request: ErpPermissionRequest): Promise<string[]> {
		const holders = new Set<string>();
		for (const member of await this.organizations.listMemberRoles()) {
			if (holders.has(member.userId)) continue;
			if (await this.permissions.hasPermission(member.organizationId, parseRoleList(member.role), request)) {
				holders.add(member.userId);
			}
		}
		return [...holders];
	}

	/** A portal request waits for the owner. */
	async requestSubmitted(investor: Pick<TInvestorSelect, 'name'>, fund: TFundTransactionSelect): Promise<void> {
		try {
			await this.notifications.notify({
				userIds: await this.holders(REQUEST_DECIDERS),
				templateCode: 'investor.request_submitted',
				variables: {
					investorName: investor.name,
					code: fund.code,
					amount: formatIdr(fund.amount),
					direction: fund.direction,
					kind: fund.direction === 'in' ? 'deposit' : 'withdrawal',
				},
				sourceType: 'investor_fund_transaction',
				sourceId: fund.id,
				metadata: { href: '/finance/investors/requests', fundId: fund.id },
			});
		} catch (error) {
			pinoLogger.error({ err: error, fundId: fund.id }, '[investor] request notice failed');
		}
	}

	/**
	 * The daily reminder (H-7 and H-0). An installment due within the next
	 * seven days is announced once (the first run that sees it); on the due
	 * date it is announced again unless that was already done today.
	 *
	 * @returns How many installments were announced.
	 */
	async remindInstallmentsDue(today: string = businessDateOf()): Promise<number> {
		const until = DateTime.fromISO(today, { zone: 'Asia/Jakarta' }).plus({ days: 7 }).toISODate()!;
		const startOfToday = new Date(`${today}T00:00:00+07:00`);
		const rows = await this.installments.listScheduledBetween(today, until);
		const due = rows.filter((row) =>
			row.dueDate === today
				? !row.reminderSentAt || row.reminderSentAt < startOfToday
				: !row.reminderSentAt,
		);
		if (due.length === 0) return 0;
		const userIds = await this.holders(INSTALLMENT_PAYERS);
		for (const row of due) await this.announceInstallment(row, userIds, today);
		await this.installments.markReminded(
			due.map((row) => row.id),
			new Date(),
		);
		pinoLogger.info({ today, announced: due.length, recipients: userIds.length }, '[investor] installment reminders');
		return due.length;
	}

	private async announceInstallment(row: TInstallmentRow, userIds: string[], today: string): Promise<void> {
		await this.notifications.notify({
			userIds,
			templateCode: 'investor.installment_due',
			variables: {
				investorName: row.investorName,
				agreementCode: row.agreementCode,
				sequence: String(row.sequence),
				amount: formatIdr(row.totalAmount),
				dueDate: row.dueDate,
			},
			sourceType: 'loan_installment',
			// Deterministic per installment and day: a rerun never doubles the notice.
			sourceId: `${row.id}:${today}`,
			metadata: { href: '/finance/investors/payables', installmentId: row.id, agreementId: row.agreementId },
		});
	}

	/** Emails the investor about a decision on its deposit or withdrawal. */
	async fundDecision(
		investor: Pick<TInvestorSelect, 'name' | 'email'>,
		fund: Pick<TFundTransactionSelect, 'code' | 'amount' | 'effectiveDate'>,
		decision: TInvestorFundDecision,
		reason: string | null = null,
	): Promise<void> {
		try {
			await this.mailDecision({
				to: investor.email,
				name: investor.name,
				decision,
				code: fund.code,
				amount: formatIdr(fund.amount),
				date: fund.effectiveDate ?? businessDateOf(),
				reason,
			});
		} catch (error) {
			pinoLogger.warn({ err: error, code: fund.code, decision }, '[investor] decision email failed');
		}
	}
}
