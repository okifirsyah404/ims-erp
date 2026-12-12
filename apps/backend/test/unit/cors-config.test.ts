// Unit tests for the CORS allowlist parser (config/loaders/config.loader.ts).
// CORS_ORIGINS is a comma-separated env value; an unset or blank value means
// "fall back to the web URL", and a malformed entry must fail loudly — a typo
// must never loosen the allowlist silently.
import { describe, expect, test } from 'bun:test';

import { parseCorsOrigins, toCorsMatchers } from '../../config/loaders/config.loader';

describe('parseCorsOrigins', () => {
	test('splits a comma-separated list and normalizes entries', () => {
		expect(
			parseCorsOrigins(
				'https://app.example.com/,  http://localhost:5173  ,https://app.example.com,,',
			),
		).toEqual(['https://app.example.com', 'http://localhost:5173']);
	});

	test('accepts a single origin', () => {
		expect(parseCorsOrigins('http://localhost:5174')).toEqual([
			'http://localhost:5174',
		]);
	});

	test('lowercases the host and drops a default port', () => {
		expect(
			parseCorsOrigins('HTTPS://App.Example.com:443,http://LOCALHOST:80'),
		).toEqual(['https://app.example.com', 'http://localhost']);
	});

	test('returns null when unset or blank', () => {
		expect(parseCorsOrigins(undefined)).toBeNull();
		expect(parseCorsOrigins(null)).toBeNull();
		expect(parseCorsOrigins('')).toBeNull();
		expect(parseCorsOrigins(' , ,')).toBeNull();
	});

	test('throws on a bare host without a scheme', () => {
		expect(() => parseCorsOrigins('app.example.com')).toThrow(
			/Invalid CORS_ORIGINS: app\.example\.com/,
		);
	});

	test('throws on a relative URL entry', () => {
		expect(() => parseCorsOrigins('/admin')).toThrow(/Invalid CORS_ORIGINS/);
	});

	test('throws on an origin with a path, query or hash', () => {
		expect(() => parseCorsOrigins('https://a.com/app')).toThrow(
			/without path\/query/,
		);
		expect(() => parseCorsOrigins('https://a.com?x=1')).toThrow(
			/Invalid CORS_ORIGINS/,
		);
		expect(() => parseCorsOrigins('https://a.com#top')).toThrow(
			/Invalid CORS_ORIGINS/,
		);
	});

	test('throws on a non-http scheme or credentials', () => {
		expect(() => parseCorsOrigins('ftp://a.com')).toThrow(
			/Invalid CORS_ORIGINS/,
		);
		expect(() => parseCorsOrigins('https://user:pw@a.com')).toThrow(
			/Invalid CORS_ORIGINS/,
		);
	});

	test('names every invalid entry, not just the first', () => {
		expect(() =>
			parseCorsOrigins('https://ok.com,bad-one,https://a.com/path'),
		).toThrow(/bad-one, https:\/\/a\.com\/path/);
	});
});

describe('parseCorsOrigins wildcards', () => {
	test('accepts a leading *. subdomain wildcard and normalizes it', () => {
		expect(
			parseCorsOrigins('HTTPS://*.Example.com:443/, https://*.example.com,http://*.localhost:5173'),
		).toEqual(['https://*.example.com', 'http://*.localhost:5173']);
	});

	test('keeps exact origins next to wildcards', () => {
		expect(parseCorsOrigins('https://example.com,https://*.example.com')).toEqual([
			'https://example.com',
			'https://*.example.com',
		]);
	});

	test('refuses a wildcard anywhere but the leading label, or too broad', () => {
		for (const entry of [
			'*',
			'https://*',
			'https://*.com',
			'https://a.*.example.com',
			'https://*example.com',
			'https://app.*',
			'https://**.example.com',
			'*.example.com',
			'https://*.example.com/path',
			'https://*.10.0.0.1',
		]) {
			expect(() => parseCorsOrigins(entry), entry).toThrow(/Invalid CORS_ORIGINS/);
		}
	});
});

describe('toCorsMatchers', () => {
	const matches = (pattern: string, origin: string) =>
		toCorsMatchers(parseCorsOrigins(pattern) ?? []).some((matcher) =>
			typeof matcher === 'string' ? matcher === origin : matcher.test(origin),
		);

	test('passes exact origins through as strings', () => {
		expect(toCorsMatchers(['https://app.example.com'])).toEqual(['https://app.example.com']);
	});

	test('a wildcard matches exactly one subdomain label', () => {
		expect(matches('https://*.example.com', 'https://app.example.com')).toBe(true);
		expect(matches('https://*.example.com', 'https://a-1.example.com')).toBe(true);
		expect(matches('https://*.example.com', 'https://example.com')).toBe(false);
		expect(matches('https://*.example.com', 'https://a.b.example.com')).toBe(false);
	});

	test('a wildcard cannot be tricked by look-alike hosts', () => {
		expect(matches('https://*.example.com', 'https://evil-example.com')).toBe(false);
		expect(matches('https://*.example.com', 'https://app.example.com.evil.com')).toBe(false);
		expect(matches('https://*.example.com', 'https://appxexample.com')).toBe(false);
		expect(matches('https://*.example.com', 'https://-app.example.com')).toBe(false);
	});

	test('a wildcard keeps the scheme and port', () => {
		expect(matches('https://*.example.com', 'http://app.example.com')).toBe(false);
		expect(matches('https://*.example.com', 'https://app.example.com:8443')).toBe(false);
		expect(matches('http://*.localhost:5173', 'http://admin.localhost:5173')).toBe(true);
		expect(matches('http://*.localhost:5173', 'http://admin.localhost:5174')).toBe(false);
	});
});
