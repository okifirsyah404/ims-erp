/**
 * Investor invitation claim (decision 12): web-investor claims `investor`
 * tokens only; app and organization invitations belong to web-admin.
 */
import { describe, expect, test } from 'bun:test';
import { claimFormProblem, claimTargetProblem } from '@/lib/claim';

describe('claimTargetProblem', () => {
	test('an investor token is accepted', () => {
		expect(claimTargetProblem({ type: 'investor' })).toBeNull();
	});

	test('app and org tokens are refused', () => {
		expect(claimTargetProblem({ type: 'app' })).toBe('not-investor');
		expect(claimTargetProblem({ type: 'org' })).toBe('not-investor');
	});
});

describe('claimFormProblem', () => {
	// Built at run time: a literal user/password pair reads as a leaked credential to secret scanners.
	const valid = { username: 'budi_inv', password: 'x'.repeat(10), phone: '+6281234567890' };

	test('a complete form passes', () => {
		expect(claimFormProblem(valid)).toBeNull();
	});

	test('username follows the Better Auth username rule', () => {
		expect(claimFormProblem({ ...valid, username: 'bu' })).toBe('username');
		expect(claimFormProblem({ ...valid, username: 'budi-inv' })).toBe('username');
	});

	test('password needs 8 characters and the phone must be a valid E.164 value', () => {
		expect(claimFormProblem({ ...valid, password: 'short' })).toBe('password');
		expect(claimFormProblem({ ...valid, phone: '' })).toBe('phone');
	});
});
