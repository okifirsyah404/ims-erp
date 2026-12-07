import { type ErpContext } from '@authorization/elysia-auth';
import { container } from 'tsyringe';
import {
	banUserSchema,
	createUserSchema,
	setUserRoleSchema,
	updateSelfUserSchema,
	updateUserSchema,
	userIdParamsSchema,
} from '../contracts/user.contract';
import { USER_SERVICE_TOKEN } from '../constants/di';
import { updateSelfPersonalSchema } from '../contracts/user-personal-fields.contract';
import { UserService, AVATAR_MAX_BYTES } from '../services/user.service';
import { sniffImageType, UnsupportedImageError } from '@utils/image.util';
import {
	InvalidAvatarError,
	UserEmailTakenError,
	UserNotFoundError,
} from '../errors/user.errors';
import { translator } from '@providers/i18n/translator';
import { GLOBAL_ADMIN_ROLE, hasAppRole } from '@providers/better-auth/ac/admin-ac';
import { NotGlobalAdminError } from '@http/errors';
import { domainPlugin } from '@http/plugin';
import { type AssertDoc, type DocFits, routeDoc } from '@http/openapi';
import { created, errorEnvelope, noContent, ok } from '@http/response';
import { emptyDataSchema, userAccountSchema, userCreatedSchema } from '../contracts/user-response.contract';

/** Drift guards: the documented `data` schemas must equal what the service returns. */
export type TUserDocs = [
	AssertDoc<DocFits<Awaited<ReturnType<UserService['getUser']>> & object, typeof userAccountSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<UserService['setSelfAvatar']>>, typeof userAccountSchema>>,
	AssertDoc<DocFits<Awaited<ReturnType<UserService['createUser']>>, typeof userCreatedSchema>>,
];

/** Shared 403 of the routes behind the application-admin policy. */
const GLOBAL_ADMIN_403 = 'The caller is not an application (global) admin';

/**
 * Server-side global-admin check for user administration routes.
 *
 * @remarks
 * User administration is Better Auth's global admin domain, not
 * organization-scoped ERP access control (there is no `user` resource in
 * the permission catalog). The caller's role comes from the
 * guard-resolved session, never from client input. Mutating endpoints
 * additionally rely on the admin plugin's own `requireHeaders`
 * authorization inside Better Auth.
 */
function requireGlobalAdmin({ erp }: { erp: ErpContext }): void {
	if (!hasAppRole(erp.session.user.role, GLOBAL_ADMIN_ROLE)) {
		throw new NotGlobalAdminError();
	}
}

/**
 * The multipart `file` field from Elysia's already-parsed body.
 *
 * @remarks
 * Reading `request.formData()` a second time throws `Body already used`, so the
 * parsed `body` is the only safe source.
 */
function avatarFileFrom(body: unknown): File | null {
	const file =
		body && typeof body === 'object' ? (body as { file?: unknown }).file : undefined;
	return file instanceof File ? file : null;
}

/**
 * REST controller exposing first-party user administration endpoints.
 *
 * @remarks
 * Layered architecture boundary: this class owns HTTP concerns only —
 * parsing, envelope mapping, status mapping — and delegates all business
 * logic to {@link UserService}. The service is resolved from the tsyringe
 * container here (the HTTP boundary), never deeper. All mutations require
 * a Better Auth global admin session (see {@link requireGlobalAdmin});
 * Better Auth re-checks admin authorization inside its own endpoints.
 * All responses use the `TApiResponse` / `TApiPaginatedResponse` envelope
 * from `@ims-erp/common`.
 *
 * @throws 400 When query/path/body parameters fail validation
 * @throws 401 When unauthenticated (erp guard)
 * @throws 403 When the caller is not a global admin (mutations)
 * @throws 404 When an id-targeted lookup finds no alive row
 * @throws 409 When creating a user with a taken email/username
 * @throws 415 When an uploaded avatar is not an accepted image type
 */
