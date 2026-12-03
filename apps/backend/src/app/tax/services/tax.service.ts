import {
	WITHHOLDING_CUSTOMER_COUNTERPARTY as CUSTOMER_COUNTERPARTY,
	type TTaxCorrectionSelect,
	type TTaxRecordSelect,
	type TTaxSelect,
	type TWithholdingTaxRecordSelect,
} from '@drizzle/schemas/tax.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '@app/customer/constants/di';
import type { ExportedCustomerService } from '@app/customer/services/exported-customer.service';
import { PAYMENT_LEDGER_GATEWAY_TOKEN } from '@app/payment/constants/di';
import type { IPaymentLedgerGateway } from '@app/payment/contracts/payment-ledger.gateway.interface';
import { EXPORTED_INVOICE_SERVICE_TOKEN } from '@app/sale/constants/ar-di';
import type { IExportedInvoiceService } from '@app/sale/contracts/exported-invoice.contract';
import { EXPORTED_SUPPLIER_SERVICE_TOKEN } from '@app/supplier/constants/di';
import type { ExportedSupplierService } from '@app/supplier/services/exported-supplier.service';
import { businessDateOf } from '@utils/business-date.util';
import { inject, injectable } from 'tsyringe';
import { TAX_REPOSITORY_TOKEN } from '../constants/di';
import type {
	TTaxRepository,
	TTaxPaginationRequest,
	TTaxRecordPaginationRequest,
	TTaxTypePatch,
	TWithholdingPaginationRequest,
	TWithholdingReferenceFields,
} from '../contracts/tax.repository.interface';
import {
	TaxRateNotFoundError,
	TaxRecordLockedError,
	TaxRecordNotFoundError,
	TaxRecordPeriodTakenError,
	TaxTransitionError,
	TaxTypeInUseError,
	TaxTypeLockedError,
	TaxTypeNotFoundError,
	TaxTypeOverlapError,
	WithholdingCreditAmountLockedError,
	WithholdingLockedError,
	WithholdingNotFoundError,
	WithholdingTransitionError,
} from '../errors/tax.errors';
import {
	computeTaxAmountMinor,
	periodStartDate,
	pickEffectiveRow,
	windowsOverlap,
	type TEffectiveWindow,
} from '../utils/tax-math';

/** Allowed working-paper transitions. Corrections are a separate path. */
const RECORD_TRANSITIONS: Record<string, readonly string[]> = {
	draft: ['verified'],
	verified: ['filed'],
	filed: [],
	corrected: [],
};

/** Statuses that accept a correction. Draft amounts are edited instead. */
const CORRECTABLE_STATUSES = new Set(['verified', 'filed', 'corrected']);

/** Allowed withholding transitions. */
const WITHHOLDING_TRANSITIONS: Record<string, readonly string[]> = {
	recorded: ['verified'],
	verified: ['paid', 'reversed'],
	paid: ['reversed'],
	reversed: [],
};

/**
 * A withholding row as the list returns it (ERP-0258): `counterpartyName` is
 * the customer name for a customer's bukti potong (null when the customer is
 * gone), the supplier name for a supplier payment's bukti potong (M10-9-F3;
 * null when the supplier is gone), otherwise the free-text counterparty.
 */
/** `counterparty_type` of a supplier payment's bukti potong (payment module, M09-3). */
const SUPPLIER_COUNTERPARTY = 'supplier';

export type TWithholdingView = TWithholdingTaxRecordSelect & { counterpartyName: string | null };

export type TTaxActionContext = {
	organizationId: string;
	actorUserId: string;
};

export type TCreateTaxTypeInput = {
	code: string;
	name: string;
	taxType: string;
	rate: string;
	baseType: string;
	isInclusive: boolean;
	effectiveFrom: string;
	effectiveTo: string | null;
	isActive: boolean;
};

