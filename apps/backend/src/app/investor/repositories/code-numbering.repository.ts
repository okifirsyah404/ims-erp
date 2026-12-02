import { DRIZZLE_TOKEN } from '@di/provider';
import { investorCodeNumberings } from '@drizzle/schemas/investor.schema';
import { CodeNumberingRepositoryBase } from '@shared/numbering';
import type { BunSQLDatabase } from 'drizzle-orm/bun-sql/postgres';
import { inject, injectable } from 'tsyringe';

/** `investor.code_numberings` (ADR-0033): investor, agreement, fund, period, settlement and report codes. */
@injectable()
export class InvestorCodeNumberingRepository extends CodeNumberingRepositoryBase {
	protected readonly table = investorCodeNumberings;

	constructor(@inject(DRIZZLE_TOKEN) database: BunSQLDatabase) {
		super(database);
	}
}
