import type { DependencyContainer } from 'tsyringe';
import { UserRepository } from './repositories/user.repository';
import { InvitationRepository } from './repositories/invitation.repository';
import { UserManagementRepository } from './repositories/user-management.repository';
import { BetterAuthUserGateway } from './adapters/better-auth-user';
import { BetterAuthUserManagementGateway } from './adapters/better-auth-user-management';
import { QueueInvitationMailer } from './adapters/queue-mailer';
import { UserService } from './services/user.service';
import { InvitationService } from './services/invitation.service';
import { UserAdminService } from './services/user-admin.service';
import {
	INVITATION_MAILER_TOKEN,
	INVITATION_REPOSITORY_TOKEN,
	INVITATION_SERVICE_TOKEN,
	EXPORTED_USER_SERVICE_TOKEN,
	USER_ACCOUNT_GATEWAY_TOKEN,
	USER_ADMIN_SERVICE_TOKEN,
	USER_AUTH_GATEWAY_TOKEN,
	USER_MANAGEMENT_AUTH_GATEWAY_TOKEN,
	USER_MANAGEMENT_REPOSITORY_TOKEN,
	USER_PERSONAL_FIELDS_PORT_TOKEN,
	USER_REPOSITORY_TOKEN,
	USER_SERVICE_TOKEN,
	API_KEY_GATEWAY_TOKEN,
	API_KEY_REPOSITORY_TOKEN,
	API_KEY_SERVICE_TOKEN,
} from './constants/di';
import { UserPersonalFieldsAdapter } from './adapters/user-personal-fields';
import { BetterAuthUserAccountGateway } from './adapters/better-auth-user-account';
import { ExportedUserService } from './services/exported-user.service';
import { BetterAuthApiKeyGateway } from './adapters/better-auth-api-keys';
import { ApiKeyRepository } from './repositories/api-key.repository';
import { ApiKeyService } from './services/api-key.service';

export * from './constants/di';

/**
 * Registers the user module: self-service (repository, Better Auth gateway,
 * service, avatar queue) plus the admin half — invitations and user
 * administration — merged from the former `user-management` module.
 *
 * @remarks
 * The gateways wrap `auth.api` so all Better Auth-owned state (role, ban,
 * password) flows through Better Auth itself; the repositories touch only
 * their own tables. The logger mailer is a stopgap (SMTP later — locked
 * decision D11).
 *
 * The audit ledger is not part of this module: `AuditRepository`,
 * `AuditService` and `AuditQueryService` are registered by
 * {@link import('../audit/container').registerAudit}. This module still
 * *writes* audit entries — its services inject `AUDIT_SERVICE_TOKEN` — which
 * is the intended direction of the dependency: modules own their events, the
 * audit module owns the ledger.
 */
export function registerUser(container: DependencyContainer): void {
	container.register(USER_REPOSITORY_TOKEN, {
		useClass: UserRepository,
	});
	container.register(USER_AUTH_GATEWAY_TOKEN, {
		useClass: BetterAuthUserGateway,
	});
	container.register(USER_SERVICE_TOKEN, {
		useClass: UserService,
	});
	container.register(INVITATION_REPOSITORY_TOKEN, {
		useClass: InvitationRepository,
	});
	container.register(USER_MANAGEMENT_REPOSITORY_TOKEN, {
		useClass: UserManagementRepository,
	});
	container.register(USER_MANAGEMENT_AUTH_GATEWAY_TOKEN, {
		useClass: BetterAuthUserManagementGateway,
	});
	container.register(INVITATION_MAILER_TOKEN, {
		useClass: QueueInvitationMailer,
	});
	container.register(USER_ADMIN_SERVICE_TOKEN, { useClass: UserAdminService });
	container.register(INVITATION_SERVICE_TOKEN, {
		useClass: InvitationService,
	});
	container.register(USER_PERSONAL_FIELDS_PORT_TOKEN, {
		useClass: UserPersonalFieldsAdapter,
	});
	// Logins for the customer portal: the portal state lives in `customer`, the
	// users and credentials stay here behind the exported facade.
	container.register(USER_ACCOUNT_GATEWAY_TOKEN, { useClass: BetterAuthUserAccountGateway });
	container.register(EXPORTED_USER_SERVICE_TOKEN, { useClass: ExportedUserService });
	// ADR-0034 (BE-5-3): API keys at `/integrations/api-keys`.
	container.register(API_KEY_REPOSITORY_TOKEN, { useClass: ApiKeyRepository });
	container.register(API_KEY_GATEWAY_TOKEN, { useValue: new BetterAuthApiKeyGateway() });
	container.register(API_KEY_SERVICE_TOKEN, { useClass: ApiKeyService });
}
