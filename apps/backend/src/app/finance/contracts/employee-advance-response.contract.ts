import { z } from 'zod';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { travelLineFields } from './expense-response.contract';

/**
 * Response bodies of the employee advance and settlement routes (also read by
 * the employee portal) as `/docs` publishes them.
 *
 * @remarks
 * They describe what the service returns (drizzle rows, JSON-encoded: dates as
 * ISO strings). The controller checks each against the service's return type
 * with `AssertDoc<DocFits<…>>`. Nothing here validates a response.
 */

/** An employee advance row (`finance.employee_advances`). */
export const advanceRecordSchema = z
	.object({
		id: docId('Advance id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Advance number'),
		employeeId: docId('Employee who gets the advance').nullable(),
		projectId: docId('Project the advance is for').nullable(),
		amount: docMoney('Advance amount, in IDR minor units'),
		settledAmount: docMoney('Part settled so far (by approved settlements and cash handed back); never above `amount`'),
		currencyCode: z.string().describe('Always `IDR`'),
		requestDate: docDate().nullable(),
		purpose: z.string().nullable(),
		status: docEnum(
			['draft', 'submitted', 'approved', 'disbursed', 'settled', 'cancelled'],
			'`draft → submitted → approved`; a payment disburses it (`disbursed`) and it becomes `settled` once `settledAmount` reaches `amount`; `cancelled` before disbursement',
		),
		requestedBy: docUserId('User who requested it (the maker of the approval rule)').nullable(),
		submittedAt: docTimestamp().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		disbursedAt: docTimestamp('When the payment disbursed it').nullable(),
		paymentId: docId('Payment that disbursed it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'AdvanceRecord' })
	.describe('An employee advance');

/** The fields of an advance settlement header row (`finance.expense_settlements`). */
const settlementFields = {
	id: docId('Settlement id'),
	organizationId: z.string().nullable(),
	code: z.string().describe('Settlement number'),
	employeeId: docId('Employee who settles').nullable(),
	projectId: docId('Project the costs go to').nullable(),
	settlementType: docEnum(['expense', 'advance'], 'Always `advance` for the routes of this API'),
	employeeAdvanceId: docId('Advance being settled').nullable(),
	totalAmount: docMoney('Sum of the lines (amount plus tax), in IDR minor units'),
	advanceOffsetAmount: docMoney('Part that offsets the advance; set on approval'),
	payableAmount: docMoney('Part the employee is still owed (`totalAmount - advanceOffsetAmount`); set on approval and paid out by a payment'),
	paidAmount: docMoney('Paid out so far'),
	journalEntryId: docId('Journal entry posted on approval').nullable(),
	paymentId: docId('Payment that paid the payable part').nullable(),
	currencyCode: z.string().describe('Always `IDR`'),
	settlementDate: docDate().nullable(),
	status: docEnum(
		['draft', 'submitted', 'verified', 'approved', 'rejected', 'paid', 'cancelled'],
		'`draft → submitted → approved` or `rejected`; `cancelled` from `draft`. `paid` is set by the payment; `verified` is no longer produced',
	),
	submittedBy: docUserId().nullable(),
	submittedAt: docTimestamp().nullable(),
	verifiedBy: docUserId().nullable(),
	verifiedAt: docTimestamp().nullable(),
	approvedBy: docUserId().nullable(),
	approvedAt: docTimestamp().nullable(),
	notes: z.string().nullable(),
	createdAt: docTimestamp(),
	updatedAt: docTimestamp(),
	deletedAt: docTimestamp().nullable(),
};

/** An advance settlement header row. */
export const advanceSettlementSchema = z.object(settlementFields).meta({ id: 'AdvanceSettlement' }).describe('A settlement of an employee advance');

/** One settlement line (`finance.expense_settlement_items`) with the receipt link. */
export const advanceSettlementItemSchema = z
	.object({
		id: docId('Line id'),
		organizationId: z.string().nullable(),
		expenseSettlementId: docId('Owning settlement'),
		expenseDate: docDate('Day the expense was incurred').nullable(),
		categoryCode: z.string().nullable().describe('Expense account code the line is posted to'),
		description: z.string().nullable(),
		amount: docMoney('Amount before tax, in IDR minor units'),
		taxAmount: docMoney('Input tax of the line'),
		currencyCode: z.string().describe('Always `IDR`'),
		isAdvanceOffset: z.boolean().describe('Always true for the lines these routes create'),
		projectId: docId('Project the cost goes to').nullable(),
		receiptDocumentId: docId('Receipt document; not used yet').nullable(),
		...travelLineFields,
		createdAt: docTimestamp(),
		updatedAt: docTimestamp(),
		deletedAt: docTimestamp().nullable(),
		receiptUrl: z.string().nullable().describe('Short-lived (10 minutes) link to the receipt photo; null when the line has none'),
	})
	.meta({ id: 'AdvanceSettlementItem' })
	.describe('An advance settlement line');

/** `data` of the routes that return a settlement with its lines. */
export const advanceSettlementDetailSchema = z
	.object({ ...settlementFields, items: z.array(advanceSettlementItemSchema) })
	.meta({ id: 'AdvanceSettlementDetail' })
	.describe('An advance settlement with its lines');
