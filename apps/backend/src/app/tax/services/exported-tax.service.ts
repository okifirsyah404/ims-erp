import type { TTx } from '@drizzle/types';
import { inject, injectable } from 'tsyringe';
import { CORETAX_EXPORT_SERVICE_TOKEN, PPH21_TABLE_SERVICE_TOKEN, TAX_NUMBERING_SERVICE_TOKEN, TAX_REPOSITORY_TOKEN } from '../constants/di';
import type { TCoretaxBp21 } from '../utils/coretax-xml';
import type { CoretaxExportService } from './coretax-export.service';

export type { TCoretaxBp21 } from '../utils/coretax-xml';
import type { TTaxRepository, TWithholdingReferenceFields } from '../contracts/tax.repository.interface';
import type { TPph21Tables } from '../utils/pph21';
import { TaxRateNotFoundError } from '../errors/tax.errors';
import { baseFromTaxMinor } from '../utils/tax-math';
import type { Pph21TableService } from './pph21-table.service';
import { WITHHOLDING_CUSTOMER_COUNTERPARTY } from '@drizzle/schemas/tax.schema';
import type { TaxNumberingService } from './tax-numbering.service';

export type { TPph21Tables } from '../utils/pph21';
export { annualPph21, applyRate, ptkpFor, terRateFor } from '../utils/pph21';

/** What another module may read about a tax rate row. */
export type TTaxSnapshot = { id: string; code: string; taxType: string; rate: string };

/**
 * The tax module's contract for other modules (ERP-0140).
 *
 * @remarks
 * Payment validates a withholding's tax and records it here inside its own
 * execute transaction; finance reverses it when an executed payment is
 * voided. Sale records a customer's PPh 23 bukti potong here when a receipt
 * posts and reverses it when the receipt is voided (ERP-0258). Nothing else
 * may write `tax.withholding_tax_records`.
 */
@injectable()
export class ExportedTaxService {
	constructor(
		@inject(TAX_REPOSITORY_TOKEN)
		private readonly repo: Pick<TTaxRepository, 'findTaxTypeById' | 'findTaxTypesByCode' | 'insertWithholding' | 'reverseWithholdingBySource'>,
		@inject(TAX_NUMBERING_SERVICE_TOKEN) private readonly numbering: Pick<TaxNumberingService, 'next'>,
		/** ERP-0138: PPh 21 tables for payroll; optional so older callers need not wire it. */
		@inject(PPH21_TABLE_SERVICE_TOKEN) private readonly pph21?: Pick<Pph21TableService, 'tables'>,
		/** ERP-0138: the BP21 file for payroll. */
		@inject(CORETAX_EXPORT_SERVICE_TOKEN) private readonly coretax?: Pick<CoretaxExportService, 'bp21Xml'>,
	) {}

	/** Coretax BP21 XML of a payroll month (format unverified, ERP-0138). */
	bp21Xml(rows: readonly TCoretaxBp21[]): Promise<string> {
		if (!this.coretax) throw new Error('Coretax export is not wired');
		return this.coretax.bp21Xml(rows);
	}

	/** The PPh 21 tables in force on a business date (payroll, ERP-0138). */
	pph21Tables(date: string): Promise<TPph21Tables> {
		if (!this.pph21) throw new Error('PPh 21 tables are not wired');
		return this.pph21.tables(date);
	}

	async findTax(organizationId: string, id: string): Promise<TTaxSnapshot | null> {
		const row = await this.repo.findTaxTypeById(organizationId, id);
		return row ? { id: row.id, code: row.code, taxType: row.taxType, rate: row.rate } : null;
	}

	/**
	 * The live rate row of one tax code in force on a business date (B-33: the
	 * PPh 23 a customer withheld on a receipt), or null when none covers it.
	 */
	async taxInForce(organizationId: string, code: string, date: string): Promise<TTaxSnapshot | null> {
		const rows = await this.repo.findTaxTypesByCode(organizationId, code);
		const live = rows.filter((item) => item.isActive && item.effectiveFrom <= date && (!item.effectiveTo || item.effectiveTo >= date));
		const row = live[live.length - 1];
		return row ? { id: row.id, code: row.code, taxType: row.taxType, rate: row.rate } : null;
	}

	async recordWithholding(
		tx: TTx,
		input: {
			organizationId: string;
			taxTypeId: string;
			counterpartyType: string | null;
			counterpartyId: string | null;
			counterpartyTaxId: string | null;
			baseAmount: number;
			taxAmount: number;
			transactionDate: string;
			taxObjectCode: string | null;
			sourceModule: string;
			sourceId: string;
		} & Partial<TWithholdingReferenceFields>,
	): Promise<void> {
		const [year, month] = input.transactionDate.split('-').map(Number);
		const code = await this.numbering.next('withholding_tax_record', {
			date: new Date(`${input.transactionDate}T12:00:00+07:00`),
			tx,
		});
		await this.repo.insertWithholding({ ...input, code, periodYear: year, periodMonth: month }, tx);
	}

	/**
	 * Records the bukti potong of PPh 23 a customer withheld on a receipt as
	 * our tax credit (ERP-0258, M09-17/M10-13), inside the receipt transaction.
	 *
	 * @remarks
	 * PPh 23 here is tax on OUR service income: the customer withholds it when
	 * paying our invoice and hands us the bukti potong, which we credit
	 * (PPh 23 Dibayar Dimuka 1-1820, the receipt journal line). It is not the
	 * PPh 21 of employees (payroll). The row is `withheld_from_us`, never
	 * exported to Coretax and never `paid`; the DPP is the withheld amount at
	 * the receipt's rate. Voiding the receipt reverses it
	 * ({@link reverseWithholdingBySource} with `sale`).
	 *
	 * @throws TaxRateNotFoundError when the receipt carries no PPh 23 rate
	 */
	async recordCustomerWithholding(
		tx: TTx,
		input: {
			organizationId: string;
			/** The PPh 23 rate row the receipt copied (`sale.receipts.withholding_tax_id`). */
			taxTypeId: string | null;
			customerId: string | null;
			receiptId: string;
			receivedDate: string;
			taxAmount: number;
			withholdingSlipNumber: string | null;
		},
	): Promise<void> {
		const tax = input.taxTypeId ? await this.repo.findTaxTypeById(input.organizationId, input.taxTypeId) : null;
		if (!tax) throw new TaxRateNotFoundError();
		const [year, month] = input.receivedDate.split('-').map(Number);
		const code = await this.numbering.next('withholding_tax_record', {
			date: new Date(`${input.receivedDate}T12:00:00+07:00`),
			tx,
		});
		await this.repo.insertWithholding(
			{
				organizationId: input.organizationId,
				code,
				taxTypeId: tax.id,
				direction: 'withheld_from_us',
				counterpartyType: WITHHOLDING_CUSTOMER_COUNTERPARTY,
				counterpartyId: input.customerId,
				baseAmount: baseFromTaxMinor(input.taxAmount, tax.rate),
				taxAmount: input.taxAmount,
				transactionDate: input.receivedDate,
				periodYear: year,
				periodMonth: month,
				withholdingSlipNumber: input.withholdingSlipNumber,
				sourceModule: 'sale',
				sourceId: input.receiptId,
			},
			tx,
		);
	}

	reverseWithholdingBySource(tx: TTx, organizationId: string, sourceModule: string, sourceId: string): Promise<void> {
		return this.repo.reverseWithholdingBySource(organizationId, sourceModule, sourceId, tx);
	}
}
