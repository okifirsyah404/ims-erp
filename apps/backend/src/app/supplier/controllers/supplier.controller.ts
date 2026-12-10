import { z } from 'zod';
import { container } from 'tsyringe';
import type { ErpContext } from '@authorization/elysia-auth';
import {
	type IPermissionResolver,
	PERMISSION_RESOLVER_TOKEN,
} from '@authorization/permission-resolver';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { fileOf, type TImportResult, xlsxResponse } from '@shared/import';
import { created, noContent, ok, okPaginated } from '@http/response';
import type {
	TSupplierCompanySelect,
	TSupplierSelect,
} from '@drizzle/schemas/supplier.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';
import { SUPPLIER_SERVICE_TOKEN } from '../constants/di';
import {
	supplierAddressParamSchema,
	supplierAddressSchema,
	supplierCompanyAddressSchema,
	supplierCompanyCreateSchema,
	supplierCompanyListQuerySchema,
	supplierCompanyUpdateSchema,
	supplierCreateSchema,
	supplierListQuerySchema,
	supplierUpdateSchema,
	type TSupplierCompanyView,
	updateSupplierAddressSchema,
	updateSupplierCompanyAddressSchema,
} from '../contracts/supplier.contract';
import {
	supplierCompanyAddressRowSchema,
	supplierCompanySchema,
	supplierCompanyViewSchema,
	supplierImportResultSchema,
	supplierPersonAddressRowSchema,
	supplierPersonSchema,
} from '../contracts/supplier-response.contract';
import { uuidParamSchema } from '../contracts/params.schema';
import { SupplierBankForbiddenError } from '../errors/supplier.errors';

/** Bank columns of a supplier company, restricted to supplier:read_bank. */
const BANK_FIELDS = ['bankName', 'bankAccountNumber', 'bankAccountHolder'] as const;

/** A company row as sent: the bank columns are dropped without `supplier:read_bank`. */
type TBankField = (typeof BANK_FIELDS)[number];
type TCompanyOut<T> = Omit<T, TBankField> & Partial<Pick<T, Extract<TBankField, keyof T>>>;

/**
 * Drift guards: the documented response schemas must equal what the service
 * returns (both directions), so `/docs` cannot silently go stale.
 */
export type TSupplierDocs = [
	AssertDoc<DocFits<TCompanyOut<TSupplierCompanySelect>, typeof supplierCompanySchema>>,
	AssertDoc<DocFits<TSupplierSelect, typeof supplierPersonSchema>>,
	AssertDoc<DocFits<TAddressView, typeof supplierCompanyAddressRowSchema>>,
	AssertDoc<DocFits<TAddressView, typeof supplierPersonAddressRowSchema>>,
	AssertDoc<DocFits<TCompanyOut<TSupplierCompanyView>, typeof supplierCompanyViewSchema>>,
	AssertDoc<DocFits<TImportResult, typeof supplierImportResultSchema>>,
];

function hideBank<T extends object>(row: T): T {
	const copy = { ...row } as Record<string, unknown>;
	for (const field of BANK_FIELDS) delete copy[field];
	return copy as T;
}

const COMPANY_NOT_FOUND = 'The supplier company does not exist or was deleted (`procurement.supplierNotFound`)';
const PERSON_NOT_FOUND = 'The supplier person does not exist or was deleted (`procurement.supplierNotFound`)';
const ADDRESS_NOT_FOUND = 'The owner or the address does not exist or was deleted (`procurement.supplierNotFound`)';
const VILLAGE_NOT_FOUND = 'The `villageId` does not exist (`location.villageNotFound`)';
const BANK_FORBIDDEN = 'The body carries bank fields but the caller lacks `supplier:read_bank` (`supplier.bankForbidden`)';
const BANK_VISIBILITY = 'The bank fields are omitted from the response unless the caller has `supplier:read_bank`.';
const NUMBERING_REQUIRED = 'The numbering pattern uses `{ORG}` but the request has no organization (`numbering.organizationRequired`)';

/**
 * REST controller for the supplier master (`/suppliers`).
 *
 * @remarks
 * HTTP concerns only. Suppliers are company-wide (ADR-0011). The actor always
 * comes from `ctx.erp`, never from the body. Bank details ride along on the
 * company row; exposure is gated by `supplier:read_bank` here and at every
 * other read site through `ExportedSupplierService`.
 */