/**
 * A rate row as the list returns it (M10-1). `inUse` is true when the rate is
 * locked: already in force (start date on or before today, Asia/Jakarta) or
 * referenced by a tax record, a withholding row, a sale receipt or a payment.
 */
export type TTaxTypeView = TTaxSelect & { inUse: boolean };

export type TCreateTaxRecordInput = {
	taxTypeId: string;
	periodYear: number;
	periodMonth: number;
	taxableBase: number;
	/** Ignored (OC2): always computed from the rate effective on `rateDate`. */
	taxAmount?: number;
	/** Date whose effective rate applies (default: period start). */
	rateDate?: string;
	notes?: string | null;
};

export type TRecapLine = {
	taxRecordId: string;
	taxTypeId: string;
	code: string;
	taxableBase: number;
	taxAmount: number;
	correctionTotal: number;
	netPayable: number;
	filingStatus: string;
	/** Tax type code and kind (ERP-0259). */
	taxCode: string | null;
	taxKind: string | null;
	/** Sum of posted deposits (ERP-0259, M10-11). */
	paid: number;
	/** Owed (net payable) minus paid; 0 for kinds never deposited. */
	remaining: number;
	paymentStatus: TRecapPaymentStatus;
	payments: TRecapPayment[];
};

/** Payment state of a recap line (ERP-0259). */
export type TRecapPaymentStatus = 'unpaid' | 'partial' | 'paid' | 'not_payable';

/** One deposit shown under a recap line (ERP-0259). */
export type TRecapPayment = {
	id: string;
	amount: number;
	paymentDate: string;
	reference: string;
	status: string;
	reversalReason: string | null;
	cashBankTransactionId: string | null;
};

/** Kinds deposited to the state (ERP-0259); PPN input and `other` are not. */
const PAYABLE_KINDS = new Set(['ppn', 'ppn_output', 'pph']);

/**
 * Application service for the tax slice of the accounting module.
 *
 * @remarks
 * Enforces what the schema cannot: no overlapping rate windows per code,
 * the working-paper state machine, draft-only amount edits, one recap per
 * tax type per period, and corrections that never rewrite the original
 * `tax_amount`. Every method is tenant-scoped through the context.
 */
@injectable()
export class TaxService {
	constructor(
		@inject(TAX_REPOSITORY_TOKEN) private readonly repo: TTaxRepository,
		/** M10-1: receipts that copied a withholding rate (sale contract). */
		@inject(EXPORTED_INVOICE_SERVICE_TOKEN)
		private readonly invoices: Pick<IExportedInvoiceService, 'countReceiptsByWithholdingTaxIds'>,
		/** M10-1: payments that withheld at a rate (payment contract). */
		@inject(PAYMENT_LEDGER_GATEWAY_TOKEN)
		private readonly payments: Pick<IPaymentLedgerGateway, 'countByWithholdingTaxIds'>,
		/** ERP-0258: the customer name of a customer's bukti potong (customer contract). */
		@inject(EXPORTED_CUSTOMER_SERVICE_TOKEN)
		private readonly customers?: Pick<ExportedCustomerService, 'getSnapshot'>,
		/** M10-9-F3: the supplier name of a supplier payment's bukti potong (supplier contract). */
		@inject(EXPORTED_SUPPLIER_SERVICE_TOKEN)
		private readonly suppliers?: Pick<ExportedSupplierService, 'findCompanyName'>,
	) {}

	/* -------------------------------------------------------------- *
	 * Tax types (effective-dated rates)
	 * -------------------------------------------------------------- */

	/**
	 * How many live rows of any module reference each tax type (M10-1): tax
	 * records and withholding rows here, receipts in sale, payments in payment.
	 * Soft-deleted rows do not count; every other status does, because those
	 * rows copied the rate.
	 */
	private async countUsage(
		organizationId: string,
		ids: readonly string[],
	): Promise<Map<string, number>> {
		const usage = new Map<string, number>();
		if (ids.length === 0) return usage;
		const sources = await Promise.all([
			this.repo.countReferencesByTaxTypeIds(organizationId, ids),
			this.invoices.countReceiptsByWithholdingTaxIds(organizationId, ids),
			this.payments.countByWithholdingTaxIds(organizationId, ids),
		]);
		for (const source of sources) {
			for (const [id, value] of source) usage.set(id, (usage.get(id) ?? 0) + value);
		}
		return usage;
	}

