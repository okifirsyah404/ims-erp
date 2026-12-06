import type { IApiKeyGateway, IApiKeyRepository } from '../contracts/api-key.contract';
import type { ApiKeyService } from '../services/api-key.service';
import { InjectionToken } from 'tsyringe';
import type { IInvitationClaimPort } from '../contracts/invitation-claim.port';
import type { IInvestorClaimPort } from '../contracts/investor-claim.port';
import type { IInvitationRepository } from '../contracts/invitation.repository.interface';
import type { IInvitationMailer } from '../contracts/invitation-mailer.gateway.interface';
import type {
	IUserManagementAuthGateway,
} from '../contracts/user-management-auth.gateway.interface';
import type { IUserManagementRepository } from '../contracts/user-management.repository.interface';
import type { InvitationService } from '../services/invitation.service';
import type { UserAdminService } from '../services/user-admin.service';
import type { IUserRepository } from '../contracts/user.repository.interface';
import type { IUserAuthGateway } from '../contracts/user-auth.gateway.interface';
import type { UserService } from '../services/user.service';
import type { IUserPersonalFieldsPort } from '../contracts/user-personal-fields.port';
import type { IInvitationEmployeePort } from '../contracts/invitation-employee.port';
import type { IOrganizationSlugResolverPort } from '../contracts/organization-slug-resolver.port';
import type { IOrganizationMemberRolePort } from '../contracts/organization-member-role.port';
import type { IUserAccountGateway } from '../contracts/user-account.gateway.interface';
import type { ExportedUserService } from '../services/exported-user.service';

/** Better Auth gateway for logins created outside the organization flow (customer portal). */
export const USER_ACCOUNT_GATEWAY_TOKEN: InjectionToken<IUserAccountGateway> = Symbol('USER_ACCOUNT_GATEWAY');
/** Repository-free facade other modules (customer portal) use for users and credentials. */
export const EXPORTED_USER_SERVICE_TOKEN: InjectionToken<ExportedUserService> = Symbol('EXPORTED_USER_SERVICE');

/** Cross-module port: slug → id for bulk invite files. */
export const ORGANIZATION_SLUG_RESOLVER_TOKEN: InjectionToken<IOrganizationSlugResolverPort> =
	Symbol('ORGANIZATION_SLUG_RESOLVER');

/** Cross-module port: replace a member's organization roles (admin users surface). */
export const ORGANIZATION_MEMBER_ROLE_TOKEN: InjectionToken<IOrganizationMemberRolePort> =
	Symbol('ORGANIZATION_MEMBER_ROLE');

/** Cross-module port: the claim's personal data and post-claim work, implemented by HR (ERP-0121). */
export const INVITATION_CLAIM_PORT_TOKEN: InjectionToken<IInvitationClaimPort> = Symbol('INVITATION_CLAIM_PORT');

/** Cross-module port: an investor invitation claim links the login to the investor (ERP-0254, implemented by Investor). */
export const INVESTOR_CLAIM_PORT_TOKEN: InjectionToken<IInvestorClaimPort> = Symbol('INVESTOR_CLAIM_PORT');

/** Cross-module port: invite plus employee creation, implemented by HR (ERP-0034). */
export const INVITATION_EMPLOYEE_PORT_TOKEN: InjectionToken<
	IInvitationEmployeePort<unknown>
> = Symbol('INVITATION_EMPLOYEE_PORT');

/** Cross-module port: HR reads and writes personal fields on `auth.users`. */
export const USER_PERSONAL_FIELDS_PORT_TOKEN: InjectionToken<IUserPersonalFieldsPort> =
	Symbol('USER_PERSONAL_FIELDS_PORT');

/**
 * Injection tokens for the user module's repository, auth gateway, and
 * service, plus the admin half (invitations, user administration)
 * merged from `user-management` — no token collisions existed, so names are
 * kept verbatim.
 *
 * @remarks
 * Kept in a standalone constants module so services and the composition
 * root can both import them without a circular dependency.
 *
 * Audit tokens live in `@app/audit`. The admin services below still inject
 * `AUDIT_SERVICE_TOKEN` — they write ledger entries but do not own the ledger.
 */
export const USER_REPOSITORY_TOKEN: InjectionToken<IUserRepository> = Symbol(
	'USER_REPOSITORY',
);
export const USER_AUTH_GATEWAY_TOKEN: InjectionToken<IUserAuthGateway> =
	Symbol('USER_AUTH_GATEWAY');
export const USER_SERVICE_TOKEN: InjectionToken<UserService> = Symbol(
	'USER_SERVICE',
);
export const INVITATION_REPOSITORY_TOKEN: InjectionToken<IInvitationRepository> =
	Symbol('INVITATION_REPOSITORY');
export const USER_MANAGEMENT_REPOSITORY_TOKEN: InjectionToken<IUserManagementRepository> =
	Symbol('USER_MANAGEMENT_REPOSITORY');
export const USER_MANAGEMENT_AUTH_GATEWAY_TOKEN: InjectionToken<IUserManagementAuthGateway> =
	Symbol('USER_MANAGEMENT_AUTH_GATEWAY');
export const INVITATION_MAILER_TOKEN: InjectionToken<IInvitationMailer> =
	Symbol('INVITATION_MAILER');
export const INVITATION_SERVICE_TOKEN: InjectionToken<InvitationService> =
	Symbol('INVITATION_SERVICE');
export const USER_ADMIN_SERVICE_TOKEN: InjectionToken<UserAdminService> = Symbol(
	'USER_ADMIN_SERVICE',
);

/** API keys at `/integrations/api-keys` (ADR-0034, BE-5-3). */
export const API_KEY_REPOSITORY_TOKEN: InjectionToken<IApiKeyRepository> = Symbol('API_KEY_REPOSITORY');
export const API_KEY_GATEWAY_TOKEN: InjectionToken<IApiKeyGateway> = Symbol('API_KEY_GATEWAY');
export const API_KEY_SERVICE_TOKEN: InjectionToken<ApiKeyService> = Symbol('API_KEY_SERVICE');
