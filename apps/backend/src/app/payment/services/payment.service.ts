import type { TEmployeePayableType, TSettlementCounterpartRole } from '@app/finance/contracts/ledger-settlement.port';
import { EXPORTED_FREELANCE_WAGE_SERVICE_TOKEN } from '@app/human-resource/constants/di';
import type { ExportedFreelanceWageService } from '@app/human-resource/services/exported-freelance-wage.service';
import { EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN } from '@app/investor/constants/di';
import type { IExportedInvestorPayableService, TInvestorPayableType } from '@app/investor/contracts/investor-payable.contract';
import { inject, injectable } from 'tsyringe';
import { EXPORTED_SUPPLIER_SERVICE_TOKEN } from '@app/supplier/constants/di';
import type { ExportedSupplierService } from '@app/supplier/services/exported-supplier.service';
import { EXPORTED_TAX_SERVICE_TOKEN } from '@app/tax/constants/di';
import type { ExportedTaxService } from '@app/tax/services/exported-tax.service';
import type { TTx } from '@drizzle/types';
import type { TPaymentSelect } from '@drizzle/schemas/payment.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { DRIZZLE_TOKEN } from '@di/provider';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { LEDGER_SETTLEMENT_PORT_TOKEN } from '@app/finance/constants/ar-di';
import type { ILedgerSettlementPort } from '@app/finance/contracts/ledger-settlement.port';
import type { AuditAction } from '@app/audit/contracts/audit.repository.interface';
import type { AuditWriter } from '@shared/audit';
import { PAYMENT_AUDIT_WRITER_TOKEN, PAYMENT_NUMBERING_SERVICE_TOKEN, PAYMENT_REPOSITORY_TOKEN } from '../constants/di';
import type { IPaymentRepository, TPaymentPaginationRequest } from '../contracts/payment.repository.interface';
import type { PaymentNumberingService } from './payment-numbering.service';
import type {
	IPaymentService,
	TAllocationInput,
	TCreatePaymentInput,
	TPaymentActionContext,
} from '../contracts/payment.service.interface';
import {
	PaymentAllocationMismatchError,
	PaymentCashAccountRequiredError,
	PaymentWithholdingError,
	PaymentInvalidTransitionError,
	PaymentNotFoundError,
	PaymentOverAllocationError,
	PaymentTargetNotIssuedError,
	PaymentVoidNotAllowedError,
	PaymentAllocationMixedError,
} from '../errors/payment.errors';
import { splitWithholdingByBill } from '../utils/withholding-split';

/** Which side of the ledger a payment type settles. */
const EMPLOYEE_PAYABLES: readonly TEmployeePayableType[] = ['expense_claim', 'employee_advance', 'expense_settlement'];

/** ERP-0254: investor payouts and the liability (or equity) their cash movement clears. */
const INVESTOR_COUNTERPARTS: Record<TInvestorPayableType, TSettlementCounterpartRole> = {
	investor_withdrawal: 'investor_capital',
	investor_installment: 'investor_loan_payable',
	investor_profit_share: 'profit_share_payable',
	project_fund_settlement: 'investor_project_fund',
};

const isInvestorPayable = (type: string): type is TInvestorPayableType => type in INVESTOR_COUNTERPARTS;

/** The cash counterpart of a payment's allocations; mixing kinds is refused (ERP-0144). */
function counterpartFor(types: string[]): TSettlementCounterpartRole | undefined {
	const kinds = new Set(
		types.map((type) =>
			type === 'employee_advance'
				? 'employee_advance'
				: type === 'expense_claim' || type === 'expense_settlement'
					? 'claim_payable'
					: type === 'freelance_wage'
						? 'freelance_wage_payable'
						: isInvestorPayable(type)
							? INVESTOR_COUNTERPARTS[type]
							: 'ledger',
		),
	);
	if (kinds.size > 1) throw new PaymentAllocationMixedError();
	const [kind] = [...kinds];
	return kind === 'ledger' ? undefined : (kind as TSettlementCounterpartRole);
}

