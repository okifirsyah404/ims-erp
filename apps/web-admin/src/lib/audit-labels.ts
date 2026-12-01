import { BASE_MEMBER_ROLE, erpRoleLabel } from '@ims-erp/common';
import { en } from '@ims-erp/locales';

/**
 * Audit Log vocabularies and display helpers (M12-12).
 *
 * @remarks
 * The action and target-type lists are the `admin` locale keys themselves
 * (`audit.actions.<action>`, `audit.targetType.<type>`), so a label added to
 * the bundles is also a filter option. The backend test
 * `audit-action-labels.test.ts` keeps `audit.actions.*` equal to the
 * backend's `AUDIT_ACTIONS`; target types have no backend vocabulary, so an
 * unknown one shows its code.
 */

const ACTION_PREFIX = 'audit.actions.';
const TARGET_PREFIX = 'audit.targetType.';
const META_KEY_PREFIX = 'audit.metaKey.';

const adminKeys = Object.keys(en.admin);

const suffixes = (prefix: string) =>
	adminKeys.filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));

/** Every audited action (`invitation.sent`, `asset.moved`, ...). */
export const AUDIT_ACTION_CODES: readonly string[] = suffixes(ACTION_PREFIX);

/** Every target type with a label (`user`, `asset`, ...). */
export const AUDIT_TARGET_TYPES: readonly string[] = suffixes(TARGET_PREFIX);

const actionSet = new Set(AUDIT_ACTION_CODES);
const targetSet = new Set(AUDIT_TARGET_TYPES);
const metaKeySet = new Set(suffixes(META_KEY_PREFIX));

export const hasActionLabel = (action: string) => actionSet.has(action);
export const hasTargetTypeLabel = (type: string) => targetSet.has(type);
export const hasMetaKeyLabel = (key: string) => metaKeySet.has(key);

/** Jakarta is UTC+7 all year (no daylight saving). */
const JAKARTA_OFFSET = '+07:00';

/**
 * The UTC instants that bound a business day in Asia/Jakarta, for the audit
 * API (`z.string().datetime()` takes UTC only): `2026-12-01` starts at
 * `2026-11-30T17:00:00.000Z` and ends at `2026-12-01T16:59:59.999Z`.
 */
export function jakartaDayStartUtc(date: string): string {
	return new Date(`${date}T00:00:00.000${JAKARTA_OFFSET}`).toISOString();
}

export function jakartaDayEndUtc(date: string): string {
	return new Date(`${date}T23:59:59.999${JAKARTA_OFFSET}`).toISOString();
}

/** Metadata keys the page shows another way (role change line, badges). */
const SHOWN_ELSEWHERE = new Set(['oldRoles', 'newRoles', 'source', 'self_approved', 'cancelled_by_owner']);

export type TMetaEntry = { key: string; value: string };

/** Ids stay recognizable but short: `0193a0b2-…` → `0193a0b2…`. */
function shortValue(key: string, value: string): string {
	const looksLikeId = /(^id$|Id$|_id$)/.test(key) && value.length > 12;
	return looksLikeId ? `${value.slice(0, 8)}…` : value;
}

function plain(value: unknown): string {
	if (value === null || value === undefined) return '—';
	if (Array.isArray(value)) return value.map(plain).join(', ');
	if (typeof value === 'object') {
		return Object.entries(value as Record<string, unknown>)
			.map(([key, inner]) => `${key}: ${shortValue(key, plain(inner))}`)
			.join('; ');
	}
	return String(value);
}

/**
 * An entry's metadata as "key: value" pairs in the stored order, for the
 * Details column: nested objects flattened to text, long ids shortened, and
 * the keys the page renders elsewhere left out.
 */
export function readableMeta(meta: Record<string, unknown> | null | undefined): TMetaEntry[] {
	if (!meta) return [];
	return Object.entries(meta)
		.filter(([key]) => !SHOWN_ELSEWHERE.has(key))
		.map(([key, value]) => ({ key, value: shortValue(key, plain(value)) }));
}

/**
 * A stored role list as the Users page shows it (M12-14-F14): each role by
 * its label, without the base `member` role every membership carries.
 * `null` when the value is not a list of role codes.
 */
export function roleLabels(value: unknown, language: string): string | null {
	if (!Array.isArray(value) || !value.every((role) => typeof role === 'string')) return null;
	const labels = (value as string[])
		.filter((role) => role !== BASE_MEMBER_ROLE)
		.map((role) => erpRoleLabel(role, language));
	return labels.length > 0 ? labels.join(', ') : '—';
}
