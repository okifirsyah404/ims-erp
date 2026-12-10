/**
 * Test app factory for ERP authorization tests.
 *
 * Strategy (per testing-strategy.md + bun-test skill): the Better Auth
 * server API and the Drizzle database are mocked at their seams; the Elysia
 * request pipeline (erpGuard macro + controller + service) is REAL and
 * exercised through app.handle().
 */
import { Elysia } from 'elysia';
import { container } from 'tsyringe';
import { mock } from 'bun:test';
import {
	QUOTATION_REPOSITORY_TOKEN,
	SALES_ORDER_REPOSITORY_TOKEN,
} from '../../src/app/sale/constants/di';
import {
	PERMISSION_RESOLVER_TOKEN,
	type IPermissionResolver,
} from '../../src/authorization/permission-resolver';
import type { ErpPermissionRequest } from '@ims-erp/common';

export type TestUser = {
	id: string;
	/** Organization id the user is a member of (null = no membership). */
	organizationId: string | null;
	/** Comma-separated organization roles. */
	role: string;
	/**
	 * Platform role stored on the Better Auth user row (ADR-0006).
	 *
	 * @remarks
	 * Deliberately a separate key from {@link role}, which is the
	 * **organization** role. `requireGlobalAdmin` reads `user.role` on the
	 * session, so the two must not be conflated: a user can be an
	 * organization `owner` and still not be a platform admin.
	 */
	globalRole?: 'admin' | 'user';
};

export type FixtureState = {
	users: Record<string, TestUser>;
	/** Simulated removal: header keys that lost membership mid-session. */
	revoked: Set<string>;
	/** Login gate state for the stubbed `session.auth` seam (ADR-0018). */
	loginGateAllowed: boolean;
};

export const ORG_A = 'org-a';const ORG_B = 'org-b';

export const fixture = {
	orgA: ORG_A,
	orgB: ORG_B,
	users: {
		owner: {
			id: 'user-owner',
			organizationId: ORG_A,
			role: 'owner',
			globalRole: 'user',
		},
		/**
		 * Organization manager who is NOT a platform admin. The organization
		 * `admin` role was removed in P7-4, so this fixture is now an owner
		 * membership (with the base `member` role) on a plain user account.
		 */
		admin: {
			id: 'user-org-admin',
			organizationId: ORG_A,
			role: 'member,owner',
			globalRole: 'user',
		},
		sales: {
			id: 'user-sales',
			organizationId: ORG_A,
			role: 'sales',
			globalRole: 'user',
		},
		salesFinance: {
			id: 'user-sales-finance',
			organizationId: ORG_A,
			role: 'sales,owner',
			globalRole: 'user',
		},
		technician: {
			id: 'user-tech',
			organizationId: ORG_A,
			role: 'technician',
			globalRole: 'user',
		},
		member: {
			id: 'user-member',
			organizationId: ORG_A,
			role: 'member',
			globalRole: 'user',
		},
		/**
		 * Stock-capable roles used by the S3 tests.
		 *
		 * @remarks
		 * `warehouse` holds every `stock:*` grant plus
		 * `stock_adjustment:read|create|submit` — but **not** `approve`/`post`.
		 * `finance` holds only `stock:read`. Those two roles are the interesting
		 * pair for proving the stock walls; the older fixtures all lack stock
		 * grants entirely.
		 */
		warehouse: {
			id: 'user-warehouse',
			organizationId: ORG_A,
			role: 'warehouse',
			globalRole: 'user',
		},
		/** HR (P7-4): reads members, holds no `invitation:*` grant. */
		hr: {
			id: 'user-hr',
			organizationId: ORG_A,
			role: 'member,hr',
			globalRole: 'user',
		},
		finance: {
			id: 'user-finance',
			organizationId: ORG_A,
			role: 'finance',
			globalRole: 'user',
		},
		globalAdmin: {
			id: 'user-global-admin',
			organizationId: null,
			role: '',
			globalRole: 'admin',
		},
		/** Platform admin who is ALSO an owner of org A — warehouse routes use this. */
		globalAdminOwner: {
			id: 'user-global-admin-owner',
			organizationId: ORG_A,
			role: 'owner',
			globalRole: 'admin',
		},
		revoked: {
			id: 'user-revoked',
			organizationId: ORG_A,
			role: 'sales',
			globalRole: 'user',
		},
	} satisfies Record<string, TestUser>,
};

let state: FixtureState = {
	users: { ...fixture.users },
	revoked: new Set(['user-revoked']),
	loginGateAllowed: true,
};

export function resetFixture(): void {
	state = {
		users: { ...fixture.users },
		revoked: new Set(['user-revoked']),
		loginGateAllowed: true,
	};
}

/**
 * Closes or opens the stubbed web-admin login gate (ADR-0018).
 *
 * @param allowed - false makes `sessionGuard` reject every session with 403
 */
