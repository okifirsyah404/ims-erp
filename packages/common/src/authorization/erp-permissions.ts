/**
 * ERP permission catalog - the single source of truth for resource/action
 * vocabulary shared by the backend (Better Auth organization access control)
 * and the frontend (UX-only permission checks).
 *
 * Browser-safe: this module must never import server-only code (database,
 * config, Better Auth server instances). The backend composes
 * `createAccessControl` on top of these statements in
 * `apps/backend/src/providers/better-auth/ac/organization-ac.ts`.
 *
 * Deny-by-default: a permission that is not granted explicitly is denied.
 * Adding a resource/action here does not grant it to anyone - role grants
 * live in the same module (`erpRoleGrants`, also explicit).
 *
 * Note: catalog entries describe the *intended* vocabulary for the whole ERP.
 * Modules that do not exist yet are still registered so routes can be
 * protected consistently as they are built (see security-and-access.md,
 * "integration gaps").
 */
import { z } from 'zod';

export const erpStatements = {
	// Organization settings
	/** Company-wide letterhead/profile (ERP-0042; was `company_setting`). */
	company: ['read', 'update'],
	/** Numbering series (ERP-0042; was `company_setting`). */
	code_number: ['read', 'update'],
	/** Online payment gateways and their write-only secrets (ADR-0024 Q18). */
	payment_gateway: ['read', 'update'],
	branch: ['read', 'create', 'update', 'archive'],
	department: ['read', 'create', 'update', 'archive'],
	master_data: ['read', 'create', 'update', 'archive', 'import', 'export'],
	dashboard: ['read'],

	// Sales and CRM
	customer: ['read', 'create', 'update', 'archive', 'export'],
	lead: ['read', 'create', 'update', 'assign', 'archive', 'export'],
	quotation: ['read', 'create', 'update', 'submit', 'approve', 'reject', 'send', 'export'],
	sales_discount: ['request', 'approve'],
	sales_order: ['read', 'create', 'update', 'submit', 'approve', 'cancel', 'export'],
	/** ERP-0065: goods back from a customer for replacement; `receive` posts the stock in. */
	sales_return: ['read', 'create', 'update', 'submit', 'approve', 'receive', 'cancel'],

	// Purchasing
	/** `read_bank`: see/edit supplier bank accounts (owner, finance, purchasing). */
	supplier: ['read', 'create', 'update', 'archive', 'read_bank'],
	purchase_request: ['read', 'create', 'update', 'submit', 'approve', 'reject'],
	purchase_order: ['read', 'create', 'update', 'submit', 'approve', 'send', 'cancel', 'export'],
	/** ERP-0068: goods sent back to the supplier for replacement; `ship` posts the stock out. */
	purchase_return: ['read', 'create', 'update', 'submit', 'approve', 'ship', 'cancel'],

	// Projects and technicians
	/** `read_cost`: see/record project direct costs (owner, finance, project manager). */
	project: ['read', 'create', 'update', 'assign', 'close', 'export', 'read_cost'],
	task: ['read', 'create', 'update', 'assign', 'submit', 'verify'],
	daily_report: ['read', 'create', 'update', 'submit', 'verify', 'export'],
	kpi: ['read', 'configure', 'evaluate', 'export'],
	advance: ['read', 'create', 'update', 'submit', 'approve', 'reject', 'disburse'],
	// M09-7 (RO5): no `verify`; a settlement is approved in one step.
	settlement: ['read', 'create', 'update', 'submit', 'approve', 'reject'],

	// HR and payroll
	/**
	 * `read_private`: see the salary bank account unmasked (M08; HR,
	 * finance, owner).
	 */
	employee: ['read', 'create', 'update', 'archive', 'export', 'read_private'],
	employment_contract: ['read', 'create', 'update', 'approve', 'export'],
	/** `record`: enter or import attendance for employees (M08, HR/admin). */
	attendance: ['read', 'check_in', 'check_out', 'request_correction', 'approve_correction', 'export', 'record'],
	leave: ['read', 'create', 'cancel', 'approve', 'reject'],
	/** Overtime recorded by HR and approved by someone else (M08). */
	overtime: ['read', 'create', 'cancel', 'approve', 'reject'],
	/** Employee work schedule: one shift per employee per date (ERP-0118). */
	schedule: ['read', 'create', 'update', 'delete'],
	disciplinary_record: ['read', 'create', 'update', 'approve'],
	payroll: ['read', 'create', 'calculate', 'update', 'submit', 'approve', 'export'],
	payroll_payment: ['read', 'execute'],
	payslip: ['read', 'publish', 'download'],

	// Inventory
	/** `read_cost`: see/edit purchase price (owner, finance, purchasing only). */
	product: ['read', 'create', 'update', 'archive', 'import', 'export', 'read_cost'],
	// Application-admin-only in practice: warehouse routes ride
	// `sessionGuard` + the global-admin policy, never `erpGuard`, because a
	// global warehouse has no organization context. No organization role
	// holds any `warehouse:*` action (ADR-0008). The statement stays in the
	// catalog so the vocabulary is complete and typed.
	warehouse: ['read', 'create', 'update', 'archive'],
	stock: ['read', 'receive', 'issue', 'transfer', 'export'],
	stock_adjustment: ['read', 'create', 'submit', 'approve', 'post'],
	// Borrowing is request/issue separated: `issue` is the act of handing a
	// unit over, `mark_lost` is restricted to owner/admin/operations_manager.
	asset_borrowing: [
		'read',
		'create',
		'update',
		'approve',
		'issue',
		'return',
		'extend',
		'mark_late',
		'mark_lost',
		'export',
	],

	// Finance and accounting
	invoice: ['read', 'create', 'update', 'issue', 'void', 'export'],
	receipt: ['read', 'create', 'verify', 'post', 'reverse', 'export'],
	payment: ['read', 'create', 'submit', 'approve', 'execute', 'reverse', 'export'],
	bill: ['read', 'create', 'record'],
	/**
	 * ERP-0013 employee expense claim: `submit` files it, `approve` posts the
	 * accrual journal. Kept apart from `bill` so approving a supplier bill and
	 * approving a claim stay separate grants.
	 */
	expense_claim: ['read', 'create', 'update', 'submit', 'approve', 'reject', 'cancel'],
	/** `reverse` cancels a wrong manual movement with a reason (M09-16). */
	cash_bank: ['read', 'create', 'update', 'reverse', 'reconcile', 'export'],
	chart_of_account: ['read', 'create', 'update', 'archive'],
	journal: ['read', 'create', 'update', 'submit', 'approve', 'post', 'reverse', 'export'],
	accounting_period: ['read', 'create', 'close', 'reopen'],
	/** Account determination for business-event postings (ERP-0128). */
	posting_rule: ['read', 'update'],
	/** Cost-centre master data (ERP-0127). */
	cost_center: ['read', 'create', 'update', 'archive'],
	/**
	 * Settings -> Travel (M09-19, BP-2/BP-4): meal allowances and travel
	 * limits. `update` is the owner's (blanket grant); finance reads.
	 */
	travel_setting: ['read', 'update'],
	/** Credit notes against issued invoices (ERP-0135). */
	credit_memo: ['read', 'create', 'apply', 'void'],
	/** Receivable write-off, maker-checker (ERP-0135). */
	ar_write_off: ['read', 'request', 'approve'],
	tax: ['read', 'create', 'update', 'verify', 'export'],
	financial_report: ['read', 'export'],

	// After-sales and assets
	service_ticket: ['read', 'create', 'update', 'assign', 'resolve', 'close'],
	// Customer portal logins (ERP-0022): invite a customer, resend, revoke.
	portal_account: ['read', 'invite', 'revoke'],
	warranty_claim: ['read', 'create', 'update', 'approve', 'reject', 'close'],
	asset: ['read', 'create', 'update', 'assign', 'return', 'maintain', 'dispose', 'export'],

	// Documents and planning
	/**
	 * Signature actions (ERP-0048/ERP-0049): `signature_read` sees the signature
	 * register, `signature_request` asks others to sign, `signature_sign` signs
	 * a request addressed to the caller. The flow itself is not built yet; the
	 * vocabulary is registered so the routes can be guarded as they land.
	 */
	document: [
		'read',
		'create',
		'update',
		'submit',
		'approve',
		'issue',
		'void',
		'download',
		'signature_read',
		'signature_request',
		'signature_sign',
	],
	approval_rule: ['read', 'configure'],
	budget: ['read', 'create', 'update', 'submit', 'approve', 'revise', 'export'],
	work_plan: ['read', 'create', 'update', 'approve'],

	// Investor management (internal back office)
	investor: ['read', 'create', 'update', 'archive'],
	capital_commitment: ['read', 'create', 'update', 'approve'],
	capital_deposit: ['read', 'create', 'verify', 'post'],
	fund_allocation: ['read', 'create', 'submit', 'approve'],
	profit_distribution: ['read', 'calculate', 'submit', 'approve', 'pay', 'export'],
	investor_report: ['read', 'create', 'publish', 'export'],

	// Commerce and automation
	web_content: ['read', 'create', 'update', 'publish', 'archive'],
	catalog: ['read', 'create', 'update', 'publish', 'archive'],
	promotion: ['read', 'create', 'update', 'publish', 'archive'],
	commerce_order: ['read', 'update', 'process', 'cancel'],
	automation: ['read', 'create', 'update', 'activate', 'execute', 'read_log'],
	/**
	 * WhatsApp assistant (M04 stage 2): `read` chats and the FAQ, `reply`
	 * to customers (take over, hand back, close, resend), `manage_faq` edit
	 * the answers the assistant may use.
	 */
	whatsapp: ['read', 'reply', 'manage_faq'],
	/**
	 * `read_key`: see license keys unmasked (M03; keys are handed to customers).
	 * `manage_api`: issue and revoke the machine keys own applications use for
	 * the license API (M03 stage 2).
	 */
	license: ['read', 'create', 'activate', 'extend', 'revoke', 'read_key', 'manage_api'],
	integration: ['read', 'configure', 'rotate_secret', 'test'],
	audit_log: ['read', 'export'],
} as const satisfies Record<string, readonly string[]>;