	/** True when the rate row may no longer be re-rated (M10-1). */
	private static isLocked(row: TTaxSelect, usage: number, today: string): boolean {
		return usage > 0 || row.effectiveFrom <= today;
	}

	/** Fetches one page of the tenant's tax types with their lock flag. */
	async listTaxTypes(
		request: TTaxPaginationRequest,
	): Promise<TPaginationResult<TTaxTypeView>> {
		const page = await this.repo.paginateTaxTypes(request);
		const usage = await this.countUsage(
			request.organizationId,
			page.data.map((row) => row.id),
		);
		const today = businessDateOf();
		return {
			...page,
			data: page.data.map((row) => ({
				...row,
				inUse: TaxService.isLocked(row, usage.get(row.id) ?? 0, today),
			})),
		};
	}

	async getTaxType(organizationId: string, id: string): Promise<TTaxSelect> {
		const row = await this.repo.findTaxTypeById(organizationId, id);
		if (!row) throw new TaxTypeNotFoundError();
		return row;
	}

	/**
	 * Creates one effective-dated rate row. Refused when its window overlaps
	 * another live row for the same code (D7).
	 *
	 * @throws TaxTypeOverlapError 409 when the window overlaps
	 */
	async createTaxType(
		input: TCreateTaxTypeInput,
		ctx: TTaxActionContext,
	): Promise<TTaxSelect> {
		const siblings = await this.repo.findTaxTypesByCode(
			ctx.organizationId,
			input.code,
		);
		const range: TEffectiveWindow = {
			effectiveFrom: input.effectiveFrom,
			effectiveTo: input.effectiveTo,
		};
		if (siblings.some((row) => windowsOverlap(row, range))) {
			throw new TaxTypeOverlapError();
		}
		return this.repo.insertTaxType({ ...input, organizationId: ctx.organizationId });
	}

	/**
	 * Updates a rate row (M10-1). Code, kind and start date are the row's
	 * identity and are not editable. Name, active flag and end date always are;
	 * rate, base and inclusive flag only while the row is unlocked (not yet in
	 * force and not referenced). Sending a locked field with its current value
	 * is accepted. An end-date change is re-checked against the other rows of
	 * the same code.
	 *
	 * @throws TaxTypeNotFoundError 404
	 * @throws TaxTypeLockedError 409 when a locked field changes
	 * @throws TaxTypeOverlapError 409 when the new end date overlaps a sibling
	 */
	async updateTaxType(
		id: string,
		patch: TTaxTypePatch,
		ctx: TTaxActionContext,
	): Promise<TTaxSelect> {
		const current = await this.getTaxType(ctx.organizationId, id);
		const changesRate =
			(patch.rate !== undefined && Number(patch.rate) !== Number(current.rate)) ||
			(patch.baseType !== undefined && patch.baseType !== current.baseType) ||
			(patch.isInclusive !== undefined && patch.isInclusive !== current.isInclusive);
		if (changesRate) {
			const usage = await this.countUsage(ctx.organizationId, [id]);
			if (TaxService.isLocked(current, usage.get(id) ?? 0, businessDateOf())) {
				throw new TaxTypeLockedError();
			}
		}
		if (patch.effectiveTo !== undefined) {
			const siblings = await this.repo.findTaxTypesByCode(
				ctx.organizationId,
				current.code,
			);
			const next: TEffectiveWindow = {
				effectiveFrom: current.effectiveFrom,
				effectiveTo: patch.effectiveTo,
			};
			const clash = siblings.some(
				(row) => row.id !== id && windowsOverlap(row, next),
			);
			if (clash) throw new TaxTypeOverlapError();
		}
		const row = await this.repo.updateTaxType(ctx.organizationId, id, patch);
		if (!row) throw new TaxTypeNotFoundError();
		return row;
	}

