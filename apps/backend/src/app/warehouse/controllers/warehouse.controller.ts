import { container } from 'tsyringe';
import { z } from 'zod';
import { isGlobalAdmin, requireGlobalAdmin } from '@authorization/require-global-admin';
import type { TWarehouseAction } from '@authorization/elysia-auth';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc, type TErrorStatuses, type TRouteDocOptions } from '@http/openapi';
import { created, noContent, ok, okPaginated } from '@http/response';
import {
	assignManagerSchema,
	createStorageSchema,
	createWarehouseSchema,
	idParamSchema,
	managerCandidateQuerySchema,
	managerParamSchema,
	nestedIdParamSchema,
	storageListQuerySchema,
	updateStorageSchema,
	updateWarehouseSchema,
	warehouseAddressSchema,
	warehouseLinkParamSchema,
	warehouseLinkSchema,
	warehouseListQuerySchema,
} from '../contracts/warehouse.contract';
import {
	archivedWarehouseSchema,
	removedSchema,
	warehouseAddressDataSchema,
	warehouseDetailSchema,
	warehouseDetailWithImagesSchema,
	warehouseImageSchema,
	warehouseLinkResultSchema,
	warehouseManagerCandidateSchema,
	warehouseManagerSchema,
	warehouseManagerViewSchema,
	warehouseOrganizationLinkSchema,
	warehouseStorageSchema,
	warehouseWithCountsSchema,
	warehouseWithImagesSchema,
	warehouseWithStoragesSchema,
} from '../contracts/warehouse-response.contract';
import {
	WAREHOUSE_IMAGE_SERVICE_TOKEN,
	WAREHOUSE_MANAGER_SERVICE_TOKEN,
	WAREHOUSE_SERVICE_TOKEN,
} from '../constants/di';
import { documentImageFrom } from '@providers/s3/document-image';
import {
	galleryCaptionFrom,
	galleryCaptionSchema,
	galleryImageParamSchema,
	galleryOrderSchema,
	type TGalleryImage,
} from '@shared/media';
import type {
	TWarehouseDetail,
	TWarehouseLinked,
	TWarehouseWithCounts,
	WarehouseService,
} from '../services/warehouse.service';
import type {
	TWarehouseManagerCandidate,
	TWarehouseManagerView,
	TWarehouseManaged,
	WarehouseManagerService,
} from '../services/warehouse-manager.service';
import type { TWithWarehouseImage } from '../services/warehouse-image.service';
import type {
	TWarehouseManagerSelect,
	TWarehouseSelect,
	TWarehouseStorageSelect,
} from '@drizzle/schemas/warehouse.schema';
import type { TAddressView } from '@app/location/contracts/address.repository.interface';
import type { TAuditActor } from '@shared/audit';

/**
 * Audit actor from the session (global-admin routes; no `erp` context).
 */
function auditActor(session: { user: { id: string; email?: string | null } }, request: Request): TAuditActor {
	return {
		userId: session.user.id,
		email: session.user.email ?? null,
		ip: request.headers.get('x-forwarded-for'),
		userAgent: request.headers.get('user-agent'),
	};
}

/** The multipart `caption` field next to the uploaded gallery image. */
const galleryUploadFieldsSchema = z.object({
	caption: z.string().max(200).optional().describe('Caption of the image (up to 200 characters)'),
});

/** What the `warehouse` macro answers 404 for (a person in charge of ANOTHER warehouse). */
const PIC_404 =
	'Warehouse not found (`warehouse.notFound`); also answered when the caller is only a person in charge of a DIFFERENT warehouse, so existence is not leaked';

/**
 * Drift guards: each documented response schema must equal what the service
 * returns (both directions); a service change that breaks `/docs` fails the
 * type check.
 */
