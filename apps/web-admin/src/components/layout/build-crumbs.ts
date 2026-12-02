/**
 * Pure breadcrumb-crumb derivation from TanStack Router match objects.
 * Kept free of React so it can be unit-tested without a DOM.
 */
import type { NavKey } from '@ims-erp/locales';

export type CrumbMatch = {
	/** Full route id, e.g. `/_authed/organizations/$organizationId`. */
	routeId: string;
	/** URL path template, e.g. `/organizations/$organizationId`. */
	fullPath: string;
	params: Record<string, string | undefined>;
	/**
	 * Route-level `staticData`; a `crumb` value overrides every fallback.
	 * The value is an i18next key in the `nav` namespace, not display text —
	 * this module stays React-free, so it never calls `t` itself.
	 */
	staticData?: { crumb?: NavKey } | undefined;
};

export type Crumb = {
	key: string;
	label: string;
	/** URL path template; `null` marks the current page (not a link). */
	href: string | null;
	params: Record<string, string | undefined>;
};

/**
 * Layout-only routes that contribute no URL segment and no crumb
 * (the root and the `_authed` pathless layout).
 */
const HIDDEN_ROUTE_IDS = new Set(['__root__', '/_authed']);

/** Static labels keyed by fullPath template. Values are `nav` i18next keys. */
const LABELS: Record<string, NavKey> = {
	'/': 'breadcrumb.home',
	'/hr': 'section.hr',
	'/hr/employees': 'item.employees',
	'/hr/attendance': 'item.attendance',
	'/hr/site-visits': 'item.siteVisits',
	'/hr/leave': 'item.leave',
	'/hr/overtime': 'item.overtime',
	'/hr/payroll': 'item.payroll',
	'/hr/work-reports': 'item.workReports',
	'/hr/freelance-pay': 'item.freelancePay',
	'/hr/tasks': 'item.hrTasks',
	'/hr/schedule': 'item.schedule',
	'/admin/company': 'item.companyProfile',
	'/settings/company': 'item.companyProfile',
	'/settings/organizations': 'item.organizations',
	'/settings/code-numbers': 'item.codeNumbers',
	'/settings/payment-gateways': 'item.paymentGateways',
	'/settings/documents': 'item.documentSettings',
	'/settings/payroll': 'item.payrollSettings',
	'/settings/travel': 'item.travelSettings',
	'/finance': 'item.finance',
	'/finance/expenses': 'item.expenses',
	'/finance/expenses/$claimId': 'item.expenses',
	'/finance/investors': 'item.investors',
	'/finance/investors/registry': 'item.investorList',
	'/finance/investors/registry/$investorId': 'breadcrumb.investorDetail',
	'/finance/investors/requests': 'item.investorRequests',
	'/finance/investors/payables': 'item.investorPayables',
	'/finance/investors/project-funds': 'item.investorProjectFunds',
	'/finance/investors/profit-sharing': 'item.profitSharing',
	'/finance/investors/profit-sharing/settings': 'item.profitSharingSettings',
	'/finance/investors/profit-sharing/$periodId': 'breadcrumb.profitSharingPeriod',
	'/finance/investors/reports': 'item.investorReports',
	'/documents/files': 'item.files',
	'/documents/files/$documentId': 'breadcrumb.documentDetail',
	'/documents/signatures/documents': 'item.documentSignatures',
	'/documents/signatures/request': 'item.requestSignature',
	'/documents/signatures/mine': 'item.mySignature',
	'/documents/templates': 'item.templates',
	'/products': 'item.products',
	'/product-categories': 'item.itemCategories',
	'/products/$productId/edit': 'breadcrumb.quotationEdit',
	'/inventory/components': 'item.components',
	'/inventory/components/$productId/edit': 'breadcrumb.quotationEdit',
	'/inventory/materials': 'item.materials',
	'/inventory/materials/$productId/edit': 'breadcrumb.quotationEdit',
	'/inventory/stock': 'item.stock',
	'/inventory/stock/adjustments': 'item.stockAdjustments',
	'/inventory/stock/adjust': 'breadcrumb.adjustmentNew',
	'/inventory/stock/movements': 'item.itemMovements',
	'/inventory/stock/receive': 'item.stockReceive',
	'/inventory/stock/issue': 'item.stockIssue',
	'/warehouses': 'item.warehouses',
	'/warehouses/$warehouseId': 'item.warehouses',
	'/warehouses/$warehouseId/edit': 'item.warehouses',
	'/crm/customers': 'item.customers',
	'/crm/leads': 'item.leads',
	'/sales': 'item.sales',
	'/sales/quotes': 'item.quotes',
	'/sales/orders': 'item.salesOrders',
	'/sales/deliveries': 'item.deliveryNotes',
	'/inventory/stock/value': 'item.inventoryValue',
	'/projects': 'item.projects',
	'/projects/new': 'breadcrumb.projectNew',
	'/tickets': 'item.tickets',
	'/tickets/new': 'breadcrumb.ticketNew',
	'/sales/invoices': 'item.invoices',
	'/sales/invoices/new': 'breadcrumb.invoiceNew',
	'/warranties': 'item.warranty',
	'/subscription': 'item.subscription',
	'/integrations/website-catalog': 'item.websiteCatalog',
	'/integrations/webhooks': 'item.webhooks',
	'/integrations/whatsapp-ai': 'item.whatsappAi',
	'/integrations/whatsapp-ai/faq': 'breadcrumb.whatsappFaq',
	'/integrations/whatsapp-ai/$conversationId': 'breadcrumb.whatsappChat',
	'/subscription/new': 'breadcrumb.contractNew',
	'/subscription/applications': 'item.licenseApplications',
	'/subscription/$contractId/edit': 'breadcrumb.quotationEdit',
	'/projects/$projectId/bast/new': 'breadcrumb.bastNew',
	'/projects/$projectId/bast/$bastId/print': 'breadcrumb.print',
	'/projects/$projectId/warranty': 'breadcrumb.warranty',
	'/projects/$projectId/warranty/print': 'breadcrumb.print',
	'/sales/deliveries/new': 'breadcrumb.deliveryNoteNew',
	'/sales/returns': 'item.salesReturns',
	'/sales/returns/new': 'breadcrumb.salesReturnNew',
	'/sales/returns/$salesReturnId/edit': 'breadcrumb.quotationEdit',
	'/sales/deliveries/$deliveryNoteId/print': 'breadcrumb.print',
	'/procurement': 'item.procurement',
	'/procurement/suppliers': 'item.suppliers',
	'/procurement/purchase-requests': 'item.purchaseRequests',
	'/procurement/purchase-requests/new': 'breadcrumb.purchaseRequestNew',
	'/procurement/purchase-requests/$purchaseRequestId/edit': 'breadcrumb.quotationEdit',
	'/procurement/purchase-orders': 'item.purchaseOrders',
	'/procurement/purchase-orders/new': 'breadcrumb.purchaseOrderNew',
	'/procurement/term-templates': 'item.termTemplates',
	'/procurement/receipts': 'item.goodsReceipts',
	'/procurement/receipts/new': 'breadcrumb.goodsReceiptNew',
	'/procurement/purchase-returns': 'item.purchaseReturns',
	'/procurement/purchase-returns/new': 'breadcrumb.purchaseReturnNew',
	'/procurement/purchase-returns/$purchaseReturnId/edit': 'breadcrumb.quotationEdit',
	'/procurement/purchase-orders/$purchaseOrderId/edit': 'breadcrumb.quotationEdit',
	'/procurement/purchase-orders/$purchaseOrderId/print': 'breadcrumb.print',
	'/sales/quotes/new': 'breadcrumb.quotationNew',
	'/sales/quotes/$quotationId/edit': 'breadcrumb.quotationEdit',
	'/sales/quotes/$quotationId/print': 'breadcrumb.print',
	'/hr/work-reports/$employeeId/print': 'breadcrumb.print',
};