	/**
	 * Soft deletes a rate row. Refused while any module still references the
	 * tax type (recaps, withholding rows, sale receipts, payments; M10-1), so
	 * history stays readable. A row already in force but never referenced may
	 * still be removed.
	 *
	 * @throws TaxTypeInUseError 409
	 */
	async removeTaxType(id: string, ctx: TTaxActionContext): Promise<void> {
		await this.getTaxType(ctx.organizationId, id);
		const usage = await this.countUsage(ctx.organizationId, [id]);
		if ((usage.get(id) ?? 0) > 0) throw new TaxTypeInUseError();
		const removed = await this.repo.softDeleteTaxType(ctx.organizationId, id);
		if (!removed) throw new TaxTypeNotFoundError();
	}

	/**
	 * Resolves the rate that applies to `code` on `date`. Deny by default: no
	 * covering active row means an error, never a silent zero.
	 *
	 * @throws TaxRateNotFoundError 422
	 */
	async resolveRate(
		organizationId: string,
		code: string,
		date: string,
	): Promise<TTaxSelect> {
		const rows = await this.repo.findTaxTypesByCode(organizationId, code);
		const active = rows.filter((row) => row.isActive);
		const row = pickEffectiveRow(active, date);
		if (!row) throw new TaxRateNotFoundError();
		return row;
	}

	/**
	 * Previews the tax on a base for a tax type on a date. Read-only: nothing is
	 * stored. Used by the record form before the user saves.
	 */
	async previewTax(
		organizationId: string,
		input: { taxTypeId: string; taxableBase: number; date: string },
	): Promise<{ taxAmount: number; rate: string; effectiveFrom: string }> {
		const type = await this.getTaxType(organizationId, input.taxTypeId);
		const rate = await this.resolveRate(organizationId, type.code, input.date);
		return {
			taxAmount: computeTaxAmountMinor(input.taxableBase, rate.rate),
			rate: rate.rate,
			effectiveFrom: rate.effectiveFrom,
		};
	}

	/* -------------------------------------------------------------- *
	 * Tax records (period working papers)
	 * -------------------------------------------------------------- */

	/** Fetches one page of the tenant's tax records, optionally by period. */
	async listTaxRecords(
		request: TTaxRecordPaginationRequest,
	): Promise<TPaginationResult<TTaxRecordSelect>> {
		return this.repo.paginateTaxRecords(request);
	}

	async getTaxRecord(organizationId: string, id: string): Promise<TTaxRecordSelect> {
		const row = await this.repo.findTaxRecordById(organizationId, id);
		if (!row) throw new TaxRecordNotFoundError();
		return row;
	}

	/**
	 * Tax on a base at the rate of the record's tax code effective on `date`
	 * (OC2). Deny by default: no covering rate is an error, never a zero.
	 *
	 * @throws TaxRateNotFoundError 422
	 */
	private async computeTaxAmount(
		organizationId: string,
		code: string,
		taxableBase: number,
		date: string,
	): Promise<number> {
		const rate = await this.resolveRate(organizationId, code, date);
		return computeTaxAmountMinor(taxableBase, rate.rate);
	}

