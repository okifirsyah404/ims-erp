import { z } from 'zod';
import { PAYABLE_TYPES, PAYMENT_METHODS, PAYMENT_STATUSES, PAYMENT_TYPES } from '@drizzle/schemas/payment.schema';

/**
 * HTTP contracts of the payment module (ADR-0024 Q18).
 *
 * @remarks
 * A payment settles payables through allocations of `{ payableType, payableId,
 * amount }`; one payment may settle several payables and one payable may
 * receive several payments (staged settlement). The service currently resolves
 * `sale_invoice` and `supplier_bill`; the other payable types wait for their
 * owning module's exported service.
 *
 * The `.describe()` texts are published in `/docs`; they do not change validation.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const minorAmount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const paymentAllocationInputSchema = z.object({
	payableType: z.enum(PAYABLE_TYPES).describe('What this allocation settles. `sale_invoice` and `supplier_bill` are resolved today'),
	payableId: z.string().min(1).max(64).describe('Id of the payable document in its owning module'),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Amount applied to this payable, in IDR minor units'),
});

export const paymentCreateSchema = z.object({
	paymentType: z.enum(['receipt', 'disbursement']).default('receipt').describe('`receipt` money in, `disbursement` money out'),
	counterpartyType: z
		.enum(['customer', 'supplier', 'employee'])
		.nullish()
		.transform((v) => v ?? null)
		.describe('Kind of party paid or paying'),
	counterpartyId: z.string().min(1).nullish().transform((v) => v ?? null).describe('Id of the counterparty in its owning module'),
	amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Payment amount in IDR minor units; must equal the sum of the allocations when it is executed'),
	paymentMethod: z.enum(PAYMENT_METHODS).default('bank_transfer'),
	paymentDate: isoDate.describe('Date the money moves, `YYYY-MM-DD`'),
	cashBankAccountId: z.string().uuid().nullish().transform((v) => v ?? null).describe('Cash or bank account the money moves through; required before execution'),
	referenceNumber: z.string().nullish().transform((v) => v ?? null).describe('Bank or cheque reference'),
	notes: z.string().nullish().transform((v) => v ?? null),
	/** Optional initial allocations (validated, stored while draft). */
	allocations: z.array(paymentAllocationInputSchema).max(100).default([]).describe('Optional initial allocations, stored while the payment is a draft'),
	/** PPh withheld from a supplier payment (ERP-0140): the bank pays amount - withholding. */
	withholding: z
		.object({
			taxId: z.string().uuid().describe('The PPh tax withheld'),
			amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).describe('Amount withheld in minor units; below the payment amount'),
			taxObjectCode: z.string().trim().max(20).nullish().transform((v) => v ?? null).describe('Tax object code of the withholding'),
		})
		.nullish()
		.transform((v) => v ?? null)
		.describe('PPh withheld from a supplier disbursement: the bank pays `amount - withholding.amount`'),
});

export const paymentAllocationsSchema = z.object({
	allocations: z.array(paymentAllocationInputSchema).min(1).max(100).describe('The complete allocation set; replaces the existing one'),
});

export const paymentListQuerySchema = z.object({
	page: z.coerce.number().int().positive().default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().positive().max(100).default(20).describe('Rows per page, at most 100'),
	status: z.enum(PAYMENT_STATUSES).optional().describe('Only payments in this status'),
	paymentType: z.enum(PAYMENT_TYPES).optional().describe('Only payments of this type'),
	/** ERP-0144: customer, supplier or employee payments; ERP-0254: investor payouts. */
	counterpartyType: z.enum(['customer', 'supplier', 'employee', 'investor']).optional().describe('Only payments to or from this kind of party'),
});

export const paymentVoidSchema = z.object({
	reason: z.string().min(1).describe('Why the payment is voided; kept on the record'),
});

export const paymentVoidExecutedSchema = z.object({
	reason: z.string().min(1),
});

export const paymentIdParamSchema = z.object({ id: z.string().uuid().describe('Payment id') });

export type TPaymentCreateInput = z.output<typeof paymentCreateSchema>;
export type TPaymentListQuery = z.output<typeof paymentListQuerySchema>;
export type TPaymentAllocationInput = z.output<typeof paymentAllocationInputSchema>;

/** Composition helper so callers keep the minor-unit vocabulary explicit. */
export { minorAmount as paymentMinorAmount };
