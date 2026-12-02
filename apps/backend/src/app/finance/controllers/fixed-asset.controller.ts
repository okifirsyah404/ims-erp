import type { ErpContext } from '@authorization/elysia-auth';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { container } from 'tsyringe';
import { FIXED_ASSET_SERVICE_TOKEN } from '../constants/di';
import {
	capitalizeSchema,
	depreciationRunSchema,
	fiscalGroupSchema,
	fixedAssetFiscalReportQuerySchema,
	fixedAssetItemParamSchema,
} from '../contracts/fixed-asset.contract';
import {
	depreciationRunResultSchema,
	fixedAssetFiscalReportSchema,
	fixedAssetViewSchema,
} from '../contracts/fixed-asset-response.contract';
import type { FixedAssetService, TDepreciationRunResult, TFixedAssetView } from '../services/fixed-asset.service';

/** `/docs` must match what the service returns. */
export type TFixedAssetDocs = [
	AssertDoc<DocFits<TFixedAssetView, typeof fixedAssetViewSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<FixedAssetService['fiscalReport']>>, typeof fixedAssetFiscalReportSchema>>,
	AssertDoc<DocFits<TDepreciationRunResult, typeof depreciationRunResultSchema>>,
];

const POSTING_ERRORS = {
	404: 'No accounting period exists for the date (`accounting.periodNotFound`)',
	409: 'The accounting period of the date is closed or locked (`accounting.periodLocked`)',
	422: 'No active posting rule maps a role the journal needs (`accounting.postingRuleNotFound`)',
};

/**
 * Fixed assets in the GL (`/finance/fixed-assets`, ERP-0145): capitalized
 * books, capitalization, the monthly depreciation run and the fiscal report.
 * Reading uses `asset:read`; anything that posts a journal needs
 * `journal:post`.
 */
export class FixedAssetController {
	static plugin() {
		const service = container.resolve(FIXED_ASSET_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({ organizationId: erp.organizationId, actorUserId: erp.session.user.id });

		return domainPlugin({ name: 'finance-fixed-assets', prefix: '/finance/fixed-assets', tags: ['Finance'], guards: 'erp' })
			.get('', async ({ erp }) => ok(await service.list(erp.organizationId)), {
				erp: { permission: ['asset:read'] },
				detail: routeDoc({
					summary: 'List capitalized fixed assets',
					description:
						'Every fixed asset book of the organization (not paginated) with the valuation of its inventory item: acquisition cost, accumulated depreciation and book value. A disposed asset stays listed with its last valuation.',
					permission: ['asset:read'],
					response: fixedAssetViewSchema.array(),
				}),
			})
			.get(
				'/fiscal-report',
				async ({ query, erp }) => ok(await service.fiscalReport(erp.organizationId, fixedAssetFiscalReportQuerySchema.parse(query).year)),
				{
					erp: { permission: ['asset:read'] },
					detail: routeDoc({
						summary: 'Fiscal depreciation report',
						description:
							'Fiscal (UU PPh Pasal 11) against commercial depreciation of every capitalized asset for one tax year. An asset without a fiscal group has no fiscal figures. A disposed asset is reported up to its disposal year.',
						permission: ['asset:read'],
						query: fixedAssetFiscalReportQuerySchema,
						response: fixedAssetFiscalReportSchema,
					}),
				},
			)
			.post(
				'/depreciation-runs',
				async ({ body, erp }) => {
					const { year, month } = depreciationRunSchema.parse(body);
					return ok(await service.runMonth(ctxOf(erp), year, month));
				},
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Run the monthly depreciation',
						description:
							'The only depreciation path. In one transaction it depreciates every register item for the month (straight line or declining balance, never below salvage), capitalizes first the items that have no book yet, adopts legacy entries of the month that had no journal, and posts ONE journal dated the end of the month (Dr depreciation expense / Cr accumulated depreciation by item kind). Items it cannot depreciate come back in `skipped` with a reason. Running a month again skips items already journalled. Answers the outcome, with `journalEntryId: null` when nothing was depreciated.',
						permission: ['journal:post'],
						body: depreciationRunSchema,
						response: depreciationRunResultSchema,
						errors: POSTING_ERRORS,
					}),
				},
			)
			.post(
				'/:itemId/capitalize',
				async ({ params, body, erp }) => ok(await service.capitalize(ctxOf(erp), fixedAssetItemParamSchema.parse(params).itemId, capitalizeSchema.parse(body))),
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Capitalize an inventory item',
						description:
							'Creates the finance book of an inventory item and posts the capitalization journal (Dr fixed asset by item kind / Cr the chosen counterpart account) for its acquisition cost, in one transaction. The item must belong to the organization, have an acquisition cost and not be disposed; the counterpart must be an active, postable account.',
						permission: ['journal:post'],
						params: fixedAssetItemParamSchema,
						body: capitalizeSchema,
						response: fixedAssetViewSchema,
						successDescription: 'The new asset book',
						errors: {
							404: 'The item or the counterpart account does not exist (`assets.assetNotFound`, `accounting.accountNotFound`), or no accounting period exists for the date (`accounting.periodNotFound`)',
							409: 'The item is already capitalized (`accounting.fixedAssetCapitalized`), or the accounting period of the date is closed or locked (`accounting.periodLocked`)',
							422: 'The item needs an acquisition cost, this organization and a live status (`accounting.fixedAssetItemInvalid`), or no active posting rule maps a role the journal needs (`accounting.postingRuleNotFound`)',
						},
					}),
				},
			)
			.patch(
				'/:itemId/fiscal-group',
				async ({ params, body, erp }) =>
					ok(await service.setFiscalGroup(ctxOf(erp), fixedAssetItemParamSchema.parse(params).itemId, fiscalGroupSchema.parse(body).fiscalGroup)),
				{
					erp: { permission: ['journal:post'] },
					detail: routeDoc({
						summary: 'Set the fiscal group of an asset',
						description: 'Sets or clears the fiscal depreciation group of a capitalized asset. It only feeds the fiscal report; no journal is posted.',
						permission: ['journal:post'],
						params: fixedAssetItemParamSchema,
						body: fiscalGroupSchema,
						response: fixedAssetViewSchema,
						errors: { 404: 'The item is not capitalized (`accounting.fixedAssetNotFound`)' },
					}),
				},
			);
	}
}
