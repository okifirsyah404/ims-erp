import { container } from 'tsyringe';
import {
	districtChildrenParamsSchema,
	districtQuerySchema,
	locationIdParamsSchema,
	provinceQuerySchema,
	regencyChildrenParamsSchema,
	regencyQuerySchema,
	villageQuerySchema,
} from '../contracts/location.contract';
import {
	districtSchema,
	provinceSchema,
	regencySchema,
	villageSchema,
} from '../contracts/location-response.contract';
import { LOCATION_SERVICE_TOKEN } from '../constants/di';
import { LocationService } from '../services/location.service';
import { translator } from '@providers/i18n/translator';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { errorEnvelope, ok, okPaginated } from '@http/response';
import type {
	TDistrictSelect,
	TProvinceSelect,
	TRegencySelect,
	TVillageSelect,
} from '@drizzle/schemas/location.schema';

/** Drift guard: every documented row must be the shape the repositories return. */
export type TLocationDocs = [
	AssertDoc<DocFits<TProvinceSelect, typeof provinceSchema>>,
	AssertDoc<DocFits<TRegencySelect, typeof regencySchema>>,
	AssertDoc<DocFits<TDistrictSelect, typeof districtSchema>>,
	AssertDoc<DocFits<TVillageSelect, typeof villageSchema>>,
];

/** Said by every route: they are open reference data. */
const PUBLIC =
	'**Public reference data: no credential, no organization header.** The location controller declares no guard and `app.ts` mounts it without one, so anyone may call it. ';
const LIST_NOTE =
	'Soft-deleted rows are never served. Sorted by name; `code` and `name` are case-insensitive partial matches. This list reads the database directly (not cached).';
const CHILD_NOTE =
	'Returns every non-deleted child, sorted by name, not paginated. The answer is cached in Redis for 5 minutes and evicted when a row of that level changes. An unknown parent id is not an error: the list is simply empty.';

/**
 * REST controller exposing read-only location selection endpoints.
 *
 * @remarks
 * Layered architecture boundary: this class owns HTTP concerns only -
 * query parsing, envelope mapping, status mapping - and delegates all
 * business logic to {@link LocationService}. The service is resolved
 * from the tsyringe container here (the HTTP boundary), never deeper.
 * These endpoints are public reference data: no authentication is
 * required. Absent-or-soft-deleted records map to `404`. All responses
 * use the `TApiResponse` / `TApiPaginatedResponse` envelope from
 * `@ims-erp/common`.
 *
 * @throws 400 When query/path parameters fail validation
 * @throws 404 When an id-targeted lookup finds no alive row
 */