export type ErpResource = keyof typeof erpStatements;

export type ErpAction<R extends ErpResource = ErpResource> =
	(typeof erpStatements)[R][number];

/**
 * Built-in Better Auth organization statement resources (from
 * `defaultStatements`), included so role grants can reference them.
 */
export const builtInOrgStatements = {
	// `create`/`read` extend Better Auth's defaults (update/delete for
	// organization; create/update/delete for member) so first-party admin
	// routes and the org CRUD UI can require list/show permissions.
	organization: ['create', 'read', 'update', 'delete'],
	member: ['create', 'read', 'update', 'delete'],
	invitation: ['create', 'cancel'],
	ac: ['create', 'read', 'update', 'delete'],
	// Better Auth `apiKey` plugin, organization-owned keys: the key is issued
	// and revoked as the acting member, so Better Auth checks (and the ERP
	// records) the real issuer. Granted with `license:manage_api` only; the
	// plugin's own HTTP routes are disabled (`auth.options.ts`).
	apiKey: ['create', 'read', 'update', 'delete'],
} as const satisfies Record<string, readonly string[]>;

/** Restricted portal statement vocabularies (not internal back-office). */export const portalStatements = {
	self_service: [
		'read_profile',
		'update_profile',
		'read_attendance',
		'read_payslip',
		'request_leave',
	],
	customer_portal: [
		'read_project',
		'read_document',
		'read_invoice',
		'create_ticket',
		'read_ticket',
	],
	investor_portal: [
		'read_commitment',
		'read_deposit',
		'read_allocation',
		'read_distribution',
		'read_report',
		// ERP-0254 (decision 3): the investor asks for a deposit or a withdrawal.
		'request_deposit',
		'request_withdrawal',
	],
} as const satisfies Record<string, readonly string[]>;

