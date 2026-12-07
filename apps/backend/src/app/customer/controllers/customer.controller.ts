import { sniffImageType, UnsupportedImageError } from '@utils/image.util';
import { container } from 'tsyringe';
import { type AssertDoc, type DocFits, routeDoc, type TRawSuccess } from '@http/openapi';
import { domainPlugin } from '@http/plugin';
import { fileOf, xlsxResponse } from '@shared/import';
import { exportDate, exportTranslator, listWorkbook, xlsxDownload } from '@shared/export/list-export';
import { CUSTOMER_EXPORT_COLUMNS } from '../utils/customer-export-columns';
import { created, noContent, ok, okPaginated } from '@http/response';
import { CUSTOMER_SERVICE_TOKEN } from '../constants/di';
import {
	addressParamSchema,
	companyAddressSchema,
	companyListQuerySchema,
	createCompanySchema,
	createCustomerSchema,
	customerAddressSchema,
	customerListQuerySchema,
	idParamSchema,
	updateCompanyAddressSchema,
	updateCompanySchema,
	updateCustomerAddressSchema,
	updateCustomerSchema,
} from '../contracts/customer.contract';
import {
	companyAddressViewSchema,
	companyDetailSchema,
	companyImportResultSchema,
	companyRowSchema,
	companyViewSchema,
	customerNothingSchema,
	personAddressViewSchema,
	personCreatedSchema,
	personDetailSchema,
	personPhotoSchema,
	personRowSchema,
	personViewSchema,
} from '../contracts/customer-response.contract';
import { CustomerPhotoInvalidError } from '../errors/customer.errors';
import type { CustomerService, TCustomerCompanyRow } from '../services/customer.service';

type TOut<F extends (...args: never[]) => unknown> = Awaited<ReturnType<F>>;

/** `/docs` must match what the service returns. */
export type TCustomerDocs = [
	AssertDoc<DocFits<TCustomerCompanyRow, typeof companyRowSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['getCompany']>, typeof companyDetailSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['createCompany']>, typeof companyViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['addCompanyAddress']>, typeof companyAddressViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['updateCompanyAddress']>, typeof companyAddressViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['getCustomer']>, typeof personDetailSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['createCustomer']>, typeof personCreatedSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['setCustomerActive']>, typeof personViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['setCustomerPhoto']>, typeof personPhotoSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['addCustomerAddress']>, typeof personAddressViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['updateCustomerAddress']>, typeof personAddressViewSchema>>,
	AssertDoc<DocFits<TOut<CustomerService['importCompanies']>, typeof companyImportResultSchema>>,
];

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsx = (description: string): TRawSuccess => ({ raw: { status: 200, description, contentType: XLSX } });

/** Photo upload cap: 2 MiB, the same as the self-service avatar. */
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

/** The multipart `file` field; the parsed body is the only safe source. */
function photoFileFrom(body: unknown): File | null {
	const file = body && typeof body === 'object' ? (body as { file?: unknown }).file : undefined;
	return file instanceof File ? file : null;
}

const NOT_FOUND = 'Company or person not found (`crm.customerNotFound`)';
const ADDRESS_NOT_FOUND = 'The company or person has no live address with that id (`crm.contactNotFound`)';
const CODE_TAKEN = 'The code is already used by a live company or person (`crm.customerCodeTaken`)';
const IMPORT_FILE =
	'The file is not `.xlsx` or `.csv`, is larger than 2 MB, is empty, or has more than 2000 rows (`import.type`, `import.size`, `import.empty`, `import.tooMany`)';

/**
 * REST controller for the customer master (`/customers`).
 *
 * @remarks
 * HTTP concerns only. Customers are company-wide (ADR-0011). The actor always
 * comes from `ctx.erp`, never from the body. Companies live under
 * `/customers/companies`, people under `/customers/people`, and each carries
 * its own address collection.
 */
