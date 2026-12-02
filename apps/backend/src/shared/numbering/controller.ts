/**
 * Shared HTTP surface of one `<schema>.code_numberings` (ADR-0024 Q6).
 *
 * @remarks
 * Each module that owns a numbering table mounts this under its own prefix
 * from its `controllers/code-numbering.controller.ts`, handing in its own
 * numbering service - there is no central numbering module. The routes are
 * identical everywhere, so the three handlers exist once:
 *
 * - `GET    {prefix}/code-numberings`                     every series + next number
 * - `POST   {prefix}/code-numberings/:codeType/preview`   renders a pattern, saves nothing
 *   (answers `{ nextNumber, sampleContext, maxLength }`)
 * - `PUT    {prefix}/code-numberings/:codeType`           saves pattern + reset policy
 *
 * Authorization rides `adminOrErpGuard`: an application admin always passes;
 * an organization member needs `code_number:read` (list, preview) or
 * `code_number:update` (save). `appAdminOnly` closes a series to everyone
 * but application admins (warehouse, ADR-0008).
 */
import type { AdminOrErpContext } from '@authorization/elysia-auth';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { ok } from '@http/response';
import { z } from 'zod';

import { CODE_TYPE_CODES, type CodeType, PATTERN_MAX_LENGTH, RESET_POLICIES } from './domain';
import type { CodeNumberingServiceBase, TCodeNumberSetting } from './service-base';

const codeTypeParamSchema = z.object({
	codeType: z.string().min(1).max(32).describe('Code type of the series, e.g. `quotation`; one of the types the module owns (`GET` lists them)'),
});

/** `data` of the list and save routes: one numbering series as the settings page shows it. */
const codeNumberSettingViewSchema = z.object({
	codeType: z.enum(Object.keys(CODE_TYPE_CODES) as [CodeType, ...CodeType[]]).describe('Series identifier'),
	typeCode: z.string().describe('The `{TYPE}` value of the series, e.g. `QT`'),
	pattern: z.string().describe('Effective pattern (the default when none is saved)'),
	resetPolicy: z.enum(RESET_POLICIES).describe('When the counter restarts at 1'),
	isDefault: z.boolean().describe('True when no override is saved and the built-in defaults apply'),
	nextNumber: z.string().describe('The number the next document would get; not reserved'),
	maxLength: z.number().int().nullable().describe('Length the rendered code must fit, when the column limits it'),
	sampleContext: z
		.object({
			supplier: z.string().optional(),
			category: z.string().optional(),
			customer: z.string().optional(),
		})
		.describe('Values the example was rendered with for `{SUPPLIER}`, `{CATEGORY}` and `{CUSTOMER}`'),
});

/** `data` of the preview route. */
const codeNumberPreviewViewSchema = codeNumberSettingViewSchema.pick({ nextNumber: true, maxLength: true, sampleContext: true });

/** `/docs` must match what the numbering service returns. */
export type TCodeNumberingDocs = [AssertDoc<DocFits<TCodeNumberSetting, typeof codeNumberSettingViewSchema>>];

/** Body of the preview and save routes. */
export const codeNumberSettingSchema = z.object({
	pattern: z
		.string()
		.trim()
		.min(1)
		.max(PATTERN_MAX_LENGTH)
		.describe('Pattern of tokens and literal text, e.g. `{TYPE}/{COMPANY}/{YYYY}/{SEQ:4}`. Tokens: `{SEQ}`/`{SEQ:n}`, `{TYPE}`, `{COMPANY}`, `{ORG}`, `{MM}`, `{MM_ROMAN}`, `{YY}`, `{YYYY}`, plus `{SUPPLIER}`/`{CATEGORY}` (purchase orders) and `{CUSTOMER}` (warranties)'),
	resetPolicy: z.enum(RESET_POLICIES).describe('When the counter restarts at 1'),
});

/**
 * Body of the preview route: the setting plus optional preview hints.
 *
 * @remarks
 * `supplierCompanyId` renders the PO example with that supplier's code
 * instead of the longest live one (K6). Series without `{SUPPLIER}` ignore it.
 */
