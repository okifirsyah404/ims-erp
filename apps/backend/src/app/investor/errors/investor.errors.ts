import { AppError } from '@http/errors';
import type { ApiKey } from '@providers/i18n/translator';

/**
 * Domain errors of the investor core (ERP-0254, part B1). Every key is
 * translated in `packages/locales/src/{en,id}/api.ts`.
 */

/** A record of the investor module that does not exist (or is soft-deleted). */
export class InvestorNotFoundError extends AppError {
	constructor(what: 'investor' | 'agreement' | 'fund' | 'installment' = 'investor') {
		const keys = {
			investor: ['investor.notFound.investor', 'Investor not found'],
			agreement: ['investor.notFound.agreement', 'Investor agreement not found'],
			fund: ['investor.notFound.fund', 'Investor fund transaction not found'],
			installment: ['investor.notFound.installment', 'Loan installment not found'],
		} as const satisfies Record<string, readonly [ApiKey, string]>;
		const [key, message] = keys[what];
		super(404, key, message);
	}
}

/** The email already belongs to another investor. */
export class InvestorEmailTakenError extends AppError {
	constructor() {
		super(409, 'investor.emailTaken', 'Another investor already uses this email');
	}
}

/** The investor cannot do this in its current state. */
export class InvestorStateError extends AppError {
	constructor(
		kind:
			| 'inactive'
			| 'alreadyInactive'
			| 'alreadyActive'
			| 'emailLocked'
			| 'capitalBalance'
			| 'activeAgreements'
			| 'capitalMissing',
	) {
		const map = {
			inactive: ['investor.state.inactive', 'The investor is inactive; reactivate it first'],
			alreadyInactive: ['investor.state.alreadyInactive', 'The investor is already inactive'],
			alreadyActive: ['investor.state.alreadyActive', 'The investor is already active'],
			emailLocked: ['investor.state.emailLocked', 'The email cannot change once the investor has a portal login'],
			capitalBalance: [
				'investor.state.capitalBalance',
				'The investor still has capital; it must be withdrawn before deactivation',
			],
			activeAgreements: [
				'investor.state.activeAgreements',
				'The investor still has an active loan or project fund',
			],
			capitalMissing: ['investor.state.capitalMissing', 'The investor has no capital agreement'],
		} as const satisfies Record<string, readonly [ApiKey, string]>;
		const [key, message] = map[kind];
		super(409, key, message);
	}
}

/** An agreement cannot be created, activated or cancelled as asked. */
export class InvestorAgreementError extends AppError {
	constructor(kind: 'notDraft' | 'schedule' | 'project' | 'notActiveLoan' | 'kind') {
		const map = {
			notDraft: [409, 'investor.agreement.notDraft', 'Only a draft agreement can be activated or cancelled'],
			schedule: [422, 'investor.agreement.schedule', 'The loan terms cannot form an installment schedule'],
			project: [422, 'investor.agreement.project', 'The project of the fund was not found'],
			notActiveLoan: [409, 'investor.agreement.notActiveLoan', 'The installment does not belong to an active loan'],
			kind: [422, 'investor.agreement.kind', 'A capital agreement is created with the investor'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}

/** A fund transaction cannot be recorded, decided or paid as asked. */
export class InvestorFundError extends AppError {
	constructor(
		kind: 'state' | 'receiptRequired' | 'proofRequired' | 'notOwnRequest' | 'notWithdrawal',
	) {
		const map = {
			state: [409, 'investor.fund.state', 'The fund transaction is no longer waiting for this step'],
			receiptRequired: [
				422,
				'investor.fund.receiptRequired',
				'Enter the date the money arrived and the cash/bank account it landed in',
			],
			proofRequired: [422, 'investor.fund.proofRequired', 'A deposit request needs the transfer proof'],
			notOwnRequest: [404, 'investor.fund.notOwnRequest', 'This request was not found among your requests'],
			notWithdrawal: [409, 'investor.fund.notWithdrawal', 'Only an approved withdrawal can be paid'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}

/** A withdrawal larger than the capital still free (decision 3: balance − pending withdrawals). */
export class InvestorWithdrawalLimitError extends AppError {
	constructor(available: number) {
		super(422, 'investor.fund.exceedsAvailable', 'The withdrawal is larger than the capital available', {
			available,
		});
	}
}

/** The installment is not waiting to be paid. */
export class InvestorInstallmentError extends AppError {
	constructor() {
		super(409, 'investor.installment.notPayable', 'This installment is not waiting to be paid');
	}
}

/** The portal invitation cannot be sent or cancelled as asked. */
export class InvestorInvitationError extends AppError {
	constructor(kind: 'claimed' | 'none') {
		const map = {
			claimed: [409, 'investor.invitation.claimed', 'The investor already has a portal login'],
			none: [404, 'investor.invitation.none', 'The investor has no pending portal invitation'],
		} as const satisfies Record<string, readonly [number, ApiKey, string]>;
		const [status, key, message] = map[kind];
		super(status, key, message);
	}
}
