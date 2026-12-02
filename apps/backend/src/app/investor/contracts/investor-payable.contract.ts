import type { TTx } from '@drizzle/types';

/**
 * Investor payouts the payment module settles (ERP-0254, owner decision 6).
 *
 * @remarks
 * Each is paid in full, once, by Finance through `PaymentService.payNow`; the
 * payment validates and stamps them through {@link IExportedInvestorPayableService}
 * (repository-only, so the payment ↔ investor services never form a DI cycle).
 */
export type TInvestorPayableType =
	| 'investor_withdrawal'
	| 'investor_installment'
	| 'investor_profit_share'
	| 'project_fund_settlement';

/** What a disbursement may allocate to an investor payout. */
export type TInvestorPayableTarget = {
	/** The exact amount the allocation must equal (IDR minor units). */
	outstanding: number;
	/** `investor.investors.id`: the payment's counterparty. */
	counterpartyId: string;
};

/** Contract published to the payment module (`EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN`). */
export interface IExportedInvestorPayableService {
	/** The payable, or `null` when it is not open for payment (wrong state, unknown, not implemented yet). */
	payable(type: TInvestorPayableType, id: string, tx?: unknown): Promise<TInvestorPayableTarget | null>;
	/** Marks the payout paid by the executed payment, inside the payment's transaction. */
	markPaid(type: TInvestorPayableType, id: string, paymentId: string, paidOn: string, tx: TTx): Promise<void>;
}
