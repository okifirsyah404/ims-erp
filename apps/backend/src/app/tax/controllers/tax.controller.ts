import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import { EXPORTED_COMPANY_SERVICE_TOKEN } from '@app/company/constants/di';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { created, ok, okPaginated } from '@http/response';
import {
	coretaxPatchSchema,
	pph21TablesQuerySchema,
	recapQuerySchema,
	taxCorrectionCreateSchema,
	taxIdParamSchema,
	taxPreviewSchema,
	taxRecordCreateSchema,
	taxRecordListQuerySchema,
	taxRecordTransitionSchema,
	taxRecordUpdateSchema,
	taxTypeCreateSchema,
	taxTypeListQuerySchema,
	taxTypeUpdateSchema,
	withholdingCreateSchema,
	withholdingListQuerySchema,
	withholdingPatchSchema,
	withholdingTransitionSchema,
} from '../contracts/tax.contract';
import {
	pph21TablesSchema,
	taxCorrectionSchema,
	taxPreviewResultSchema,
	taxRecapSchema,
	taxRecordSchema,
	taxRemovedSchema,
	taxTypeRowSchema,
	taxTypeViewSchema,
	terImportResultSchema,
	withholdingSchema,
} from '../contracts/tax-response.contract';
import { CORETAX_EXPORT_SERVICE_TOKEN, PPH21_TABLE_SERVICE_TOKEN, TAX_SERVICE_TOKEN } from '../constants/di';
import type { Pph21TableService } from '../services/pph21-table.service';
import type { CoretaxExportService } from '../services/coretax-export.service';
import type { TaxService, TTaxTypeView } from '../services/tax.service';
import type { TTerImportResult, TTerVersion } from '../contracts/pph21.contract';
import type { TPph21Tables } from '../utils/pph21';
import type {
	TTaxCorrectionSelect,
	TTaxRecordSelect,
	TTaxSelect,
	TWithholdingTaxRecordSelect,
} from '@drizzle/schemas/tax.schema';
import { recapToCsv } from '../utils/tax-csv';
import { recapToXlsx } from '../utils/tax-xlsx';

/** `/docs` must match what the services return. */
export type TTaxDocs = [
	AssertDoc<DocFits<TTaxSelect, typeof taxTypeRowSchema>>,
	AssertDoc<DocFits<TTaxTypeView, typeof taxTypeViewSchema>>,
	AssertDoc<DocFits<TTaxRecordSelect, typeof taxRecordSchema>>,
	AssertDoc<DocFits<TTaxCorrectionSelect, typeof taxCorrectionSchema>>,
	AssertDoc<DocFits<TWithholdingTaxRecordSelect, typeof withholdingSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<TaxService['previewTax']>>, typeof taxPreviewResultSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<TaxService['recap']>>, typeof taxRecapSchema>>,
	AssertDoc<DocFits<TPph21Tables & { terVersions: TTerVersion[] }, typeof pph21TablesSchema>>,
	AssertDoc<DocFits<TTerImportResult, typeof terImportResultSchema>>,
];

/** Errors of a transition that the state machine can refuse. */
const RECORD_NOT_FOUND = 'Tax record not found (`accounting.taxRecordNotFound`)';
const WITHHOLDING_NOT_FOUND = 'Withholding record not found (`accounting.withholdingNotFound`)';
const TAX_TYPE_NOT_FOUND = 'Tax rate row not found (`accounting.taxTypeNotFound`)';
const NO_RATE = 'No active rate of the tax code covers the date (`accounting.taxRateNotFound`)';

/**
 * REST controller for the tax slice (ERP-0016).
 *
 * @remarks
 * Permissions come from the existing `tax` resource in
 * `erp-permissions.ts` (D9): `read` views, `update` edits rates, records and
 * corrections, `verify` moves a record or withholding row through its status,
 * `export` is reserved for CSV/XLSX (phases 2 and 3). Controllers only parse,
 * call the service, and envelope the result.
 */