export function setLoginGateAllowed(allowed: boolean): void {
	state.loginGateAllowed = allowed;
}

/**
 * Static closed-catalog permission resolver stub. The production resolver
 * reads `erpRoleGrants` via `authorizeErpPermissions`; the mock mirrors it
 * (roles are a closed enum — no dynamic grant rows exist any more).
 */
export function installPermissionResolverMock(): void {
	const resolver: IPermissionResolver = {
		async hasPermission(
			_organizationId: string,
			roleNames: readonly string[],
			request: ErpPermissionRequest,
		): Promise<boolean> {
			const { authorizeErpPermissions } = await import(
				'../../src/providers/better-auth/ac/organization-ac'
			);
			return authorizeErpPermissions(roleNames, request);
		},
	};
	container.register(PERMISSION_RESOLVER_TOKEN, { useValue: resolver });
}

/**
 * Installs a mock for the Better Auth auth module seam used by the guard.
 * Session resolution: header `x-test-session: <key>`; no header = anonymous.
 * Membership resolution: getFullOrganization only returns an organization
 * when the session user is a member of the queried id.
 */
export function installAuthMock(): void {
	// The login gate reads the database (ADR-0018). Route tests in this harness
	// have no database, so the gate is stubbed here. Default: open. A test that
	// exercises the guard wiring sets `state.loginGateAllowed = false`, which
	// makes `sessionGuard` answer 403 exactly as the real gate does. The gate's
	// own rule is covered by test/unit/login-gate.test.ts (pure predicate).
	mock.module('@providers/better-auth/options/session.auth', () => ({
		isWebAdminSessionAllowed: async () => state.loginGateAllowed,
		sessionAutoActivateOrganizationHook: async () => undefined,
		loadMembershipsForGate: async () => [],
		loadApiKeyActor: async () => null,
		assertWebAdminAllowed: async () => {
			if (!state.loginGateAllowed) {
				const { APIError } = await import('better-auth/api');
				throw new APIError('FORBIDDEN', { message: 'gate closed by test' });
			}
		},
	}));
	mock.module('@providers/better-auth/auth', () => ({
		auth: {
			api: {
				async getSession({ headers }: { headers: Headers }) {
					const key = headers.get('x-test-session');
					if (!key) return null;
					const user = state.users[key];
					if (!user) return null;
					return {
						user: {
							id: user.id,
							email: `${user.id}@test.local`,
							name: key,
							// Platform role, read by `requireGlobalAdmin`. Absent
							// here, no fixture could ever pass that policy.
							role: user.globalRole ?? 'user',
						},
						session: {
							activeOrganizationId: user.organizationId,
							userId: user.id,
						},
					};
				},
				async getFullOrganization({
					headers,
					query,
				}: {
					headers: Headers;
					query: { organizationId?: string };
				}) {
					const key = headers.get('x-test-session');
					if (!key) return null;
					const user = state.users[key];
					if (!user || state.revoked.has(user.id)) return null;
					const organizationId = query?.organizationId;
					if (!organizationId || user.organizationId !== organizationId) {
						// Not a member of the queried organization.
						return null;
					}
					return {
						id: organizationId,
						name: 'Org',
						members: [
							{
								id: `member-${user.id}`,
								userId: user.id,
								organizationId,
								role: user.role,
							},
						],
					};
				},
			},
		},
	}));
}

import type { IQuotationRepository } from '../../src/app/sale/contracts/quotation.repository.interface';
import { EXPORTED_CUSTOMER_SERVICE_TOKEN } from '../../src/app/customer/constants/di';
import { SALE_NUMBERING_SERVICE_TOKEN } from '../../src/app/sale/constants/di';
import { LEAD_SERVICE_TOKEN } from '../../src/app/project/constants/di';
import { EXPORTED_PRODUCT_SERVICE_TOKEN } from '../../src/app/product/constants/di';
import { USER_SERVICE_TOKEN } from '../../src/app/user/constants/di';
import { OBJECT_STORAGE_TOKEN } from '../../src/providers/s3/object-storage';

export const TEST_CUSTOMER_ID = '0190a1b2-0000-7000-8000-000000000001';
export const TEST_ITEM_ID = '0190a1b2-0000-7000-8000-000000000002';

/** A valid quotation body: one active customer, one item line. */
export function quotationBody(title = 'Penawaran access door') {
	return {
		customerId: TEST_CUSTOMER_ID,
		title,
		validUntil: '2099-12-31',
		sections: [{ title: '', items: [{ itemType: 'product', itemId: TEST_ITEM_ID, quantity: 2 }] }],
	};
}

