import type { TTx } from '@drizzle/types';
import type {
	PortalRole,
	TCustomerAddressSelect,
	TCustomerCompanyAddressSelect,
	TCustomerCompanyInsert,
	TCustomerCompanySelect,
	TCustomerInsert,
	TCustomerSelect,
} from '@drizzle/schemas/customer.schema';
import type { TPaginationRequest, TPaginationResult } from '@ims-erp/common';
import type {
	TCompanyAddressInput,
	TCompanyListQuery,
	TCustomerAddressInput,
	TCustomerListQuery,
	TUpdateCompanyAddressInput,
	TUpdateCustomerAddressInput,
} from './customer.contract';

/** Insert payload; the repository stamps createdAt/updatedAt itself. */
export type TNewCompany = Omit<
	TCustomerCompanyInsert,
	'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/** Insert payload; the repository stamps createdAt/updatedAt itself. */
export type TNewCustomer = Omit<
	TCustomerInsert,
	'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/** Page settings plus the filters of the customer-company listing. */
export type TCompanyPaginationRequest = TPaginationRequest &
	Omit<TCompanyListQuery, 'page' | 'limit'>;

/**
 * Page settings plus the filters of the customer-person listing.
 * `searchUserIds` are accounts whose email matched `search` (resolved through
 * the user module); they widen the name/code/phone match with an OR.
 */
export type TCustomerPaginationRequest = TPaginationRequest &
	Omit<TCustomerListQuery, 'page' | 'limit'> & { searchUserIds?: string[] };

/** Persistence port for `customer.companies` (live rows only). */
export interface ICompanyRepository {
	/** Fetches one filtered page of customer companies with its pagination metadata. */
	paginate(
		request: TCompanyPaginationRequest,
	): Promise<TPaginationResult<TCustomerCompanySelect>>;

	findById(id: string): Promise<TCustomerCompanySelect | null>;

	/** Live companies by id in one query (batch label resolution). */
	findByIds(ids: string[]): Promise<TCustomerCompanySelect[]>;

	findByCode(code: string): Promise<TCustomerCompanySelect | null>;

	/** L-12-D: live companies holding any of these NPWPs (unique among live rows). */
	findByTaxIds(taxIds: string[]): Promise<TCustomerCompanySelect[]>;

	/** `tx` joins the caller's transaction (number allocation, P7-5). */
	create(data: TNewCompany, tx?: TTx): Promise<TCustomerCompanySelect>;

	update(id: string, patch: Partial<TCustomerCompanyInsert>): Promise<TCustomerCompanySelect | null>;

	/** Soft-deletes a company (compensation of a failed inline create). */
	softDelete(id: string): Promise<void>;

	/** Moves `from` → `to`; `null` when the company is not in `from`. */
	transitionStatus(
		id: string,
		from: 'active' | 'inactive',
		to: 'active' | 'inactive',
	): Promise<TCustomerCompanySelect | null>;
}

/** Persistence port for `customer.customers` (live rows only). */
export interface ICustomerPersonRepository {
	/** Fetches one filtered page of customer people with its pagination metadata. */
	paginate(
		request: TCustomerPaginationRequest,
	): Promise<TPaginationResult<TCustomerSelect>>;

	findById(id: string): Promise<TCustomerSelect | null>;

	/** Live people by id in one query (batch label resolution). */
	findByIds(ids: string[]): Promise<TCustomerSelect[]>;

	findByCode(code: string): Promise<TCustomerSelect | null>;

	/** The live person behind a portal login, or `null`. */
	findByUserId(userId: string): Promise<TCustomerSelect | null>;

	/** `tx` joins the caller's transaction (number allocation, P7-5). */
	create(data: TNewCustomer, tx?: TTx): Promise<TCustomerSelect>;

	update(id: string, patch: Partial<TCustomerInsert>): Promise<TCustomerSelect | null>;

	/**
	 * Portal logins of a scope: everyone with a live (not revoked) login in
	 * `companyId`, or the one person `customerId` when there is no company.
	 */
	listPortalAccounts(scope: { customerId: string; companyId: string | null }): Promise<TCustomerSelect[]>;

	/** Gives the person a portal login (`portal_status = active`). `null` when the person is gone. */
	grantPortalAccess(
		id: string,
		data: { userId: string; portalRole: PortalRole; portalInvitedBy: string | null },
	): Promise<TCustomerSelect | null>;

	/**
	 * Conditional revoke: only a live, not yet revoked login. Sets
	 * `portal_status = revoked` and keeps `user_id` (one account, one customer,
	 * ERP-0114); returns the row as it was (so the caller can end the user's
	 * sessions) or `null` when nothing changed.
	 */
	revokePortalAccess(id: string): Promise<TCustomerSelect | null>;

	/** Stamps `portal_last_login_at`. */
	touchPortalLogin(id: string): Promise<void>;

	/** Clears `portal_password_change_required` (after a password change or reset). */
	clearPasswordChangeRequired(id: string): Promise<void>;

	/** Moves `from` → `to`; `null` when the person is not in `from`. */
	transitionStatus(
		id: string,
		from: 'active' | 'inactive',
		to: 'active' | 'inactive',
	): Promise<TCustomerSelect | null>;
}

/** Persistence port for `customer.company_addresses`. */
export interface ICompanyAddressRepository {
	listByCompany(companyId: string): Promise<TCustomerCompanyAddressSelect[]>;

	findById(companyId: string, addressId: string): Promise<TCustomerCompanyAddressSelect | null>;

	create(companyId: string, data: TCompanyAddressInput): Promise<TCustomerCompanyAddressSelect>;

	update(
		companyId: string,
		addressId: string,
		patch: TUpdateCompanyAddressInput,
	): Promise<TCustomerCompanyAddressSelect | null>;

	softDelete(companyId: string, addressId: string): Promise<boolean>;
}

/** Persistence port for `customer.addresses`. */
export interface ICustomerAddressRepository {
	listByCustomer(customerId: string): Promise<TCustomerAddressSelect[]>;

	findById(customerId: string, addressId: string): Promise<TCustomerAddressSelect | null>;

	create(customerId: string, data: TCustomerAddressInput): Promise<TCustomerAddressSelect>;

	update(
		customerId: string,
		addressId: string,
		patch: TUpdateCustomerAddressInput,
	): Promise<TCustomerAddressSelect | null>;

	softDelete(customerId: string, addressId: string): Promise<boolean>;
}