	/**
	 * Creates a draft recap for one tax type and period. The tax amount is
	 * always computed as base × the rate effective on `rateDate` (default: the
	 * first day of the period), half-up to the rupiah (OC2). A tax amount sent
	 * by the caller is ignored.
	 *
	 * @throws TaxTypeNotFoundError 404
	 * @throws TaxRecordPeriodTakenError 409
	 * @throws TaxRateNotFoundError 422 when no rate covers the date
	 */
	async createTaxRecord(
		input: TCreateTaxRecordInput,
		ctx: TTaxActionContext,
	): Promise<TTaxRecordSelect> {
		const type = await this.getTaxType(ctx.organizationId, input.taxTypeId);
		const taken = await this.repo.findTaxRecordByPeriod(
			ctx.organizationId,
			input.taxTypeId,
			input.periodYear,
			input.periodMonth,
		);
		if (taken) throw new TaxRecordPeriodTakenError();

		const taxAmount = await this.computeTaxAmount(
			ctx.organizationId,
			type.code,
			input.taxableBase,
			input.rateDate ?? periodStartDate(input.periodYear, input.periodMonth),
		);

		return this.repo.insertTaxRecord({
			organizationId: ctx.organizationId,
			code: recordCode(input.periodYear, input.periodMonth),
			taxTypeId: input.taxTypeId,
			periodYear: input.periodYear,
			periodMonth: input.periodMonth,
			taxableBase: input.taxableBase,
			taxAmount,
			notes: input.notes ?? null,
		});
	}

	/**
	 * Edits the base and notes of a draft record. Only draft records are
	 * editable; anything past draft changes through a correction instead.
	 *
	 * @remarks
	 * OC2 (M10-2): a new base recomputes the tax as base × the rate of the
	 * record's tax code effective on the first day of its period, half-up to the
	 * rupiah. A tax amount sent by the caller is ignored; a notes-only edit
	 * keeps the stored amount. A patch left empty writes nothing and returns
	 * the record as it is.
	 *
	 * @throws TaxRecordNotFoundError 404
	 * @throws TaxRecordLockedError 409
	 * @throws TaxRateNotFoundError 422 when no rate covers the period start
	 */
	async updateDraftTaxRecord(
		id: string,
		patch: Partial<{ taxableBase: number; taxAmount: number; notes: string | null }>,
		ctx: TTaxActionContext,
	): Promise<TTaxRecordSelect> {
		const current = await this.getTaxRecord(ctx.organizationId, id);
		if (current.filingStatus !== 'draft') throw new TaxRecordLockedError();

		const next: Partial<{ taxableBase: number; taxAmount: number; notes: string | null }> = {};
		if (patch.notes !== undefined) next.notes = patch.notes;
		if (patch.taxableBase !== undefined) {
			const type = await this.getTaxType(ctx.organizationId, current.taxTypeId);
			next.taxableBase = patch.taxableBase;
			next.taxAmount = await this.computeTaxAmount(
				ctx.organizationId,
				type.code,
				patch.taxableBase,
				periodStartDate(current.periodYear, current.periodMonth),
			);
		}
		if (Object.keys(next).length === 0) return current;

		const row = await this.repo.updateDraftTaxRecord(ctx.organizationId, id, next);
		if (!row) throw new TaxRecordLockedError();
		return row;
	}

	/**
	 * Moves a record along the working-paper state machine (draft → verified
	 * → filed). Verifying stamps the verifier; filing stamps the filing date.
	 *
	 * @throws TaxTransitionError 409 when the edge is not allowed or lost a race
	 */
	async transitionTaxRecord(
		id: string,
		to: 'verified' | 'filed',
		filedOn: string | null,
		ctx: TTaxActionContext,
	): Promise<TTaxRecordSelect> {
		const current = await this.getTaxRecord(ctx.organizationId, id);
		if (!RECORD_TRANSITIONS[current.filingStatus]?.includes(to)) {
			throw new TaxTransitionError();
		}
		const extra =
			to === 'verified'
				? { verifiedBy: ctx.actorUserId }
				: { filedOn: filedOn ?? new Date().toISOString().slice(0, 10) };
		const row = await this.repo.transitionTaxRecord(
			ctx.organizationId,
			id,
			current.filingStatus,
			to,
			extra,
		);
		if (!row) throw new TaxTransitionError();
		return row;
	}