/** Registers mock repositories and neighbour services for the sales module. */
export function installSalesMocks() {
	const quotationStore = new Map<string, Record<string, unknown>>();
	let sequence = 0;

	/**
	 * In-memory quotations, typed as the real contract so a fake that drifts
	 * from `IQuotationRepository` is a compile error.
	 */
	const quotationRepository: IQuotationRepository = {
		async findLiveByTicket() {
			return null;
		},
		async paginate(request) {
			const all = [...quotationStore.values()].filter(
				(row) => !request.createdBy || row.createdBy === request.createdBy,
			);
			const data = all.slice((request.page - 1) * request.limit, request.page * request.limit);
			return {
				data: data as never[],
				meta: {
					page: request.page,
					limit: request.limit,
					total: all.length,
					totalPages: Math.ceil(all.length / request.limit) || 1,
				},
			};
		},
		async findById(id) {
			return (quotationStore.get(id) ?? null) as never;
		},
		async listSentForFollowUp() {
			return [...quotationStore.values()].filter((row) => row.status === 'sent') as never;
		},
		async findItems() {
			return [];
		},
		async findSections() {
			return [];
		},
		async findRevisions(baseCode) {
			return [...quotationStore.values()].filter((row) => row.baseCode === baseCode) as never[];
		},
		async findHistory() {
			return [];
		},
		async create(header) {
			const id = `0190a1b2-0000-7000-8000-${String(++sequence).padStart(12, '0')}`;
			const row = { ...header, id, baseCode: header.code, revision: 0, status: 'draft', validUntil: null };
			quotationStore.set(id, row);
			return row as never;
		},
		async replaceDraft(id, header) {
			const row = quotationStore.get(id);
			if (!row || row.status !== 'draft') return null;
			const updated = { ...row, ...header };
			quotationStore.set(id, updated);
			return updated as never;
		},
		async transition(id, from, to, patch) {
			const row = quotationStore.get(id);
			if (!row || !from.includes(row.status as never)) return null;
			const updated = { ...row, ...patch, status: to };
			quotationStore.set(id, updated);
			return updated as never;
		},
		async createRevision() {
			return null;
		},
	};

	container.register(EXPORTED_CUSTOMER_SERVICE_TOKEN, {
		useValue: {
			async getActiveCustomer(id: string) {
				return id === TEST_CUSTOMER_ID
					? {
							id,
							code: 'PT-UJI',
							name: 'PT Uji',
							customerType: 'company',
							email: null,
							phone: null,
							whatsapp: null,
							taxId: null,
							addressLine: null,
							postalCode: null,
						}
					: null;
			},
			async getActiveCompany(id: string) {
				return id === TEST_CUSTOMER_ID ? { id, code: 'PT-UJI', name: 'PT Uji' } : null;
			},
			async getSnapshot() {
				return {
					code: 'PT-UJI',
					name: 'PT Uji',
					type: 'company',
					email: null,
					phone: null,
					whatsapp: null,
					taxId: null,
					addressLine: null,
					postalCode: null,
				};
			},
		} as never,
	});
	container.register(LEAD_SERVICE_TOKEN, { useValue: { noteQuotation: async () => true } as never });
	container.register(EXPORTED_PRODUCT_SERVICE_TOKEN, {
		useValue: {
			async productsById(ids: string[]) {
				return new Map(
					ids.includes(TEST_ITEM_ID)
						? [
								[
									TEST_ITEM_ID,
									{
										id: TEST_ITEM_ID,
										productKind: 'product',
										isActive: true,
										sku: 'SG-01',
										name: 'Swing gate',
										specification: null,
										imageObjectKey: null,
										unitLabel: 'unit',
										sellingPrice: 150_000_000,
									},
								],
							]
						: [],
				);
			},
		} as never,
	});
	container.register(SALE_NUMBERING_SERVICE_TOKEN, {
		useValue: { next: async () => `${sequence + 1}/QT/IMS/XI/26` } as never,
	});
	container.register(USER_SERVICE_TOKEN, { useValue: { getUser: async () => null } as never });
	container.register(OBJECT_STORAGE_TOKEN, { useValue: { presignGet: () => '', put: async () => undefined } as never });

	container.register(QUOTATION_REPOSITORY_TOKEN, { useValue: quotationRepository });
	container.register(SALES_ORDER_REPOSITORY_TOKEN, { useValue: { findLiveByQuotation: async () => null } as never });

	return { quotationStore };
}

/**
 * Builds the Elysia app: real erpGuard + real quotation and payment
 * controllers and services over mocked repositories and neighbours.
 */