export class LocationController {
	/**
	 * Builds the Elysia plugin mounting all location routes.
	 *
	 * @remarks
	 * Resolves {@link LocationService} from the tsyringe container once at
	 * plugin build time. Validation failures are mapped to a 400 envelope by
	 * the shared {@link domainPlugin} error hook; domain errors are not
	 * expected here since lookups simply return `404`.
	 *
	 * @returns An Elysia instance with the `/locations` route group mounted
	 */
	static plugin() {
		const locationService = container.resolve<LocationService>(
			LOCATION_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'location',
			prefix: '/locations',
			tags: ['Location'],
		})
			.get(
				'/provinces',
				async ({ query }) =>
					okPaginated(
						await locationService.paginateProvinces(
							provinceQuerySchema.parse(query),
						),
					),
				{
					detail: routeDoc({
						summary: 'List provinces',
						description: `${PUBLIC}Pages through the provinces, the top level of the Indonesian administrative tree (province > regency > district > village). ${LIST_NOTE}`,
						query: provinceQuerySchema,
						response: provinceSchema,
						paginated: true,
					}),
				},
			)
			.get('/provinces/:id', async (ctx) => {
				const { params, status } = ctx;
				const row = await locationService.getProvince(params.id);
				if (!row) {
					const t = translator(ctx);
					return status(
						404,
						errorEnvelope(404, t('common.notFound'), [
							{ message: t('location.provinceNotFound') },
						]),
					);
				}
				return ok(row);
			}, {
				detail: routeDoc({
					summary: 'Get a province',
					description: `${PUBLIC}Returns one province by id. The lookup is cached in Redis for 5 minutes (a miss is cached too) and evicted when the row changes.`,
					params: locationIdParamsSchema,
					response: provinceSchema,
					errors: { 404: 'No live province with this id: unknown or soft-deleted (`location.provinceNotFound`)' },
				}),
			})
			.get(
				'/regencies',
				async ({ query }) =>
					okPaginated(
						await locationService.paginateRegencies(
							regencyQuerySchema.parse(query),
						),
					),
				{
					detail: routeDoc({
						summary: 'List regencies',
						description: `${PUBLIC}Pages through regencies and cities (kabupaten/kota); \`provinceId\` narrows to one province (exact match). ${LIST_NOTE}`,
						query: regencyQuerySchema,
						response: regencySchema,
						paginated: true,
					}),
				},
			)
			.get('/regencies/:id', async (ctx) => {
				const { params, status } = ctx;
				const row = await locationService.getRegency(params.id);
				if (!row) {
					const t = translator(ctx);
					return status(
						404,
						errorEnvelope(404, t('common.notFound'), [
							{ message: t('location.regencyNotFound') },
						]),
					);
				}
				return ok(row);
			}, {
				detail: routeDoc({
					summary: 'Get a regency',
					description: `${PUBLIC}Returns one regency or city by id. The lookup is cached in Redis for 5 minutes (a miss is cached too) and evicted when the row changes.`,
					params: locationIdParamsSchema,
					response: regencySchema,
					errors: { 404: 'No live regency with this id: unknown or soft-deleted (`location.regencyNotFound`)' },
				}),
			})
			.get(
				'/districts',
				async ({ query }) =>
					okPaginated(
						await locationService.paginateDistricts(
							districtQuerySchema.parse(query),
						),
					),
				{
					detail: routeDoc({
						summary: 'List districts',
						description: `${PUBLIC}Pages through districts (kecamatan); \`regencyId\` narrows to one regency (exact match). ${LIST_NOTE}`,
						query: districtQuerySchema,
						response: districtSchema,
						paginated: true,
					}),
				},
			)
			.get('/districts/:id', async (ctx) => {
				const { params, status } = ctx;
				const row = await locationService.getDistrict(params.id);
				if (!row) {
					const t = translator(ctx);
					return status(
						404,
						errorEnvelope(404, t('common.notFound'), [
							{ message: t('location.districtNotFound') },
						]),
					);
				}
				return ok(row);
			}, {
				detail: routeDoc({
					summary: 'Get a district',
					description: `${PUBLIC}Returns one district by id. The lookup is cached in Redis for 5 minutes (a miss is cached too) and evicted when the row changes.`,
					params: locationIdParamsSchema,
					response: districtSchema,
					errors: { 404: 'No live district with this id: unknown or soft-deleted (`location.districtNotFound`)' },
				}),
			})
			.get(
				'/regencies/:id/districts',
				async ({ params }) =>
					ok(await locationService.getDistrictsByRegency(params.id)),
				{
					detail: routeDoc({
						summary: 'List the districts of a regency',
						description: `${PUBLIC}${CHILD_NOTE}`,
						params: regencyChildrenParamsSchema,
						response: districtSchema.array(),
						errors: [],
					}),
				},
			)
			.get(
				'/villages',
				async ({ query }) =>
					okPaginated(
						await locationService.paginateVillages(
							villageQuerySchema.parse(query),
						),
					),
				{
					detail: routeDoc({
						summary: 'List villages',
						description: `${PUBLIC}Pages through villages (desa/kelurahan), the lowest level; \`districtId\` narrows to one district (exact match). ${LIST_NOTE}`,
						query: villageQuerySchema,
						response: villageSchema,
						paginated: true,
					}),
				},
			)
			.get('/villages/:id', async (ctx) => {
				const { params, status } = ctx;
				const row = await locationService.getVillage(params.id);
				if (!row) {
					const t = translator(ctx);
					return status(
						404,
						errorEnvelope(404, t('common.notFound'), [
							{ message: t('location.villageNotFound') },
						]),
					);
				}
				return ok(row);
			}, {
				detail: routeDoc({
					summary: 'Get a village',
					description: `${PUBLIC}Returns one village by id. The lookup is cached in Redis for 5 minutes (a miss is cached too) and evicted when the row changes.`,
					params: locationIdParamsSchema,
					response: villageSchema,
					errors: { 404: 'No live village with this id: unknown or soft-deleted (`location.villageNotFound`)' },
				}),
			})
			.get(
				'/districts/:id/villages',
				async ({ params }) =>
					ok(await locationService.getVillagesByDistrict(params.id)),
				{
					detail: routeDoc({
						summary: 'List the villages of a district',
						description: `${PUBLIC}${CHILD_NOTE}`,
						params: districtChildrenParamsSchema,
						response: villageSchema.array(),
						errors: [],
					}),
				},
			);
	}
}
