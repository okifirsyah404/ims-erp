import type {
	TTaxCorrectionSelect,
	TTaxPaymentSelect,
	TTaxRecordSelect,
	TTaxSelect,
	TWithholdingDirection,
	TWithholdingTaxRecordSelect,
} from '@drizzle/schemas/tax.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';

/**
 * Coretax reference document of a withholding row (ERP-0257, M10-9). Null
 * fields fall back in the export (PaymentProof, record code, transaction date).
 */
export type TWithholdingReferenceFields = {
	referenceDocumentType: string | null;
	referenceDocumentNumber: string | null;
	referenceDocumentDate: string | null;
};

/**
 * Page settings plus the tenant of a tax listing.
 *
 * @remarks
 * Every tax listing is tenant-scoped, so `organizationId` is required here
 * rather than passed positionally.
 */
export type TTaxPaginationRequest = TPaginationRequest & {
	organizationId: string;
};

/**
 * The editable fields of a tax rate row (M10-1). Code, kind and start date are
 * the row's identity; rate, base and inclusive flag change only while the row
 * is unlocked (see `TaxService.updateTaxType`).
 */
export type TTaxTypePatch = Partial<{
	name: string;
	isActive: boolean;
	effectiveTo: string | null;
	rate: string;
	baseType: string;
	isInclusive: boolean;
}>;

/**
 * Page settings, tenant and the direction filter of the withholding listing
 * (ERP-0258): omitted lists both directions.
 */
export type TWithholdingPaginationRequest = TTaxPaginationRequest & {
	direction?: TWithholdingDirection;
};

/** Page settings, tenant and the period filters of the tax-record listing. */
export type TTaxRecordPaginationRequest = TTaxPaginationRequest & {
	year?: number;
	month?: number;
};

/**
 * Data-access contract for the tax slice of the accounting module.
 *
 * @remarks
 * Every method takes `organizationId` and filters by it. Soft-deleted rows
 * are excluded everywhere except where noted.
 */