export async function buildTestApp() {
	installSalesMocks();
	installPermissionResolverMock();
	// Import after mocks are installed (bun mock.module is hoist-sensitive).
	const { QuotationService } = await import('../../src/app/sale/services/quotation.service');
	const { QuotationController } = await import(
		'../../src/app/sale/controllers/quotation.controller'
	);
	const { erpGuard } = await import('../../src/authorization/elysia-auth');

	const { QUOTATION_DELIVERY_SERVICE_TOKEN, QUOTATION_SERVICE_TOKEN, TICKET_BILLING_SERVICE_TOKEN } = await import('../../src/app/sale/constants/di');
	const { INVOICE_DELIVERY_SERVICE_TOKEN } = await import('../../src/app/sale/constants/ar-di');
	// ERP-0044: the registry is a side effect; this suite only needs it to exist.
	const { DOCUMENT_SERVICE_TOKEN } = await import(
		'../../src/app/document/constants/di'
	);
	container.register(DOCUMENT_SERVICE_TOKEN, {
		useValue: {
			register: async () => ({}) as never,
			voidBySource: async () => 0,
			findById: async () => null,
		} as never,
	});
	// ERP-0048: the signature controller resolves its service from the
	// container; this suite only proves the route guards, so the service is a
	// double that never touches a database.
	const { SIGNATURE_SERVICE_TOKEN } = await import(
		'../../src/app/document/constants/di'
	);
	const { SIGNATURE_REPOSITORY_TOKEN } = await import(
		'../../src/app/document/constants/di'
	);
	container.register(SIGNATURE_REPOSITORY_TOKEN, { useValue: {} as never });
	container.register(SIGNATURE_SERVICE_TOKEN, {
		useValue: {
			listSignatures: async () => ({
				meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
				data: [],
			}),
			listIncoming: async () => ({
				meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
				data: [],
			}),
			listOutgoing: async () => ({
				meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
				data: [],
			}),
			createRequests: async () => [],
			sign: async () => ({}) as never,
			decline: async () => ({}) as never,
			cancel: async () => ({}) as never,
			documentSection: async () => ({ signatures: [], requests: [] }),
			myImage: async () => null,
			uploadImage: async () => ({}) as never,
			deleteImage: async () => undefined,
			userImages: async () => new Map(),
			attachSignedPdf: async () => ({}) as never,
			signedPdfUrl: async () => ({ url: '', fileName: 'signed.pdf' }),
		} as never,
	});
	// ERP-0066: follow-up reminders publish to the outbox; not exercised here.
	const { EVENT_SERVICE_TOKEN } = await import('../../src/app/automation/constants/di');
	container.register(EVENT_SERVICE_TOKEN, { useValue: { publish: async () => null } as never });
	// ERP-0067: the sent-quotation queue; not exercised here.
	const { QUOTATION_SENT_DISPATCHER_TOKEN } = await import('../../src/app/sale/constants/di');
	container.register(QUOTATION_SENT_DISPATCHER_TOKEN, { useValue: { enqueue: async () => {} } });
	// B-31: QuotationService asks for the ticket billing service (no ticket in these flows).
	container.register(TICKET_BILLING_SERVICE_TOKEN, { useValue: { assertBillable: async () => { throw new Error('no ticket billing in authorization tests'); } } as never });
	// B-41: PDF links are not rendered in authorization tests.
	container.register(QUOTATION_DELIVERY_SERVICE_TOKEN, { useValue: { shareLink: async () => { throw new Error('no PDF in authorization tests'); } } as never });
	container.register(INVOICE_DELIVERY_SERVICE_TOKEN, { useValue: { shareLink: async () => { throw new Error('no PDF in authorization tests'); } } as never });
	// P7-3: the quotation service writes the owner self-approval audit row through this module's writer.
	const { SALES_AUDIT_WRITER_TOKEN } = await import('../../src/app/sale/constants/di');
	container.register(SALES_AUDIT_WRITER_TOKEN, { useValue: { recordInTx: async () => undefined, record: async () => undefined } as never });
	// PH-SPH (OC4): no tax master here, so quotations take the standard VAT rate.
	const { EXPORTED_TAX_SERVICE_TOKEN } = await import('../../src/app/tax/constants/di');
	container.register(EXPORTED_TAX_SERVICE_TOKEN, { useValue: { taxInForce: async () => null } as never });
	// BE-3-6: the project contract (no project named in these tests).
	const { EXPORTED_PROJECT_SERVICE_TOKEN } = await import('../../src/app/project/constants/di');
	container.register(EXPORTED_PROJECT_SERVICE_TOKEN, {
		useValue: { assertProjectOfCustomer: async () => ({}) as never, badge: async () => null } as never,
	});
	container.register(QUOTATION_SERVICE_TOKEN, { useClass: QuotationService });

	const { SignatureController, DocumentSignatureController } = await import(
		'../../src/app/document/controllers/signature.controller'
	);

	return new Elysia()
		.use(erpGuard())
		.use(QuotationController.plugin())
		.use(SignatureController.plugin())
		.use(DocumentSignatureController.plugin());
}