export class SupplierController {
	static plugin() {
		const service = container.resolve(SUPPLIER_SERVICE_TOKEN);
		const permissions = container.resolve<IPermissionResolver>(PERMISSION_RESOLVER_TOKEN);
		const canSeeBank = (erp: ErpContext) =>
			permissions.hasPermission(
				erp.organizationId,
				erp.member.role.split(',').map((role) => role.trim()),
				{ supplier: ['read_bank'] },
			);
		/** Rejects a write that carries bank fields without supplier:read_bank. */
		const assertBankWrite = async (erp: ErpContext, input: object) => {
			const touchesBank = BANK_FIELDS.some((field) => (input as Record<string, unknown>)[field] !== undefined);
			if (touchesBank && !(await canSeeBank(erp))) throw new SupplierBankForbiddenError();
		};
		const view = async <T extends object>(erp: ErpContext, row: T | null): Promise<T | null> =>
			row === null || (await canSeeBank(erp)) ? row : hideBank(row);

		return domainPlugin({
			name: 'supplier-master',
			prefix: '/suppliers',
			tags: ['Supplier'],
			guards: 'erp',
		})
			.get(
				'/companies',
				async ({ query, erp }) => {
					const page = await service.listCompanies(supplierCompanyListQuerySchema.parse(query));
					return okPaginated((await canSeeBank(erp)) ? page : { ...page, data: page.data.map(hideBank) });
				},
				{
					erp: { permission: ['supplier:read'] },
					detail: routeDoc({
						summary: 'List supplier companies',
						description: `Pages through the live supplier companies, filtered by status and a text search and sorted by name, code or creation time. ${BANK_VISIBILITY}`,
						permission: ['supplier:read'],
						query: supplierCompanyListQuerySchema,
						response: supplierCompanySchema,
						paginated: true,
					}),
				},
			)
			// L-12-D: before `/companies/:id`, so `import` is never read as an id.
			.get('/companies/import/template', async () => xlsxResponse(await service.companyTemplate(), 'template-pemasok.xlsx'), {
				erp: { permission: ['supplier:create'] },
				detail: routeDoc({
					summary: 'Download the supplier import template',
					description:
						'Returns the `.xlsx` template of the supplier company import (columns `kode`, `nama`, `jenis`, `nama_legal`, `npwp`, `email`, `telepon`, `website`, `catatan`) with one example row. Bank details are not part of the import.',
					permission: ['supplier:create'],
					response: {
						raw: {
							status: 200,
							description: 'The template workbook',
							contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
						},
					},
				}),
			})
			.post(
				'/companies/import',
				async ({ body, erp }) => ok(await service.importCompanies(erp.session.user.id, erp.organizationId, fileOf(body))),
				{
					erp: { permission: ['supplier:create'] },
					detail: routeDoc({
						summary: 'Import supplier companies from a spreadsheet',
						description:
							'Creates supplier companies from a filled import template (`.xlsx` or `.csv`, at most 2 MB and 2,000 rows). All rows or none: when any row is wrong, nothing is created and the answer is 200 with `imported: 0` and one `errors[]` entry per problem. An empty code is generated from the supplier numbering pattern. Bank details are not imported.',
						permission: ['supplier:create'],
						upload: { field: 'file', description: 'The filled template as `.xlsx` or `.csv`' },
						response: supplierImportResultSchema,
						successDescription: 'Processed; `imported` is 0 and `errors` lists the rows when the file had problems',
						errors: {
							422: 'The file is not `.xlsx`/`.csv`, is larger than 2 MB, has no rows or more than 2,000 (`import.type`, `import.size`, `import.empty`, `import.tooMany`), or the numbering pattern needs an organization (`numbering.organizationRequired`)',
						},
					}),
				},
			)
			.get(
				'/companies/:id',
				async ({ params, erp }) =>
					ok(await view(erp, await service.getCompany(uuidParamSchema.parse(params).id))),
				{
					erp: { permission: ['supplier:read'] },
					detail: routeDoc({
						summary: 'Get a supplier company',
						description: `Returns one supplier company with its live people (the first 100) and its addresses. ${BANK_VISIBILITY}`,
						permission: ['supplier:read'],
						params: uuidParamSchema,
						response: supplierCompanyViewSchema,
						errors: { 404: COMPANY_NOT_FOUND },
					}),
				},
			)
			.post(
				'/companies',
				async ({ body, erp, status }) => {
					const input = supplierCompanyCreateSchema.parse(body);
					await assertBankWrite(erp, input);
					return status(201, created(await view(erp, await service.createCompany(input, erp.session.user.id, erp.organizationId))));
				},
				{
					erp: { permission: ['supplier:create'] },
					detail: routeDoc({
						summary: 'Create a supplier company',
						description: `Creates an active supplier company. An empty \`code\` is generated from the supplier numbering pattern (in the same transaction as the insert, so a refused insert does not use a number up); a typed code is kept as is. The NPWP must be free among live suppliers. Bank fields may only be sent by callers with \`supplier:read_bank\`. ${BANK_VISIBILITY}`,
						permission: ['supplier:create'],
						body: supplierCompanyCreateSchema,
						response: supplierCompanySchema,
						status: 201,
						errors: {
							403: BANK_FORBIDDEN,
							409: 'The code or the NPWP is already used by a live supplier (`procurement.supplierCodeTaken`, `procurement.supplierTaxIdTaken`)',
							422: NUMBERING_REQUIRED,
						},
					}),
				},
			)
			.patch(
				'/companies/:id',
				async ({ params, body, erp }) => {
					const patch = supplierCompanyUpdateSchema.parse(body);
					await assertBankWrite(erp, patch);
					return ok(await view(erp, await service.updateCompany(uuidParamSchema.parse(params).id, patch)));
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Update a supplier company',
						description: `Changes the sent fields of a supplier company; every field is optional. A new NPWP must be free among live suppliers. Bank fields may only be sent by callers with \`supplier:read_bank\`. Status is changed with activate and deactivate, not here. ${BANK_VISIBILITY}`,
						permission: ['supplier:update'],
						params: uuidParamSchema,
						body: supplierCompanyUpdateSchema,
						response: supplierCompanySchema,
						errors: {
							403: BANK_FORBIDDEN,
							404: COMPANY_NOT_FOUND,
							409: 'The NPWP is already used by another live supplier (`procurement.supplierTaxIdTaken`)',
						},
					}),
				},
			)
			.post(
				'/companies/:id/activate',
				async ({ params, erp }) =>
					ok(await view(erp, await service.setCompanyActive(uuidParamSchema.parse(params).id, true))),
				{
					erp: { permission: ['supplier:archive'] },
					detail: routeDoc({
						summary: 'Reactivate a supplier company',
						description: `Moves an inactive supplier company back to \`active\`, so it can be used on new purchase orders again. ${BANK_VISIBILITY}`,
						permission: ['supplier:archive'],
						params: uuidParamSchema,
						response: supplierCompanySchema,
						errors: {
							404: COMPANY_NOT_FOUND,
							409: 'The company is already active (`procurement.supplierAlreadyActive`)',
						},
					}),
				},
			)
			.post(
				'/companies/:id/deactivate',
				async ({ params, erp }) =>
					ok(await view(erp, await service.setCompanyActive(uuidParamSchema.parse(params).id, false))),
				{
					erp: { permission: ['supplier:archive'] },
					detail: routeDoc({
						summary: 'Deactivate a supplier company',
						description: `Moves an active supplier company to \`inactive\`: it stays readable but cannot be used on new purchase orders. ${BANK_VISIBILITY}`,
						permission: ['supplier:archive'],
						params: uuidParamSchema,
						response: supplierCompanySchema,
						errors: {
							404: COMPANY_NOT_FOUND,
							409: 'The company is already inactive (`procurement.supplierAlreadyInactive`)',
						},
					}),
				},
			)
			.get(
				'/people',
				async ({ query }) =>
					okPaginated(
						await service.listPeople(supplierListQuerySchema.parse(query)),
					),
				{
					erp: { permission: ['supplier:read'] },
					detail: routeDoc({
						summary: 'List supplier people',
						description: 'Pages through the live supplier people (persons in charge and individual suppliers), optionally of one company.',
						permission: ['supplier:read'],
						query: supplierListQuerySchema,
						response: supplierPersonSchema,
						paginated: true,
					}),
				},
			)
			.post(
				'/people',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await service.createPerson(
								supplierCreateSchema.parse(body),
								erp.session.user.id,
							),
						),
					),
				{
					erp: { permission: ['supplier:create'] },
					detail: routeDoc({
						summary: 'Create a supplier person',
						description:
							'Creates a supplier person: the person in charge of a supplier company, or an individual supplier when `companyId` is empty. A new primary person replaces the primary one of the company.',
						permission: ['supplier:create'],
						body: supplierCreateSchema,
						response: supplierPersonSchema,
						status: 201,
						errors: { 404: COMPANY_NOT_FOUND },
					}),
				},
			)
			.patch(
				'/people/:id',
				async ({ params, body }) =>
					ok(
						await service.updatePerson(
							uuidParamSchema.parse(params).id,
							supplierUpdateSchema.parse(body),
						),
					),
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Update a supplier person',
						description: 'Changes the sent fields of a live supplier person; every field is optional.',
						permission: ['supplier:update'],
						params: uuidParamSchema,
						body: supplierUpdateSchema,
						response: supplierPersonSchema,
						errors: { 404: PERSON_NOT_FOUND },
					}),
				},
			)
			.delete(
				'/people/:id',
				async ({ params }) => {
					await service.removePerson(uuidParamSchema.parse(params).id);
					return noContent();
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Remove a supplier person',
						description: 'Soft-deletes a live supplier person; the row is kept but no longer listed. Answers `data: null`.',
						permission: ['supplier:update'],
						params: uuidParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: PERSON_NOT_FOUND },
					}),
				},
			)
			// Company addresses -------------------------------------------------
			.post(
				'/companies/:id/addresses',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await service.addCompanyAddress(
								uuidParamSchema.parse(params).id,
								supplierCompanyAddressSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Add a supplier company address',
						description: 'Adds an address to a live supplier company. A supplied `villageId` must exist in the location module.',
						permission: ['supplier:update'],
						params: uuidParamSchema,
						body: supplierCompanyAddressSchema,
						response: supplierCompanyAddressRowSchema,
						status: 201,
						errors: { 404: `${COMPANY_NOT_FOUND}; or ${VILLAGE_NOT_FOUND}` },
					}),
				},
			)
			.patch(
				'/companies/:id/addresses/:addressId',
				async ({ params, body }) => {
					const { id, addressId } = supplierAddressParamSchema.parse(params);
					return ok(
						await service.updateCompanyAddress(
							id,
							addressId,
							updateSupplierCompanyAddressSchema.parse(body),
						),
					);
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Update a supplier company address',
						description: 'Changes the sent fields of an address of the company; every field is optional. A supplied `villageId` must exist in the location module.',
						permission: ['supplier:update'],
						params: supplierAddressParamSchema,
						body: updateSupplierCompanyAddressSchema,
						response: supplierCompanyAddressRowSchema,
						errors: { 404: `${ADDRESS_NOT_FOUND}; or ${VILLAGE_NOT_FOUND}` },
					}),
				},
			)
			.delete(
				'/companies/:id/addresses/:addressId',
				async ({ params }) => {
					const { id, addressId } = supplierAddressParamSchema.parse(params);
					await service.removeCompanyAddress(id, addressId);
					return noContent();
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Remove a supplier company address',
						description: 'Soft-deletes an address of the company. Answers `data: null`.',
						permission: ['supplier:update'],
						params: supplierAddressParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			)
			// Person addresses ---------------------------------------------------
			.post(
				'/people/:id/addresses',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await service.addPersonAddress(
								uuidParamSchema.parse(params).id,
								supplierAddressSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Add a supplier person address',
						description: 'Adds an address to a live supplier person. A supplied `villageId` must exist in the location module.',
						permission: ['supplier:update'],
						params: uuidParamSchema,
						body: supplierAddressSchema,
						response: supplierPersonAddressRowSchema,
						status: 201,
						errors: { 404: `${PERSON_NOT_FOUND}; or ${VILLAGE_NOT_FOUND}` },
					}),
				},
			)
			.patch(
				'/people/:id/addresses/:addressId',
				async ({ params, body }) => {
					const { id, addressId } = supplierAddressParamSchema.parse(params);
					return ok(
						await service.updatePersonAddress(
							id,
							addressId,
							updateSupplierAddressSchema.parse(body),
						),
					);
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Update a supplier person address',
						description: 'Changes the sent fields of an address of the person; every field is optional. A supplied `villageId` must exist in the location module.',
						permission: ['supplier:update'],
						params: supplierAddressParamSchema,
						body: updateSupplierAddressSchema,
						response: supplierPersonAddressRowSchema,
						errors: { 404: `${ADDRESS_NOT_FOUND}; or ${VILLAGE_NOT_FOUND}` },
					}),
				},
			)
			.delete(
				'/people/:id/addresses/:addressId',
				async ({ params }) => {
					const { id, addressId } = supplierAddressParamSchema.parse(params);
					await service.removePersonAddress(id, addressId);
					return noContent();
				},
				{
					erp: { permission: ['supplier:update'] },
					detail: routeDoc({
						summary: 'Remove a supplier person address',
						description: 'Soft-deletes an address of the person. Answers `data: null`.',
						permission: ['supplier:update'],
						params: supplierAddressParamSchema,
						response: z.null(),
						successDescription: 'Removed; `data` is null',
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			);
	}
}
