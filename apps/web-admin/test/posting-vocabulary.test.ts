/**
 * The posting-rule form offers exactly the backend vocabulary (M09-8 UAT
 * finding: five roles and four events had drifted out of the web list, so
 * they could not be chosen and their rules showed raw keys).
 */
import { describe, expect, test } from 'bun:test';

import en from '../../../packages/locales/src/en/finance';
import {
	POSTING_EVENT_TYPES as BACKEND_EVENT_TYPES,
	POSTING_ROLES as BACKEND_ROLES,
} from '../../backend/src/app/finance/constants/posting-roles';
import { POSTING_EVENT_TYPES, POSTING_ROLES } from '@/lib/finance-api';

const labels = en as Record<string, string>;

describe('posting vocabulary mirrors the backend', () => {
	test('roles: same set, same order', () => {
		expect([...POSTING_ROLES]).toEqual([...BACKEND_ROLES]);
	});

	test('event types: same set, same order', () => {
		expect([...POSTING_EVENT_TYPES]).toEqual([...BACKEND_EVENT_TYPES]);
	});

	test('every role and event type has a label', () => {
		expect(POSTING_ROLES.filter((role) => !labels[`postingRules.role.${role}`])).toEqual([]);
		expect(POSTING_EVENT_TYPES.filter((event) => !labels[`postingRules.event.${event}`])).toEqual([]);
	});
});