export class TaxController {
	/** Builds the Elysia plugin mounting `/tax`. */
	static plugin() {
		const tax = container.resolve<TaxService>(TAX_SERVICE_TOKEN);
		const coretax = container.resolve<CoretaxExportService>(CORETAX_EXPORT_SERVICE_TOKEN);
		const pph21 = container.resolve<Pph21TableService>(PPH21_TABLE_SERVICE_TOKEN);

		const ctxOf = (erp: ErpContext) => ({
			organizationId: erp.organizationId,
			actorUserId: erp.session.user.id,
		});

		return domainPlugin({
			name: 'tax',
			prefix: '/taxes',
			tags: ['Tax'],
			guards: 'erp',
		})
			/* ---------------- PPh 21 tables (ERP-0138) ---------------- */
			.get(
				'/pph21/tables',
				async ({ query }) => {
					const { date } = pph21TablesQuerySchema.parse(query);
					return ok({ ...(await pph21.tables(date ?? new Date().toISOString().slice(0, 10))), terVersions: await pph21.terVersions() });
				},
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Get the PPh 21 tables in force',
						description:
							'PTKP, TER and Pasal 17 (progressive bracket) tables in force on a date (default today), each with the effective date of its set, plus every stored TER version. The tables are global reference data, not per organization. A set with no rows in force comes back empty with a null effective date.',
						permission: ['tax:read'],
						query: pph21TablesQuerySchema,
						response: pph21TablesSchema,
					}),
				},
			)
			.get(
				'/pph21/ter-rates/template.csv',
				() =>
					new Response(pph21.template(), {
						headers: {
							'content-type': 'text/csv; charset=utf-8',
							'content-disposition': 'attachment; filename="ter-template.csv"',
						},
					}),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Download the TER import template',
						description:
							'CSV with the header and one illustrative row of the TER import (`kategori, penghasilan_bruto_dari, tarif_persen, berlaku_mulai`). Fill it with the official PP 58/2023 table and send it to the import route.',
						permission: ['tax:read'],
						response: { raw: { status: 200, description: 'The CSV template', contentType: 'text/csv' } },
					}),
				},
			)
			.post(
				'/pph21/ter-rates/import',
				async ({ body }) => {
					const file = body && typeof body === 'object' && 'file' in body ? (body as { file: unknown }).file : undefined;
					return ok(await pph21.importTer(file));
				},
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Import the TER table from CSV',
						description:
							'Imports the official TER table. The import is all or nothing: every row is validated first, and when any row is wrong nothing is stored and the response is 200 with `imported: 0` and the list of `errors` (row, code, value). When the file is clean, the live rows of each effective date it carries are replaced by the imported ones. Every category in the file must start at a lower bound of 0. The file must be a `.csv` of at most 1 MB and 2,000 data rows; semicolon-separated files and Indonesian decimals are accepted.',
						permission: ['tax:update'],
						upload: { field: 'file', description: 'The TER table as a `.csv` file (at most 1 MB, 2,000 rows)' },
						response: terImportResultSchema,
						successDescription: 'The outcome; check `errors`: when not empty nothing was imported',
						errors: {
							422: 'The file was rejected before its rows were read: not a `.csv` (`accounting.terImport.type`), empty (`accounting.terImport.empty`), larger than 1 MB (`accounting.terImport.size`) or more than 2,000 rows (`accounting.terImport.tooMany`)',
						},
					}),
				},
			)
			/* ---------------- tax types ---------------- */
			.get(
				'',
				async ({ query, erp }) =>
					okPaginated(
						await tax.listTaxTypes({
							organizationId: erp.organizationId,
							...taxTypeListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'List tax rates',
						description:
							'One page of the organization’s effective-dated tax rate rows. Each row carries `inUse`: true when the rate is locked, that is already in force or referenced by a tax record, a withholding row, a sale receipt or a payment.',
						permission: ['tax:read'],
						query: taxTypeListQuerySchema,
						response: taxTypeViewSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/:id',
				async ({ params, erp }) =>
					ok(
						await tax.getTaxType(
							erp.organizationId,
							taxIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Get a tax rate',
						description: 'One effective-dated tax rate row of the organization.',
						permission: ['tax:read'],
						params: taxIdParamSchema,
						response: taxTypeRowSchema,
						errors: { 404: TAX_TYPE_NOT_FOUND },
					}),
				},
			)
			.post(
				'',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await tax.createTaxType(
								taxTypeCreateSchema.parse(body),
								ctxOf(erp),
							),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Create a tax rate',
						description:
							'Creates one effective-dated rate row. A rate change is a new row with a new start date, never an edit of the old one. The row is refused when its effective window overlaps another live row of the same tax code.',
						permission: ['tax:update'],
						body: taxTypeCreateSchema,
						status: 201,
						response: taxTypeRowSchema,
						successDescription: 'The created rate row',
						errors: { 409: 'The effective window overlaps another rate of the same code (`accounting.taxTypeOverlap`)' },
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp }) =>
					ok(
						await tax.updateTaxType(
							taxIdParamSchema.parse(params).id,
							taxTypeUpdateSchema.parse(body),
							ctxOf(erp),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Update a tax rate',
						description:
							'Updates name, active flag or end date at any time. Rate, base and inclusive flag can change only while the row is not yet in force and not referenced by any tax record, withholding, receipt or payment; sending a locked field with its current value is accepted. Code, kind and start date are the identity of the row and are rejected. A new end date is re-checked against the other rows of the same code.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						body: taxTypeUpdateSchema,
						response: taxTypeRowSchema,
						errors: {
							404: TAX_TYPE_NOT_FOUND,
							409: 'The rate, base or inclusive flag changed on a row already in force or in use (`accounting.taxTypeLocked`), or the new end date overlaps another rate of the same code (`accounting.taxTypeOverlap`)',
						},
					}),
				},
			)
			.delete(
				'/:id',
				async ({ params, erp }) => {
					await tax.removeTaxType(
						taxIdParamSchema.parse(params).id,
						ctxOf(erp),
					);
					return ok({ removed: true });
				},
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Delete a tax rate',
						description:
							'Soft-deletes a rate row. Refused while any tax record, withholding row, sale receipt or payment still references it, so history stays readable. A row already in force but never referenced can still be removed.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						response: taxRemovedSchema,
						errors: {
							404: TAX_TYPE_NOT_FOUND,
							409: 'The rate is still referenced by a record, withholding, receipt or payment (`accounting.taxTypeInUse`)',
						},
					}),
				},
			)
			/* ---------------- period records ---------------- */
			.get(
				'/recap',
				async ({ query, erp }) => {
					const { year, month } = recapQuerySchema.parse(query);
					return ok(await tax.recap(erp.organizationId, year, month));
				},
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Recap a tax period',
						description:
							'Every working paper of the period with its corrections summed: `netPayable` is the paper’s tax amount plus its corrections, and `totalNetPayable` adds all lines. The original tax amount is never rewritten by a correction. Since the tax deposits (ERP-0259, M10-11) every line also shows what was paid to the state (`paid`, the sum of the posted deposits), what remains (`remaining` = `netPayable` minus `paid`) and the deposits behind it (`payments`); `paymentStatus` is `paid` when nothing remains of a positive amount, `partial` when part is paid, `unpaid` otherwise and `not_payable` for kinds that are never deposited (PPN input, other). `totalPaid` and `totalRemaining` add the lines. Deposits made before ERP-0259 have no row and are not counted.',
						permission: ['tax:read'],
						query: recapQuerySchema,
						response: taxRecapSchema,
					}),
				},
			)
			/* ---------------- Coretax XML (ERP-0140) ---------------- */
			.get(
				'/coretax/faktur.xml',
				async ({ query, erp, set }) => {
					const { year, month } = recapQuerySchema.parse(query);
					const { xml } = await coretax.fakturXml(erp.organizationId, year, month);
					set.headers['content-type'] = 'application/xml; charset=utf-8';
					set.headers['content-disposition'] = `attachment; filename="coretax-faktur-${year}-${String(month).padStart(2, '0')}.xml"`;
					return xml;
				},
				{
					erp: { permission: ['tax:export'] },
					detail: routeDoc({
						summary: 'Export output invoices as Coretax XML',
						description:
							'Downloads the output invoices of a period as a Coretax `TaxInvoiceBulk` XML file for manual upload. The seller NPWP comes from the company profile and the buyer data from each invoice’s customer snapshot. The format stays unverified until a test import in Coretax passes.',
						permission: ['tax:export'],
						query: recapQuerySchema,
						response: { raw: { status: 200, description: 'The Coretax XML file', contentType: 'application/xml' } },
					}),
				},
			)
			.get(
				'/coretax/bupot.xml',
				async ({ query, erp, set }) => {
					const { year, month } = recapQuerySchema.parse(query);
					const { xml } = await coretax.bupotXml(erp.organizationId, year, month);
					set.headers['content-type'] = 'application/xml; charset=utf-8';
					set.headers['content-disposition'] = `attachment; filename="coretax-bupot-${year}-${String(month).padStart(2, '0')}.xml"`;
					return xml;
				},
				{
					erp: { permission: ['tax:export'] },
					detail: routeDoc({
						summary: 'Export withholdings as Coretax XML',
						description:
							'Downloads the live, non-reversed withholding rows we withheld (`direction` = `withheld_by_us`) whose bupot period is the requested month as a Coretax `BpuBulk` XML file for manual upload. A customer\u2019s bukti potong (`withheld_from_us`, our PPh 23 credit) is never exported. Each row carries its reference document (`referenceDocumentType`, `referenceDocumentNumber`, `referenceDocumentDate`); a manual row without one falls back to `PaymentProof` with its own code and date (M10-9). Rows without a period never appear. The format stays unverified until a test import in Coretax passes.',
						permission: ['tax:export'],
						query: recapQuerySchema,
						response: { raw: { status: 200, description: 'The Coretax XML file', contentType: 'application/xml' } },
					}),
				},
			)
			.patch(
				'/withholdings/:id/coretax',
				async ({ params, body, erp }) =>
					ok(await coretax.updateCoretax(erp.organizationId, taxIdParamSchema.parse(params).id, coretaxPatchSchema.parse(body))),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Record Coretax data of a withholding',
						description:
							'Stores the bukti-potong data (slip number, counterparty NPWP, tax object code) and the Coretax upload status of a withholding. Allowed in any withholding status except `reversed`; it does not move the withholding status. Refused for a customer\u2019s bukti potong (`withheld_from_us`): it is our tax credit, not a Coretax upload of ours.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						body: coretaxPatchSchema,
						response: withholdingSchema,
						errors: {
							404: 'Withholding not found, soft-deleted or already reversed (`accounting.withholdingNotFound`)',
							409: 'The row is a customer\u2019s bukti potong, our tax credit, which is not exported to Coretax (`accounting.withholdingCreditNotExportable`)',
						},
					}),
				},
			)
			.get(
				'/export.csv',
				async ({ query, erp, set }) => {
					const { year, month } = recapQuerySchema.parse(query);
					const { lines } = await tax.recap(erp.organizationId, year, month);
					set.status = 200;
					set.headers['content-type'] = 'text/csv; charset=utf-8';
					set.headers['content-disposition'] =
						`attachment; filename="tax-recap-${year}-${String(month).padStart(2, '0')}.csv"`;
					return recapToCsv(
						lines.map((line) => ({
							code: line.code,
							taxableBase: line.taxableBase,
							taxAmount: line.taxAmount,
							correctionTotal: line.correctionTotal,
							netPayable: line.netPayable,
							filingStatus: line.filingStatus,
						})),
					);
				},
				{
					erp: { permission: ['tax:export'] },
					detail: routeDoc({
						summary: 'Export a period recap as CSV',
						description: 'Downloads the period recap (one line per working paper: base, tax, corrections, net payable, filing status) as CSV. Placeholder columns until the final layout is agreed (D12).',
						permission: ['tax:export'],
						query: recapQuerySchema,
						response: { raw: { status: 200, description: 'The recap CSV file', contentType: 'text/csv' } },
					}),
				},
			)
			.get(
				'/export.xlsx',
				async ({ query, erp, set }) => {
					const { year, month } = recapQuerySchema.parse(query);
					const [{ lines }, company] = await Promise.all([
						tax.recap(erp.organizationId, year, month),
						container.resolve(EXPORTED_COMPANY_SERVICE_TOKEN).getLetterhead(),
					]);
					const buffer = await recapToXlsx(
						lines.map((line) => ({
							code: line.code,
							taxableBase: line.taxableBase,
							taxAmount: line.taxAmount,
							correctionTotal: line.correctionTotal,
							netPayable: line.netPayable,
							filingStatus: line.filingStatus,
						})),
						{ year, month },
						company,
					);
					set.status = 200;
					set.headers['content-type'] =
						'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
					set.headers['content-disposition'] =
						`attachment; filename="tax-recap-${year}-${String(month).padStart(2, '0')}.xlsx"`;
					return buffer;
				},
				{
					erp: { permission: ['tax:export'] },
					detail: routeDoc({
						summary: 'Export a period recap as XLSX',
						description: 'Downloads the period recap as an Excel workbook with the company letterhead. Same lines as the CSV export; placeholder columns until the final layout is agreed (D12).',
						permission: ['tax:export'],
						query: recapQuerySchema,
						response: {
							raw: {
								status: 200,
								description: 'The recap workbook',
								contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
							},
						},
					}),
				},
			)
			.get(
				'/records',
				async ({ query, erp }) =>
					okPaginated(
						await tax.listTaxRecords({
							organizationId: erp.organizationId,
							...taxRecordListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'List tax working papers',
						description: 'One page of the organization’s period working papers, optionally filtered by period year and month.',
						permission: ['tax:read'],
						query: taxRecordListQuerySchema,
						response: taxRecordSchema,
						paginated: true,
					}),
				},
			)
			// Static `/records/preview` must mount before `/records/:id`; it is a
			// POST so it cannot clash with the GET param route, but keep it first.
			.post(
				'/records/preview',
				async ({ body, erp }) =>
					ok(
						await tax.previewTax(
							erp.organizationId,
							taxPreviewSchema.parse(body),
						),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Preview tax on a base',
						description:
							'Computes the tax on a base for the code of a tax row, using the active rate that covers the given date. Read-only: nothing is stored. The record form calls it before the user saves.',
						permission: ['tax:read'],
						body: taxPreviewSchema,
						response: taxPreviewResultSchema,
						errors: { 404: TAX_TYPE_NOT_FOUND, 422: NO_RATE },
					}),
				},
			)
			.get(
				'/records/:id',
				async ({ params, erp }) =>
					ok(
						await tax.getTaxRecord(
							erp.organizationId,
							taxIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Get a tax working paper',
						description: 'One period working paper with its status, amounts and verifier.',
						permission: ['tax:read'],
						params: taxIdParamSchema,
						response: taxRecordSchema,
						errors: { 404: RECORD_NOT_FOUND },
					}),
				},
			)
			.get(
				'/records/:id/corrections',
				async ({ params, erp }) =>
					ok(
						await tax.listCorrections(
							erp.organizationId,
							taxIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'List corrections of a working paper',
						description: 'Every signed correction added to one working paper.',
						permission: ['tax:read'],
						params: taxIdParamSchema,
						response: taxCorrectionSchema.array(),
						errors: { 404: RECORD_NOT_FOUND },
					}),
				},
			)
			.post(
				'/records',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await tax.createTaxRecord(
								taxRecordCreateSchema.parse(body),
								ctxOf(erp),
							),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Create a draft working paper',
						description:
							'Creates a `draft` working paper for one tax row and period and generates its code. The tax amount is always computed as the base × the rate effective on `rateDate` (default the first day of the period), rounded half-up to the rupiah; a `taxAmount` sent by the caller is ignored. Only one paper may exist per tax row and period.',
						permission: ['tax:update'],
						body: taxRecordCreateSchema,
						status: 201,
						response: taxRecordSchema,
						successDescription: 'The draft working paper',
						errors: {
							404: TAX_TYPE_NOT_FOUND,
							409: 'A paper already exists for this tax row and period (`accounting.taxRecordPeriodTaken`)',
							422: NO_RATE,
						},
					}),
				},
			)
			.patch(
				'/records/:id',
				async ({ params, body, erp }) =>
					ok(
						await tax.updateDraftTaxRecord(
							taxIdParamSchema.parse(params).id,
							taxRecordUpdateSchema.parse(body),
							ctxOf(erp),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Edit a draft working paper',
						description:
							'Edits the base and notes of a `draft` paper. A new base recomputes the tax as base × the rate effective on the first day of the period; a `taxAmount` sent by the caller is ignored. A notes-only edit keeps the stored amount. Once the paper is past `draft` it changes only through a correction.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						body: taxRecordUpdateSchema,
						response: taxRecordSchema,
						errors: {
							404: RECORD_NOT_FOUND,
							409: 'The paper is no longer a draft (`accounting.taxRecordLocked`)',
							422: NO_RATE,
						},
					}),
				},
			)
			.post(
				'/records/:id/transition',
				async ({ params, body, erp }) => {
					const input = taxRecordTransitionSchema.parse(body);
					return ok(
						await tax.transitionTaxRecord(
							taxIdParamSchema.parse(params).id,
							input.to,
							input.filedOn,
							ctxOf(erp),
						),
					);
				},
				{
					erp: { permission: ['tax:verify'] },
					detail: routeDoc({
						summary: 'Verify or file a working paper',
						description:
							'Moves a paper `draft → verified` (stamps the verifier) or `verified → filed` (stamps `filedOn`, default today). No other edge is allowed; a `corrected` paper cannot move. Filing itself happens outside the ERP.',
						permission: ['tax:verify'],
						params: taxIdParamSchema,
						body: taxRecordTransitionSchema,
						response: taxRecordSchema,
						errors: {
							404: RECORD_NOT_FOUND,
							409: 'The status change is not allowed from the current status, or another request changed it first (`accounting.taxTransition`)',
						},
					}),
				},
			)
			.post(
				'/records/:id/corrections',
				async ({ params, body, erp, status }) =>
					status(
						201,
						created(
							await tax.addCorrection(
								taxIdParamSchema.parse(params).id,
								taxCorrectionCreateSchema.parse(body),
								ctxOf(erp),
							),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Add a correction to a working paper',
						description:
							'Adds a signed correction (never zero) to a `verified`, `filed` or already `corrected` paper and moves the paper to `corrected`. The paper’s own `taxAmount` is untouched; the recap adds the corrections on top.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						body: taxCorrectionCreateSchema,
						status: 201,
						response: taxCorrectionSchema,
						successDescription: 'The created correction',
						errors: {
							404: RECORD_NOT_FOUND,
							409: 'The paper is still a draft: edit its amounts instead (`accounting.taxTransition`)',
						},
					}),
				},
			)
			/* ---------------- withholding ---------------- */
			.get(
				'/withholdings',
				async ({ query, erp }) =>
					okPaginated(
						await tax.listWithholding({
							organizationId: erp.organizationId,
							...withholdingListQuerySchema.parse(query),
						}),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'List withholdings',
						description: 'One page of the organization’s withholding (PPh) records. `direction` filters by who withheld: `withheld_by_us` (our bukti potong to a supplier) or `withheld_from_us` (a customer\u2019s bukti potong on a receipt, our PPh 23 credit); omitted lists both.',
						permission: ['tax:read'],
						query: withholdingListQuerySchema,
						response: withholdingSchema,
						paginated: true,
					}),
				},
			)
			.get(
				'/withholdings/:id',
				async ({ params, erp }) =>
					ok(
						await tax.getWithholding(
							erp.organizationId,
							taxIdParamSchema.parse(params).id,
						),
					),
				{
					erp: { permission: ['tax:read'] },
					detail: routeDoc({
						summary: 'Get a withholding',
						description: 'One withholding record with its status, bupot period and Coretax data.',
						permission: ['tax:read'],
						params: taxIdParamSchema,
						response: withholdingSchema,
						errors: { 404: WITHHOLDING_NOT_FOUND },
					}),
				},
			)
			.patch(
				'/withholdings/:id',
				async ({ params, body, erp }) =>
					ok(
						await tax.updateWithholding(
							taxIdParamSchema.parse(params).id,
							withholdingPatchSchema.parse(body),
							ctxOf(erp),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Edit a recorded withholding',
						description:
							'Edits a withholding row while it is `recorded`; later statuses are money already moved and change only through a transition. A new `transactionDate` sent without a period re-derives the period from that date; an explicit period (both parts) always wins. A legacy row with no period gets one on its next edit. The reference document of the bukti potong (`referenceDocument*`) and the customer\u2019s slip number (`withholdingSlipNumber`) can be set or cleared here. For a customer\u2019s bukti potong (`withheld_from_us`) the tax amount is the PPh 23 line of the receipt journal and cannot be changed: void the receipt instead.',
						permission: ['tax:update'],
						params: taxIdParamSchema,
						body: withholdingPatchSchema,
						response: withholdingSchema,
						errors: {
							404: WITHHOLDING_NOT_FOUND,
							409: 'The row is no longer `recorded` (`accounting.withholdingLocked`), or it is a customer\u2019s bukti potong and the tax amount was changed (`accounting.withholdingCreditAmountLocked`)',
						},
					}),
				},
			)
			.post(
				'/withholdings',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await tax.createWithholding(
								withholdingCreateSchema.parse(body),
								ctxOf(erp),
							),
						),
					),
				{
					erp: { permission: ['tax:update'] },
					detail: routeDoc({
						summary: 'Record a withholding',
						description:
							'Records a withholding (PPh) collected on a payment, in status `recorded`. The counterparty is free text with no cross-module validation. The bupot period defaults to the month of `transactionDate`, or to the current Asia/Jakarta month when no date is given; an explicit period (both parts) wins. Without a period a row would never reach a Coretax export. The optional reference document (`referenceDocumentType`, `referenceDocumentNumber`, `referenceDocumentDate`) is what the Coretax export prints; without one the export falls back to `PaymentProof`, the record code and the transaction date (M10-9). Rows created here are always ours (`withheld_by_us`); a customer\u2019s bukti potong is created from the receipt.',
						permission: ['tax:update'],
						body: withholdingCreateSchema,
						status: 201,
						response: withholdingSchema,
						successDescription: 'The recorded withholding',
						errors: { 404: TAX_TYPE_NOT_FOUND },
					}),
				},
			)
			.post(
				'/withholdings/:id/transition',
				async ({ params, body, erp }) =>
					ok(
						await tax.transitionWithholding(
							taxIdParamSchema.parse(params).id,
							withholdingTransitionSchema.parse(body).to,
							ctxOf(erp),
						),
					),
				{
					erp: { permission: ['tax:verify'] },
					detail: routeDoc({
						summary: 'Move a withholding through its status',
						description:
							'Allowed edges: `recorded → verified`, `verified → paid`, `verified → reversed`, `paid → reversed`. `reversed` is final. Reversed rows drop out of the Coretax export and can no longer receive Coretax data. A customer\u2019s bukti potong (`withheld_from_us`) never becomes `paid`: we never pay the PPh 23 a customer withheld, it is our credit.',
						permission: ['tax:verify'],
						params: taxIdParamSchema,
						body: withholdingTransitionSchema,
						response: withholdingSchema,
						errors: {
							404: WITHHOLDING_NOT_FOUND,
							409: 'The status change is not allowed from the current status, the row is a customer\u2019s bukti potong and the target is `paid`, or another request changed it first (`accounting.withholdingTransition`)',
						},
					}),
				},
			);
	}
}
