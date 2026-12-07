import { auth } from '@providers/better-auth/auth';
import { PERSONAL_API_KEY_CONFIG_ID } from '@providers/better-auth/plugins/api-key.auth';
import type { IApiKeyGateway } from '../contracts/api-key.contract';

// The api-key plugin's endpoints are not part of the inferred `auth.api`
// type when the plugin is registered through the shared plugin list. Read
// lazily, so importing this adapter never depends on `auth` being built.
const apiKeyApi = () =>
	auth.api as unknown as {
	createApiKey(input: {
		body: {
			configId: string;
			userId: string;
			name: string;
			permissions: Record<string, string[]>;
			metadata: Record<string, unknown>;
			expiresIn: number | null;
		};
	}): Promise<{ id: string; key: string }>;
	updateApiKey(input: { body: { configId: string; keyId: string; userId: string; enabled: boolean } }): Promise<unknown>;
	};

/**
 * Better Auth implementation of {@link IApiKeyGateway} (ADR-0034, BE-5-3).
 *
 * @remarks
 * Called server-side (no request headers), which is what lets the ERP set the
 * key `permissions` (the Key Scope): Better Auth refuses permissions sent by a
 * client. The secret is hashed by Better Auth and returned once.
 */
export class BetterAuthApiKeyGateway implements IApiKeyGateway {
	createPersonal(input: Parameters<IApiKeyGateway['createPersonal']>[0]) {
		return apiKeyApi().createApiKey({
			body: {
				configId: PERSONAL_API_KEY_CONFIG_ID,
				userId: input.userId,
				name: input.name,
				permissions: input.scope,
				metadata: input.metadata,
				expiresIn: input.expiresInSeconds,
			},
		});
	}

	async disable(input: { apiKeyId: string; configId: string; actorUserId: string }) {
		await apiKeyApi().updateApiKey({
			body: { configId: input.configId, keyId: input.apiKeyId, userId: input.actorUserId, enabled: false },
		});
	}
}
