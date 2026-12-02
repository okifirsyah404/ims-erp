import { EXPORTED_USER_SERVICE_TOKEN } from '@app/user/constants/di';
import type { ExportedUserService } from '@app/user/services/exported-user.service';
import type { TInvestorSelect } from '@drizzle/schemas/investor.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { type ITransactionRunner, TRANSACTION_RUNNER_TOKEN } from '@providers/database/transaction-runner';
import { pinoLogger } from '@providers/logger/logger';
import { AuditWriter } from '@shared/audit';
import { businessDateOf } from '@utils/business-date.util';
import { DateTime } from 'luxon';
import { inject, injectable } from 'tsyringe';
import {
	INVESTOR_AGREEMENT_REPOSITORY_TOKEN,
	INVESTOR_AUDIT_WRITER_TOKEN,
	INVESTOR_FUND_REPOSITORY_TOKEN,
	INVESTOR_FUND_SERVICE_TOKEN,
	INVESTOR_INSTALLMENT_REPOSITORY_TOKEN,
	INVESTOR_INVITATION_SERVICE_TOKEN,
	INVESTOR_NUMBERING_SERVICE_TOKEN,
	INVESTOR_REPOSITORY_TOKEN,
} from '../constants/di';
import type { TInvestorActor } from '../contracts/investor-actor';
import type {
	TInvestorCreateBody,
	TInvestorDetail,
	TInvestorListItem,
	TInvestorListQuery,
	TInvestorSummary,
	TInvestorUpdateBody,
} from '../contracts/investor.contract';
import type {
	IAgreementRepository,
	IFundTransactionRepository,
	IInvestorRepository,
	ILoanInstallmentRepository,
	TInvestorPosition,
} from '../contracts/investor.repository.interface';
import { InvestorEmailTakenError, InvestorNotFoundError, InvestorStateError } from '../errors/investor.errors';
import type { InvestorFundService } from './investor-fund.service';
import type { InvestorInvitationService } from './investor-invitation.service';
import type { InvestorNumberingService } from './investor-numbering.service';

const actorOf = (actor: TInvestorActor) => ({ userId: actor.userId, email: actor.email, ip: actor.ip, userAgent: actor.userAgent });

/** Profile columns compared in the update audit snapshot. */
const PROFILE_KEYS = [
	'name',
	'email',
	'phone',
	'taxId',
	'address',
	'bankName',
	'bankAccountNumber',
	'bankAccountHolder',
	'notes',
] as const;

const EMPTY_POSITION = (investorId: string): TInvestorPosition => ({
	investorId,
	capitalBalance: 0,
	pendingWithdrawals: 0,
	loanOutstanding: 0,
	projectFundActive: 0,
});

/**
 * Investors registered by the owner (ERP-0254, IV-7, decision 4).
 *
 * @remarks
 * Registration is one transaction: the investor, its capital agreement
 * (active) and the initial capital (`initial`, received) with its cash
 * movement and journal (Dr cash/bank / Cr investor capital). The portal
 * invitation, when asked for, follows the commit (a mail outage never loses
 * the investor).
 *
 * Deactivation is refused while capital is left or a loan / project fund is
 * active; it revokes the portal sessions and the trusted devices
 * (`deactivated`). Reactivation is allowed.
 */