/** Jakarta business date of now (`YYYY-MM-DD`). */
const jakartaToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

const PAYMENT_SIDE: Record<TCreatePaymentInput['paymentType'], 'receivable' | 'payable'> = {
	receipt: 'receivable',
	disbursement: 'payable',
};

@injectable()
export class PaymentService implements IPaymentService {
	constructor(
		@inject(DRIZZLE_TOKEN) private readonly database: BunSQLDatabase,
		@inject(PAYMENT_REPOSITORY_TOKEN) private readonly repo: IPaymentRepository,
		/** Accounting/Finance effects of a settled payment (mirrors, cash/bank). */
		@inject(LEDGER_SETTLEMENT_PORT_TOKEN) private readonly settlement: ILedgerSettlementPort,
		@inject(PAYMENT_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<PaymentNumberingService, 'next'>,
		/** ERP-0140: validates and records PPh withheld from supplier payments. */
		@inject(EXPORTED_TAX_SERVICE_TOKEN)
		private readonly taxes?: Pick<ExportedTaxService, 'findTax' | 'recordWithholding'>,
		/** M09-3 (OB7, P7-1): every transition is audited; no second checker is required. */
		@inject(PAYMENT_AUDIT_WRITER_TOKEN) private readonly audit?: Pick<AuditWriter, 'record'>,
		/** M09-18: freelance wages are validated and settled through HR's contract. */
		@inject(EXPORTED_FREELANCE_WAGE_SERVICE_TOKEN)
		private readonly wages?: Pick<ExportedFreelanceWageService, 'payable' | 'markPaid'>,
		/** ERP-0254: investor payouts are validated and settled through the Investor contract. */
		@inject(EXPORTED_INVESTOR_PAYABLE_SERVICE_TOKEN)
		private readonly investorPayables?: IExportedInvestorPayableService,
		/** ERP-0257 (M10-9): the supplier NPWP on the withholding slip. */
		@inject(EXPORTED_SUPPLIER_SERVICE_TOKEN)
		private readonly suppliers?: Pick<ExportedSupplierService, 'findCompanyTaxId'>,
	) {}

	async get(organizationId: string, id: string): Promise<TPaymentSelect> {
		const payment = await this.repo.findById(organizationId, id);
		if (!payment) throw new PaymentNotFoundError();
		return payment;
	}

	list(request: TPaymentPaginationRequest): Promise<TPaginationResult<TPaymentSelect>> {
		return this.repo.paginate(request);
	}

	async create(
		ctx: TPaymentActionContext,
		input: TCreatePaymentInput,
		allocations: TAllocationInput[],
	): Promise<TPaymentSelect> {
		const created = await this.insertDraft(ctx, input);
		await this.record(ctx, 'payment.created', created, {
			allocations: allocations.map((a) => ({ payableType: a.payableType, payableId: a.payableId, amount: a.amount })),
		});
		return created;
	}

	/**
	 * M09-18: the one-click payment of a freelance wage. Draft, allocations,
	 * approval and execution run inside the caller's transaction, so the wage,
	 * its accrual and the cash movement commit together.
	 */
	async payNow(
		ctx: TPaymentActionContext,
		input: TCreatePaymentInput,
		allocations: TAllocationInput[],
		tx: unknown,
	): Promise<TPaymentSelect> {
		const outer = tx as TTx;
		const draft = await this.insertDraft(ctx, input, outer);
		await this.validateAllocations(ctx.organizationId, input.paymentType, input.amount, allocations, outer);
		await this.repo.syncAllocations(ctx.organizationId, draft.id, allocations, outer);
		const now = new Date();
		await this.repo.update(
			ctx.organizationId,
			draft.id,
			{ status: 'approved', submittedAt: now, approvedBy: ctx.actorUserId, approvedAt: now },
			outer,
		);
		const executed = await this.executeInTx(ctx, draft.id, outer);
		await this.record(ctx, 'payment.created', draft, {
			allocations: allocations.map((a) => ({ payableType: a.payableType, payableId: a.payableId, amount: a.amount })),
		});
		await this.record(ctx, 'payment.approved', executed, { self_approved: true });
		await this.record(ctx, 'payment.executed', executed);
		return executed;
	}

	/**
	 * M09-18: reverses an executed freelance wage payment inside the caller's
	 * transaction (the wage void). The mirrored cash movement puts the money
	 * back into the account against the wage payable; the payment becomes
	 * `reversed`. Any other payment is refused here.
	 */
	async reverseFreelanceWagePayment(ctx: TPaymentActionContext, id: string, reason: string, tx: unknown): Promise<TPaymentSelect> {
		const outer = tx as TTx;
		const payment = await this.mustFind(ctx.organizationId, id, outer);
		if (payment.status !== 'executed' || !payment.cashBankAccountId) throw new PaymentInvalidTransitionError();
		const allocations = await this.repo.listAllocations(ctx.organizationId, payment.id, outer);
		if (allocations.length === 0 || allocations.some((allocation) => allocation.payableType !== 'freelance_wage')) {
			throw new PaymentInvalidTransitionError();
		}
		await this.settlement.postCashMovement(
			{
				organizationId: ctx.organizationId,
				actorUserId: ctx.actorUserId,
				cashBankAccountId: payment.cashBankAccountId,
				side: 'payable',
				counterpartRole: 'freelance_wage_payable',
				direction: 'in',
				amount: payment.amount,
				// Same date as the payment, like the accrual's reversal while its
				// period is open: the wage and its payment leave that month together.
				businessDate: payment.paymentDate ?? jakartaToday(),
				description: `Void of payment ${payment.code}: ${reason}`.slice(0, 500),
				referenceNumber: payment.code,
				sourceType: 'payment_void',
				sourceId: payment.id,
			},
			outer,
		);
		const reversed = await this.repo.update(
			ctx.organizationId,
			payment.id,
			{ status: 'reversed', voidedAt: new Date(), voidReason: reason },
			outer,
		);
		await this.record(ctx, 'payment.voided', reversed ?? payment, { reason, previousStatus: 'executed', reversed: true });
		return reversed ?? payment;
	}

	private async insertDraft(ctx: TPaymentActionContext, input: TCreatePaymentInput, outerTx?: TTx): Promise<TPaymentSelect> {
		const withholding = input.withholding ?? null;
		if (withholding) {
			// ERP-0140: only a supplier disbursement withholds, never all of it.
			if (input.paymentType !== 'disbursement' || withholding.amount >= input.amount) throw new PaymentWithholdingError();
			const tax = this.taxes ? await this.taxes.findTax(ctx.organizationId, withholding.taxId) : null;
			if (!tax || tax.taxType !== 'pph') throw new PaymentWithholdingError();
		}
		return this.inTx(outerTx, async (tx) => {
			const code = await this.numbering.next('payment', {
				date: new Date(`${input.paymentDate}T12:00:00+07:00`),
				tx,
			});
			return this.repo.insert(
				{
					organizationId: ctx.organizationId,
					code,
					paymentType: input.paymentType,
					direction: PAYMENT_SIDE[input.paymentType] === 'payable' ? 'out' : 'in',
					counterpartyType: input.counterpartyType,
					counterpartyId: input.counterpartyId,
					amount: input.amount,
					currencyCode: 'IDR',
					paymentMethod: input.paymentMethod,
					paymentDate: input.paymentDate,
					status: 'draft',
					requestedBy: ctx.actorUserId,
					requestedAt: new Date(),
					submittedAt: null,
					approvedBy: null,
					approvedAt: null,
					executedBy: null,
					executedAt: null,
					cashBankAccountId: input.cashBankAccountId,
					referenceNumber: input.referenceNumber,
					notes: input.notes,
					withholdingTaxId: withholding?.taxId ?? null,
					withholdingAmount: withholding?.amount ?? 0,
					taxObjectCode: withholding?.taxObjectCode ?? null,
				},
				tx,
			);
		});
	}

	/** Stores/refreshes the allocation set. Drafts only. */
	async setAllocations(
		ctx: TPaymentActionContext,
		id: string,
		allocations: TAllocationInput[],
	): Promise<TPaymentSelect> {
		return this.database.transaction(async (tx) => {
			const payment = await this.mustFind(ctx.organizationId, id, tx);
			if (payment.status !== 'draft') throw new PaymentInvalidTransitionError();
			await this.validateAllocations(
				ctx.organizationId,
				payment.paymentType as TCreatePaymentInput['paymentType'],
				payment.amount,
				allocations,
				tx,
			);
			await this.repo.syncAllocations(ctx.organizationId, payment.id, allocations, tx);
			return payment;
		});
	}

	async submit(ctx: TPaymentActionContext, id: string): Promise<TPaymentSelect> {
		const payment = await this.transition(ctx, id, 'draft', 'submitted', () => ({ submittedAt: new Date() }));
		await this.record(ctx, 'payment.submitted', payment);
		return payment;
	}

	/** OB7: the requester may approve their own payment; the audit row marks it. */
	async approve(ctx: TPaymentActionContext, id: string): Promise<TPaymentSelect> {
		let selfApproved = false;
		const payment = await this.transition(ctx, id, 'submitted', 'approved', (current) => {
			selfApproved = current.requestedBy === ctx.actorUserId;
			return { approvedBy: ctx.actorUserId, approvedAt: new Date() };
		});
		await this.record(ctx, 'payment.approved', payment, selfApproved ? { self_approved: true } : {});
		return payment;
	}

	/** Void pre-execution only; no journal impact (nothing posted yet). */
	async void(ctx: TPaymentActionContext, id: string, reason: string): Promise<TPaymentSelect> {
		const payment = await this.mustFind(ctx.organizationId, id);
		if (payment.status === 'executed') throw new PaymentVoidNotAllowedError();
		if (payment.status === 'void') throw new PaymentInvalidTransitionError();
		const previousStatus = payment.status;
		const updated = await this.repo.update(ctx.organizationId, id, {
			status: 'void',
			voidedAt: new Date(),
			voidReason: reason,
		});
		await this.record(ctx, 'payment.voided', updated ?? payment, { reason, previousStatus });
		return updated ?? payment;
	}

	/**
	 * Executes the payment — the ledger event. Allocates to invoices/bills,
	 * updates both mirrors, and posts the cash movement (auto-journal
	 * DR cash / CR AR) inside one transaction.
	 */
	async execute(ctx: TPaymentActionContext, id: string): Promise<TPaymentSelect> {
		const executed = await this.executeInTx(ctx, id);
		await this.record(ctx, 'payment.executed', executed);
		return executed;
	}

	/** Joins the caller's transaction when given, or opens one. */
	private inTx<T>(outerTx: TTx | undefined, work: (tx: TTx) => Promise<T>): Promise<T> {
		return outerTx ? work(outerTx) : this.database.transaction(work);
	}

	private executeInTx(ctx: TPaymentActionContext, id: string, outerTx?: TTx): Promise<TPaymentSelect> {
		return this.inTx(outerTx, async (tx) => {
			const payment = await this.mustFind(ctx.organizationId, id, tx);
			if (payment.status !== 'approved') throw new PaymentInvalidTransitionError();
			if (!payment.cashBankAccountId) throw new PaymentCashAccountRequiredError();

			const allocations = await this.repo.listAllocations(ctx.organizationId, payment.id, tx);
			if (allocations.length === 0) throw new PaymentAllocationMismatchError();
			const allocated = allocations.reduce((s, a) => s + a.amount, 0);
			if (allocated !== payment.amount) throw new PaymentAllocationMismatchError();

			await this.validateAllocations(
				ctx.organizationId,
				payment.paymentType as TCreatePaymentInput['paymentType'],
				payment.amount,
				allocations.map((a) => ({ payableType: a.payableType as TAllocationInput['payableType'], payableId: a.payableId, amount: a.amount })),
				tx,
			);

			const side = PAYMENT_SIDE[payment.paymentType as TCreatePaymentInput['paymentType']];
			const direction = side === 'payable' ? 'out' : 'in';
			for (const allocation of allocations) {
				if (allocation.payableType === 'supplier_bill') {
					await this.applyBillAllocation(ctx.organizationId, allocation.payableId, allocation.amount, tx);
				} else if (allocation.payableType === 'sale_invoice') {
					await this.applyInvoiceAllocation(ctx.organizationId, allocation.payableId, allocation.amount, tx);
				} else if (allocation.payableType === 'freelance_wage' && this.wages) {
					await this.wages.markPaid(ctx.organizationId, allocation.payableId, payment.id, tx);
				} else if (isInvestorPayable(allocation.payableType) && this.investorPayables) {
					await this.investorPayables.markPaid(
						allocation.payableType,
						allocation.payableId,
						payment.id,
						payment.paymentDate ?? jakartaToday(),
						tx,
					);
				} else if (EMPLOYEE_PAYABLES.includes(allocation.payableType as TEmployeePayableType)) {
					await this.settlement.applyEmployeePayable(
						ctx.organizationId,
						allocation.payableType as TEmployeePayableType,
						allocation.payableId,
						direction,
						allocation.amount,
						payment.id,
						tx,
					);
				} else {
					throw new PaymentTargetNotIssuedError();
				}
			}
			const counterpartRole = counterpartFor(allocations.map((a) => a.payableType));
			const businessDate = payment.paymentDate ?? new Date().toISOString().slice(0, 10);
			// ERP-0140: PPh withheld stays with the company until it is paid to the
			// state: AP is settled in full, the bank pays the net, the rest becomes
			// the withholding payable and a withholding record in the tax module.
			const withheld = payment.withholdingAmount ?? 0;
			if (withheld > 0 && payment.withholdingTaxId) {
				const tax = this.taxes ? await this.taxes.findTax(ctx.organizationId, payment.withholdingTaxId) : null;
				if (!tax) throw new PaymentWithholdingError();
				await this.settlement.postWithholding(
					{
						organizationId: ctx.organizationId,
						actorUserId: ctx.actorUserId,
						paymentId: payment.id,
						paymentCode: payment.code ?? '',
						businessDate,
						amount: withheld,
						taxCode: tax.code,
						supplierId: payment.counterpartyId,
					},
					tx,
				);
				await this.recordWithholdings(ctx.organizationId, payment, tax.id, withheld, allocations, businessDate, tx);
			}
			await this.settlement.postCashMovement(
				{
					organizationId: ctx.organizationId,
					actorUserId: ctx.actorUserId,
					cashBankAccountId: payment.cashBankAccountId,
					side,
					counterpartRole,
					direction,
					amount: payment.amount - withheld,
					businessDate,
					description: `Payment ${payment.code}`,
					referenceNumber: payment.code,
					sourceType: 'payment',
					sourceId: payment.id,
				},
				tx,
			);

			const updated = await this.repo.update(
				ctx.organizationId,
				payment.id,
				{
					status: 'executed',
					executedBy: ctx.actorUserId,
					executedAt: new Date(),
				},
				tx,
			);
			return updated ?? payment;
		});
	}

	/* ----------------------------- internals ----------------------------- */

	/**
	 * The withholding records of an executed supplier payment (ERP-0140,
	 * reworked by ERP-0257 / M10-9): one bukti potong per allocated bill, its
	 * DPP without VAT, the supplier NPWP, and the bill as CommercialInvoice
	 * reference. A payment without bill allocations keeps one record over the
	 * whole amount with the payment as PaymentProof. The journal stays one per
	 * payment; voiding reverses every record of the payment (same source).
	 */
	private async recordWithholdings(
		organizationId: string,
		payment: TPaymentSelect,
		taxTypeId: string,
		withheld: number,
		allocations: Array<{ payableType: string; payableId: string; amount: number }>,
		businessDate: string,
		tx: TTx,
	): Promise<void> {
		if (!this.taxes) return;
		const counterpartyTaxId =
			payment.counterpartyType === 'supplier' && payment.counterpartyId && this.suppliers
				? await this.suppliers.findCompanyTaxId(payment.counterpartyId)
				: null;
		const common = {
			organizationId,
			taxTypeId,
			counterpartyType: payment.counterpartyType,
			counterpartyId: payment.counterpartyId,
			counterpartyTaxId,
			transactionDate: businessDate,
			taxObjectCode: payment.taxObjectCode,
			sourceModule: 'payment',
			sourceId: payment.id,
		};
		const bills = [];
		for (const allocation of allocations) {
			if (allocation.payableType !== 'supplier_bill') continue;
			const bill = await this.settlement.findSupplierBill(organizationId, allocation.payableId, tx);
			if (bill) bills.push({ ...bill, allocated: allocation.amount });
		}
		if (bills.length === 0) {
			await this.taxes.recordWithholding(tx, {
				...common,
				baseAmount: payment.amount,
				taxAmount: withheld,
				referenceDocumentType: 'PaymentProof',
				referenceDocumentNumber: payment.code ?? null,
				referenceDocumentDate: businessDate,
			});
			return;
		}
		for (const row of splitWithholdingByBill(withheld, bills, businessDate)) {
			await this.taxes.recordWithholding(tx, { ...common, ...row });
		}
	}

	/** Writes one optional audit row for a payment transition (never throws). */
	private async record(
		ctx: TPaymentActionContext,
		action: AuditAction,
		payment: TPaymentSelect,
		meta: Record<string, unknown> = {},
	): Promise<void> {
		await this.audit?.record({
			actor: { userId: ctx.actorUserId },
			action,
			targetType: 'payment',
			targetId: payment.id,
			organizationId: ctx.organizationId,
			meta: {
				code: payment.code,
				status: payment.status,
				amount: payment.amount,
				withholdingAmount: payment.withholdingAmount ?? 0,
				counterpartyType: payment.counterpartyType,
				counterpartyId: payment.counterpartyId,
				...meta,
			},
		});
	}

	private async mustFind(organizationId: string, id: string, tx?: TTx): Promise<TPaymentSelect> {
		const payment = await this.repo.findById(organizationId, id, tx);
		if (!payment) throw new PaymentNotFoundError();
		return payment;
	}

	private async transition(
		ctx: TPaymentActionContext,
		id: string,
		from: string,
		to: string,
		extra: (payment: TPaymentSelect) => Record<string, unknown>,
	): Promise<TPaymentSelect> {
		const payment = await this.mustFind(ctx.organizationId, id);
		if (payment.status !== from) throw new PaymentInvalidTransitionError();
		const updated = await this.repo.update(ctx.organizationId, id, { status: to, ...extra(payment) } as Partial<TPaymentSelect>);
		return updated ?? payment;
	}

	/** Σ = amount and every target (invoice or bill) open with room left. */
	private async validateAllocations(
		organizationId: string,
		paymentType: TCreatePaymentInput['paymentType'],
		amount: number,
		allocations: TAllocationInput[],
		tx?: TTx,
	): Promise<void> {
		const total = allocations.reduce((s, a) => s + a.amount, 0);
		if (total !== amount) throw new PaymentAllocationMismatchError();
		const expectsPayable = PAYMENT_SIDE[paymentType] === 'payable';
		// ERP-0144: one payment settles one kind of counterpart (AR, AP, claims
		// payable or advances), because it posts one cash movement.
		counterpartFor(allocations.map((a) => a.payableType));
		for (const allocation of allocations) {
			// M09-18: a freelance wage is disbursed in full, once, while recorded.
			if (allocation.payableType === 'freelance_wage') {
				const target = expectsPayable && this.wages ? await this.wages.payable(organizationId, allocation.payableId, tx) : null;
				if (!target) throw new PaymentTargetNotIssuedError();
				if (allocation.amount !== target.outstanding) throw new PaymentOverAllocationError();
				continue;
			}
			// ERP-0254: an investor payout is disbursed in full, once, while open.
			if (isInvestorPayable(allocation.payableType)) {
				const target =
					expectsPayable && this.investorPayables
						? await this.investorPayables.payable(allocation.payableType, allocation.payableId, tx)
						: null;
				if (!target) throw new PaymentTargetNotIssuedError();
				if (allocation.amount !== target.outstanding) throw new PaymentOverAllocationError();
				continue;
			}
			if (EMPLOYEE_PAYABLES.includes(allocation.payableType as TEmployeePayableType)) {
				const target = await this.settlement.findEmployeePayable(
					organizationId,
					allocation.payableType as TEmployeePayableType,
					allocation.payableId,
					expectsPayable ? 'out' : 'in',
					tx,
				);
				if (!target) throw new PaymentTargetNotIssuedError();
				if (target.exact ? allocation.amount !== target.outstanding : allocation.amount > target.outstanding) {
					throw new PaymentOverAllocationError();
				}
				continue;
			}
			// Resolver map: invoices and bills on the two ledger sides.
			if (allocation.payableType !== 'sale_invoice' && allocation.payableType !== 'supplier_bill') {
				throw new PaymentTargetNotIssuedError();
			}
			if (expectsPayable !== (allocation.payableType === 'supplier_bill')) {
				throw new PaymentTargetNotIssuedError();
			}
			if (allocation.payableType === 'sale_invoice') {
				const invoice = await this.settlement.findSalesInvoice(organizationId, allocation.payableId, tx);
				if (!invoice) throw new PaymentTargetNotIssuedError();
				if (invoice.status !== 'issued' && invoice.status !== 'partially_paid') {
					throw new PaymentTargetNotIssuedError();
				}
				if (allocation.amount > invoice.outstandingTotal) throw new PaymentOverAllocationError();
				continue;
			}
			const bill = await this.settlement.findSupplierBill(organizationId, allocation.payableId, tx);
			if (!bill) throw new PaymentTargetNotIssuedError();
			if (bill.status !== 'approved' && bill.status !== 'partially_paid') {
				throw new PaymentTargetNotIssuedError();
			}
			if (allocation.amount > bill.outstandingTotal) throw new PaymentOverAllocationError();
		}
	}

	/** Applies one settled allocation to the AR mirror + `sales.invoices` totals. */
	private async applyInvoiceAllocation(
		organizationId: string,
		invoiceId: string,
		amount: number,
		tx: TTx,
	): Promise<void> {
		const item = await this.settlement.findArOpenItem(organizationId, invoiceId, tx);
		if (!item) throw new PaymentTargetNotIssuedError();
		const paidAmount = item.paidAmount + amount;
		const outstandingAmount = item.originalAmount - paidAmount;
		const status = outstandingAmount === 0 ? 'paid' : 'partially_paid';
		await this.settlement.applyArSettlement(
			organizationId,
			invoiceId,
			{ paidAmount, outstandingAmount, status },
			tx,
		);
	}

	/** Applies one settled allocation to the AP mirror + `finance.supplier_bills`. */
	private async applyBillAllocation(
		organizationId: string,
		billId: string,
		amount: number,
		tx: TTx,
	): Promise<void> {
		const item = await this.settlement.findApOpenItem(organizationId, billId, tx);
		if (!item) throw new PaymentTargetNotIssuedError();
		const paidAmount = item.paidAmount + amount;
		const outstandingAmount = item.originalAmount - paidAmount;
		const status = outstandingAmount === 0 ? 'paid' : 'partially_paid';
		await this.settlement.applyApSettlement(
			organizationId,
			billId,
			{ paidAmount, outstandingAmount, status },
			tx,
		);
	}
}