export class UserController {
	/**
	 * Builds the Elysia plugin mounting all user routes.
	 *
	 * @remarks
	 * Resolves {@link UserService} from the tsyringe container once at
	 * plugin build time. Validation failures are mapped by the shared
	 * {@link domainPlugin} hook; the module's own domain errors
	 * (404/409/415) and the global-admin `403` are mapped by the local
	 * `onError` arm below.
	 *
	 * @returns An Elysia instance with the `/users` route group mounted
	 */
	static plugin() {
		const userService = container.resolve<UserService>(USER_SERVICE_TOKEN);

		return domainPlugin({
			name: 'users',
			prefix: '/users',
			tags: ['Users'],
			guards: 'erp+session',
		})
			.onError({ as: 'local' }, (ctx) => {
				const { error, set } = ctx;
				const t = translator(ctx);
				if (error instanceof UserNotFoundError) {
					set.status = 404;
					return errorEnvelope(404, t('common.notFound'), [
						{ message: t('user.notFound') },
					]);
				}
				if (error instanceof UserEmailTakenError) {
					set.status = 409;
					return errorEnvelope(409, t('common.conflict'), [
						{ field: 'email', message: t('user.emailInUse') },
					]);
				}
				if (error instanceof InvalidAvatarError) {
					set.status = 415;
					return errorEnvelope(415, t('common.unsupportedMediaType'), [
						{ field: 'file', message: error.message },
					]);
				}
				return undefined;
			})
			// NOTE: the user directory (list) is NOT defined here. It lives on
			// `UserAdminController` (`GET /admin/users`, gated on `member:read`,
			// returning memberships alongside each account). Keeping a second
			// list handler here registered `/users/` — a distinct Elysia route
			// from `/users` — which shadowed the admin listing for the bare
			// path and returned rows without `organizations`. One owner per
			// resource avoids that whole class of routing surprise.
			.get(
				/**
				 * Self profile. Declared before `/:userId` so `me` is never
				 * captured as an id parameter. The caller's id comes from the
				 * guard-resolved session (server-side), never client input;
				 * any authenticated member may read their own profile.
				 */
				'/me',
				async (ctx) => {
					const { erp, status } = ctx;
					const t = translator(ctx);
					const profile = await userService.getUser(erp.session.user.id);
					if (!profile) {
						return status(
							404,
							errorEnvelope(404, t('common.notFound'), [
								{ message: t('user.notFound') },
							]),
						);
					}
					return ok(profile);
				},
				// session-only guard: identity is not organization-scoped data.
				// A fresh login has no activeOrganizationId yet, so the full
				// erpGuard would 403 here (see sessionGuard's docstring).
				// Enabled with `true` (object-form macro) — an empty option
				// object would drop the macro's resolved `erp` context from
				// handler types.
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Read my profile',
						description:
							'Returns the profile of the signed-in user (identity comes from the session, never from the request). Any authenticated user may call it, with or without an active organization. The `image` field is a short-lived presigned URL, not the storage key.',
						response: userAccountSchema,
						errors: { 404: 'The account no longer exists or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.patch(
				/**
				 * Self-service profile update. Same session-only guard as
				 * `/me`; the caller's id comes from the guard-resolved
				 * session, never client input. Flows through Better Auth's
				 * session-authenticated `/update-user` (NOT the admin API).
				 */
				'/me',
				async ({ body, request, erp }) => {
					await userService.updateSelf(
						erp.session.user.id,
						updateSelfUserSchema.parse(body),
						request.headers,
					);
					return noContent();
				},
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Update my profile',
						description:
							'Changes the name, username and/or bio of the signed-in user, through Better Auth\'s own self-service update. Only the fields sent change. The avatar has its own upload route; role, email and ban state cannot be changed here. Answers 200 with `data: null`.',
						body: updateSelfUserSchema,
						response: emptyDataSchema,
						errors: {
							404: 'The account no longer exists (`user.notFound`)',
							409: 'The username is already taken (reported as `user.emailInUse` on field `email`: the Better Auth conflict does not say which field collided)',
						},
					}),
				},
			)
			.patch(
				/**
				 * U-14: self-service personal data (gender, birth date and place,
				 * marital status) from `/accounts`. Same session-only guard as
				 * `/me`; the id comes from the session, never client input.
				 */
				'/me/personal',
				async ({ body, erp }) => {
					await userService.updateSelfPersonal(erp.session.user.id, updateSelfPersonalSchema.parse(body));
					return noContent();
				},
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Update my personal data',
						description:
							'Changes the gender, birth date, birth place and/or marital status of the signed-in user (kept on the login, ERP-0034). Only the fields sent change; null clears one. HR edits the same fields from the employee form. Read them back from `GET /users/me`. Answers 200 with `data: null`.',
						body: updateSelfPersonalSchema,
						response: emptyDataSchema,
						errors: { 404: 'The account no longer exists (`user.notFound`)' },
					}),
				},
			)
			.post(
				/**
				 * Self-service avatar upload (multipart, field `file`).
				 * Accepts any image the server can decode (PNG, JPG, WebP,
				 * GIF, BMP, TIFF, HEIC, AVIF — sniffed by magic bytes, never
				 * the declared Content-Type), enforces the 2 MiB cap, and
				 * normalises the bytes to WebP server-side. Writes to S3 and
				 * points `users.image` at the uploaded key. Returns the
				 * refreshed profile with a fresh presigned URL.
				 */
				'/me/avatar',
				async (ctx) => {
					const { body, erp, status } = ctx;
					const t = translator(ctx);
					// Elysia already parsed the multipart body; reading
					// `request.formData()` again throws "Body already used".
					const file = avatarFileFrom(body);
					if (!file) {
						return status(
							400,
							errorEnvelope(400, t('common.validationFailed'), [
								{ field: 'file', message: t('user.fileFieldExpected') },
							]),
						);
					}
					if (file.size > AVATAR_MAX_BYTES) {
						return status(
							413,
							errorEnvelope(413, t('common.payloadTooLarge'), [
								{ field: 'file', message: t('user.avatarTooLarge') },
							]),
						);
					}
					const bytes = new Uint8Array(await file.arrayBuffer());
					try {
						if (!sniffImageType(bytes.subarray(0, 16))) {
							throw new InvalidAvatarError(t('user.avatarUnsupportedType'));
						}
						return ok(await userService.setSelfAvatar(erp.session.user.id, bytes));
					} catch (error) {
						// A sniffable header with an undecodable payload (truncated
						// upload) lands here too; `onError` maps both to 415.
						if (error instanceof UnsupportedImageError) {
							throw new InvalidAvatarError(t('user.avatarUnsupportedType'));
						}
						throw error;
					}
				},
				{
					erpSession: { session: true },
					detail: routeDoc({
						summary: 'Upload my avatar',
						description:
							'Replaces the avatar of the signed-in user. Send multipart form data with one image in the `file` field (PNG, JPG, WebP, GIF, BMP, TIFF, HEIC or AVIF; the type is detected from the bytes, not from the declared Content-Type; at most 2 MiB). The server converts it to a 144 px WebP, stores it and points the profile at it. Returns the refreshed profile with a fresh presigned `image` URL.',
						upload: { field: 'file', description: 'The image file, at most 2 MiB' },
						response: userAccountSchema,
						errors: {
							400: 'The `file` field is missing (`user.fileFieldExpected`)',
							404: 'The account no longer exists (`user.notFound`)',
							413: 'The file is larger than 2 MiB (`user.avatarTooLarge`)',
							415: 'The file is not an image the server can decode (`user.avatarUnsupportedType`)',
						},
						successDescription: 'The refreshed profile',
					}),
				},
			)
			.get(
				/**
				 * Read one user profile by id.
				 *
				 * Global-admin gated: the profile row is not tenant-scoped
				 * (`auth.users` is Better Auth-owned and carries no
				 * organization column), so a bare `erp: {}` guard let ANY
				 * authenticated member read ANY user's profile across
				 * tenants. The org-scoped listing lives on
				 * `GET /admin/users` (`member:read`); this id lookup is the
				 * Better Auth global-admin domain, same as every other
				 * route on this controller.
				 */
				'/:userId',
				async (ctx) => {
					const { params, status } = ctx;
					const t = translator(ctx);
					const profile = await userService.getUser(
						userIdParamsSchema.parse(params).userId,
					);
					if (!profile) {
						return status(
							404,
							errorEnvelope(404, t('common.notFound'), [
								{ message: t('user.notFound') },
							]),
						);
					}
					return ok(profile);
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Read a user profile',
						description:
							'Returns the full profile of any user by id. Reserved to application (global) admins: the profile row is not tenant-scoped, so it is not open to organization members. The `image` field is a short-lived presigned URL, not the storage key. The organization-scoped listing is `GET /admin/users`.',
						params: userIdParamsSchema,
						response: userAccountSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user does not exist or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.post(
				'/',
				async ({ body, request, status }) => {
					const row = await userService.createUser(
						createUserSchema.parse(body),
						request.headers,
					);
					return status(201, created(row));
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Create a user',
						description:
							'Creates an account with a password through the Better Auth admin API, bypassing the invitation flow. Reserved to application (global) admins. Returns only the new id.',
						body: createUserSchema,
						response: userCreatedSchema,
						status: 201,
						errors: { 403: GLOBAL_ADMIN_403, 409: 'The email or username is already in use (always reported as `user.emailInUse` on field `email`)' },
					}),
				},
			)
			.patch(
				'/:userId',
				async ({ body, params, request }) => {
					await userService.updateUser(
						userIdParamsSchema.parse(params).userId,
						updateUserSchema.parse(body),
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Update a user profile',
						description:
							'Changes name, username, bio and/or the avatar object key of any user through the Better Auth admin API. Only the fields sent change; the role has its own route. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						body: updateUserSchema,
						response: emptyDataSchema,
						errors: {
							403: GLOBAL_ADMIN_403,
							404: 'The user does not exist or is soft-deleted (`user.notFound`)',
							409: 'The username is already in use (reported as `user.emailInUse`)',
						},
					}),
				},
			)
			.patch(
				'/:userId/role',
				async ({ body, params, request }) => {
					await userService.setUserRole(
						userIdParamsSchema.parse(params).userId,
						setUserRoleSchema.parse(body),
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Set a user application role',
						description:
							'Replaces the application (global) role of a user through the Better Auth admin API. A write through this route sets exactly one role. Organization roles are managed on the organization or on `PATCH /admin/users/{userId}/roles`. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						body: setUserRoleSchema,
						response: emptyDataSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user does not exist or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.post(
				'/:userId/ban',
				async ({ body, params, request }) => {
					await userService.banUser(
						userIdParamsSchema.parse(params).userId,
						banUserSchema.parse(body),
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Ban a user',
						description:
							'Bans an account through the Better Auth admin API: the user can no longer sign in and Better Auth revokes the sessions. The reason and a duration in seconds are optional; without a duration the ban does not expire. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						body: banUserSchema,
						response: emptyDataSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user does not exist or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.post(
				'/:userId/unban',
				async ({ params, request }) => {
					await userService.unbanUser(
						userIdParamsSchema.parse(params).userId,
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Lift the ban of a user',
						description:
							'Removes the ban of an account through the Better Auth admin API so the user can sign in again. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user does not exist or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.delete(
				'/:userId',
				async ({ params, request }) => {
					await userService.softDeleteUser(
						userIdParamsSchema.parse(params).userId,
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Soft-delete a user',
						description:
							'Soft-deletes an account: bans it with the reason `deleted` (so it cannot sign in) and stamps `deletedAt`. Nothing is removed; `POST /users/{userId}/restore` reverses it. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user does not exist or is soft-deleted (`user.notFound`)' },
					}),
				},
			)
			.post(
				'/:userId/restore',
				async ({ params, request }) => {
					await userService.restoreUser(
						userIdParamsSchema.parse(params).userId,
						request.headers,
					);
					return noContent();
				},
				{
					erp: { session: 'required', policy: requireGlobalAdmin },
					detail: routeDoc({
						summary: 'Restore a soft-deleted user',
						description:
							'Clears `deletedAt` and lifts the ban (including an explicit ban set before the deletion), so the account can sign in again. Reserved to application (global) admins. Answers 200 with `data: null`.',
						params: userIdParamsSchema,
						response: emptyDataSchema,
						errors: { 403: GLOBAL_ADMIN_403, 404: 'The user is not soft-deleted or does not exist (`user.notFound`)' },
					}),
				},
			);
	}
}