	/**
	 * Adds a signed correction to a verified, filed, or already corrected
	 * record. The record moves to `corrected`; `tax_amount` is untouched.
	 *
	 * @throws TaxTransitionError 409 when the record is still draft
	 */
	async addCorrection(
		taxRecordId: string,
		input: { amount: number; reason: string; evidenceDocumentId: string | null },
		ctx: TTaxActionContext,
	): Promise<TTaxCorrectionSelect> {
		const current = await this.getTaxRecord(ctx.organizationId, taxRecordId);
		if (!CORRECTABLE_STATUSES.has(current.filingStatus)) {
			throw new TaxTransitionError();
		}
		const correction = await this.repo.insertCorrection({
			organizationId: ctx.organizationId,
			taxRecordId,
			amount: input.amount,
			reason: input.reason,
			evidenceDocumentId: input.evidenceDocumentId,
			createdBy: ctx.actorUserId,
		});
		if (current.filingStatus !== 'corrected') {
			await this.repo.transitionTaxRecord(
				ctx.organizationId,
				taxRecordId,
				current.filingStatus,
				'corrected',
				{},
			);
		}
		return correction;
	}

	async listCorrections(
		organizationId: string,
		taxRecordId: string,
	): Promise<TTaxCorrectionSelect[]> {
		await this.getTaxRecord(organizationId, taxRecordId);
		return this.repo.listCorrections(organizationId, taxRecordId);
	}

	/**
	 * Recap for a period: each record with its corrections summed, the net
	 * payable (`tax_amount` + corrections), and since ERP-0259 (M10-11, KF-T1)
	 * what was paid, what remains and the deposits behind it.
	 *
	 * @remarks
	 * Owed = net payable; paid = sum of posted deposits; remaining = owed -
	 * paid. `paymentStatus` is `paid` when nothing remains of a positive owed
	 * amount, `partial` when part is paid, `unpaid` otherwise, and
	 * `not_payable` for kinds that are never deposited (PPN input, other).
	 * Deposits made before ERP-0259 have no row and are not counted.
	 */
	async recap(
		organizationId: string,
		year: number,
		month: number,
	): Promise<{
		lines: TRecapLine[];
		totalNetPayable: number;
		totalPaid: number;
		totalRemaining: number;
	}> {
		const rows = await this.repo.recapForPeriod(organizationId, year, month);
		const ids = rows.map((row) => row.taxRecordId);
		const [paidByRecord, payments] = await Promise.all([
			this.repo.sumPostedTaxPayments(organizationId, ids),
			this.repo.listTaxPayments(organizationId, ids),
		]);
		const lines = rows.map((row): TRecapLine => {
			const netPayable = row.taxAmount + row.correctionTotal;
			const paid = paidByRecord.get(row.taxRecordId) ?? 0;
			const payable = row.taxKind !== null && PAYABLE_KINDS.has(row.taxKind);
			const remaining = payable ? netPayable - paid : 0;
			return {
				...row,
				netPayable,
				paid,
				remaining,
				paymentStatus: !payable
					? 'not_payable'
					: netPayable > 0 && remaining <= 0
						? 'paid'
						: paid > 0
							? 'partial'
							: 'unpaid',
				payments: payments
					.filter((payment) => payment.taxRecordId === row.taxRecordId)
					.map((payment) => ({
						id: payment.id,
						amount: payment.amount,
						paymentDate: payment.paymentDate,
						reference: payment.reference,
						status: payment.status,
						reversalReason: payment.reversalReason,
						cashBankTransactionId: payment.cashBankTransactionId,
					})),
			};
		});
		return {
			lines,
			totalNetPayable: lines.reduce((sum, line) => sum + line.netPayable, 0),
			totalPaid: lines.reduce((sum, line) => sum + line.paid, 0),
			totalRemaining: lines.reduce((sum, line) => sum + line.remaining, 0),
		};
	}

	/* -------------------------------------------------------------- *
	 * Withholding
	 * -------------------------------------------------------------- */