export class CustomerController {
	static plugin() {
		const service = container.resolve(CUSTOMER_SERVICE_TOKEN);

		return domainPlugin({
			name: 'customer-master',
			prefix: '/customers',
			tags: ['Customer'],
			guards: 'erp',
		})
			.get(
				'/companies',
				async ({ query }) =>
					okPaginated(
						await service.listCompanies(
							companyListQuerySchema.parse(query),
						),
					),
				{
					erp: { permission: ['customer:read'] },
					detail: routeDoc({
						summary: 'List customer companies',
						exposed: 'listCustomerCompanies',
						description:
							'One page of the live customer companies (company-wide, not scoped to an organization), filtered and sorted server-side. Each row carries its owner contact when one is set.',
						permission: ['customer:read'],
						query: companyListQuerySchema,
						response: companyRowSchema,
						paginated: true,
					}),
				},
			)
			// L-12-D: before `/companies/:id`, so `import` is never read as an id.
			.get('/companies/import/template', async () => xlsxResponse(await service.companyTemplate(), 'template-perusahaan-pelanggan.xlsx'), {
				erp: { permission: ['customer:create'] },
				detail: routeDoc({
					summary: 'Download the company import template',
					description:
						'An Excel template (`.xlsx`) with the columns of the customer company import (code, name, type, legal name, NPWP, email, phone, website, notes) and one example row.',
					permission: ['customer:create'],
					response: xlsx('The template workbook'),
				}),
			})
			.post(
				'/companies/import',
				async ({ body, erp }) => ok(await service.importCompanies(erp.session.user.id, erp.organizationId, fileOf(body))),
				{
					erp: { permission: ['customer:create'] },
					detail: routeDoc({
						summary: 'Import customer companies from a spreadsheet',
						description:
							'Creates companies from the filled template (`.xlsx` or `.csv`, up to 2 MB and 2000 rows). All rows or none: when any row has an error nothing is imported and the errors are returned with a 200. An empty code is generated from the numbering series; a duplicate code or NPWP, in the file or already in use, is a row error. Companies carry no login; people are created one by one.',
						permission: ['customer:create'],
						upload: { field: 'file', description: 'The filled-in template (`.xlsx` or `.csv`)' },
						response: companyImportResultSchema,
						successDescription: '`imported` companies created, or `errors` per row (then nothing was imported)',
						errors: { 422: IMPORT_FILE },
					}),
				},
			)
			.get(
				'/companies/:id',
				async ({ params }) =>
					ok(
						await service.getCompany(idParamSchema.parse(params).id),
					),
				{
					erp: { permission: ['customer:read'] },
					detail: routeDoc({
						summary: 'Get a customer company',
						exposed: 'getCustomerCompany',
						description: 'One live company with its owner contact and its live addresses.',
						permission: ['customer:read'],
						params: idParamSchema,
						response: companyDetailSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/companies',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await service.createCompany(
								createCompanySchema.parse(body),
								erp.session.user.id,
								erp.organizationId,
							),
						),
					),
				{
					erp: { permission: ['customer:create'] },
					detail: routeDoc({
						summary: 'Create a customer company',
						description:
							'Creates a company (a data record with no login). An empty code is generated from the customer-company numbering series inside the insert transaction; a typed code is kept, upper-cased. The NPWP must not belong to another live company. The owner is set later, on update, from the company contacts.',
						permission: ['customer:create'],
						body: createCompanySchema,
						response: companyViewSchema,
						status: 201,
						errors: { 409: `${CODE_TAKEN}, or the NPWP is already used by another company (\`crm.customerTaxIdTaken\`)` },
					}),
				},
			)
			.patch(
				'/companies/:id',
				async ({ params, body }) =>
					ok(
						await service.updateCompany(
							idParamSchema.parse(params).id,
							updateCompanySchema.parse(body),
						),
					),
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Update a customer company',
						description:
							'Partial update. A changed code or NPWP must be free. `ownerCustomerId` moves ownership to one of the company contacts (the previous owner becomes a viewer, the new one an owner) or clears it with `null`.',
						permission: ['customer:update'],
						params: idParamSchema,
						body: updateCompanySchema,
						response: companyViewSchema,
						errors: {
							404: NOT_FOUND,
							409: `${CODE_TAKEN}, or the NPWP is already used by another company (\`crm.customerTaxIdTaken\`)`,
							422: 'The named owner is not a contact of this company (`crm.customerOwnerInvalid`)',
						},
					}),
				},
			)
			.post(
				'/companies/:id/activate',
				async ({ params }) =>
					ok(
						await service.setCompanyActive(
							idParamSchema.parse(params).id,
							true,
						),
					),
				{
					erp: { permission: ['customer:archive'] },
					detail: routeDoc({
						summary: 'Reactivate a customer company',
						description: 'Sets an `inactive` company back to `active` so new documents can name it.',
						permission: ['customer:archive'],
						params: idParamSchema,
						response: companyViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The company is already active (`crm.customerAlreadyActive`)' },
					}),
				},
			)
			.post(
				'/companies/:id/deactivate',
				async ({ params }) =>
					ok(
						await service.setCompanyActive(
							idParamSchema.parse(params).id,
							false,
						),
					),
				{
					erp: { permission: ['customer:archive'] },
					detail: routeDoc({
						summary: 'Deactivate a customer company',
						description: 'Sets an `active` company to `inactive`: no new documents can name it. Existing documents stay.',
						permission: ['customer:archive'],
						params: idParamSchema,
						response: companyViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The company is already inactive (`crm.customerAlreadyInactive`)' },
					}),
				},
			)
			.post(
				'/companies/:id/addresses',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await service.addCompanyAddress(
								idParamSchema.parse(params).id,
								companyAddressSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Add a company address',
						description: 'Adds a billing, shipping, service, site or other address to a company. Only the village is stored for the location.',
						permission: ['customer:update'],
						params: idParamSchema,
						body: companyAddressSchema,
						response: companyAddressViewSchema,
						status: 201,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.patch(
				'/companies/:id/addresses/:addressId',
				async ({ params, body }) => {
					const { id, addressId } = addressParamSchema.parse(params);
					return ok(
						await service.updateCompanyAddress(
							id,
							addressId,
							updateCompanyAddressSchema.parse(body),
						),
					);
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Update a company address',
						description: 'Partial update of one live address of the company.',
						permission: ['customer:update'],
						params: addressParamSchema,
						body: updateCompanyAddressSchema,
						response: companyAddressViewSchema,
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			)
			.delete(
				'/companies/:id/addresses/:addressId',
				async ({ params }) => {
					const { id, addressId } = addressParamSchema.parse(params);
					await service.removeCompanyAddress(id, addressId);
					return noContent();
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Remove a company address',
						description: 'Soft-deletes one address of the company; the row is kept and no longer listed.',
						permission: ['customer:update'],
						params: addressParamSchema,
						response: customerNothingSchema,
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			)
			.get(
				'/people',
				async ({ query }) =>
					okPaginated(
						await service.listCustomers(
							customerListQuerySchema.parse(query),
						),
					),
				{
					erp: { permission: ['customer:read'] },
					detail: routeDoc({
						summary: 'List customer people',
						exposed: 'listCustomerPeople',
						description:
							'One page of the live customer people (individuals and company contacts), with their account, company and ownership. `search` also matches account emails.',
						permission: ['customer:read'],
						query: customerListQuerySchema,
						response: personRowSchema,
						paginated: true,
					}),
				},
			)
			// Before `/people/:id`, so `export` is never read as an id.
			.get(
				'/people/export',
				async (ctx) => {
					const { query, erp, request } = ctx;
					const { page: _page, limit: _limit, ...filters } = customerListQuerySchema.parse(query);
					const rows = await service.exportCustomers(
						{
							userId: erp.session.user.id,
							email: erp.session.user.email,
							ip: request.headers.get('x-forwarded-for'),
							userAgent: request.headers.get('user-agent'),
						},
						erp.organizationId,
						filters,
					);
					const bytes = await listWorkbook('Customers', CUSTOMER_EXPORT_COLUMNS, rows, exportTranslator(request.headers));
					return xlsxDownload(bytes, 'customers', exportDate());
				},
				{
					erp: { permission: ['customer:export'] },
					detail: routeDoc({
						summary: 'Export customer people to Excel',
						description:
							'The customer list with the same filters as `GET /customers/people` as an `.xlsx` file (up to 5000 rows, headers in the request language). `page` and `limit` are ignored. Audited as `export.performed`; a failed audit write fails the export.',
						permission: ['customer:export'],
						query: customerListQuerySchema,
						response: xlsx('The customer list workbook'),
						errors: [],
					}),
				},
			)
			.get(
				'/people/:id',
				async ({ params }) =>
					ok(
						await service.getCustomer(idParamSchema.parse(params).id),
					),
				{
					erp: { permission: ['customer:read'] },
					detail: routeDoc({
						summary: 'Get a customer person',
						exposed: 'getCustomerPerson',
						description: 'One live person with their account, company, ownership and live addresses.',
						permission: ['customer:read'],
						params: idParamSchema,
						response: personDetailSchema,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.post(
				'/people',
				async ({ body, erp, status }) =>
					status(
						201,
						created(
							await service.createCustomer(
								createCustomerSchema.parse(body),
								erp.session.user.id,
								erp.organizationId,
							),
						),
					),
				{
					erp: { permission: ['customer:create'] },
					detail: routeDoc({
						summary: 'Create a customer person',
						description:
							'Creates a person with a Better Auth account: a generated username, the default password `{username}12345678`, credentials emailed to the customer. The response carries `credentials` once. With `companyId` the person is a contact of that company; with `newCompany` the company is created too and the person becomes its owner; with neither they are an individual. An empty code (person or new company) is generated from the numbering series in the insert transaction. If a later write fails the account (and an inline company) is removed again.',
						permission: ['customer:create'],
						body: createCustomerSchema,
						response: personCreatedSchema,
						status: 201,
						errors: {
							404: 'The named `companyId` does not exist (`crm.customerNotFound`)',
							409: `${CODE_TAKEN}; or the email already belongs to another account (\`crm.customerEmailTaken\`); or no free username could be generated (\`crm.customerUsernameUnavailable\`)`,
						},
					}),
				},
			)
			.patch(
				'/people/:id',
				async ({ params, body }) =>
					ok(
						await service.updateCustomer(
							idParamSchema.parse(params).id,
							updateCustomerSchema.parse(body),
						),
					),
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Update a customer person',
						description:
							'Partial update. Name and email are written to the Better Auth account too. A verified email cannot change; an unverified one is replaced and the credentials are re-sent to the new address. Moving a contact to another company, or clearing `isOwner`, gives up ownership of the old company; `isOwner` makes the contact the owner of its company.',
						permission: ['customer:update'],
						params: idParamSchema,
						body: updateCustomerSchema,
						response: personDetailSchema,
						errors: {
							404: `${NOT_FOUND}; also an unknown \`companyId\``,
							409: `${CODE_TAKEN}; or the email already belongs to another account (\`crm.customerEmailTaken\`); or the person has no account to change the email on (\`crm.customerAccountMissing\`)`,
							422: 'The account email is verified and can no longer be changed (`crm.customerEmailVerified`)',
						},
					}),
				},
			)
			.post(
				'/people/:id/photo',
				async ({ params, body }) => {
					const { id } = idParamSchema.parse(params);
					const file = photoFileFrom(body);
					if (!file) throw new CustomerPhotoInvalidError();
					if (file.size > PHOTO_MAX_BYTES) throw new CustomerPhotoInvalidError(413);
					const bytes = new Uint8Array(await file.arrayBuffer());
					if (!sniffImageType(bytes.subarray(0, 16))) throw new CustomerPhotoInvalidError();
					try {
						return ok(await service.setCustomerPhoto(id, bytes));
					} catch (error) {
						if (error instanceof UnsupportedImageError) throw new CustomerPhotoInvalidError();
						throw error;
					}
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Upload the photo of a person',
						description:
							'Stores a photo on the person account (`auth.users.image`): any decodable image up to 2 MiB, re-encoded as WebP. Answers the presigned URL of the new photo.',
						permission: ['customer:update'],
						params: idParamSchema,
						upload: { field: 'file', description: 'The image (up to 2 MiB)' },
						response: personPhotoSchema,
						errors: {
							404: NOT_FOUND,
							409: 'The person has no account (`crm.customerAccountMissing`)',
							413: 'The file is larger than 2 MiB (`crm.customerPhotoInvalid`)',
							415: 'The file is missing or not a decodable image (`crm.customerPhotoInvalid`)',
						},
					}),
				},
			)
			.delete(
				'/people/:id/photo',
				async ({ params }) => {
					await service.clearCustomerPhoto(idParamSchema.parse(params).id);
					return noContent();
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Remove the photo of a person',
						description: 'Clears the photo on the person account.',
						permission: ['customer:update'],
						params: idParamSchema,
						response: customerNothingSchema,
						errors: { 404: NOT_FOUND, 409: 'The person has no account (`crm.customerAccountMissing`)' },
					}),
				},
			)
			.post(
				'/people/:id/activate',
				async ({ params }) =>
					ok(
						await service.setCustomerActive(
							idParamSchema.parse(params).id,
							true,
						),
					),
				{
					erp: { permission: ['customer:archive'] },
					detail: routeDoc({
						summary: 'Reactivate a customer person',
						description: 'Sets an `inactive` person back to `active` so new documents can name them.',
						permission: ['customer:archive'],
						params: idParamSchema,
						response: personViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The person is already active (`crm.customerAlreadyActive`)' },
					}),
				},
			)
			.post(
				'/people/:id/deactivate',
				async ({ params }) =>
					ok(
						await service.setCustomerActive(
							idParamSchema.parse(params).id,
							false,
						),
					),
				{
					erp: { permission: ['customer:archive'] },
					detail: routeDoc({
						summary: 'Deactivate a customer person',
						description: 'Sets an `active` person to `inactive`: no new documents can name them. Existing documents stay.',
						permission: ['customer:archive'],
						params: idParamSchema,
						response: personViewSchema,
						errors: { 404: NOT_FOUND, 422: 'The person is already inactive (`crm.customerAlreadyInactive`)' },
					}),
				},
			)
			.post(
				'/people/:id/addresses',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await service.addCustomerAddress(
								idParamSchema.parse(params).id,
								customerAddressSchema.parse(body),
							),
						),
					),
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Add a person address',
						description: 'Adds a residence, office, billing or other address to a person. Only the village is stored for the location.',
						permission: ['customer:update'],
						params: idParamSchema,
						body: customerAddressSchema,
						response: personAddressViewSchema,
						status: 201,
						errors: { 404: NOT_FOUND },
					}),
				},
			)
			.patch(
				'/people/:id/addresses/:addressId',
				async ({ params, body }) => {
					const { id, addressId } = addressParamSchema.parse(params);
					return ok(
						await service.updateCustomerAddress(
							id,
							addressId,
							updateCustomerAddressSchema.parse(body),
						),
					);
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Update a person address',
						description: 'Partial update of one live address of the person.',
						permission: ['customer:update'],
						params: addressParamSchema,
						body: updateCustomerAddressSchema,
						response: personAddressViewSchema,
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			)
			.delete(
				'/people/:id/addresses/:addressId',
				async ({ params }) => {
					const { id, addressId } = addressParamSchema.parse(params);
					await service.removeCustomerAddress(id, addressId);
					return noContent();
				},
				{
					erp: { permission: ['customer:update'] },
					detail: routeDoc({
						summary: 'Remove a person address',
						description: 'Soft-deletes one address of the person; the row is kept and no longer listed.',
						permission: ['customer:update'],
						params: addressParamSchema,
						response: customerNothingSchema,
						errors: { 404: ADDRESS_NOT_FOUND },
					}),
				},
			);
	}
}
