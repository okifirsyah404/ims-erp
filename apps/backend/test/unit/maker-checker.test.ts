/**
 * The shared K1 maker-checker rule (P7-3, ADR-0006 item 6): someone else
 * approves; the creator approves only as the owner (audited by the caller);
 * a manual journal never has the owner exception (K1a).
 */
import { describe, expect, test } from 'bun:test';
import { decideMakerChecker } from '../../src/shared/approval/maker-checker';

describe('decideMakerChecker (K1)', () => {
	test('someone other than the creator: the normal path, whatever their roles', () => {
		expect(decideMakerChecker({ makerUserId: 'bilal', approver: { userId: 'aqim', roles: ['owner'] } })).toBe('other');
		expect(decideMakerChecker({ makerUserId: 'bilal', approver: { userId: 'rina', roles: ['sales'] } })).toBe('other');
		// An unknown creator is treated as someone else.
		expect(decideMakerChecker({ makerUserId: null, approver: { userId: 'rina', roles: [] } })).toBe('other');
	});

	test('the creator: allowed only with the owner membership role', () => {
		expect(decideMakerChecker({ makerUserId: 'aqim', approver: { userId: 'aqim', roles: ['owner'] } })).toBe('self');
		expect(decideMakerChecker({ makerUserId: 'aqim', approver: { userId: 'aqim', roles: ['finance', 'owner'] } })).toBe('self');
		expect(decideMakerChecker({ makerUserId: 'bilal', approver: { userId: 'bilal', roles: ['sales'] } })).toBe('refused');
		// Every non-owner combination stays blocked (the global admin role is not a membership role).
		expect(decideMakerChecker({ makerUserId: 'x', approver: { userId: 'x', roles: ['admin', 'finance', 'sales'] } })).toBe('refused');
		expect(decideMakerChecker({ makerUserId: 'x', approver: { userId: 'x', roles: [] } })).toBe('refused');
	});

	test('K1a: a manual journal is always a second person, the owner included', () => {
		expect(decideMakerChecker({ makerUserId: 'aqim', approver: { userId: 'aqim', roles: ['owner'] }, manualJournal: true })).toBe('refused');
		expect(decideMakerChecker({ makerUserId: 'aqim', approver: { userId: 'rina', roles: ['finance'] }, manualJournal: true })).toBe('other');
	});
});