/** A concrete permission request, e.g. `{ quotation: ['approve'] }`. */
export type ErpPermissionRequest = {
	readonly [R in ErpResource | keyof typeof portalStatements | keyof typeof builtInOrgStatements]?: readonly (R extends ErpResource
		? ErpAction<R>
		: R extends keyof typeof portalStatements
			? (typeof portalStatements)[R][number]
			: R extends keyof typeof builtInOrgStatements
				? (typeof builtInOrgStatements)[R][number]
				: never)[];
};

/**
 * ERP organization role keys. These are *organization* membership roles -
 * completely separate from the global Better Auth `admin`/`user` roles
 * managed by the `admin()` plugin.
 *
 * @remarks
 * P7-4 (K2, K2b, K2d): the organization roles `admin`, `sales_manager`,
 * `accountant` and `auditor` are gone. `sales` holds the former sales
 * manager grants and `finance` the former accountant grants. `member` stays
 * as the base membership role every member carries
 * ({@link withBaseMemberRole}); it is never offered in a form.
 */
export const erpRoleNames = [
	'owner',
	'member',
	'operations_manager',
	'sales',
	'project_manager',
	'technician',
	'freelancer',
	'purchasing',
	'warehouse',
	'finance',
	'hr',
	'customer_service',
	'marketing',
] as const;

export type ErpRoleName = (typeof erpRoleNames)[number];

/**
 * The base membership role. Every stored role list carries it: the backend
 * adds it on every role write, so forms never offer it.
 */