export type TWarehouseDocs = [
	AssertDoc<DocFits<TWithWarehouseImage<TWarehouseWithCounts>, typeof warehouseWithCountsSchema>>,
	AssertDoc<DocFits<TWarehouseManaged, typeof warehouseWithStoragesSchema>>,
	AssertDoc<DocFits<TWarehouseManaged[], z.ZodArray<typeof warehouseWithStoragesSchema>>>,
	AssertDoc<DocFits<TWarehouseLinked[], z.ZodArray<typeof warehouseWithStoragesSchema>>>,
	AssertDoc<DocFits<TWarehouseManagerCandidate[], z.ZodArray<typeof warehouseManagerCandidateSchema>>>,
	AssertDoc<
		DocFits<TWithWarehouseImage<TWarehouseDetail> & { images: TGalleryImage[] }, typeof warehouseDetailWithImagesSchema>
	>,
	AssertDoc<DocFits<TWithWarehouseImage<TWarehouseDetail>, typeof warehouseDetailSchema>>,
	AssertDoc<DocFits<TWithWarehouseImage<TWarehouseSelect> & { images: TGalleryImage[] }, typeof warehouseWithImagesSchema>>,
	AssertDoc<DocFits<TWarehouseSelect, typeof archivedWarehouseSchema>>,
	AssertDoc<DocFits<TGalleryImage, typeof warehouseImageSchema>>,
	AssertDoc<DocFits<TAddressView | null, z.ZodNullable<typeof warehouseAddressDataSchema>>>,
	AssertDoc<DocFits<TAddressView, typeof warehouseAddressDataSchema>>,
	AssertDoc<DocFits<TWarehouseStorageSelect[], z.ZodArray<typeof warehouseStorageSchema>>>,
	AssertDoc<DocFits<TWarehouseStorageSelect, typeof warehouseStorageSchema>>,
	AssertDoc<DocFits<TWarehouseManagerView[], z.ZodArray<typeof warehouseManagerViewSchema>>>,
	AssertDoc<DocFits<TWarehouseManagerSelect, typeof warehouseManagerSchema>>,
	AssertDoc<DocFits<Array<{ organizationId: string; createdAt: Date }>, z.ZodArray<typeof warehouseOrganizationLinkSchema>>>,
	AssertDoc<DocFits<{ created: boolean }, typeof warehouseLinkResultSchema>>,
	AssertDoc<DocFits<{ removed: boolean }, typeof removedSchema>>,
];

/**
 * REST controller for warehouses, their 1:1 addresses, and their storages.
 *
 * @remarks
 * **Authorization.** Two guards share this plugin (ADR-0017):
 *
 * - `sessionGuard` + {@link requireGlobalAdmin} on the application-admin
 *   surface: the paginated list, create, organization links, and
 *   person-in-charge assign/unassign. There is no `warehouse:*` organization
 *   permission to consult: no organization role holds one (ADR-0008), so being
 *   an application administrator *is* the check. A non-admin receives 403
 *   `user.globalAdminRequired` — reads included, because an empty list would
 *   read as "no warehouses exist" instead of "you may not see them".
 * - `warehouseGuard` (`warehouse` macro) on the per-warehouse routes a person
 *   in charge may call: read, update, archive, import, export. A PIC of
 *   *another* warehouse gets 404, not 403, so existence is not leaked.
 *   `GET /warehouses/mine` is session-only and answers "which warehouses may
 *   I see" for the sidebar and pickers.
 *
 * **Tenant scope.** These handlers must **not** read `ctx.erp.organizationId`:
 * neither guard resolves it. Scope comes from the request instead —
 * `organizationId` on create (frozen at `null` = global) and the `scope` query
 * filter on list. That is legitimate here precisely because the guard already
 * proved the caller is an application admin; there is no tenant to protect an
 * admin from. A PIC's scope is their own grant, not an organization.
 */
