/**
 * PH-UNDANG-F2 (ERP-0212, OA12): the organization owner invites. The
 * `/admin/invitations` routes run through the REAL Elysia pipeline
 * (`erpGuard` + `InvitationController`) over stubbed invitation seams.
 *
 * The routes require `invitation:create` / `invitation:cancel` (owner and
 * application admin) instead of the platform `admin` role; `hr` holds
 * neither (P7-4). A non-admin caller is pinned to the selected organization:
 * the body's organization is replaced and id-targeted calls carry the
 * organization scope.
 */
import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { fixture, installAuthMock, installPermissionResolverMock, resetFixture } from './test-app';

const INVITATION_ID = 'inv-1';

type TCall = { method: string; args: unknown[] };
const calls: TCall[] = [];

let app: Elysia<any, any, any, any, any, any>;

const request = (
	session: string,
	method: string,
	path: string,
	body?: unknown,
): Request => {
	const headers = new Headers({ 'content-type': 'application/json' });
	headers.set('x-test-session', session);
	headers.set('x-organization-id', fixture.orgA);
	return new Request(`http://localhost/admin/invitations${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
};

const invite = (session: string, body: unknown = { email: 'budi@contoh.test', name: 'Budi', organizationRoles: ['sales'] }) =>
	request(session, 'POST', '/', body);

beforeAll(async () => {
	installAuthMock();
	installPermissionResolverMock();
	const di = await import('../../src/app/user/constants/di');
	const { InvitationController } = await import('../../src/app/user/controllers/invitation.controller');
	const { erpGuard } = await import('../../src/authorization/elysia-auth');

	const record =
		(method: string, result: unknown = null) =>
		async (...args: unknown[]) => {
			calls.push({ method, args });
			return result;
		};
	container.register(di.INVITATION_SERVICE_TOKEN, {
		useValue: {
			list: record('list', { data: [], total: 0, page: 1, limit: 50 }),
			resend: record('resend'),
			cancel: record('cancel'),
			deleteUnclaimed: record('deleteUnclaimed'),
		} as never,
	});
	container.register(di.INVITATION_EMPLOYEE_PORT_TOKEN, {
		useValue: {
			invite: record('invite', { invitation: { id: INVITATION_ID } }),
			inviteBulk: record('inviteBulk', { results: [], succeeded: 0, failed: 0 }),
		} as never,
	});

	app = new Elysia().use(erpGuard()).use(InvitationController.plugin());
});

beforeEach(() => {
	resetFixture();
	calls.length = 0;
});

describe('who may invite (OA12)', () => {
	test('the owner (not a platform admin) invites into the selected organization', async () => {
		const response = await app.handle(invite('admin'));
		expect(response.status).toBe(200);
		const call = calls.find((c) => c.method === 'invite');
		expect((call?.args[0] as { organizationId?: string }).organizationId).toBe(fixture.orgA);
	});

	test('a body organization is replaced by the selected one for the owner', async () => {
		const response = await app.handle(
			invite('admin', [
				{ email: 'a@contoh.test', name: 'A', organizationId: fixture.orgB },
				{ email: 'b@contoh.test', name: 'B', organizationSlug: 'lain' },
			]),
		);
		expect(response.status).toBe(200);
		const rows = calls.find((c) => c.method === 'inviteBulk')?.args[0] as { organizationId?: string }[];
		expect(rows.map((row) => row.organizationId)).toEqual([fixture.orgA, fixture.orgA]);
	});

	test('the owner may not invite a role above the ladder (owner)', async () => {
		const response = await app.handle(
			invite('admin', { email: 'c@contoh.test', name: 'C', organizationRoles: ['owner'] }),
		);
		expect(response.status).toBe(403);
		expect(calls).toHaveLength(0);
	});

	test('HR may not invite, list, resend, cancel or delete (P7-4)', async () => {
		for (const req of [
			invite('hr'),
			request('hr', 'GET', '/'),
			request('hr', 'POST', `/${INVITATION_ID}/resend`),
			request('hr', 'POST', `/${INVITATION_ID}/cancel`),
			request('hr', 'DELETE', `/${INVITATION_ID}`),
		]) {
			expect((await app.handle(req)).status).toBe(403);
		}
		expect(calls).toHaveLength(0);
	});

	test('the guard refusal comes back in the request language (ERP-0212)', async () => {
		const req = invite('hr');
		req.headers.set('accept-language', 'id');
		const body = (await (await app.handle(req)).json()) as { message: string };
		expect(body.message).toBe('Anda tidak memiliki hak untuk tindakan ini');
		const en = (await (await app.handle(invite('hr'))).json()) as { message: string };
		expect(en.message).toBe('You do not have permission for this action');
	});

	test('a member without invitation grants is refused', async () => {
		expect((await app.handle(invite('sales'))).status).toBe(403);
		expect(calls).toHaveLength(0);
	});
});

describe('record ownership on id-targeted calls', () => {
	test('the owner resends, cancels and deletes within the selected organization', async () => {
		for (const [method, path] of [
			['POST', `/${INVITATION_ID}/resend`],
			['POST', `/${INVITATION_ID}/cancel`],
			['DELETE', `/${INVITATION_ID}`],
		] as const) {
			expect((await app.handle(request('admin', method, path))).status).toBe(200);
		}
		expect(calls.map((c) => [c.method, c.args[2]])).toEqual([
			['resend', { organizationId: fixture.orgA }],
			['cancel', { organizationId: fixture.orgA }],
			['deleteUnclaimed', { organizationId: fixture.orgA }],
		]);
	});

	test('the owner lists only the selected organization', async () => {
		const response = await app.handle(request('admin', 'GET', `/?organizationId=${fixture.orgB}`));
		expect(response.status).toBe(200);
		expect((calls[0]?.args[0] as { organizationId?: string }).organizationId).toBe(fixture.orgA);
	});

	test('an application admin keeps the unscoped administration', async () => {
		expect((await app.handle(request('globalAdminOwner', 'POST', `/${INVITATION_ID}/cancel`))).status).toBe(200);
		expect(calls[0]?.args[2]).toBeUndefined();
		const list = await app.handle(request('globalAdminOwner', 'GET', `/?organizationId=${fixture.orgB}`));
		expect(list.status).toBe(200);
		expect((calls[1]?.args[0] as { organizationId?: string }).organizationId).toBe(fixture.orgB);
	});
});
