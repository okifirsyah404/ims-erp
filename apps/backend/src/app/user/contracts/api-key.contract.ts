/**
 * API keys at `/integrations/api-keys` (ADR-0034, BE-5-3, web-admin WA-4-1).
 *
 * @remarks
 * Every key lives in Better Auth's `auth.apikeys` (owned by the `user` module
 * through the `auth` schema). Three kinds share one table:
 * - `personal` (prefix `epk_`): a staff member's own key; it acts as its
 *   creator with the creator's live roles cut down to `scope`;
 * - `website` (`ewk_`) and `licensing` (`elk_`): company-owned machine keys.
 * Licence keys are created and revoked by the licensing routes under
 * `/integrations/api-keys/licensing` (they also keep a `project` row).
 */
import { z } from 'zod';
import type { TPaginationResult } from '@ims-erp/common';
import { docEnum, docTimestamp, docUserId } from '@http/openapi-fields';

export const API_KEY_TYPES = ['personal', 'website', 'licensing'] as const;
export type TApiKeyType = (typeof API_KEY_TYPES)[number];

/** Key Context: a label only (ADR-0034 Q16), never a data filter. */
export const API_KEY_CONTEXTS = ['project', 'integration', 'mcp', 'other'] as const;
export type TApiKeyContext = (typeof API_KEY_CONTEXTS)[number];

/** Active personal keys one user may hold at once. */
export const MAX_ACTIVE_PERSONAL_KEYS = 10;

/** `resource -> actions`; every action must be one the caller holds. */
export const apiKeyScopeSchema = z
	.record(z.string().min(1).max(64), z.array(z.string().min(1).max(64)).min(1))
	.describe('Key Scope: `resource -> actions` the key may use, a subset of your current permissions (e.g. `{ "quotation": ["read"] }`). Omit for all your read permissions.');

export const apiKeyListQuerySchema = z.object({
	page: z.coerce.number().int().min(1).default(1).describe('Page number, from 1'),
	limit: z.coerce.number().int().min(1).max(100).default(20).describe('Rows per page, 1 to 100'),
	type: z.enum(API_KEY_TYPES).optional().describe('Only keys of this kind'),
	search: z.string().trim().max(100).optional().describe('Part of the key name or its first characters'),
});
export type TApiKeyListQuery = z.output<typeof apiKeyListQuerySchema>;

export const createPersonalKeySchema = z.object({
	name: z.string().trim().min(1).max(100).describe('Key name, e.g. "Monthly report script"'),
	context: z.enum(API_KEY_CONTEXTS).describe('What the key is for: `project`, `integration`, `mcp` or `other` (a label only)'),
	contextLabel: z.string().trim().max(100).nullish().describe('Optional free label next to the context, e.g. the project name'),
	scope: apiKeyScopeSchema.optional(),
	expiresAt: z
		.number()
		.int()
		.positive()
		.nullable()
		.describe('Expiry as unix milliseconds (any future moment), or null for "Never"'),
});
export type TCreatePersonalKeyInput = z.output<typeof createPersonalKeySchema>;

export const apiKeyIdParamSchema = z.object({ id: z.string().min(1).max(64).describe('API key id (`auth.apikeys.id`)') });

/** One key as the keys table shows it; never the secret. */
export const apiKeyViewSchema = z
	.object({
		id: z.string().describe('Key id'),
		type: docEnum(API_KEY_TYPES, 'Kind of key: `personal`, `website` or `licensing`'),
		name: z.string().nullable().describe('Key name'),
		start: z.string().nullable().describe('First characters of the key, to recognise it; the secret is never returned again'),
		ownerUserId: docUserId('Creator of a personal key; null for a company-owned machine key').nullable(),
		ownerName: z.string().nullable().describe('Display name of the personal key owner'),
		applicationId: z.string().nullable().describe('Licence application of a licence key; null otherwise'),
		context: docEnum(API_KEY_CONTEXTS, 'Key Context of a personal key').nullable(),
		contextLabel: z.string().nullable().describe('Free label of the Key Context'),
		scope: apiKeyScopeSchema.nullable().describe('Key Scope of a personal key; null for machine keys'),
		expiresAt: docTimestamp('Expiry; null means "Never"').nullable(),
		lastUsedAt: docTimestamp('Last request made with the key; null if never used').nullable(),
		enabled: z.boolean().describe('false once revoked'),
		createdAt: docTimestamp('When the key was created'),
	})
	.meta({ id: 'ApiKey' });
export type TApiKeyView = Omit<z.output<typeof apiKeyViewSchema>, 'expiresAt' | 'lastUsedAt' | 'createdAt'> & {
	expiresAt: Date | null;
	lastUsedAt: Date | null;
	createdAt: Date;
};

/** The created key with its plaintext, returned once. */
export const createdApiKeySchema = z.object({
	apiKey: apiKeyViewSchema,
	secret: z.string().describe('The full key (`epk_…`). Shown once; store it now, it cannot be read again.'),
});

/** A stored `auth.apikeys` row as the repository returns it. */
export type TApiKeyRow = {
	id: string;
	configId: string;
	name: string | null;
	start: string | null;
	referenceId: string;
	enabled: boolean | null;
	lastRequest: Date | null;
	expiresAt: Date | null;
	createdAt: Date;
	permissions: string | null;
	metadata: string | null;
	ownerName: string | null;
};

/** Persistence port over `auth.apikeys` (read side; Better Auth writes). */
export interface IApiKeyRepository {
	/** Keys of the given kinds, newest first; `referenceId` limits to one owner. */
	paginate(query: TApiKeyListQuery & { referenceId?: string }): Promise<TPaginationResult<TApiKeyRow>>;
	findById(id: string): Promise<TApiKeyRow | null>;
	/** Enabled, unexpired personal keys of a user. */
	countActivePersonal(userId: string, now: Date): Promise<number>;
}

/** Port to Better Auth's key endpoints (create, disable). */
export interface IApiKeyGateway {
	createPersonal(input: {
		userId: string;
		name: string;
		scope: Record<string, string[]>;
		metadata: { context: TApiKeyContext; contextLabel: string | null };
		expiresInSeconds: number | null;
	}): Promise<{ id: string; key: string }>;
	/** Disables a key for good; `actorUserId` is the member acting. */
	disable(input: { apiKeyId: string; configId: string; actorUserId: string }): Promise<void>;
}