	/**
	 * One page of withholding rows, optionally of one direction (ERP-0258).
	 *
	 * @remarks
	 * A customer's bukti potong (`counterparty_type = customer`) carries the
	 * customer id; its name is read through the customer contract, once per
	 * distinct id on the page. A supplier payment's row (`counterparty_type =
	 * supplier`) is named through the supplier contract the same way
	 * (M10-9-F3). Other rows keep their free-text counterparty.
	 */
	async listWithholding(
		request: TWithholdingPaginationRequest,
	): Promise<TPaginationResult<TWithholdingView>> {
		const page = await this.repo.paginateWithholding(request);
		const customerIds = [
			...new Set(
				page.data
					.filter((row) => row.counterpartyType === CUSTOMER_COUNTERPARTY && row.counterpartyId)
					.map((row) => row.counterpartyId as string),
			),
		];
		const names = new Map<string, string>();
		if (this.customers && customerIds.length) {
			const snapshots = await Promise.all(customerIds.map((id) => this.customers!.getSnapshot({ customerId: id })));
			customerIds.forEach((id, index) => {
				const name = snapshots[index]?.name;
				if (name) names.set(id, name);
			});
		}
		const supplierIds = [
			...new Set(
				page.data
					.filter((row) => row.counterpartyType === SUPPLIER_COUNTERPARTY && row.counterpartyId)
					.map((row) => row.counterpartyId as string),
			),
		];
		const supplierNames = new Map<string, string>();
		if (this.suppliers && supplierIds.length) {
			const found = await Promise.all(supplierIds.map((id) => this.suppliers!.findCompanyName(id)));
			supplierIds.forEach((id, index) => {
				const name = found[index];
				if (name) supplierNames.set(id, name);
			});
		}
		const nameOf = (row: TWithholdingTaxRecordSelect): string | null => {
			if (row.counterpartyType === CUSTOMER_COUNTERPARTY) return names.get(row.counterpartyId ?? '') ?? null;
			if (row.counterpartyType === SUPPLIER_COUNTERPARTY && row.counterpartyId) return supplierNames.get(row.counterpartyId) ?? null;
			return row.counterpartyType;
		};
		return {
			...page,
			data: page.data.map((row) => ({ ...row, counterpartyName: nameOf(row) })),
		};
	}

	async getWithholding(
		organizationId: string,
		id: string,
	): Promise<TWithholdingTaxRecordSelect> {
		const row = await this.repo.findWithholdingById(organizationId, id);
		if (!row) throw new WithholdingNotFoundError();
		return row;
	}

	/**
	 * Records withholding collected on a payment. Counterparty is free text
	 * with no cross-module validation (D11).
	 *
	 * @remarks
	 * M10-3 (OC3): the bupot period defaults to the month of `transactionDate`,
	 * or to the current Asia/Jakarta month when no date is given. An explicit
	 * period (both parts; the contract rejects half a period) always wins, so
	 * finance can correct it by hand. Without a period the row would never
	 * reach a Coretax export, which filters on it.
	 *
	 * @throws TaxTypeNotFoundError 404
	 */
	async createWithholding(
		input: {
			code: string;
			taxTypeId: string;
			counterpartyType: string | null;
			counterpartyId: string | null;
			baseAmount: number;
			taxAmount: number;
			transactionDate: string | null;
			periodYear: number | null;
			periodMonth: number | null;
		} & Partial<TWithholdingReferenceFields>,
		ctx: TTaxActionContext,
	): Promise<TWithholdingTaxRecordSelect> {
		await this.getTaxType(ctx.organizationId, input.taxTypeId);
		const period =
			input.periodYear != null && input.periodMonth != null
				? { periodYear: input.periodYear, periodMonth: input.periodMonth }
				: withholdingPeriodOf(input.transactionDate);
		return this.repo.insertWithholding({
			...input,
			...period,
			organizationId: ctx.organizationId,
		});
	}