@injectable()
export class InvestorService {
	constructor(
		@inject(INVESTOR_REPOSITORY_TOKEN) private readonly investors: IInvestorRepository,
		@inject(INVESTOR_AGREEMENT_REPOSITORY_TOKEN)
		private readonly agreements: Pick<IAgreementRepository, 'insert' | 'findCapital' | 'countActiveNonCapital'>,
		@inject(INVESTOR_FUND_REPOSITORY_TOKEN) private readonly funds: Pick<IFundTransactionRepository, 'countSubmitted'>,
		@inject(INVESTOR_INSTALLMENT_REPOSITORY_TOKEN) private readonly installments: Pick<ILoanInstallmentRepository, 'countDue'>,
		@inject(INVESTOR_FUND_SERVICE_TOKEN) private readonly fundService: Pick<InvestorFundService, 'recordReceipt'>,
		@inject(INVESTOR_INVITATION_SERVICE_TOKEN)
		private readonly invitations: Pick<InvestorInvitationService, 'send' | 'view' | 'portalStatus' | 'cancelPendingFor'>,
		@inject(INVESTOR_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<InvestorNumberingService, 'next'>,
		@inject(INVESTOR_AUDIT_WRITER_TOKEN) private readonly audit: Pick<AuditWriter, 'record' | 'recordInTx'>,
		@inject(EXPORTED_USER_SERVICE_TOKEN) private readonly users: Pick<ExportedUserService, 'revokeSessions'>,
		@inject(TRANSACTION_RUNNER_TOKEN) private readonly transactions: ITransactionRunner,
	) {}

	/* ---------------------------------------------------------------- reads */

	async list(query: TInvestorListQuery): Promise<TPaginationResult<TInvestorListItem>> {
		const page = await this.investors.paginate(query);
		const positions = new Map((await this.investors.positions(page.data.map((row) => row.id))).map((row) => [row.investorId, row]));
		const data = await Promise.all(
			page.data.map(async (row) => this.listItem(row, positions.get(row.id) ?? EMPTY_POSITION(row.id))),
		);
		return { ...page, data };
	}

	async detail(id: string): Promise<TInvestorDetail> {
		const investor = await this.investors.findById(id);
		if (!investor) throw new InvestorNotFoundError();
		const [[position], capital, invitation] = await Promise.all([
			this.investors.positions([id]),
			this.agreements.findCapital(id),
			this.invitations.view(investor),
		]);
		const money = position ?? EMPTY_POSITION(id);
		return {
			...(await this.listItem(investor, money)),
			taxId: investor.taxId,
			address: investor.address,
			bankName: investor.bankName,
			bankAccountNumber: investor.bankAccountNumber,
			bankAccountHolder: investor.bankAccountHolder,
			notes: investor.notes,
			capitalAgreementId: capital?.id ?? null,
			availableCapital: money.capitalBalance - money.pendingWithdrawals,
			pendingWithdrawals: money.pendingWithdrawals,
			invitation,
		};
	}

	/** Owner dashboard totals (decision 17). */
	async summary(today: string = businessDateOf()): Promise<TInvestorSummary> {
		const until = DateTime.fromISO(today, { zone: 'Asia/Jakarta' }).plus({ days: 7 }).toISODate()!;
		const [positions, pendingRequests, due] = await Promise.all([
			this.investors.positions(),
			this.funds.countSubmitted(),
			this.installments.countDue(today, until),
		]);
		return {
			capitalTotal: positions.reduce((sum, row) => sum + row.capitalBalance, 0),
			loanOutstanding: positions.reduce((sum, row) => sum + row.loanOutstanding, 0),
			projectFundActive: positions.reduce((sum, row) => sum + row.projectFundActive, 0),
			pendingRequests,
			installmentsDue7d: due.due,
			installmentsOverdue: due.overdue,
		};
	}

	/* --------------------------------------------------------------- writes */

	/** Registers an investor with its initial capital, in one transaction. */
	async create(actor: TInvestorActor, body: TInvestorCreateBody): Promise<TInvestorDetail> {
		if (await this.investors.findByEmail(body.email)) throw new InvestorEmailTakenError();
		const { initialCapital } = body;
		const investorId = await this.transactions.run(async (tx) => {
			const date = new Date(`${initialCapital.effectiveDate}T12:00:00+07:00`);
			const investor = await this.investors.insert(
				{
					code: await this.numbering.next('investor', { date, tx }),
					name: body.name,
					email: body.email,
					phone: body.phone,
					taxId: body.taxId,
					address: body.address,
					bankName: body.bankName,
					bankAccountNumber: body.bankAccountNumber,
					bankAccountHolder: body.bankAccountHolder,
					notes: body.notes,
					status: 'active',
					createdBy: actor.userId,
				},
				tx,
			);
			const now = new Date();
			const capital = await this.agreements.insert(
				{
					code: await this.numbering.next('agreement', { date, tx }),
					investorId: investor.id,
					kind: 'capital',
					status: 'active',
					signedOn: initialCapital.effectiveDate,
					startsOn: initialCapital.effectiveDate,
					approvedBy: actor.userId,
					approvedAt: now,
					createdBy: actor.userId,
				},
				tx,
			);
			const fund = await this.fundService.recordReceipt(tx, actor, {
				investorId: investor.id,
				agreementId: capital.id,
				kind: 'capital',
				source: 'initial',
				amount: initialCapital.amount,
				effectiveDate: initialCapital.effectiveDate,
				cashBankAccountId: initialCapital.cashBankAccountId,
				proofDocumentId: initialCapital.proofDocumentId,
				note: initialCapital.note,
			});
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor.created',
					targetType: 'investor',
					targetId: investor.id,
					organizationId: actor.organizationId,
					meta: {
						code: investor.code,
						capitalAgreementId: capital.id,
						initialCapital: initialCapital.amount,
						fundTransactionId: fund.id,
						journalEntryId: fund.journalEntryId,
					},
				},
				tx,
			);
			return investor.id;
		});
		if (body.sendInvitation) {
			try {
				await this.invitations.send(actor, investorId);
			} catch (error) {
				// The investor exists; the owner can send the invitation again from the detail page.
				pinoLogger.warn({ err: error, investorId }, '[investor] invitation not sent at registration');
			}
		}
		return this.detail(investorId);
	}

	/** Edits the profile; the email is locked once the investor has a portal login. */
	async update(actor: TInvestorActor, id: string, body: TInvestorUpdateBody): Promise<TInvestorDetail> {
		const before = await this.investors.findById(id);
		if (!before) throw new InvestorNotFoundError();
		const emailChanged = body.email !== undefined && body.email !== before.email;
		if (emailChanged) {
			if (before.userId) throw new InvestorStateError('emailLocked');
			if (await this.investors.findByEmail(body.email!, id)) throw new InvestorEmailTakenError();
			// The pending invitation went to the old address; it is withdrawn.
			await this.invitations.cancelPendingFor(actor, before);
		}
		const after = await this.investors.update(id, body);
		if (!after) throw new InvestorNotFoundError();
		await this.audit.record({
			actor: actorOf(actor),
			action: 'investor.updated',
			targetType: 'investor',
			targetId: id,
			organizationId: actor.organizationId,
			meta: { code: after.code, ...AuditWriter.snapshot(pick(before), pick(after)) },
		});
		return this.detail(id);
	}

	/**
	 * Decision 4: refused while capital is left or a loan / project fund is
	 * active. Revokes the trusted devices in the same transaction and the
	 * portal sessions after it.
	 */
	async deactivate(actor: TInvestorActor, id: string, reason: string): Promise<TInvestorDetail> {
		const investor = await this.transactions.run(async (tx) => {
			const current = await this.investors.lockById(id, tx);
			if (!current) throw new InvestorNotFoundError();
			if (current.status === 'inactive') throw new InvestorStateError('alreadyInactive');
			const [position] = await this.investors.positions([id], tx);
			if ((position?.capitalBalance ?? 0) > 0) throw new InvestorStateError('capitalBalance');
			if ((await this.agreements.countActiveNonCapital(id, tx)) > 0) throw new InvestorStateError('activeAgreements');
			await this.investors.update(id, { status: 'inactive' }, tx);
			const devices = await this.investors.revokeTrustedDevices(id, 'deactivated', tx);
			await this.audit.recordInTx(
				{
					actor: actorOf(actor),
					action: 'investor.deactivated',
					targetType: 'investor',
					targetId: id,
					organizationId: actor.organizationId,
					meta: { code: current.code, reason, devicesRevoked: devices },
				},
				tx,
			);
			return current;
		});
		if (investor.userId) await this.users.revokeSessions(investor.userId);
		await this.invitations.cancelPendingFor(actor, investor);
		return this.detail(id);
	}

	async activate(actor: TInvestorActor, id: string): Promise<TInvestorDetail> {
		const current = await this.investors.findById(id);
		if (!current) throw new InvestorNotFoundError();
		if (current.status === 'active') throw new InvestorStateError('alreadyActive');
		await this.investors.update(id, { status: 'active' });
		await this.audit.record({
			actor: actorOf(actor),
			action: 'investor.activated',
			targetType: 'investor',
			targetId: id,
			organizationId: actor.organizationId,
			meta: { code: current.code },
		});
		return this.detail(id);
	}

	/* ------------------------------------------------------------- internals */

	private async listItem(row: TInvestorSelect, position: TInvestorPosition): Promise<TInvestorListItem> {
		return {
			id: row.id,
			code: row.code,
			name: row.name,
			email: row.email,
			phone: row.phone,
			status: row.status,
			userId: row.userId,
			portalStatus: await this.invitations.portalStatus(row),
			capitalBalance: position.capitalBalance,
			loanOutstanding: position.loanOutstanding,
			projectFundActive: position.projectFundActive,
			createdAt: row.createdAt,
		};
	}
}

function pick(row: TInvestorSelect): Record<string, unknown> {
	return Object.fromEntries(PROFILE_KEYS.map((key) => [key, row[key]]));
}
