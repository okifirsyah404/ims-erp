/**
 * L-18: every external entry point publishes its request body (when it takes
 * one) and its response body in the OpenAPI document at `/docs`.
 *
 * The external controllers are mounted with empty service doubles: the
 * document is built from the route declarations, no handler runs.
 */
import { beforeAll, describe, expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container, type InjectionToken } from 'tsyringe';

mock.module('@providers/better-auth/auth', () => ({ auth: { api: {}, handler: () => new Response(null) } }));

type TOperation = {
	requestBody?: { content?: Record<string, { schema?: Record<string, unknown> }> };
	responses?: Record<string, { content?: Record<string, { schema?: { properties?: Record<string, unknown> } }> }>;
	security?: unknown[];
	parameters?: { name: string; in: string }[];
};
type TDocument = {
	paths: Record<string, Record<string, TOperation>>;
	components?: { securitySchemes?: Record<string, unknown>; schemas?: Record<string, unknown> };
};

/** External prefixes (AGENTS.md "URL layout" and the L-18 list). */
const EXTERNAL = [
	'/webhooks/',
	'/projects/api/v1/licenses/',
	'/projects/public/v1/',
	'/products/public/v1/catalog/',
	'/sales/public/v1/render/',
	'/human-resources/public/v1/render/',
	'/documents/public/v1/shares/',
	'/customers/portal/v1/',
];

/** POST routes that take no body. */
const NO_BODY = new Set([
	'post /customers/portal/v1/auth/logout',
	'post /customers/portal/v1/account/devices/sign-out-others',
	'post /customers/portal/v1/tickets/{id}/confirm',
]);

let document: TDocument;
let operations: { key: string; path: string; method: string; operation: TOperation }[];

beforeAll(async () => {
	const tokens = await Promise.all([
		import('../../src/app/project/constants/di'),
		import('../../src/app/product/constants/di'),
		import('../../src/app/sale/constants/di'),
		import('../../src/app/sale/constants/ar-di'),
		import('../../src/app/human-resource/constants/di'),
		import('../../src/app/document/constants/di'),
		import('../../src/app/customer/constants/di'),
	]);
	const [project, product, sale, ar, hr, documents, customer] = tokens;
	for (const token of [
		project.LICENSE_API_SERVICE_TOKEN,
		project.WEBSITE_INQUIRY_SERVICE_TOKEN,
		product.PRODUCT_LISTING_SERVICE_TOKEN,
		sale.QUOTATION_DELIVERY_SERVICE_TOKEN,
		ar.INVOICE_DELIVERY_SERVICE_TOKEN,
		hr.PAYSLIP_SERVICE_TOKEN,
		hr.AGREEMENT_PDF_SERVICE_TOKEN,
		documents.DOCUMENT_SERVICE_TOKEN,
		customer.PORTAL_AUTH_SERVICE_TOKEN,
		customer.PORTAL_SERVICE_TOKEN,
	]) {
		container.register(token as InjectionToken<object>, { useValue: {} });
	}
	const { PORTAL_SESSION_RESOLVER_TOKEN } = await import('../../src/authorization/portal-auth');
	container.register(PORTAL_SESSION_RESOLVER_TOKEN, { useValue: {} as never });
	const { WebhookService } = await import('../../src/app/webhook/services/webhook.service');
	container.register(WebhookService, { useValue: {} as never });

	const { SHARED_COMPONENTS } = await import('../../src/http/openapi');
	const { openApiPlugin } = await import('../../src/http/openapi-plugin');
	const { LicenseApiController } = await import('../../src/app/project/controllers/license-api.controller');
	const { PublicWebsiteController } = await import('../../src/app/project/controllers/public-website.controller');
	const { PublicCatalogController } = await import('../../src/app/product/controllers/public-catalog.controller');
	const { QuotationRenderController } = await import('../../src/app/sale/controllers/quotation-render.controller');
	const { InvoiceRenderController } = await import('../../src/app/sale/controllers/invoice-render.controller');
	const { PayslipRenderController } = await import('../../src/app/human-resource/controllers/payslip.controller');
	const { AgreementRenderController } = await import('../../src/app/human-resource/controllers/employee-document.controller');
	const { PublicDocumentController } = await import('../../src/app/document/controllers/document.controller');
	const { PortalAuthController, PortalController } = await import('../../src/app/customer/controllers/portal.controller');
	const { WebhookController } = await import('../../src/app/webhook/controllers/webhook.controller');

	const app = new Elysia()
		.use(openApiPlugin({ components: SHARED_COMPONENTS as never }))
		.use(LicenseApiController.plugin())
		.use(PublicWebsiteController.plugin())
		.use(PublicCatalogController.plugin())
		.use(QuotationRenderController.plugin())
		.use(InvoiceRenderController.plugin())
		.use(PayslipRenderController.plugin())
		.use(AgreementRenderController.plugin())
		.use(PublicDocumentController.plugin())
		.use(PortalAuthController.plugin())
		.use(PortalController.plugin())
		.use(WebhookController.plugin());

	document = (await (await app.handle(new Request('http://localhost/docs/json'))).json()) as TDocument;
	operations = Object.entries(document.paths)
		.filter(([path]) => EXTERNAL.some((prefix) => path.startsWith(prefix)))
		.flatMap(([path, methods]) =>
			Object.entries(methods).map(([method, operation]) => ({ key: `${method} ${path}`, path, method, operation })),
		);
});