export type TTaxRepository = {
	/** Lists the tenant's tax rows for one code, oldest effective date first. */
	findTaxTypesByCode(
		organizationId: string,
		code: string,
	): Promise<TTaxSelect[]>;

	/** Fetches one page of the tenant's tax type rows, active or not. */
	paginateTaxTypes(
		request: TTaxPaginationRequest,
	): Promise<TPaginationResult<TTaxSelect>>;

	findTaxTypeById(
		organizationId: string,
		id: string,
	): Promise<TTaxSelect | null>;

	insertTaxType(row: {
		organizationId: string;
		code: string;
		name: string;
		taxType: string;
		rate: string;
		baseType: string;
		isInclusive: boolean;
		effectiveFrom: string;
		effectiveTo: string | null;
		isActive: boolean;
	}): Promise<TTaxSelect>;

	updateTaxType(
		organizationId: string,
		id: string,
		patch: TTaxTypePatch,
	): Promise<TTaxSelect | null>;

	/** Soft delete. Returns `false` when the row is absent or foreign. */
	softDeleteTaxType(organizationId: string, id: string): Promise<boolean>;

	/**
	 * Live recaps plus withholding rows per tax type, for a batch of ids (M10-1).
	 * Ids with no reference are absent from the map.
	 */
	countReferencesByTaxTypeIds(
		organizationId: string,
		taxTypeIds: readonly string[],
	): Promise<Map<string, number>>;

	paginateTaxRecords(
		request: TTaxRecordPaginationRequest,
	): Promise<TPaginationResult<TTaxRecordSelect>>;

	findTaxRecordById(
		organizationId: string,
		id: string,
	): Promise<TTaxRecordSelect | null>;

	findTaxRecordByPeriod(
		organizationId: string,
		taxTypeId: string,
		year: number,
		month: number,
	): Promise<TTaxRecordSelect | null>;

	insertTaxRecord(row: {
		organizationId: string;
		code: string;
		taxTypeId: string;
		periodYear: number;
		periodMonth: number;
		taxableBase: number;
		taxAmount: number;
		notes: string | null;
	}): Promise<TTaxRecordSelect>;

	/**
	 * Updates amounts and notes while the record is in `draft`. Conditional on
	 * the status, so a concurrent transition cannot be overwritten.
	 */
	updateDraftTaxRecord(
		organizationId: string,
		id: string,
		patch: Partial<{ taxableBase: number; taxAmount: number; notes: string | null }>,
	): Promise<TTaxRecordSelect | null>;

	/** Race-safe status change: applies only when the row is still in `from`. */
	transitionTaxRecord(
		organizationId: string,
		id: string,
		from: string,
		to: string,
		extra: { verifiedBy?: string | null; filedOn?: string | null },
	): Promise<TTaxRecordSelect | null>;

	listCorrections(
		organizationId: string,
		taxRecordId: string,
	): Promise<TTaxCorrectionSelect[]>;

	insertCorrection(row: {
		organizationId: string;
		taxRecordId: string;
		amount: number;
		reason: string;
		evidenceDocumentId: string | null;
		createdBy: string;
	}): Promise<TTaxCorrectionSelect>;

	/** Recap totals for one period, grouped per tax type, with corrections summed. */
	recapForPeriod(
		organizationId: string,
		year: number,
		month: number,
	): Promise<
		Array<{
			taxRecordId: string;
			taxTypeId: string;
			code: string;
			taxableBase: number;
			taxAmount: number;
			correctionTotal: number;
			filingStatus: string;
			/** Code and kind of the tax type (ERP-0259); null only for a dangling type. */
			taxCode: string | null;
			taxKind: string | null;
		}>
	>;

	paginateWithholding(
		request: TWithholdingPaginationRequest,
	): Promise<TPaginationResult<TWithholdingTaxRecordSelect>>;

	findWithholdingById(
		organizationId: string,
		id: string,
	): Promise<TWithholdingTaxRecordSelect | null>;

	insertWithholding(
		row: {
			organizationId: string;
			code: string;
			taxTypeId: string;
			counterpartyType: string | null;
			counterpartyId: string | null;
			baseAmount: number;
			taxAmount: number;
			transactionDate: string | null;
			periodYear: number | null;
			periodMonth: number | null;
			taxObjectCode?: string | null;
			counterpartyTaxId?: string | null;
			sourceModule?: string | null;
			sourceId?: string | null;
			/** ERP-0258: omitted is `withheld_by_us` (column default). */
			direction?: TWithholdingDirection;
			withholdingSlipNumber?: string | null;
		} & Partial<TWithholdingReferenceFields>,
		tx?: unknown,
	): Promise<TWithholdingTaxRecordSelect>;
	/**
	 * Live, non-reversed rows we withheld in a tax period (Coretax export). A
	 * customer's bukti potong (`withheld_from_us`) is never exported (ERP-0258).
	 */
	listWithholdingsForPeriod(organizationId: string, year: number, month: number): Promise<TWithholdingTaxRecordSelect[]>;
	/** Bukti-potong data and Coretax status; any status but reversed (ERP-0140). */
	updateWithholdingCoretax(
		organizationId: string,
		id: string,
		patch: Partial<{
			coretaxStatus: string;
			withholdingSlipNumber: string | null;
			counterpartyTaxId: string | null;
			taxObjectCode: string | null;
		}>,
	): Promise<TWithholdingTaxRecordSelect | null>;
	/** Reverses the live withholding a source document produced (ERP-0140). */
	reverseWithholdingBySource(
		organizationId: string,
		sourceModule: string,
		sourceId: string,
		tx?: unknown,
	): Promise<void>;

	/** Edits a withholding row only while it is still `recorded`. */
	updateRecordedWithholding(
		organizationId: string,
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
	): Promise<TWithholdingTaxRecordSelect | null>;

	transitionWithholding(
		organizationId: string,
		id: string,
		from: string,
		to: string,
	): Promise<TWithholdingTaxRecordSelect | null>;

	/* ---------------- tax payments (ERP-0259, M10-11) ---------------- */

	/** The recap row locked for update, with its tax type's code and kind. */
	lockTaxRecordForPayment(organizationId: string, id: string, tx: unknown): Promise<TPayableTaxRecord | null>;
	/** Signed sum of the live corrections of one recap. */
	correctionTotal(organizationId: string, taxRecordId: string, tx?: unknown): Promise<number>;
	/** Sum of the posted deposits per recap; recaps without one are absent. */
	sumPostedTaxPayments(organizationId: string, taxRecordIds: string[], tx?: unknown): Promise<Map<string, number>>;
	/** Every deposit (posted and reversed) of these recaps, oldest first. */
	listTaxPayments(organizationId: string, taxRecordIds: string[]): Promise<TTaxPaymentSelect[]>;
	insertTaxPayment(
		row: {
			organizationId: string;
			taxRecordId: string;
			amount: number;
			paymentDate: string;
			reference: string;
			createdBy: string;
		},
		tx: unknown,
	): Promise<TTaxPaymentSelect>;
	/** Links a deposit to the cash/bank movement finance posted for it. */
	setTaxPaymentMovement(organizationId: string, id: string, cashBankTransactionId: string, tx: unknown): Promise<void>;
	/** The deposit locked for update. */
	lockTaxPayment(organizationId: string, id: string, tx: unknown): Promise<TTaxPaymentSelect | null>;
	/** Flips a posted deposit to reversed; null when it is not posted any more. */
	markTaxPaymentReversed(
		organizationId: string,
		id: string,
		patch: { reason: string; reversedBy: string; reversedAt: Date },
		tx: unknown,
	): Promise<TTaxPaymentSelect | null>;
	/**
	 * Our withholdings (`withheld_by_us`) of a tax code and period in
	 * `fromStatuses` move to `to`; returns how many moved.
	 */
	moveWithholdingsOfPeriod(
		organizationId: string,
		filter: { taxCode: string; periodYear: number; periodMonth: number; fromStatuses: readonly string[]; to: string },
		tx: unknown,
	): Promise<number>;
};

/** A recap as a tax payment needs it (ERP-0259). */
export type TPayableTaxRecord = {
	id: string;
	code: string;
	periodYear: number;
	periodMonth: number;
	taxAmount: number;
	filingStatus: string;
	taxCode: string;
	taxKind: string;
};
