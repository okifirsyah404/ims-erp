import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	costCenterCreateSchema,
	costCenterListQuerySchema,
	costCenterUpdateSchema,
	ledgerIdParamSchema,
	postingRuleCreateSchema,
	postingRuleListQuerySchema,
	postingRuleUpdateSchema,
} from '../contracts/ledger.contract';
import { COST_CENTER_SERVICE_TOKEN, POSTING_RULE_SERVICE_TOKEN, TRAVEL_SETTING_SERVICE_TOKEN } from '../constants/di';
import { costCenterViewSchema, postingRuleViewSchema, travelSettingsViewSchema } from '../contracts/finance-setup-response.contract';
import { travelSettingsUpdateSchema, type TTravelSettingsView } from '../contracts/travel-setting.contract';
import type { CostCenterService } from '../services/cost-center.service';
import type { PostingRuleService } from '../services/posting-rule.service';
import type { TCostCenterSelect, TPostingRuleSelect } from '@drizzle/schemas/finance.schema';

/** `/docs` must match what the services return. */
export type TFinanceSetupDocs = [
	AssertDoc<DocFits<TCostCenterSelect, typeof costCenterViewSchema>>,
	AssertDoc<DocFits<TPostingRuleSelect, typeof postingRuleViewSchema>>,
	AssertDoc<DocFits<TTravelSettingsView, typeof travelSettingsViewSchema>>,
];

const COST_CENTER_NOT_FOUND = 'Cost centre not found in this organization (`accounting.costCenterNotFound`)';
const RULE_NOT_FOUND = 'Posting rule not found in this organization (`accounting.postingRuleMissing`)';
const ACCOUNT_NOT_FOUND = 'The account is not in this organization (`accounting.accountNotFound`)';
const ACCOUNT_REFUSED =
	'The account is inactive (`accounting.accountInactive`) or a group account that cannot be posted to (`accounting.accountNotPostable`)';

/**
 * `/finance/cost-centers`, `/finance/posting-rules` (ERP-0127, ERP-0128) and
 * `/finance/travel-settings` (M09-19: `travel_setting:read` for finance,
 * `travel_setting:update` for the owner).
 *
 * @remarks
 * Accounting set-up surfaces: the cost-centre master and the account
 * determination table behind `postBusinessEvent`. Guarded by the
 * `cost_center:*` and `posting_rule:*` permissions (accountant full; finance
 * and auditor read; owner by blanket grant). HTTP only: parse, call, envelope.
 */