describe('external entry points in /docs (L-18)', () => {
	test('every external prefix is in the document', () => {
		for (const prefix of EXTERNAL) expect(operations.some((op) => op.path.startsWith(prefix))).toBe(true);
		expect(operations.length).toBeGreaterThanOrEqual(49);
	});

	test('every external route documents a success response and the error envelope', () => {
		for (const { key, operation } of operations) {
			const statuses = Object.keys(operation.responses ?? {});
			expect({ key, success: statuses.some((status) => /^(2|3)\d\d$/.test(status)) }).toEqual({ key, success: true });
			// Error bodies are a `$ref` to the shared envelope (not a copy per route).
			const ref = (operation.responses?.['500']?.content?.['application/json']?.schema as { $ref?: string } | undefined)?.$ref;
			expect({ key, ref }).toEqual({ key, ref: '#/components/schemas/ErrorEnvelope' });
			const error = (document.components?.schemas?.ErrorEnvelope as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
			expect({ key, errors: 'errors' in error, requestId: 'requestId' in error }).toEqual({ key, errors: true, requestId: true });
		}
	});

	test('a JSON success is the standard envelope around data', () => {
		const validate = document.paths['/projects/api/v1/licenses/validate']!.post!;
		const props = validate.responses!['200']!.content!['application/json']!.schema!.properties!;
		expect(Object.keys(props).sort()).toEqual(['data', 'message', 'requestId', 'status', 'timestamp']);
		const data = props.data as { properties: Record<string, unknown> };
		expect(Object.keys(data.properties)).toEqual(
			expect.arrayContaining(['valid', 'status', 'licenseKey', 'endsOn', 'daysLeft', 'maxActivations', 'activation']),
		);
		const list = document.paths['/products/public/v1/catalog/products']!.get!;
		expect(Object.keys(list.responses!['200']!.content!['application/json']!.schema!.properties!)).toContain('pagination');
	});

	test('routes that take a body document it; GET, DELETE and bodiless POSTs do not invent one', () => {
		for (const { key, method, operation } of operations) {
			const wantsBody = (method === 'post' || method === 'put' || method === 'patch') && !NO_BODY.has(key);
			expect({ key, requestBody: !!operation.requestBody }).toEqual({ key, requestBody: wantsBody });
		}
	});

	test('keyed routes name their credential', () => {
		const keyed = operations.filter(
			({ path }) => path.startsWith('/projects/api/v1/licenses/') || path.startsWith('/projects/public/v1/') || path === '/customers/portal/v1/me',
		);
		for (const { key, operation } of keyed) expect({ key, security: (operation.security ?? []).length > 0 }).toEqual({ key, security: true });
		expect(Object.keys(document.components?.securitySchemes ?? {})).toEqual(
			expect.arrayContaining(['websiteApiKey', 'licenseApiKey', 'portalSession', 'renderToken']),
		);
	});
});
