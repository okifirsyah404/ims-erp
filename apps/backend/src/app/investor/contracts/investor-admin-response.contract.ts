import {
	AGREEMENT_KINDS,
	AGREEMENT_STATUSES,
	FUND_DIRECTIONS,
	FUND_SOURCES,
	FUND_TRANSACTION_STATUSES,
	INVESTOR_STATUSES,
	LOAN_INSTALLMENT_STATUSES,
	LOAN_RETURN_TYPES,
} from '@drizzle/schemas/investor.schema';
import { docDate, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { z } from 'zod';
import { profitShareLineRowSchema, profitShareSettlementSchema } from './profit-sharing-response.contract';

/**
 * Response bodies of the admin investor routes (`/investors`) as `/docs`
 * publishes them.
 *
 * @remarks
 * They describe what the services return (drizzle rows, JSON-encoded: dates
 * as ISO strings, money as integer IDR minor units). The controller checks
 * each against the service's return type with `AssertDoc<DocFits<…>>`.
 * Nothing here validates a response.
 */

const listItemBase = z.object({
	id: docId('Investor id'),
	code: z.string().describe('Investor number'),
	name: z.string(),
	email: z.string().describe('Lower-cased; the portal invitation is sent here'),
	phone: z.string().nullable(),
	status: z.enum(INVESTOR_STATUSES).describe('`active` or `inactive`'),
	userId: docUserId('Portal login of the investor; set when the invitation is claimed').nullable(),
	portalStatus: z.enum(['none', 'invited', 'active']).describe('`none` (no login, no invitation), `invited` (invitation pending) or `active` (the investor has a portal login)'),
	capitalBalance: docMoney('Received capital deposits minus paid withdrawals'),
	loanOutstanding: docMoney('Principal of the scheduled installments of active loans'),
	projectFundActive: docMoney('Received deposits of active project funds'),
	createdAt: docTimestamp(),
});

/** `data` of the investor list. */
export const investorRecordSchema = listItemBase
	.describe('An investor with its portal status and money positions')
	.meta({ id: 'InvestorRecord' });

/** The portal invitation of an investor. */
export const investorInvitationSchema = z
	.object({
		id: docId('Invitation id'),
		status: z.string().describe('Status of the invitation as the invitation service keeps it (a pending one is `pending`)'),
		expiresAt: docTimestamp('When the invitation link stops working'),
		deliveryFailed: z.boolean().describe('True when the invitation email could not be delivered'),
	})
	.describe('The portal invitation of an investor')
	.meta({ id: 'InvestorInvitation' });

/** `data` of the routes that return one investor. */
export const investorDetailSchema = listItemBase
	.extend({
		taxId: z.string().nullable().describe('Tax id (NPWP)'),
		address: z.string().nullable(),
		bankName: z.string().nullable(),
		bankAccountNumber: z.string().nullable(),
		bankAccountHolder: z.string().nullable(),
		notes: z.string().nullable(),
		capitalAgreementId: docId('The capital agreement of the investor').nullable(),
		availableCapital: docMoney('Capital still free to withdraw: capital balance − pending withdrawals'),
		pendingWithdrawals: docMoney('Withdrawals submitted or approved and not paid yet (reserved)'),
		invitation: investorInvitationSchema.nullable().describe('The pending invitation, else the newest one; null when none was ever sent'),
	})
	.describe('An investor with money positions, capital agreement and portal invitation')
	.meta({ id: 'InvestorRecordDetail' });

/** `data` of `GET /investors/summary`. */
export const investorSummarySchema = z
	.object({
		capitalTotal: docMoney('Capital of every investor'),
		loanOutstanding: docMoney('Principal of scheduled installments of active loans'),
		projectFundActive: docMoney('Received deposits of active project funds'),
		pendingRequests: z.number().int().describe('Fund requests waiting for the owner (`submitted`)'),
		installmentsDue7d: z.number().int().describe('Scheduled installments due in the next 7 days'),
		installmentsOverdue: z.number().int().describe('Scheduled installments past their due date'),
	})
	.describe('Totals of the owner dashboard');

/** `data` of the agreement routes: an agreement row with the investor and project labels. */
export const investorAgreementSchema = z
	.object({
		id: docId('Agreement id'),
		code: z.string().describe('Agreement number'),
		investorId: docId(),
		kind: z.enum(AGREEMENT_KINDS).describe('`capital` (created with the investor), `loan` or `project_fund`'),
		status: z.enum(AGREEMENT_STATUSES).describe('`draft` until the money is received, then `active`; `completed` or `cancelled`'),
		signedOn: docDate().nullable(),
		startsOn: docDate(),
		endsOn: docDate('Due date of the last installment (loans)').nullable(),
		principalAmount: docMoney('Loan principal; null for the other kinds').nullable(),
		returnType: z.enum(LOAN_RETURN_TYPES).nullable().describe('Loans only: `percent_per_year` or `fixed_amount`'),
		returnRateBps: z.number().int().nullable().describe('Loans paying `percent_per_year`: yearly return in basis points'),
		returnAmount: docMoney('Loans paying `fixed_amount`: the whole return').nullable(),
		installmentCount: z.number().int().nullable().describe('Loans only'),
		firstDueDate: docDate('Loans only: due date of installment 1').nullable(),
		projectId: docId('Project funds only: the funded project').nullable(),
		committedAmount: docMoney('Project funds only: the amount the investor commits').nullable(),
		marginShareBps: z.number().int().nullable().describe("Project funds only: the investor's share of the project margin in basis points"),
		notes: z.string().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		cancelledAt: docTimestamp().nullable(),
		cancelReason: z.string().nullable(),
		createdBy: docUserId().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		investorName: z.string(),
		investorCode: z.string(),
		projectCode: z.string().nullable().describe('Project funds only'),
		projectTitle: z.string().nullable().describe('Project funds only'),
		receivedAmount: docMoney('Sum of the received deposits of the agreement'),
		outstanding: docMoney('Loans: principal of the installments not paid yet; null for the other kinds').nullable(),
	})
	.describe('An investor agreement (capital, loan or project fund) with received and outstanding amounts')
	.meta({ id: 'InvestorAgreement' });

/** `data` of `POST /investors/agreements/preview-schedule`. */
export const investorLoanScheduleRowSchema = z
	.object({
		sequence: z.number().int().describe('Installment number, from 1'),
		dueDate: docDate('Monthly from the first due date, on the same day of month (clamped to the month end)'),
		principalAmount: docMoney('Principal part: the principal split evenly'),
		returnAmount: docMoney('Return part'),
		totalAmount: docMoney('Principal + return'),
	})
	.describe('One installment of the previewed schedule');

const installmentBase = z.object({
	id: docId('Installment id'),
	agreementId: docId('Loan the installment belongs to'),
	sequence: z.number().int().describe('Installment number, from 1'),
	dueDate: docDate(),
	principalAmount: docMoney(),
	returnAmount: docMoney(),
	totalAmount: docMoney('Principal + return'),
	status: z.enum(LOAN_INSTALLMENT_STATUSES).describe('`scheduled` (waiting for payment), `paid` or `cancelled`'),
	paidOn: docDate().nullable(),
	paymentId: docId('Payment in the payment ledger').nullable(),
	journalEntryId: docId('Return accrual journal posted when the installment is paid').nullable(),
	reminderSentAt: docTimestamp('When the due-date reminder was sent').nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
});

/** `data` of the installment routes. */
export const investorInstallmentSchema = installmentBase
	.extend({ overdue: z.boolean().describe('Derived, never stored: scheduled and past its due date') })
	.describe('A loan installment')
	.meta({ id: 'InvestorInstallment' });

/** An installment in the payables list, with its investor and agreement labels. */
export const investorInstallmentPayableSchema = installmentBase
	.extend({
		overdue: z.boolean().describe('Derived: past its due date'),
		investorId: docId(),
		investorName: z.string(),
		investorCode: z.string(),
		agreementCode: z.string(),
	})
	.describe('A loan installment waiting for payment, with its investor and agreement')
	.meta({ id: 'InvestorInstallmentPayable' });

/** `data` of the fund routes: a deposit or withdrawal with the investor and agreement labels. */
export const investorFundSchema = z
	.object({
		id: docId('Fund transaction id'),
		code: z.string().describe('Transaction number'),
		investorId: docId(),
		agreementId: docId('Agreement the money belongs to'),
		direction: z.enum(FUND_DIRECTIONS).describe('`in` (deposit) or `out` (capital withdrawal)'),
		source: z.enum(FUND_SOURCES).describe('`initial` (capital at registration), `portal_request` or `owner_entry`'),
		amount: docMoney(),
		status: z.enum(FUND_TRANSACTION_STATUSES).describe('Deposit: `submitted → received`; withdrawal: `submitted → approved → paid`; either can be `rejected` or `cancelled`'),
		transferDate: docDate('Date the investor says the transfer was made').nullable(),
		effectiveDate: docDate('Date the money arrived (deposit) or was paid (withdrawal); counts for the average capital').nullable(),
		proofDocumentId: docId('Transfer proof in the document module').nullable(),
		cashBankAccountId: docId('Cash/bank account the deposit landed in').nullable(),
		journalEntryId: docId('Journal posted when the deposit was received').nullable(),
		paymentId: docId('Payment of a paid withdrawal').nullable(),
		note: z.string().nullable(),
		requestedBy: docUserId().nullable(),
		decidedBy: docUserId().nullable(),
		decidedAt: docTimestamp().nullable(),
		rejectionReason: z.string().nullable(),
		paidBy: docUserId().nullable(),
		cancelledAt: docTimestamp().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		investorName: z.string(),
		investorCode: z.string(),
		agreementKind: z.enum(AGREEMENT_KINDS),
		agreementCode: z.string(),
	})
	.describe('A deposit or withdrawal of an investor')
	.meta({ id: 'InvestorFund' });

/** `data` of `GET /investors/payables`. */
export const investorPayablesSchema = z
	.object({
		withdrawals: z.array(investorFundSchema).describe('Approved withdrawals waiting for payment, oldest first'),
		installments: z.array(investorInstallmentPayableSchema).describe('Scheduled installments of active loans due within 30 days or overdue'),
		profitShares: z.array(profitShareLineRowSchema).describe('Pending lines of approved profit-sharing periods'),
		settlements: z.array(profitShareSettlementSchema).describe('Approved project-fund settlements'),
	})
	.describe('Everything Finance has to pay investors');