export const BASE_MEMBER_ROLE = 'member' as const satisfies ErpRoleName;

/**
 * Organization roles a person can be given in the invite and member forms
 * (OA9, K2). `owner` is listed but still needs an acting owner and never
 * rides on an invitation; `member` is the implicit base role and is absent.
 */
export const offeredOrganizationRoles = erpRoleNames.filter(
	(role) => role !== BASE_MEMBER_ROLE,
) as Exclude<ErpRoleName, typeof BASE_MEMBER_ROLE>[];

/**
 * Adds the base `member` role to a role list and drops duplicates, keeping
 * `member` first and the rest in the given order.
 *
 * @remarks
 * Applied by the backend on every write of an organization role list
 * (member add/update, invitation create, invite-first employee form,
 * organization create with users), so a client never has to send it.
 *
 * @param roles - Requested roles; may already contain `member`
 */
export function withBaseMemberRole(roles: readonly string[]): string[] {
	return [...new Set<string>([BASE_MEMBER_ROLE, ...roles])];
}

/**
 * Human-readable organization role labels per UI language. Display only —
 * permission decisions never read these. Unknown roles (a stale client
 * meeting a newer catalog) should fall back to the raw role key.
 */
export const erpRoleLabels: Record<
	ErpRoleName,
	{ en: string; id: string }
> = {
	owner: { en: 'Owner', id: 'Pemilik' },
	member: { en: 'Member', id: 'Anggota' },
	operations_manager: { en: 'Operations Manager', id: 'Manajer Operasional' },
	sales: { en: 'Sales', id: 'Penjualan' },
	project_manager: { en: 'Project Manager', id: 'Manajer Proyek' },
	technician: { en: 'Technician', id: 'Teknisi' },
	freelancer: { en: 'Freelancer', id: 'Pekerja Lepas' },
	purchasing: { en: 'Purchasing', id: 'Pembelian' },
	warehouse: { en: 'Warehouse', id: 'Gudang' },
	finance: { en: 'Finance', id: 'Keuangan' },
	hr: { en: 'Human Resource', id: 'Sumber Daya Manusia' },
	customer_service: { en: 'Customer Service', id: 'Layanan Pelanggan' },
	marketing: { en: 'Marketing', id: 'Pemasaran' },
};

/**
 * Display label for an organization role in the given UI language. Falls
 * back to the raw key for unknown roles and to `en` for unknown languages.
 */
export function erpRoleLabel(
	role: string,
	language: string = 'en',
): string {
	const labels = (erpRoleLabels as Record<string, { en: string; id: string } | undefined>)[role];
	if (!labels) return role;
	return language.startsWith('id') ? labels.id : labels.en;
}

/**
 * Zod schema for the closed ERP organization role enum. Invite payloads and
 * any other wire surface that carries an organization role validate against
 * this — unknown role names are a hard parse error (no dynamic roles).
 */
export const organizationRoleSchema = z.enum(erpRoleNames);
export type TOrganizationRole = ErpRoleName;

/**
 * Every ERP statement granted to a role that holds all of them (the owner
 * baseline). Typed as `ErpPermissionRequest` so the spread stays assignable
 * to the catalog contract.
 */
const allErpStatements = Object.fromEntries(
	Object.entries(erpStatements).map(([resource, actions]) => [resource, actions]),
) as ErpPermissionRequest;

/**
 * Global (application) roles that are NOT organization roles (ADR-0018).
 * Stored on `user.role` via Better Auth `admin()`, which supports several
 * roles per user as a comma-joined string. They grant no organization
 * permission; they only identify portal users. Portal grants live here, not
 * in `erpRoleGrants`.
 */
export const appRoleNames = ['investor', 'customer'] as const;

export type AppRoleName = (typeof appRoleNames)[number];

/**
 * Splits a comma-joined role string (`user.role` or `member.role`) into its
 * trimmed, non-empty role names.
 */
export function parseRoleList(role: string | null | undefined): string[] {
	if (!role) return [];
	return role
		.split(',')
		.map((r) => r.trim())
		.filter((r) => r !== '');
}

/** True when a comma-joined role string holds `name`. */
export function hasRole(role: string | null | undefined, name: string): boolean {
	return parseRoleList(role).includes(name);
}

/**
 * Options for the role-assignment helpers below.
 *
 * @remarks
 * `isPlatformAdmin` is the Better Auth `admin` application role
 * (`user.role`), not an organization role: it administers every organization
 * (ADR-0007), so it clears every tier restriction except the `owner` rule.
 */
