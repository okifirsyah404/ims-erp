/**
 * Dead-key guard for the locale bundles.
 *
 * A key that exists in `en` but is never referenced in `apps/web-admin` or
 * `apps/backend` is dead weight: it still needs an Indonesian translation, it
 * still has to pass the parity test, and it silently rots as the UI changes.
 * This test fails when such a key appears, so removing a feature forces
 * removing its copy.
 *
 * @remarks
 * This is a heuristic text scan, not a type-aware analysis — the bundles are
 * checked by the compiler at call sites, but a key that is simply never used
 * produces no error. The scan looks for the key in any of the forms the code
 * uses:
 *
 * - `t('some.key')` / `t("some.key")`
 * - `t('ns:some.key')` (namespaced)
 * - `i18nKey='some.key'` (`<Trans>`)
 *
 * Placeholder-shaped keys (interpolated statuses) are matched loosely because
 * the app composes them dynamically, e.g. ``t(`common:status.${status}`)``.
 */

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { en } from './index';

const APP_SRC = join(import.meta.dir, '../../../apps/web-admin/src');
/** The employee portal renders the same bundles (its own `employee` namespace too). */
const PORTAL_SRC = join(import.meta.dir, '../../../apps/web-employee/src');
/** The investor portal (ERP-0254) renders its own `investor` namespace plus `auth`/`claim`/`common`. */
const INVESTOR_SRC = join(import.meta.dir, '../../../apps/web-investor/src');
/** The backend resolves `api.*` keys from its own controllers and errors. */
const API_SRC = join(import.meta.dir, '../../../apps/backend/src');
/** The package's own entry point: `LANGUAGES` references keys by name. */
const PACKAGE_ENTRY = join(import.meta.dir, './index.ts');

/** Every `.ts`/`.tsx` file under the web-admin source tree. */
function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) {
			if (entry === 'node_modules' || entry === 'routeTree.gen.ts') continue;
			out.push(...sourceFiles(full));
		} else if (/\.tsx?$/.test(entry)) {
			out.push(full);
		}
	}
	return out;
}

const SOURCES = [
	...sourceFiles(APP_SRC),
	...sourceFiles(PORTAL_SRC),
	...sourceFiles(INVESTOR_SRC),
	...sourceFiles(API_SRC),
	PACKAGE_ENTRY,
];
const CONCATENATED = SOURCES.map((file) => readFileSync(file, 'utf8')).join('\n');

/**
 * Keys that may be composed at runtime via a template literal, as
 * `namespace:prefix`. A key under one of these is considered live when the
 * source contains the matching `` `namespace:prefix${…}` `` template.
 */
