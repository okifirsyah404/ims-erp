import { describe, expect, test } from 'bun:test';
import { en, id } from '@ims-erp/locales';

import { AUDIT_ACTIONS } from '@drizzle/schemas/audit.schema';

const PREFIX = 'audit.actions.';

const labelled = (bundle: Record<string, string>) =>
	Object.keys(bundle)
		.filter((key) => key.startsWith(PREFIX))
		.map((key) => key.slice(PREFIX.length))
		.sort();

/**
 * The Audit Log page builds its action filter from the `admin` locale keys
 * (M12-12), so the keys must be exactly the backend vocabulary: a new action
 * without a label would be missing from the filter and show as a raw code.
 */
describe('audit action labels (M12-12)', () => {
	test('every AUDIT_ACTIONS value has an English and an Indonesian label, and no label is stray', () => {
		const actions = [...AUDIT_ACTIONS].sort();
		expect(labelled(en.admin)).toEqual(actions);
		expect(labelled(id.admin)).toEqual(actions);
	});
});