export type TRoleAssignmentOptions = {
	isPlatformAdmin?: boolean;
	/**
	 * Roles the target member already holds. Only member management passes
	 * this: an existing grant is not a new grant, so a caller may leave it in
	 * place even when it sits above their tier. Invites omit it.
	 */
	currentRoles?: readonly string[];
};

/**
 * Organization roles a caller may hand out, sorted by catalog order.
 *
 * @remarks
 * Only the offered roles ({@link offeredOrganizationRoles}) are ever
 * returned; the base `member` role is added by the backend, never picked.
 * The tier ladder is deliberately tiny and explicit:
 * - `owner` requires holding `owner` — an invite can never carry it, and this
 *   also mirrors Better Auth's own hook (`auth-hooks.ts`: an owner grant needs
 *   an acting owner member, so a platform admin with no owner membership is
 *   rejected there too).
 * - `hr` requires an acting owner (or the platform admin).
 * - Every other role is grantable by any member manager; the backend still
 *   enforces `member:create`/`member:update` and record-level rules.
 *
 * `currentRoles` is the member-management escape hatch: an existing grant is
 * not a new grant, so a caller may leave a role in place even when it sits
 * above their tier (org HR keeping `hr`). Invites omit it, which is what
 * keeps the invite dropdown strict.
 *
 * @param callerRoles - The caller's comma-joined `member.role` split apart
 * @param options - Platform-admin bypass and the target's current roles
 */
export function assignableOrganizationRoles(
	callerRoles: readonly string[],
	options: TRoleAssignmentOptions = {},
): ErpRoleName[] {
	const held = new Set(callerRoles);
	const current = new Set(options.currentRoles ?? []);
	const isPlatformAdmin = options.isPlatformAdmin === true;
	const isOwner = held.has('owner');

	return offeredOrganizationRoles.filter((role) => {
		if (role === 'owner') return isOwner;
		// Keeping an existing grant is not an escalation.
		if (current.has(role) && held.has(role)) return true;
		if (isPlatformAdmin) return true;
		if (role === 'hr') return isOwner;
		return true;
	});
}

/**
 * Organization roles a caller may put on an *invitation*.
 *
 * @remarks
 * Same ladder as {@link assignableOrganizationRoles} without the
 * keep-existing escape hatch, and with `owner` removed unconditionally: an
 * invite can never carry the organization's owner role (requirements: no
 * `owner` in the role picker for anyone; only an owner offers `hr`).
 */
export function grantableOrganizationRoles(
	callerRoles: readonly string[],
	options: Omit<TRoleAssignmentOptions, 'currentRoles'> = {},
): ErpRoleName[] {
	return assignableOrganizationRoles(callerRoles, options).filter(
		(role) => role !== 'owner',
	);
}

/**
 * The requested roles a caller may not assign, for a domain error message.
 *
 * @remarks
 * Empty means the payload is fine. Comparison is on the raw strings so a
 * stale client naming a role that no longer exists is reported, not ignored.
 * The base `member` role is always accepted: it is never offered, but the
 * backend adds it to every role list anyway ({@link withBaseMemberRole}).
 */
export function findUnassignableRoles(
	requested: readonly string[],
	allowed: readonly string[],
): string[] {
	const permitted = new Set<string>([...allowed, BASE_MEMBER_ROLE]);
	return requested.filter((role) => !permitted.has(role));
}

export const appRoleGrants: Record<AppRoleName, ErpPermissionRequest> = {
	// Investor portal; "published/shared" record-level checks apply. ERP-0254:
	// the investor may also ask for a capital deposit or withdrawal (the owner decides).
	investor: {
		investor_portal: [
			'read_commitment',
			'read_deposit',
			'read_allocation',
			'read_distribution',
			'read_report',
			'request_deposit',
			'request_withdrawal',
		],
	},

	// Customer portal; scoped to the caller's own customer relationship.
	customer: {
		customer_portal: [
			'read_project',
			'read_document',
			'read_invoice',
			'create_ticket',
			'read_ticket',
		],
	},
};