const DYNAMIC_PREFIXES = [
	// ADR-0034 (BE-6-1): the mailer composes `email:notice.staff.${notice}.subject|line`.
	'email:notice.staff.',
	'common:status.',
	// U-7g (F104): payment gateway providers by their stored code.
	'settings:paymentGateways.providerName.',
	// U-25: Files quick tabs, Signatures tabs and the sign dialog's method hints.
	'documents:tab.',
	'signatures:tab.',
	'signatures:methodHint.',
	// Journal status and posting-rule vocabularies come from server values (ERP-0128/0129).
	'finance:journal.status.',
	'finance:postingRules.role.',
	'finance:postingRules.event.',
	'finance:postingRules.discriminator.',
	'finance:adjustments.memoStatus.',
	'projects:costs.paymentSource.',
	// WA-3-1: the m / km options of the radius unit select.
	'projects:radius.unitOption.',
	// U-21/U-22: overtime pay rule, work report summary, period presets and score labels.
	'hr:overtime.rule.',
	'hr:workReports.summary.',
	'hr:workReports.preset.',
	'hr:workReports.scoreLabel.',
	// U-23: salary item categories and payroll steps.
	'hr:salary.itemCategoryOption.',
	'hr:salary.step.',
	// U-24: the pay verdict of a check-in day.
	'hr:freelancePay.verdictOption.',
	// U-10: report tab groups.
	'finance:reports.group.',
	// M09-19: a project cost written by a travel settlement/claim names its source type;
	// travel categories and limit units are server vocabularies.
	'projects:costs.source.',
	'finance:travelCategory.',
	'settings:travel.unit.',
	// M09-19: TravelReceiptError composes `accounting.travelReceipt.${reason}`.
	'accounting.travelReceipt.',
	'tax:coretax.statusValue.',
	// M10-9: reference document kinds of a bukti potong (DJP BPPU codes).
	'tax:withholding.referenceTypeValue.',
	// M10-11: recap payment state and deposit status (server vocabularies).
	'tax:recap.paymentStatus.',
	'tax:recap.payment.status.',
	'tax:withholding.directionValue.',
	'tax:pph21.importError.',
	// Tax kinds and bases are server vocabularies (M10-1).
	'tax:types.kindValue.',
	'tax:types.baseValue.',
	'finance:openingSubledger.error.',
	'finance:openingSubledger.ledgerName.',
	'finance:statement.amountModeValue.',
	'finance:statement.method.',
	'finance:advances.status.',
	'finance:settlements.status.',
	'finance:fixedAssets.group.',
	'finance:fixedAssets.status.',
	// M06-14: reasons the monthly depreciation run left an asset out.
	'finance:fixedAssets.skip.',
	'finance:budgets.status.',
	'finance:budgets.total.',
	'finance:statements.compare.',
	'finance:profitability.dimension.',
	// Online payment status labels come from server values (ERP-0020).
	'finance:gateway.status.',
	'status.',
	// Company setting value types, rendered from the stored `valueType`.
	'settings:settings.type.',
	// The detail page labels the access trail with the server's action value.
	'documents:action.',
	// `t(`inventory:kind.${kind}`)` — an item's kind selects its own label.
	'product:kind.',
	// The ledger and the adjustment workflow label their enums the same way:
	// the value comes from the server, so the key has to be composed.
	'inventory:movements.type.',
	'inventory:movements.status.',
	'inventory:adjustments.type.',
	'inventory:adjustments.status.',
	// WA-8-7: the Stock page tabs and the stock value split by catalog.
	'inventory:stock.tab.',
	'inventory:value.',
	// Numbering pattern problems: the backend error composes
	// `numbering.pattern.${code}` from the validator's problem code.
	'numbering.pattern.',
	// Website inquiry errors compose `publicApi.${kind}`.
	'publicApi.',
	// Field validation messages: the backend composes `validation.${key}` and
	// the web form composes `formError.${key}` (common) from the shared key (P7-6).
	'validation.',
	'formError.',
	// B-29: the backend composes `inventory.manualStock.${kind}` errors.
	'inventory.manualStock.',
	// B-31: TicketNotBillableError composes its key from the reason.
	'aftersales.ticketNotBillable.',
	// B-40: the customer history composes `crm:history.tab.${tab}`.
	'history.tab.',
	// WA-2: a lead item labels its server product kind.
	'crm:leadItemKind.',
	// B-41: SalesPdfUnavailableError / SalesNotShareableError compose their keys.
	'sales.pdfUnavailable.',
	'sales.notShareable.',
	// B-44: work report errors compose their keys; day statuses come from server values.
	'hr.workReport.',
	'hr:workReports.status.',
	// B-45: FreelanceNotEligibleError composes its key; placement / pay type / worker labels come from server values.
	'hr.freelance.',
	'hr:placement.',
	'hr:freelanceRate.',
	// M09-18: FreelanceWageError composes its key; wage statuses and pay methods are server values.
	'hr.freelanceWage.',
	'hr:freelanceWage.status.',
	'hr:freelanceWage.statusHint.',
	'finance:freelanceWage.methods.',
	'projects:worker.',
	// P7-3: the K1 confirmation names the document through a composed key.
	'common:approval.document.',
	// The code number settings page labels server values (schema, code type,
	// reset policy) by composing the key.
	'settings:numbering.section.',
	'settings:numbering.type.',
	'settings:numbering.reset.',
	// Customer type and status labels come from server values.
	'crm:customerType.',
	// Address kinds (company: billing/shipping/., person: residence/office/.) come from the server.
	'crm:address.kind.',
	'crm:customerStatus.',
	'crm:leadStatus.',
	'crm:leadSource.',
	'crm:leadChannel.',
	'crm:activityType.',
	// Quotation status and lost-reason labels come from server values; the
	// backend composes `sales.quotationState.${kind}` errors.
	'sales:status.',
	// The logo and signature upload fields compose their label key.
	'settings:companyProfile.image.',
	'sales:lostReason.',
	'sales:orderStatus.',
	// Invoice status, term kind and receipt method labels come from server values.
	'finance:status.',
	'finance:termKind.',
	'finance:method.',
	// Procurement labels composed from server values or form field names.
	'procurement:supplier.',
	'procurement:supplierType.',
	'procurement:category.',
	'procurement:vatMode.',
	'procurement:status.',
	'procurement:returnStatus.',
	'sales:returnStatus.',
	'sales:returnCondition.',
	// Purchase request status labels come from server values (M05).
	'procurement:prStatus.',
	'doc.statusText.',
	'method.',
	'sales.quotationState.',
	'deliveryStatus.',
	'projects:status.',
	'projects:stage.',
	'projects:taskStatus.',
	'projects:evidenceKind.',
	'projects:costCategory.',
	// B-48: transport detail of a project cost.
	'projects:transportKind.',
	'projects:bast.party',
	'projects:ticketStatus.',
	'projects:channel.',
	'licensing:status.',
	'licensing:cycle.',
	'licensing:source.',
	// Employee enum labels (status, employment type, work type) come from
	// server values and are composed by the HR UI.
	'hr:status.',
	'hr:employmentType.',
	'hr:workType.',
	// M08 records: server values composed into label keys.
	'hr:request.status.',
	'hr:request.done.',
	'common:import.error.',
	// L-12-D: the import button hint per list.
	'common:import.hint.',
	'hr:taskStatus.',
	'hr:salary.state.',
	'licensing:keys.source.',
	'licensing:keys.status.',
	'licensing:events.kind.',
	'licensing:result.',
	// U-4: server source/document type codes and journal source modules.
	'common:sourceType.',
	'common:sourceModule.',
	'assets:documentType.',
	'integrations:catalog.priceMode.',
	'integrations:catalog.outOfStock.',
	// ADR-0034 (WA-4-4): topic names and groups, delivery states, email hints.
	'integrations:topic.',
	// INT-F1: MCP module names by OpenAPI tag.
	'integrations:mcp.moduleName.',
	'integrations:topicGroup.',
	'integrations:deliveries.state.',
	'integrations:customerEmails.hint.',
	// ADR-0034 (WA-4-1): key type, context and state labels are composed.
	'integrations:apiKeys.typeLabel.',
	'integrations:apiKeys.contextLabel.',
	'integrations:apiKeys.state.',
	// Finance errors compose `finance.term.${problem}` / `finance.invoiceState.${kind}`.
	'finance.term.',
	'finance.invoiceState.',
	'procurement.poState.',
	'procurement.prState.',
	'procurement.receiptLine.',
	'accounting.billLine.',
	'finance:bills.fromOrder.vat.',
	'procurement.returnLine.',
	'procurement.returnState.',
	'sales.returnLine.',
	'sales.returnState.',
	'sales.returnReceive.',
	'sales.deliveryLine.',
	'sales.deliveryState.',
	'projects.staff.',
	'projects.childNotFound.',
	'projects.forbidden.',
	'projects.file.',
	// Field attendance (employee portal Phase B): composed error keys.
	'projects.selfie.',
	'projects.siteAttendance.',
	'aftersales.ticketRef.',
	'sales.invoiceTerm.',
	'aftersales.ticketState.',
	'hr.notFound.',
	'hr.employeeState.',
	'hr.leave.',
	'hr.requestState.',
	'hr.salary.',
	'import.',
	'accounting.terImport.',
	'hr.payroll.',
	'accounting.openingSubledgerFile.',
	'accounting.statementFile.',
	'accounting.budget.',
	'hr.attendance.',
	'hr.schedule.',
	'hr.salaryPeriod.',
	'hr.employeeDocument.',
	'hr.payslip.',
	'licensing.notFound.',
	'licensing.contract.',
	'licensing.state.',
	'licensing.key.',
	'licensing.api.',
	'licensing.refused.',
	'licensing.apiKey.',
	// Customer portal (ERP-0022): stage and evidence labels are composed from
	// the server value in `portal-presenter.ts`.
	'portal.stage.',
	'portal.evidence.',
	'portal.role.',
	'crm:portal.role.',
	'catalog.notFound.',
	'automation.webhookUrl.',
	'catalog.listing.',
	// Borrowing workflow (ERP-0036): status, purpose, condition, and event
	// type all arrive as server values, so the label key has to be composed.
	'assets:borrowingStatus.',
	'assets:borrowingPurpose.',
	'assets:borrowingCondition.',
	'assets:borrowingEvent.',
	// ERP-0250: guest identity document kinds come from the server vocabulary.
	'assets:guestIdType.',
	// Asset module (M06): statuses, conditions and workflow enums are
	// server values, so the label keys are composed at runtime.
	'assets:status.',
	'assets:condition.',
	'assets:disposalStatus.',
	'assets:disposalMethod.',
	'assets:maintenanceType.',
	'assets:maintenanceStatus.',
	'assets:toolSetStatus.',
	'assets:movementType.',
	'assets:itemKind.',
	'assets:depreciationMethod.',
	// Finance/accounting (M09): statuses, enum labels and report sections are
	// server values, so the label keys are composed at runtime.
	'finance:accountType.',
	'finance:normalBalance.',
	'finance:cashFlowCategory.',
	'finance:periods.status.',
	'finance:periods.transition.',
	'finance:payments.status.',
	'finance:payments.method.',
	'finance:payments.type.',
	'finance:bills.status.',
	'finance:aging.bucket.',
	'finance:reconciliation.status.',
	'finance:closing.item.',
	// Organization info dashboard composes role, project status, activity
	// action and account type labels from dummy data values.
	'orgDashboard.roles.',
	'orgDashboard.projects.status.',
	'orgDashboard.activity.actions.',
	'orgDashboard.cash.',
	// Signature flow (ERP-0048/ERP-0049): the method and request status labels
	// are composed from the server's value, so the prefix is what to match.
	'signatures:methodOption.',
	'signatures:status.',
	// Notification templates are rendered from `templateCode` (server value).
	'template.document.signatureRequested.',
	'template.document.signatureSigned.',
	'template.document.signatureDeclined.',
	// Supplier address kinds are server enum values labelled at render.
	'procurement:addressKind.',
	// Employee payee account types (ERP-0119) are server enum values.
	'hr:bank.type.',
	// Claim personal-data options and checks (ERP-0121) are composed from enum values.
	'personal.genderOption.',
	'personal.maritalOption.',
	'personal.invalid.',
	// Employee document types and registry statuses (ERP-0121) are server values.
	'hr:documents.type.',
	'hr:documents.status.',
	// The employee's login account (auth.users enum values).
	'hr:account.status.',
	'hr:account.genderOption.',
	'hr:account.maritalOption.',
	// Portal project vocabularies come from server values (stage, task status,
	// evidence kind) and are composed at render time.
	'projects.stage.',
	'projects.status.',
	'projects.task.',
	'projects.evidenceKind.',
	// Portal signature request statuses (server values) and the payslip amount
	// label, which the page renders through `formatIdr` + a literal key.
	'signature.status.',
	// Notification copy is rendered from the server's `templateCode` mapped to
	// `template.<camelCase>` by `notification-text.ts` (both apps).
	'template.org.',
	'template.sales.',
	'template.document.',
	'template.hr.',
	'template.project.',
	// M12-12: the Audit Log labels server values (action, target type, metadata key).
	'admin:audit.actions.',
	'admin:audit.targetType.',
	'admin:audit.metaKey.',
	// PH-PORTAL: the portal labels an advance by its server status.
	'advances.status.',
	'advances.statusHint.',
	// M09-19: the portal labels settlements, claims and travel lines by server values.
	'settlements.status.',
	'settlements.statusHint.',
	'claims.status.',
	'claims.statusHint.',
	'travelCategory.',
	'transportKind.',
	// PK-9: a site visit is labelled by its stored status.
	'hr:siteVisits.status.',
	'hr:siteVisits.statusHint.',
	// ERP-0254: the web-admin investor pages label server vocabularies (statuses,
	// agreement kind, fund direction/source, frequency, return type) and their
	// "meaning + next step" hints (RF-32) from the stored value.
	'finance:investor.status.',
	'finance:investor.portal.',
	'finance:investor.portalHint.',
	'finance:investor.kind.',
	'finance:investor.agreementStatus.',
	'finance:investor.agreementStatusHint.',
	'finance:investor.returnType.',
	'finance:investor.direction.',
	'finance:investor.source.',
	'finance:investor.fundStatus.',
	'finance:investor.fundStatusHint.',
	'finance:investor.installmentStatus.',
	'finance:investor.frequency.',
	'finance:investor.periodStatus.',
	'finance:investor.periodStatusHint.',
	'finance:investor.lineStatus.',
	'finance:investor.settlementStatus.',
	'finance:investor.settlementStatusHint.',
	'finance:investor.reportStatus.',
	'finance:investor.reportStatusHint.',
	'finance:investor.invitationStatus.',
	// ERP-0254: the investor portal labels server vocabularies (fund direction,
	// source, status, agreement kind/status, period, line, installment and
	// settlement statuses) by composing the key from the stored value.
	'investor:direction.',
	'investor:source.',
	'investor:kind.',
	'investor:fundStatus.',
	'investor:agreementStatus.',
	'investor:periodStatus.',
	'investor:lineStatus.',
	'investor:installment.',
	'investor:settlementStatus.',
];