	/**
	 * Edits a withholding row. Only `recorded` rows are editable; later states
	 * are money already moved and change only through a transition.
	 *
	 * @remarks
	 * M10-3 (OC3): a new `transactionDate` sent without a period re-derives the
	 * period from that date; an explicit period always wins. A legacy row with
	 * no period gets one on its next edit.
	 *
	 * @throws WithholdingNotFoundError 404
	 * @throws WithholdingLockedError 409
	 */
	async updateWithholding(
		id: string,
		patch: Partial<{
			counterpartyType: string | null;
			counterpartyId: string | null;
			baseAmount: number;
			taxAmount: number;
			transactionDate: string | null;
			periodYear: number;
			periodMonth: number;
			withholdingSlipNumber: string | null;
		}> &
			Partial<TWithholdingReferenceFields>,
		ctx: TTaxActionContext,
	): Promise<TWithholdingTaxRecordSelect> {
		const current = await this.getWithholding(ctx.organizationId, id);
		if (current.status !== 'recorded') throw new WithholdingLockedError();
		// ERP-0258: a customer's PPh 23 is the 1-1820 line of the receipt journal.
		if (
			current.direction === 'withheld_from_us' &&
			patch.taxAmount !== undefined &&
			patch.taxAmount !== current.taxAmount
		) {
			throw new WithholdingCreditAmountLockedError();
		}
		const explicitPeriod = patch.periodYear != null && patch.periodMonth != null;
		const effective = { ...patch };
		if (!explicitPeriod) {
			delete effective.periodYear;
			delete effective.periodMonth;
			if (patch.transactionDate !== undefined) {
				Object.assign(effective, withholdingPeriodOf(patch.transactionDate));
			} else if (current.periodYear == null || current.periodMonth == null) {
				Object.assign(effective, withholdingPeriodOf(current.transactionDate));
			}
		}
		const row = await this.repo.updateRecordedWithholding(ctx.organizationId, id, effective);
		if (!row) throw new WithholdingLockedError();
		return row;
	}

	/**
	 * @throws WithholdingTransitionError 409 when the edge is not allowed
	 */
	async transitionWithholding(
		id: string,
		to: 'verified' | 'paid' | 'reversed',
		ctx: TTaxActionContext,
	): Promise<TWithholdingTaxRecordSelect> {
		const current = await this.getWithholding(ctx.organizationId, id);
		if (!WITHHOLDING_TRANSITIONS[current.status]?.includes(to)) {
			throw new WithholdingTransitionError();
		}
		// ERP-0258: we never pay the PPh 23 a customer withheld; it is our credit.
		if (current.direction === 'withheld_from_us' && to === 'paid') {
			throw new WithholdingTransitionError();
		}
		const row = await this.repo.transitionWithholding(
			ctx.organizationId,
			id,
			current.status,
			to,
		);
		if (!row) throw new WithholdingTransitionError();
		return row;
	}

}

/**
 * Bupot period of a withholding row (M10-3, OC3): the year and month of the
 * transaction date, which is already an Asia/Jakarta calendar date. Without a
 * date, the current Asia/Jakarta month, so 31 Jan 23:00 WIB (16:00 UTC) is
 * still January and 1 Feb 00:30 WIB (31 Jan 17:30 UTC) is already February.
 */
export function withholdingPeriodOf(
	transactionDate: string | null,
	now: Date | number = Date.now(),
): { periodYear: number; periodMonth: number } {
	const [year, month] = (transactionDate ?? businessDateOf(now)).split('-').map(Number);
	return { periodYear: year, periodMonth: month };
}

/**
 * Working-paper code: period plus a random 8-hex suffix. Rate rows of the same
 * tax code get different `tax_type_id`s, so a code built from the tax code
 * would collide on `tax_records_org_code_uq` for the same period. The index
 * remains the real uniqueness guard.
 */
function recordCode(year: number, month: number): string {
	const period = `${year}${String(month).padStart(2, '0')}`;
	const random = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
	return `TR-${period}-${random}`.toUpperCase();
}