/**
 * Optional dynamic labels. Return a label, or `undefined` to fall through to LABELS/prettify.
 */
export type CrumbEnricher = (
	fullPath: string,
	params: Record<string, string | undefined>,
) => string | undefined;

/**
 * Resolves a `nav` i18next key to display text. Injected rather than imported
 * so this module stays free of React/i18n and unit-testable without a DOM.
 */
export type CrumbTranslator = (key: NavKey) => string;

function labelFor(template: string): NavKey | undefined {
	return LABELS[template] ?? LABELS[`${template}/`];
}
function prettifySegment(template: string, params: Record<string, string | undefined>): string {
	const segments = template.split('/').filter(Boolean);
	const last = segments.at(-1) ?? '';
	if (last.startsWith('$')) {
		// Raw ids are not prose; never prettify them.
		return params[last.slice(1)] ?? last.slice(1);
	}
	const prettified = last.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
	return prettified || template;
}

function normalizePath(path: string): string {
	return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Prefix templates of a fullPath: `/a/b/c` → ['/a', '/a/b', '/a/b/c']. */
function ancestorTemplates(fullPath: string): string[] {
	const parts = normalizePath(fullPath).split('/').filter(Boolean);
	return parts.map((_, index) => `/${parts.slice(0, index + 1).join('/')}`);
}

/**
 * Build the crumb trail from the matched route chain.
 *
 * Index routes only match at their own path, so ancestor crumbs (e.g.
 * "Organizations" while on `/organizations/x/edit`) are synthesized from the
 * path-prefix templates of the matched routes. Layout-only routes are
 * skipped, and a Home crumb is prepended unless already on `/`.
 */
export function buildCrumbs(
	matches: readonly CrumbMatch[],
	translate: CrumbTranslator,
	enrich?: CrumbEnricher,
	/**
	 * Whether a URL template is a real route. A path segment that is only a
	 * grouping prefix (`/inventory` has no page) would render a link to a 404,
	 * so such crumbs are dropped. Omitted = keep every crumb.
	 */
	routeExists?: (template: string) => boolean,
): Crumb[] {
	const visible = matches.filter((match) => !HIDDEN_ROUTE_IDS.has(match.routeId));
	if (visible.length === 0) return [];

	// Ordered, de-duplicated templates across the whole match chain.
	const templates: string[] = [];
	const seen = new Set<string>();
	for (const match of visible) {
		for (const template of ancestorTemplates(match.fullPath)) {
			if (!seen.has(template)) {
				seen.add(template);
				templates.push(template);
			}
		}
	}

	// All params along the chain (each match already carries its parents').
	const params = Object.assign({}, ...visible.map((match) => match.params));
	const leafFullPath = normalizePath(visible.at(-1)!.fullPath);

	if (leafFullPath === '/') {
		return [
			{ key: 'home', label: translate(LABELS['/']!), href: null, params: {} },
		];
	}

	const crumbs: Crumb[] = [
		{ key: 'home', label: translate(LABELS['/']!), href: '/', params: {} },
	];
	for (const template of templates) {
		if (routeExists && template !== leafFullPath && !routeExists(template)) continue;
		// Route-level `staticData.crumb` is a key; derive display text from it.
		const staticCrumb = visible.find(
			(match) => match.fullPath === template,
		)?.staticData?.crumb;
		const label =
			(staticCrumb ? translate(staticCrumb) : undefined) ??
			enrich?.(template, params) ??
			(labelFor(template) ? translate(labelFor(template)!) : undefined) ??
			prettifySegment(template, params);
		crumbs.push({
			key: template,
			label,
			href: template === leafFullPath ? null : template,
			params,
		});
	}
	return crumbs;
}

export type CollapsedCrumbs = {
	shown: Crumb[];
	/** Crumbs collapsed behind the ellipsis dropdown, in original order. */
	hidden: Crumb[];
};

/**
 * Collapse long trails: keep the first and last two crumbs, hide the middle
 * ones behind an ellipsis. Short trails pass through untouched.
 */
export function collapseCrumbs(crumbs: readonly Crumb[], maxVisible = 4): CollapsedCrumbs {
	if (crumbs.length <= maxVisible) {
		return { shown: [...crumbs], hidden: [] };
	}
	return {
		shown: [crumbs[0]!, crumbs.at(-2)!, crumbs.at(-1)!],
		hidden: crumbs.slice(1, -2),
	};
}