export class FinanceSetupController {
	static plugin() {
		const costCenters = container.resolve<CostCenterService>(COST_CENTER_SERVICE_TOKEN);
		const rules = container.resolve<PostingRuleService>(POSTING_RULE_SERVICE_TOKEN);
		const travel = container.resolve(TRAVEL_SETTING_SERVICE_TOKEN);
		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'finance-setup',
			prefix: '/finance',
			tags: ['Accounting'],
			guards: 'erp',
		})
			/* ---------------- cost centres ---------------- */
			.get(
				'/cost-centers',
				async ({ query, erp }) =>
					okPaginated(
						await costCenters.list({
							organizationId: erp.organizationId,
							...costCenterListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['cost_center:read'] },
					detail: routeDoc({
						summary: 'List cost centres',
						description:
							'One page of the cost centres of the organization, with an optional text search and an active filter. Archived cost centres stay listed with `isActive: false`.',
						permission: ['cost_center:read'],
						query: costCenterListQuerySchema,
						response: costCenterViewSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/cost-centers/:id',
				async ({ params, erp }) =>
					ok(await costCenters.get(erp.organizationId, ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['cost_center:read'] },
					detail: routeDoc({
						summary: 'Get a cost centre',
						description: 'One cost centre of the organization.',
						permission: ['cost_center:read'],
						params: ledgerIdParamSchema,
						response: costCenterViewSchema,
						errors: { 404: COST_CENTER_NOT_FOUND },
					}),
				},
			)
			.post(
				'/cost-centers',
				async ({ body, erp, status }) =>
					status(201, created(await costCenters.create(ctxOf(erp), costCenterCreateSchema.parse(body)))),
				{
					erp: { permission: ['cost_center:create'] },
					detail: routeDoc({
						summary: 'Create a cost centre',
						description:
							'Creates a cost centre. The code is unique per organization and cannot be changed later; an optional parent places it in the hierarchy. The create is written to the audit log.',
						permission: ['cost_center:create'],
						body: costCenterCreateSchema,
						status: 201,
						response: costCenterViewSchema,
						successDescription: 'The new cost centre',
						errors: {
							404: 'The parent cost centre is not in this organization (`accounting.costCenterNotFound`)',
							409: 'The code is already used by a live cost centre (`accounting.costCenterCodeTaken`)',
						},
					}),
				},
			)
			.patch(
				'/cost-centers/:id',
				async ({ params, body, erp }) =>
					ok(
						await costCenters.update(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							costCenterUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['cost_center:update'] },
					detail: routeDoc({
						summary: 'Edit a cost centre',
						description:
							'Changes the name, parent, description or active flag (at least one field). The code is immutable. The change is written to the audit log with the before and after name and active flag.',
						permission: ['cost_center:update'],
						params: ledgerIdParamSchema,
						body: costCenterUpdateSchema,
						response: costCenterViewSchema,
						errors: { 404: `${COST_CENTER_NOT_FOUND}; also answered when the new parent does not exist or is the cost centre itself` },
					}),
				},
			)
			.delete(
				'/cost-centers/:id',
				async ({ params, erp }) =>
					ok(await costCenters.archive(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['cost_center:archive'] },
					detail: routeDoc({
						summary: 'Archive a cost centre',
						description:
							'Deactivates the cost centre (`isActive: false`); it is not deleted, so journal lines keep their reference. Answers the archived row and writes the audit log.',
						permission: ['cost_center:archive'],
						params: ledgerIdParamSchema,
						response: costCenterViewSchema,
						successDescription: 'The archived cost centre',
						errors: { 404: COST_CENTER_NOT_FOUND },
					}),
				},
			)
			/* ---------------- posting rules ---------------- */
			.get(
				'/posting-rules',
				async ({ query, erp }) =>
					ok(await rules.list(erp.organizationId, postingRuleListQuerySchema.parse(query))),
				{
					erp: { permission: ['posting_rule:read'] },
					detail: routeDoc({
						summary: 'List posting rules',
						description:
							'The account determination rules the postings use (`postBusinessEvent` resolves a role to an account through them). Not paginated. Inactive rules are left out unless `includeInactive=true`.',
						permission: ['posting_rule:read'],
						query: postingRuleListQuerySchema,
						response: postingRuleViewSchema.array(),
					}),
				},
			)
			.post(
				'/posting-rules',
				async ({ body, erp, status }) =>
					status(201, created(await rules.create(ctxOf(erp), postingRuleCreateSchema.parse(body)))),
				{
					erp: { permission: ['posting_rule:update'] },
					detail: routeDoc({
						summary: 'Create a posting rule',
						description:
							'Adds a rule that maps (event, role, optional discriminator) to a chart-of-account. The account must exist in the organization, be active and postable, and the scope (event, role, discriminator) must not already have a live rule. The create is written to the audit log.',
						permission: ['posting_rule:update'],
						body: postingRuleCreateSchema,
						status: 201,
						response: postingRuleViewSchema,
						successDescription: 'The new rule',
						errors: { 404: ACCOUNT_NOT_FOUND, 409: 'A live rule already has this event, role and discriminator (`accounting.postingRuleScopeTaken`)', 422: ACCOUNT_REFUSED },
					}),
				},
			)
			.patch(
				'/posting-rules/:id',
				async ({ params, body, erp }) =>
					ok(
						await rules.update(
							ctxOf(erp),
							ledgerIdParamSchema.parse(params).id,
							postingRuleUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['posting_rule:update'] },
					detail: routeDoc({
						summary: 'Edit a posting rule',
						description:
							'Remaps the rule to another account, toggles it active or edits its description (at least one field). A new account must exist, be active and postable. Event, role and discriminator cannot change: archive the rule and add a new one. The change is written to the audit log.',
						permission: ['posting_rule:update'],
						params: ledgerIdParamSchema,
						body: postingRuleUpdateSchema,
						response: postingRuleViewSchema,
						errors: { 404: `${RULE_NOT_FOUND}; or the new account is not in this organization (\`accounting.accountNotFound\`)`, 422: ACCOUNT_REFUSED },
					}),
				},
			)
			.delete(
				'/posting-rules/:id',
				async ({ params, erp }) =>
					ok(await rules.archive(ctxOf(erp), ledgerIdParamSchema.parse(params).id)),
				{
					erp: { permission: ['posting_rule:update'] },
					detail: routeDoc({
						summary: 'Archive a posting rule',
						description:
							'Soft-deletes the rule; postings that need its scope fail until another rule covers it. Answers the archived row and writes the audit log.',
						permission: ['posting_rule:update'],
						params: ledgerIdParamSchema,
						response: postingRuleViewSchema,
						successDescription: 'The archived rule',
						errors: { 404: RULE_NOT_FOUND },
					}),
				},
			)
			/* ---------------- travel settings (M09-19) ---------------- */
			.get(
				'/travel-settings',
				async ({ erp }) => ok(await travel.get(erp.organizationId)),
				{
					erp: { permission: ['travel_setting:read'] },
					detail: routeDoc({
						summary: 'Get the travel settings',
						description:
							'Meal allowances (in town and out of town) and the travel limit per category that the employee portal checks travel lines against. Empty values mean nothing is set yet.',
						permission: ['travel_setting:read'],
						response: travelSettingsViewSchema,
					}),
				},
			)
			.put(
				'/travel-settings',
				async ({ body, erp }) => ok(await travel.update(ctxOf(erp), travelSettingsUpdateSchema.parse(body))),
				{
					erp: { permission: ['travel_setting:update'] },
					detail: routeDoc({
						summary: 'Save the travel settings',
						description:
							'Saves the meal allowances and replaces the whole set of limits in one transaction: limits that changed are updated, new ones added and the ones left out are removed. At most one limit per category, and `per_night` only for accommodation. Answers the saved settings.',
						permission: ['travel_setting:update'],
						body: travelSettingsUpdateSchema,
						response: travelSettingsViewSchema,
						successDescription: 'The saved settings',
					}),
				},
			);
	}
}
