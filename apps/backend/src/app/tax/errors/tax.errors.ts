/**
 * Tax domain errors (error keys keep their ccounting. prefix so locale bundles stay unchanged).
 *
 * @remarks
 * Each extends {@link AppError}, so the shared `onError` arm in
 * `@http/plugin` maps it. Keys resolve through `@providers/i18n/translator`,
 * so this module owns no English prose for clients.
 */
import { AppError } from '@http/errors';

export class TaxTypeNotFoundError extends AppError {
	constructor() {
		super(404, 'accounting.taxTypeNotFound', 'Tax type not found');
	}
}

/** A new or re-dated tax row would overlap another row with the same code. */
export class TaxTypeOverlapError extends AppError {
	constructor() {
		super(
			409,
			'accounting.taxTypeOverlap',
			'Effective period overlaps an existing rate for this tax code',
		);
	}
}

/** The tax type still has recap or withholding records and cannot be removed. */
export class TaxTypeInUseError extends AppError {
	constructor() {
		super(409, 'accounting.taxTypeInUse', 'Tax type is still in use');
	}
}

/**
 * The rate, base or inclusive flag of a row that is already in force or
 * referenced was changed (M10-1). A rate change is a new row with a new
 * start date (D7).
 */
export class TaxTypeLockedError extends AppError {
	constructor() {
		super(
			409,
			'accounting.taxTypeLocked',
			'This rate is already in force or in use; add a new rate row with a new start date',
		);
	}
}

/** No active rate covers the date for this tax code. */
export class TaxRateNotFoundError extends AppError {
	constructor() {
		super(
			422,
			'accounting.taxRateNotFound',
			'No active tax rate covers this date',
		);
	}
}

export class TaxRecordNotFoundError extends AppError {
	constructor() {
		super(404, 'accounting.taxRecordNotFound', 'Tax record not found');
	}
}

/** A recap already exists for this tax type and period. */
export class TaxRecordPeriodTakenError extends AppError {
	constructor() {
		super(
			409,
			'accounting.taxRecordPeriodTaken',
			'A tax record already exists for this type and period',
		);
	}
}

/** Only draft records accept edits of their amounts. */
export class TaxRecordLockedError extends AppError {
	constructor() {
		super(
			409,
			'accounting.taxRecordLocked',
			'Tax record is no longer editable',
		);
	}
}

/** A status change the state machine does not allow, or a lost race. */
export class TaxTransitionError extends AppError {
	constructor() {
		super(
			409,
			'accounting.taxTransition',
			'That status change is not allowed for this record',
		);
	}
}

export class WithholdingNotFoundError extends AppError {
	constructor() {
		super(
			404,
			'accounting.withholdingNotFound',
			'Withholding record not found',
		);
	}
}

/** Withholding rows are editable only while `recorded`. */
export class WithholdingLockedError extends AppError {
	constructor() {
		super(
			409,
			'accounting.withholdingLocked',
			'Withholding record is no longer editable',
		);
	}
}

export class WithholdingTransitionError extends AppError {
	constructor() {
		super(
			409,
			'accounting.withholdingTransition',
			'That status change is not allowed for this withholding record',
		);
	}
}

/**
 * ERP-0258 (M10-13): the amount of a customer's bukti potong is the PPh 23
 * line of the receipt journal (1-1820); it changes only by voiding the receipt.
 */
export class WithholdingCreditAmountLockedError extends AppError {
	constructor() {
		super(
			409,
			'accounting.withholdingCreditAmountLocked',
			'The PPh 23 a customer withheld comes from the receipt and its journal; void the receipt to change the amount',
		);
	}
}

/** ERP-0258: a customer's bukti potong is our credit, not a Coretax upload of ours. */
export class WithholdingCreditNotExportableError extends AppError {
	constructor() {
		super(
			409,
			'accounting.withholdingCreditNotExportable',
			"A customer's bukti potong is our tax credit: it is not exported to Coretax",
		);
	}
}

/** ERP-0259 (M10-11): only a verified or filed recap is paid to the state. */
export class TaxPaymentRecordNotPayableError extends AppError {
	constructor() {
		super(409, 'accounting.taxPaymentRecordNotPayable', 'Verify the tax record before paying it; a draft is not final');
	}
}

/** ERP-0259: PPN input and "other" taxes are not deposited to the state. */
export class TaxPaymentKindNotPayableError extends AppError {
	constructor() {
		super(409, 'accounting.taxPaymentKindNotPayable', 'This tax kind is not paid to the state (PPN input or other)');
	}
}

/** ERP-0259: a deposit never exceeds what is still owed for the period. */
export class TaxPaymentExceedsRemainingError extends AppError {
	constructor(remaining: number) {
		super(422, 'accounting.taxPaymentExceedsRemaining', 'The amount is more than the remaining tax of this period', {
			remaining,
		});
	}
}

export class TaxPaymentNotFoundError extends AppError {
	constructor() {
		super(404, 'accounting.taxPaymentNotFound', 'Tax payment not found');
	}
}

/** ERP-0259: a cancelled deposit stays cancelled. */
export class TaxPaymentAlreadyReversedError extends AppError {
	constructor() {
		super(409, 'accounting.taxPaymentAlreadyReversed', 'This tax payment is already cancelled');
	}
}

/** A TER import file was rejected before its rows were read (ERP-0138). */
export class TerImportFileError extends AppError {
	constructor(kind: 'type' | 'size' | 'empty' | 'tooMany') {
		const messages = {
			type: 'Upload a .csv file',
			size: 'The file is larger than 1 MB',
			empty: 'The file has no data rows',
			tooMany: 'The file has more than 2000 rows',
		};
		super(422, `accounting.terImport.${kind}` as const, messages[kind]);
	}
}