export const codeNumberPreviewSchema = codeNumberSettingSchema.extend({
	supplierCompanyId: z.uuid().nullish().describe('Supplier whose code renders `{SUPPLIER}` in the example (purchase orders only); ignored by other series'),
});

/** Options of {@link codeNumberingController}. */
export type TCodeNumberingControllerOptions = {
	/** Unique plugin name, e.g. `sale-code-numbering`. */
	name: string;
	/** The owning module's URL prefix, e.g. `/sales`. */
	prefix: string;
	/** OpenAPI tag. */
	tag: string;
	/** The owning module's numbering service. */
	service: CodeNumberingServiceBase;
	/** Only application admins may read or change this schema's series. */
	appAdminOnly?: boolean;
};

/** The handler context (`domainPlugin` is untyped, the guard resolves `erp`). */
type TCtx = { erp: AdminOrErpContext; params: unknown; body: unknown };

const ctxOf = (context: Record<string, unknown>) => context as unknown as TCtx;

/** Builds the code-numbering routes of one module. */
export function codeNumberingController(options: TCodeNumberingControllerOptions) {
	const { service, appAdminOnly = false } = options;
	const read = { permission: ['code_number:read'] as const, appAdminOnly };
	const update = { permission: ['code_number:update'] as const, appAdminOnly };

	return domainPlugin({
		name: options.name,
		prefix: `${options.prefix}/code-numberings`,
		tags: [options.tag, 'Code Numbering'],
		guards: 'admin-or-erp',
	})
		.get('', async (context) => ok(await service.listSettings(ctxOf(context).erp.organizationId)), {
			adminOrErp: read,
			detail: routeDoc({
				summary: `List numbering series (${options.tag})`,
				description:
					'Every document-number series this module issues, each with its effective pattern, reset policy and the number the next document would get. The next number is a preview and is not reserved. A series with no saved override reports `isDefault: true` and the built-in pattern.',
				permission: read.permission,
				response: z.array(codeNumberSettingViewSchema),
				errors: { 422: 'The company profile has not been saved yet, so `{COMPANY}` cannot be rendered' },
			}),
		})
		.post(
			'/:codeType/preview',
			async (context) => {
				const { erp, params, body } = ctxOf(context);
				const { supplierCompanyId, ...setting } = codeNumberPreviewSchema.parse(body);
				return ok(
					await service.previewSetting(
						codeTypeParamSchema.parse(params).codeType,
						setting,
						erp.organizationId,
						{ supplierCompanyId },
					),
				);
			},
			{
				adminOrErp: read,
				detail: routeDoc({
					summary: 'Preview a numbering pattern',
					description:
						'Validates a pattern and renders the number it would produce, using the series’ current counter. Nothing is saved or reserved, so the settings page can call it on every keystroke. For purchase orders, `supplierCompanyId` picks the supplier code used for `{SUPPLIER}`; otherwise the longest live supplier code is used so a number that is too long shows up before approval fails.',
					permission: read.permission,
					params: codeTypeParamSchema,
					body: codeNumberPreviewSchema,
					response: codeNumberPreviewViewSchema,
					errors: {
						404: 'The code type is not one of this module’s series',
						422: 'The pattern is invalid (`errors[0].key` is `numbering.pattern.<problem>`), or the company profile has not been saved yet',
					},
				}),
			},
		)
		.put(
			'/:codeType',
			async (context) => {
				const { erp, params, body } = ctxOf(context);
				return ok(
					await service.updateSetting(
						codeTypeParamSchema.parse(params).codeType,
						codeNumberSettingSchema.parse(body),
						erp.session.user.id,
						erp.organizationId,
					),
				);
			},
			{
				adminOrErp: update,
				detail: routeDoc({
					summary: 'Save a numbering series',
					description:
						'Saves the pattern and reset policy of one series. Numbers already issued are never recomputed: the change applies to documents numbered afterwards. Returns the series as the list shows it.',
					permission: update.permission,
					params: codeTypeParamSchema,
					body: codeNumberSettingSchema,
					response: codeNumberSettingViewSchema,
					errors: {
						404: 'The code type is not one of this module’s series',
						422: 'The pattern is invalid (`errors[0].key` is `numbering.pattern.<problem>`), or the company profile has not been saved yet',
					},
				}),
			},
		);
}