export class WarehouseController {
	/**
	 * Builds the Elysia plugin mounting `/warehouses`.
	 *
	 * @returns An Elysia instance with the session guard and error mapping applied
	 */
	static plugin() {
		const warehouseService = container.resolve<WarehouseService>(
			WAREHOUSE_SERVICE_TOKEN,
		);
		const managerService = container.resolve<WarehouseManagerService>(
			WAREHOUSE_MANAGER_SERVICE_TOKEN,
		);
		const warehouseImages = container.resolve(WAREHOUSE_IMAGE_SERVICE_TOKEN);

		/** Shared route options: session only, admin policy, no org context. */
		const adminRoute = (doc: TRouteDocOptions) => ({
			erpSession: { policy: requireGlobalAdmin },
			detail: routeDoc({
				...doc,
				description: `${doc.description}\n\nOnly an application admin may call this (others get 403 \`user.globalAdminRequired\`).`,
			}),
		});

		/**
		 * Route options for a warehouse a person in charge may touch (ADR-0017).
		 *
		 * @remarks
		 * `warehouseGuard` resolves the session itself and answers 401/403/404;
		 * the resolved `erp.session` is what `auditActor` needs, so the handlers
		 * below are identical to their admin counterparts.
		 */
		const picRoute = (
			action: TWarehouseAction,
			doc: TRouteDocOptions,
			errors: Record<number, string> = {},
		) => ({
			warehouse: { action },
			detail: routeDoc({
				...doc,
				description: `${doc.description}\n\nAn application admin, or a person in charge of THIS warehouse, may call this (guard action \`${action}\`). A person in charge of a different warehouse gets 404; a user who is in charge of no warehouse gets 403.`,
				errors: { 404: PIC_404, ...errors } satisfies TErrorStatuses,
			}),
		});

		return domainPlugin({
			name: 'warehouses',
			prefix: '/warehouses',
			tags: ['Warehouse'],
			// Both macros are mounted; each route opts into exactly one:
			// `erpSession` for application admins, `warehouse` for a PIC.
			guards: 'session+warehouse',
		})
			.get(
				'',
				async ({ query }) => {
					const page = await warehouseService.paginate(warehouseListQuerySchema.parse(query));
					return okPaginated({
						...page,
						data: page.data.map((row) => warehouseImages.withImageUrl(row)),
					});
				},
				adminRoute({
					summary: 'List warehouses',
					description:
						'Paginated list of every warehouse across all scopes, each with the counts of what it holds (product, component, material and equipment units, storages). Archived warehouses are excluded unless `includeArchived` or `status=archived` is given; `status` takes precedence over `includeArchived` and `isActive`. `scope=global` selects the global warehouses.',
					query: warehouseListQuerySchema,
					response: warehouseWithCountsSchema,
					paginated: true,
				}),
			)
			// Static before `/:id`: the sidebar and pickers call this.
			.get(
				'/mine',
				async ({ erp }) =>
					ok(
						await managerService.listMine(
							erp.session.user.id,
							isGlobalAdmin({ erp }),
						),
					),
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'List the warehouses I may see',
						description:
							'Live warehouses the caller is a person in charge of (ADR-0017), ordered by name, each with its storages (bins). Application admins get every live warehouse. A caller in charge of nothing gets an empty list. Any authenticated user may call this; it grants no warehouse permission.',
						response: z.array(warehouseWithStoragesSchema),
					}),
				},
			)
			.get(
				'/manager-candidates',
				async ({ query }) => {
					const { search, limit } = managerCandidateQuerySchema.parse(query);
					return ok(await managerService.searchCandidates(search, limit));
				},
				adminRoute({
					summary: 'Search accounts to assign as person in charge',
					description:
						'Accounts an application admin may pick as a warehouse person in charge (ADR-0017), ordered by name. `search` matches name, email or username; without it the first page of accounts is returned. No organization membership is required for a person in charge.',
					query: managerCandidateQuerySchema,
					response: z.array(warehouseManagerCandidateSchema),
				}),
			)
			.get(
				'/:id',
				async ({ params }) =>
					ok(
						await warehouseImages.withImages(
							await warehouseService.getWarehouse(idParamSchema.parse(params).id),
						),
					),
				picRoute('read', {
					summary: 'Get a warehouse',
					description:
						'One live warehouse with its address (or null), its storages, the counts of what it holds and its image gallery (cover first). Archived warehouses answer 404.',
					params: idParamSchema,
					response: warehouseDetailWithImagesSchema,
				}),
			)
			.post(
				'',
				async ({ body, erp, request, status }) => {
					const { address, ...rest } = createWarehouseSchema.parse(body);
					const row = await warehouseService.createWarehouse(
						address ? { ...rest, address } : rest,
						auditActor(erp.session, request),
					);
					return status(201, created(warehouseImages.withImageUrl(row)));
				},
				{
					...adminRoute({
						summary: 'Create a warehouse',
						description:
							'Creates a warehouse with an optional nested address. Every warehouse is global: a client-supplied `organizationId` is ignored and the scope is frozen at null; organizations get access through organization links. An omitted `code` is allocated by the numbering authority (`WH-0001`, taken in the same transaction as the insert, so a refused insert does not use the number up); a typed code stays immutable. Creating the default warehouse demotes the previous default. The responsible employee must be a live, non-terminated employee. Audited as `warehouse.created`.',
						body: createWarehouseSchema,
						response: warehouseDetailSchema,
						status: 201,
						errors: {
							409: 'The code is already used by another warehouse (`warehouse.codeTaken`)',
							422: 'The responsible employee is unknown or terminated (`warehouse.picInvalid`)',
						},
					}),
				},
			)
			.patch(
				'/:id',
				async ({ params, body, erp, request }) =>
					ok(
						warehouseImages.withImageUrl(
							await warehouseService.updateWarehouse(
								idParamSchema.parse(params).id,
								updateWarehouseSchema.parse(body),
								auditActor(erp.session, request),
							),
						),
					),
				picRoute('update', {
						summary: 'Update a warehouse',
						description:
							'Partial update of `name`, `responsibleEmployeeId`, `isDefault` and `isActive`. `code` and the scope are immutable: sending them is a 400. Promoting a warehouse to default demotes the previous default; demoting promotes nobody. The responsible employee must be a live, non-terminated employee and, when from an organization, of one linked to this warehouse. Audited as `warehouse.updated`.',
						params: idParamSchema,
						body: updateWarehouseSchema,
						response: warehouseDetailSchema,
					},
					{ 422: 'The responsible employee is unknown, terminated or from an organization not linked to the warehouse (`warehouse.picInvalid`)' },
				),
			)
			.put(
				'/:id/image',
				async ({ params, body }) =>
					ok(await warehouseImages.setImage(idParamSchema.parse(params).id, documentImageFrom(body))),
				picRoute('update', {
						summary: 'Replace the warehouse cover photo',
						description:
							'Uploads the cover photo (multipart `file`, any decodable image up to 2 MB, stored as WebP). The previous cover is removed; the other gallery images stay and the new photo becomes the first. Returns the warehouse with its gallery.',
						params: idParamSchema,
						upload: { field: 'file', description: 'The image (PNG, JPG, WebP, HEIC…), up to 2 MB' },
						response: warehouseWithImagesSchema,
					},
					{ 422: 'The file is missing, empty, larger than 2 MB or not a decodable image (`common.imageInvalid`)' },
				),
			)
			.delete(
				'/:id/image',
				async ({ params }) =>
					ok(await warehouseImages.setImage(idParamSchema.parse(params).id, null)),
				picRoute('update', {
					summary: 'Remove the warehouse cover photo',
					description:
						'Removes the cover photo (the first gallery image); the next image, if any, becomes the cover. Nothing happens when there is no photo. Returns the warehouse with its remaining gallery.',
					params: idParamSchema,
					response: warehouseWithImagesSchema,
				}),
			)
			.get(
				'/:id/images',
				async ({ params }) => ok(await warehouseImages.list(idParamSchema.parse(params).id)),
				picRoute('read', {
					summary: 'List the warehouse images',
					description: 'The image gallery of a live warehouse, cover first (at most 10 images).',
					params: idParamSchema,
					response: z.array(warehouseImageSchema),
				}),
			)
			.post(
				'/:id/images',
				async ({ params, body, status }) =>
					status(
						201,
						created(
							await warehouseImages.addImage(
								idParamSchema.parse(params).id,
								documentImageFrom(body),
								galleryCaptionFrom(body),
							),
						),
					),
				picRoute('update', {
						summary: 'Add a warehouse image',
						description:
							'Appends an image to the gallery (multipart `file` up to 2 MB, optional `caption` up to 200 characters). It becomes the cover when the gallery was empty. A warehouse holds at most 10 images.',
						params: idParamSchema,
						upload: { field: 'file', description: 'The image (PNG, JPG, WebP, HEIC…), up to 2 MB', fields: galleryUploadFieldsSchema },
						response: warehouseImageSchema,
						status: 201,
					},
					{
						422: 'The file is missing, empty, larger than 2 MB or not a decodable image (`common.imageInvalid`), or the gallery already holds 10 images (`common.imageLimit`)',
					},
				),
			)
			// Static before `/:imageId`.
			.put(
				'/:id/images/order',
				async ({ params, body }) =>
					ok(
						await warehouseImages.reorder(
							idParamSchema.parse(params).id,
							galleryOrderSchema.parse(body).imageIds,
						),
					),
				picRoute('update', {
						summary: 'Reorder the warehouse images',
						description:
							'Applies a new order to the gallery; the first id becomes the cover. The body must list every current image id exactly once. Returns the gallery in the new order.',
						params: idParamSchema,
						body: galleryOrderSchema,
						response: z.array(warehouseImageSchema),
					},
					{ 422: 'The ids are not exactly the current images, each once (`common.imageOrderInvalid`)' },
				),
			)
			.patch(
				'/:id/images/:imageId',
				async ({ params, body }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					return ok(await warehouseImages.updateCaption(id, imageId, galleryCaptionSchema.parse(body).caption));
				},
				picRoute('update', {
						summary: 'Edit a warehouse image caption',
						description: 'Sets the caption of one gallery image (up to 200 characters); `null` or an empty string clears it.',
						params: galleryImageParamSchema,
						body: galleryCaptionSchema,
						response: warehouseImageSchema,
					},
					{ 404: `${PIC_404}; or the image does not exist on this warehouse (\`common.imageNotFound\`)` },
				),
			)
			.delete(
				'/:id/images/:imageId',
				async ({ params }) => {
					const { id, imageId } = galleryImageParamSchema.parse(params);
					await warehouseImages.removeImage(id, imageId);
					return noContent();
				},
				picRoute('update', {
						summary: 'Remove a warehouse image',
						description:
							'Removes one gallery image (soft delete). When the cover goes, the next image becomes the cover. `data` is null.',
						params: galleryImageParamSchema,
						response: z.null(),
					},
					{ 404: `${PIC_404}; or the image does not exist on this warehouse (\`common.imageNotFound\`)` },
				),
			)
			.delete(
				'/:id',
				async ({ params, erp, request }) =>
					ok(await warehouseService.archiveWarehouse(
						idParamSchema.parse(params).id,
						auditActor(erp.session, request),
					)),
				picRoute('archive', {
						summary: 'Archive a warehouse',
						description:
							'Soft-deletes a warehouse. Refused while live serialized units are still in it. Archiving the default warehouse leaves the scope without a default; nothing is promoted. Audited as `warehouse.archived`. Returns the archived row.',
						params: idParamSchema,
						response: archivedWarehouseSchema,
					},
					{ 422: 'The warehouse still holds live units (`warehouse.hasUnits`; the count is in the error values)' },
				),
			)
			// 1:1 address: PUT upserts, GET reads, DELETE removes. No POST —
			// there is never a second address to create.
			.get(
				'/:id/address',
				async ({ params }) => {
					const warehouse = await warehouseService.getWarehouse(
						idParamSchema.parse(params).id,
					);
					return ok(warehouse.address);
				},
				picRoute('read', {
					summary: 'Get the warehouse address',
					description: 'The 1:1 address of a live warehouse, or null when none is set.',
					params: idParamSchema,
					response: warehouseAddressDataSchema.nullable(),
				}),
			)
			.put(
				'/:id/address',
				async ({ params, body }) =>
					ok(
						await warehouseService.upsertAddress(
							idParamSchema.parse(params).id,
							warehouseAddressSchema.parse(body),
						),
					),
				picRoute('update', {
					summary: 'Set the warehouse address',
					description:
						'Creates or replaces the single address of a live warehouse (strict 1:1; there is never a second address). Latitude and longitude are stored with seven decimals. Unknown fields are rejected with 400.',
					params: idParamSchema,
					body: warehouseAddressSchema,
					response: warehouseAddressDataSchema,
				}),
			)
			.delete(
				'/:id/address',
				async ({ params }) =>
					ok({
						removed: await warehouseService.removeAddress(
							idParamSchema.parse(params).id,
						),
					}),
				picRoute('update', {
					summary: 'Remove the warehouse address',
					description:
						'Removes the address of a live warehouse. Idempotent: `removed` is false when there was no address, not a 404.',
					params: idParamSchema,
					response: removedSchema,
				}),
			)
			.get(
				'/:id/storages',
				async ({ params, query }) =>
					ok(
						await warehouseService.listStorages(
							idParamSchema.parse(params).id,
							storageListQuerySchema.parse(query),
						),
					),
				picRoute('read', {
					summary: 'List the warehouse storages',
					description:
						'Storages (bins) of a live warehouse. Archived storages are excluded unless `includeArchived` is true.',
					params: idParamSchema,
					query: storageListQuerySchema,
					response: z.array(warehouseStorageSchema),
				}),
			)
			.post(
				'/:id/storages',
				async ({ params, body, erp, request, status }) =>
					status(
						201,
						created(
							await warehouseService.createStorage(
								idParamSchema.parse(params).id,
								createStorageSchema.parse(body),
								auditActor(erp.session, request),
							),
						),
					),
				// Creating a *storage* is `update` on the warehouse: the PIC
				// grant has no `create` action, and that action belongs to the
				// warehouse itself, not to its bins (ADR-0017 §2).
				picRoute('update', {
						summary: 'Add a storage to a warehouse',
						description:
							'Adds a storage (bin) to a live, active warehouse. The code is unique among the warehouse’s live storages and immutable afterwards. Creating a storage needs the `update` action on the warehouse (a person in charge has no separate create action). Audited as `storage.created`.',
						params: idParamSchema,
						body: createStorageSchema,
						response: warehouseStorageSchema,
						status: 201,
					},
					{
						409: 'The code is already used by another storage of this warehouse (`warehouse.storageCodeTaken`)',
						422: 'The warehouse is inactive, so its storages cannot be changed (`warehouse.inactive`)',
					},
				),
			)
			.patch(
				'/:id/storages/:storageId',
				async ({ params, body, erp, request }) => {
					const parsed = nestedIdParamSchema.parse(params);
					return ok(
						await warehouseService.updateStorage(
							parsed.id,
							parsed.storageId,
							updateStorageSchema.parse(body),
							auditActor(erp.session, request),
						),
					);
				},
				picRoute('update', {
						summary: 'Update a storage',
						description:
							'Partial update of `name`, `binType`, `capacity` and `isActive` of a storage of an active warehouse. The code is immutable: sending it is a 400. Audited as `storage.updated`.',
						params: nestedIdParamSchema,
						body: updateStorageSchema,
						response: warehouseStorageSchema,
					},
					{
						404: `${PIC_404}; or the storage does not exist in this warehouse (\`warehouse.storageNotFound\`)`,
						422: 'The warehouse is inactive, so its storages cannot be changed (`warehouse.inactive`)',
					},
				),
			)
			.delete(
				'/:id/storages/:storageId',
				async ({ params, erp, request }) => {
					const parsed = nestedIdParamSchema.parse(params);
					return ok(
						await warehouseService.archiveStorage(
							parsed.id,
							parsed.storageId,
							auditActor(erp.session, request),
						),
					);
				},
				picRoute('archive', {
						summary: 'Archive a storage',
						description:
							'Soft-deletes a storage of a live warehouse. Allowed even when the warehouse is inactive (removing capacity is the safe direction). Audited as `storage.archived`. Returns the archived row.',
						params: nestedIdParamSchema,
						response: warehouseStorageSchema,
					},
					{ 404: `${PIC_404}; or the storage does not exist in this warehouse (\`warehouse.storageNotFound\`)` },
				),
			)
			/* ------------- persons in charge (ADR-0017) ------------- */
			.get(
				'/:id/managers',
				async ({ params }) =>
					ok(
						await managerService.listManagers(
							idParamSchema.parse(params).id,
						),
					),
				adminRoute({
					summary: 'List the persons in charge of a warehouse',
					description:
						'Live person-in-charge grants of a warehouse (ADR-0017), oldest first, decorated with the account name and email. A grant whose account no longer exists still appears, with null name and email, so an admin can revoke it.',
					params: idParamSchema,
					response: z.array(warehouseManagerViewSchema),
					errors: { 404: 'Warehouse not found or archived (`warehouse.notFound`)' },
				}),
			)
			.post(
				'/:id/managers',
				async ({ params, body, erp, request, status }) => {
					const { userId } = assignManagerSchema.parse(body);
					const assignment = await managerService.assign(
						idParamSchema.parse(params).id,
						userId,
						auditActor(erp.session, request),
					);
					return status(201, created(assignment));
				},
				{
					erpSession: { policy: requireGlobalAdmin },
					body: assignManagerSchema,
					detail: routeDoc({
						summary: 'Assign a person in charge',
						description:
							'Grants a user person-in-charge access to a warehouse (ADR-0017): read, update and archive on that warehouse, no membership of a linked organization needed. The user must exist. Assigning the same user twice is a conflict, not a no-op. Audited as `warehouse.manager_assigned`. Only an application admin may call this (others get 403 `user.globalAdminRequired`).',
						params: idParamSchema,
						body: assignManagerSchema,
						response: warehouseManagerSchema,
						status: 201,
						errors: {
							404: 'Warehouse not found or archived (`warehouse.notFound`), or the user does not exist (`warehouse.managerUserNotFound`)',
							409: 'The user is already a person in charge of this warehouse (`warehouse.managerExists`)',
						},
					}),
				},
			)
			.delete(
				'/:id/managers/:userId',
				async ({ params, erp, request }) => {
					const parsed = managerParamSchema.parse(params);
					return ok(
						await managerService.unassign(
							parsed.id,
							parsed.userId,
							auditActor(erp.session, request),
						),
					);
				},
				{
					erpSession: { policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Revoke a person in charge',
						description:
							'Revokes a person-in-charge grant (ADR-0017). Idempotent: `removed` is false when the user held no live grant (nothing is audited then). Audited as `warehouse.manager_removed` otherwise. Only an application admin may call this (others get 403 `user.globalAdminRequired`).',
						params: managerParamSchema,
						response: removedSchema,
						errors: { 404: 'Warehouse not found or archived (`warehouse.notFound`)' },
					}),
				},
			)
			/* ------------------- organization links (ERP-0031) ------------------- */
			.get(
				'/:id/organizations',
				async ({ params }) =>
					ok(
						await warehouseService.listWarehouseOrganizations(
							idParamSchema.parse(params).id,
						),
					),
				adminRoute({
					summary: 'List the organizations linked to a warehouse',
					description:
						'Organizations that have been granted access to a live warehouse (ERP-0031), oldest link first.',
					params: idParamSchema,
					response: z.array(warehouseOrganizationLinkSchema),
					errors: { 404: 'Warehouse not found or archived (`warehouse.notFound`)' },
				}),
			)
			.post(
				'/:id/organizations',
				async ({ params, body, erp, request, status }) => {
					const { organizationId } = warehouseLinkSchema.parse(body);
					const result = await warehouseService.linkOrganization(
						idParamSchema.parse(params).id,
						organizationId,
						auditActor(erp, request),
					);
					return status(result.created ? 201 : 200, created(result));
				},
				{
					erpSession: { policy: requireGlobalAdmin },
					body: warehouseLinkSchema,
					detail: routeDoc({
						summary: 'Link an organization to a warehouse',
						description:
							'Grants an organization access to a live warehouse (ERP-0031); its members can then use the warehouse in stock operations. Idempotent: 201 with `created: true` when the link is new, 200 with `created: false` when it already existed. Audited as `warehouse.linked`. Only an application admin may call this (others get 403 `user.globalAdminRequired`).',
						params: idParamSchema,
						body: warehouseLinkSchema,
						response: warehouseLinkResultSchema,
						status: 201,
						successDescription: 'The link was created (`created: true`); an already-existing link answers 200 with `created: false`',
						errors: { 404: 'Warehouse not found or archived (`warehouse.notFound`)' },
					}),
				},
			)
			.delete(
				'/:id/organizations/:organizationId',
				async ({ params, erp, request }) => {
					const parsed = warehouseLinkParamSchema.parse(params);
					const result = await warehouseService.unlinkOrganization(
						parsed.id,
						parsed.organizationId,
						auditActor(erp, request),
					);
					return ok(result);
				},
				{
					erpSession: { policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Unlink an organization from a warehouse',
						description:
							'Revokes an organization’s access to a warehouse (ERP-0031). `removed` is false when no live link existed. Refused while the organization holds open borrowings originating in the warehouse, because cutting the link would strand custody that can no longer be returned. Audited as `warehouse.unlinked` when a link was removed. Only an application admin may call this (others get 403 `user.globalAdminRequired`).',
						params: warehouseLinkParamSchema,
						response: removedSchema,
						errors: {
							404: 'Warehouse not found or archived (`warehouse.notFound`)',
							409: 'The organization holds open borrowings originating in this warehouse (`warehouse.linkConflict`; the count is in the error values); retry once they are returned',
						},
					}),
				},
			);
	}

	/**
	 * Builds the Elysia plugin mounting `GET /warehouses/linked`.
	 *
	 * @returns An Elysia instance with the `erp` guard applied
	 *
	 * @remarks
	 * Split from {@link WarehouseController.plugin} because the guards differ:
	 * the admin CRUD rides `sessionGuard` (a global admin may have no
	 * membership), while the linked read is an organization-scoped call that
	 * needs the validated `erp.organizationId`. Mounted in the same class so
	 * the service resolution and route ownership stay together.
	 */
	static linkedPlugin() {
		const warehouseService = container.resolve<WarehouseService>(
			WAREHOUSE_SERVICE_TOKEN,
		);

		return domainPlugin({
			name: 'warehouses-linked',
			prefix: '/warehouses/linked',
			tags: ['Warehouse'],
			guards: 'erp',
		}).get(
			'',
			async ({ erp }) =>
				ok(await warehouseService.listLinkedWarehouses(erp.organizationId)),
			{
				// The `erp` macro resolves the session and the active
				// organization; without it `erp` is undefined (500, fixed on
				// the 2026-11-06 merge).
				erp: {},
				// No `warehouse:*` permission — no organization role holds one
				// (ADR-0008), and the invariant test pins that. The response only
				// ever contains warehouses already linked to the caller's own
				// validated organization, so any authenticated member may read it;
				// there is nothing here a non-admin could escalate to.
				detail: routeDoc({
					summary: 'List the warehouses linked to my organization',
					description:
						'Live warehouses the active organization is linked to (ERP-0031), ordered by name, each with its storages (bins) so member-facing pickers (asset placement and transfer, stock operations) can choose a bin. Any authenticated member of the organization may call this; the list only ever contains the caller’s own organization links, and no permission is required.',
					response: z.array(warehouseWithStoragesSchema),
				}),
			},
		);
	}
}