/**
 * Role grants as plain data (browser-safe). Values are per-resource action
 * lists; unspecified resources are denied.
 *
 * This catalog is the SINGLE grant source for the whole ERP: the server
 * access control (`apps/backend/src/providers/better-auth/ac/organization-ac.ts`),
 * the client access control (`apps/web-admin/src/lib/erp-ac.ts`) and the
 * per-organization role seeder (`apps/backend/database/seeders/seed/
 * organization-roles.seeder.ts`) all read these values - nobody layers
 * role-specific grants on top of them.
 *
 * Built-in Better Auth organization resources (organization/member/
 * invitation/ac) are part of the catalog too, so the dynamic `auth.roles`
 * grant rows (phase 3) can express the same policy.
 *
 * Business separation-of-duties (no self-approval, execution only after
 * approval, amount limits) is enforced server-side in the Elysia
 * authorization layer - permissions alone never bypass those checks.
 */
export const erpRoleGrants: Record<ErpRoleName, ErpPermissionRequest> = {
	owner: {
		...allErpStatements,
		// `warehouse:*` is application-admin-only (ADR-0008): warehouse routes
		// are gated on the global-admin policy, never on an organization
		// permission, so the owner's blanket spread must not pretend
		// otherwise.
		warehouse: [],
		// Full built-in organization administration (owner keeps the ERP
		// owner baseline plus these organization-level statements).
		organization: ['create', 'read', 'update', 'delete'],
		member: ['create', 'read', 'update', 'delete'],
		invitation: ['create', 'cancel'],
		apiKey: ['create', 'read', 'update', 'delete'],
	},

	// Base membership role. Every member carries it (the backend adds it on
	// every role write, P7-4), so it grants nothing beyond reading the
	// caller's own access: the working grants come from the other roles.
	member: {
		ac: ['read'],
	},

	operations_manager: {
		ac: ['read'],
		dashboard: ['read'],
		master_data: ['read'],
		project: ['read', 'create', 'update', 'assign', 'close', 'export'],
		task: ['read', 'create', 'update', 'assign', 'submit', 'verify'],
		daily_report: ['read', 'create', 'update', 'submit', 'verify'],
		kpi: ['read', 'configure', 'evaluate', 'export'],
		budget: ['read', 'create', 'update', 'submit', 'approve', 'export'],
		work_plan: ['read', 'create', 'update', 'approve'],
		advance: ['read', 'approve', 'reject'],
		settlement: ['read', 'approve', 'reject'],
		purchase_request: ['read', 'approve', 'reject'],
		purchase_order: ['read', 'approve'],
		purchase_return: ['read', 'approve'],
		// Approves stock adjustments like POs (decision 2026-11-03, ADR-0011).
		stock: ['read'],
		stock_adjustment: ['read', 'approve', 'post'],
		employee: ['read'],
		asset: ['read', 'create', 'update', 'assign', 'return', 'maintain', 'export'],
		asset_borrowing: [
			'read',
			'create',
			'update',
			'approve',
			'issue',
			'return',
			'extend',
			'mark_late',
			'mark_lost',
			'export',
		],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	// The only sales role (K2b): holds the former sales manager grants. The
	// services still refuse approving one's own quotation or return.
	sales: {
		portal_account: ['read', 'invite', 'revoke'],
		ac: ['read'],
		asset_borrowing: ['read', 'create'],
		dashboard: ['read'],
		master_data: ['read'],
		customer: ['read', 'create', 'update', 'archive', 'export'],
		lead: ['read', 'create', 'update', 'assign', 'archive', 'export'],
		quotation: ['read', 'create', 'update', 'submit', 'approve', 'reject', 'send', 'export'],
		sales_discount: ['request', 'approve'],
		sales_order: ['read', 'create', 'update', 'submit', 'approve', 'cancel', 'export'],
		sales_return: ['read', 'create', 'update', 'submit', 'approve', 'cancel'],
		product: ['read'],
		// Website catalog listings with marketing (M04, decision 2026-11-07).
		catalog: ['read', 'create', 'update', 'publish', 'archive'],
		// M03 license register and its API keys (decisions 2026-11-06).
		license: ['read', 'create', 'activate', 'extend', 'revoke', 'read_key', 'manage_api'],
		// Issues the license API keys as themselves (pairs with `manage_api`).
		apiKey: ['create', 'read', 'update'],
		// Answers WhatsApp chats handed off by the assistant (M04 stage 2).
		whatsapp: ['read', 'reply'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	project_manager: {
		ac: ['read'],
		asset_borrowing: ['read', 'create', 'approve'],
		dashboard: ['read'],
		master_data: ['read'],
		// Creates projects from deals and closes them after BAST (decision
		// 2026-11-04, ADR-0011).
		project: ['read', 'create', 'update', 'assign', 'close', 'export', 'read_cost'],
		// Customer contact data for projects and tickets (read only).
		customer: ['read'],
		// After-sales tickets: logs, assigns, closes with customer confirmation.
		service_ticket: ['read', 'create', 'update', 'assign', 'resolve', 'close'],
		task: ['read', 'create', 'update', 'assign', 'submit', 'verify'],
		daily_report: ['read', 'create', 'update', 'submit', 'verify'],
		kpi: ['read', 'evaluate'],
		settlement: ['read', 'create', 'update', 'submit'],
		purchase_request: ['read', 'create', 'submit'],
		work_plan: ['read', 'create', 'update'],
		document: ['read', 'create', 'submit', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		asset: ['read', 'assign'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	technician: {
		ac: ['read'],
		asset_borrowing: ['read', 'create'],
		project: ['read'],
		// Only tickets assigned to them (record rule in the ticket service).
		service_ticket: ['read', 'update', 'resolve'],
		task: ['read', 'update', 'submit'],
		daily_report: ['read', 'create', 'update', 'submit'],
		advance: ['read', 'create', 'update', 'submit'],
		settlement: ['read', 'create', 'update', 'submit'],
		purchase_request: ['read', 'create', 'submit'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	// Explicitly assigned work only; record-level scoping keeps customer
	// data, payroll, and margins out of reach.
	// P7-4 (KL-6): the projects they are assigned to (record scope in the
	// project service), tool borrowing and cash advances. Who may take an
	// advance (an active project task, KL-10) is checked in the service.
	freelancer: {
		ac: ['read'],
		project: ['read'],
		asset_borrowing: ['read', 'create'],
		advance: ['read', 'create'],
		task: ['read', 'update', 'submit'],
		daily_report: ['read', 'create', 'update', 'submit'],
		settlement: ['read', 'create', 'update', 'submit'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
	},

	purchasing: {
		ac: ['read'],
		dashboard: ['read'],
		master_data: ['read'],
		supplier: ['read', 'create', 'update', 'archive', 'read_bank'],
		purchase_request: ['read', 'create', 'update', 'submit'],
		purchase_order: ['read', 'create', 'update', 'submit', 'send', 'export'],
		purchase_return: ['read', 'create', 'update', 'submit', 'cancel'],
		// Maintains the item master incl. purchase price (decision 2026-11-02).
		product: ['read', 'create', 'update', 'read_cost'],
		stock: ['read'],
		// Prepares opening stock / adjustments with costs; never approves
		// (decision 2026-11-03).
		stock_adjustment: ['read', 'create', 'submit'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	warehouse: {
		ac: ['read'],
		product: ['read'],
		stock: ['read', 'receive', 'issue', 'transfer', 'export'],
		stock_adjustment: ['read', 'create', 'submit'],
		// ERP-0068: hands the goods to the supplier (stock out).
		purchase_return: ['read', 'ship'],
		// ERP-0065: takes customer returns back in (stock in, condition).
		sales_return: ['read', 'receive'],
		// B4 (P7-4): reads the orders behind goods in and goods out.
		purchase_order: ['read'],
		sales_order: ['read'],
		// M06-1 (OD1): raises requests from the borrowable unit list. Issuing a
		// still-`requested` request it raised itself is refused by the service.
		asset_borrowing: [
			'read',
			'create',
			'update',
			'issue',
			'return',
			'extend',
			'mark_late',
			'mark_lost',
			'export',
		],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	// Payment execution is limited to approved transactions and enforced
	// transactionally server-side; payroll payment access does not grant
	// broad HR record access. P7-4 (K2d, OB1, OB5): finance also holds the
	// former accountant grants (chart of accounts, journals, periods, tax,
	// investor reports). Reopening a locked period stays with the owner (RO4).
	finance: {
		ac: ['read'],
		dashboard: ['read'],
		master_data: ['read'],
		invoice: ['read', 'create', 'update', 'issue', 'void', 'export'],
		receipt: ['read', 'create', 'verify', 'post', 'reverse', 'export'],
		payment: ['read', 'create', 'submit', 'approve', 'execute', 'reverse', 'export'],
		// Reads "Deal" SPHs and their sales orders to bill them; the services
		// limit SPHs to deals (decision 2026-11-04).
		quotation: ['read'],
		sales_order: ['read'],
		sales_return: ['read'],
		// Project direct costs and budgets, read only (decision 2026-11-04).
		project: ['read', 'read_cost'],
		budget: ['read'],
		// Fixed assets register, read only (OB5).
		asset: ['read'],
		bill: ['read', 'create', 'record'],
		expense_claim: ['read', 'create', 'update', 'submit', 'approve', 'reject', 'cancel'],
		// M09-16 (KF-K2): cancels wrong manual movements, like `journal:reverse`.
		cash_bank: ['read', 'create', 'update', 'reverse', 'reconcile', 'export'],
		payroll_payment: ['read', 'execute'],
		// Enters the monthly salary summaries with HR; the owner approves
		// (M08, decision 2026-11-07).
		employee: ['read', 'read_private'],
		payroll: ['read', 'create', 'update', 'export'],
		financial_report: ['read', 'export'],
		chart_of_account: ['read', 'create', 'update', 'archive'],
		journal: ['read', 'create', 'update', 'submit', 'approve', 'post', 'reverse', 'export'],
		// Prepares and closes periods (RO1); `reopen` is owner-only (RO4).
		accounting_period: ['read', 'create', 'close'],
		posting_rule: ['read', 'update'],
		cost_center: ['read', 'create', 'update', 'archive'],
		// M09-19: sees the travel settings; only the owner changes them (BP-4).
		travel_setting: ['read'],
		credit_memo: ['read', 'create', 'apply', 'void'],
		ar_write_off: ['read', 'request', 'approve'],
		tax: ['read', 'create', 'update', 'verify', 'export'],
		product: ['read', 'read_cost'],
		// Supplier payments need the supplier's bank account (decision 2026-11-02).
		supplier: ['read', 'read_bank'],
		stock: ['read'],
		license: ['read'],
		// ERP-0254 (M11): Finance reads the investor records and pays the
		// payouts (withdrawals, installments, profit-share lines); deciding,
		// approving and publishing stay with the owner.
		investor: ['read'],
		capital_deposit: ['read', 'post'],
		capital_commitment: ['read'],
		profit_distribution: ['read', 'pay'],
		fund_allocation: ['read'],
		investor_report: ['read'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	// Payroll preparation only - approval and payment execution stay
	// separate (owner/finance with the business rules enforced server-side).
	hr: {
		ac: ['read'],
		dashboard: ['read'],
		master_data: ['read'],
		employee: ['read', 'create', 'update', 'archive', 'export', 'read_private'],
		employment_contract: ['read', 'create', 'update', 'approve', 'export'],
		attendance: ['read', 'check_in', 'check_out', 'request_correction', 'approve_correction', 'export', 'record'],
		leave: ['read', 'create', 'cancel', 'approve', 'reject'],
		overtime: ['read', 'create', 'cancel', 'approve', 'reject'],
		schedule: ['read', 'create', 'update', 'delete'],
		// Tasks given to employees outside projects (M08).
		task: ['read', 'create', 'update'],
		disciplinary_record: ['read', 'create', 'update', 'approve'],
		payroll: ['read', 'create', 'calculate', 'update', 'submit', 'export'],
		payslip: ['read', 'publish', 'download'],
		document: ['read', 'create', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		// Sees the members tab. Only the owner invites (OA12, P7-4) and HR
		// does not manage organization membership itself.
		member: ['read'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	customer_service: {
		portal_account: ['read', 'invite', 'revoke'],
		ac: ['read'],
		asset_borrowing: ['read', 'create'],
		dashboard: ['read'],
		customer: ['read'],
		project: ['read'],
		service_ticket: ['read', 'create', 'update', 'assign', 'resolve', 'close'],
		warranty_claim: ['read', 'create', 'update', 'approve', 'reject', 'close'],
		// Answers customers about their licenses (M03).
		license: ['read', 'read_key'],
		// Answers WhatsApp chats handed off by the assistant (M04 stage 2).
		whatsapp: ['read', 'reply'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},

	// No integration secrets; automation execution is deliberately excluded.
	marketing: {
		ac: ['read'],
		dashboard: ['read'],
		web_content: ['read', 'create', 'update', 'publish', 'archive'],
		catalog: ['read', 'create', 'update', 'publish', 'archive'],
		promotion: ['read', 'create', 'update', 'publish', 'archive'],
		commerce_order: ['read', 'update', 'process', 'cancel'],
		automation: ['read', 'read_log'],
		// Keeps the assistant's FAQ answers (M04 stage 2).
		whatsapp: ['read', 'manage_faq'],
		product: ['read'],
		customer: ['read'],
		document: ['read', 'download', 'signature_read', 'signature_sign', 'signature_request'],
		self_service: ['read_profile', 'update_profile', 'read_attendance', 'read_payslip', 'request_leave'],
	},
} as const satisfies Record<ErpRoleName, ErpPermissionRequest>;