function isReferenced(namespace: string, key: string): boolean {
	const qualified = `${namespace}:${key}`;
	const candidates = [qualified, key, `'${key}'`, `"${key}"`];
	if (candidates.some((candidate) => CONCATENATED.includes(candidate))) {
		return true;
	}
	// Composed keys: `t(`common:status.${status}`)`.
	for (const prefix of DYNAMIC_PREFIXES) {
		const applies = qualified.startsWith(prefix) || key.startsWith(prefix);
		if (applies && CONCATENATED.includes(`${prefix}\${`)) {
			return true;
		}
	}
	return false;
}

/**
 * Each key is a linear scan of the concatenated sources, so the large `api`
 * namespace takes about 5 s on a slower machine, over bun's 5 s default
 * (ERP-0227: it failed the pre-commit hook). 30 s leaves room under load.
 */
const DEAD_KEY_TIMEOUT_MS = 30_000;

describe('locale dead keys', () => {
	for (const [namespace, bundle] of Object.entries(en)) {
		test(
			`${namespace}: every key is referenced by the app`,
			() => {
				const dead = Object.keys(bundle).filter(
					(key) => !isReferenced(namespace, key),
				);
				expect(dead).toEqual([]);
			},
			DEAD_KEY_TIMEOUT_MS,
		);
	}
});



