import type { TAssetDepreciationSelect } from '@drizzle/schemas/finance.schema';
import type { TPaginationResult } from '@ims-erp/common';
import { inject, injectable } from 'tsyringe';
import { DEPRECIATION_REPOSITORY_TOKEN } from '../constants/di';
import type {
	IDepreciationRepository,
	TDepreciationPaginationRequest,
} from '../contracts/depreciation.repository.interface';

/**
 * Read side of the depreciation entries of item units (ADR-0024 Q15): finance
 * owns the entries, inventory owns the valuation.
 *
 * @remarks
 * One path only (M06-14, KF-A1): entries are written exclusively by the
 * monthly run in {@link FixedAssetService.runMonth}, which moves the item's
 * book value and posts the journal in one transaction. The former manual
 * entry (`POST /finance/depreciations`) lowered the book value without a
 * journal and made the run skip the asset, so it was removed.
 */
@injectable()
export class DepreciationService {
	constructor(
		@inject(DEPRECIATION_REPOSITORY_TOKEN)
		private readonly depreciations: Pick<IDepreciationRepository, 'paginate'>,
	) {}

	/** Fetches one page of depreciation entries, optionally of one item. */
	list(
		request: TDepreciationPaginationRequest,
	): Promise<TPaginationResult<TAssetDepreciationSelect>> {
		return this.depreciations.paginate(request);
	}
}
