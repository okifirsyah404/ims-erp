import { describe, expect, test } from 'bun:test';
import { mailtoUrl, whatsAppNumber, whatsAppUrl } from '../../src/lib/share-links';

describe('whatsAppNumber (B-41)', () => {
	test('Indonesian numbers in any common notation become 62… digits', () => {
		expect(whatsAppNumber('081234567890')).toBe('6281234567890');
		expect(whatsAppNumber('0812-3456-7890')).toBe('6281234567890');
		expect(whatsAppNumber('+62 812 3456 7890')).toBe('6281234567890');
		expect(whatsAppNumber('6281234567890')).toBe('6281234567890');
	});

	test('a number with another country code keeps it', () => {
		expect(whatsAppNumber('+65 9123 4567')).toBe('6591234567');
	});

	test('empty or invalid input has no number', () => {
		expect(whatsAppNumber(null)).toBeNull();
		expect(whatsAppNumber('  ')).toBeNull();
		expect(whatsAppNumber('12')).toBeNull();
		expect(whatsAppNumber('not a phone')).toBeNull();
	});
});

describe('whatsAppUrl (B-41)', () => {
	test('wa.me/<number> with the message URL-encoded, link included', () => {
		const url = whatsAppUrl('081234567890', 'SPH 0001/QT: https://erp.test/documents/public/v1/shares/tok/file');
		expect(url).toBe(
			'https://wa.me/6281234567890?text=SPH%200001%2FQT%3A%20https%3A%2F%2Ferp.test%2Fdocuments%2Fpublic%2Fv1%2Fshares%2Ftok%2Ffile',
		);
		expect(decodeURIComponent(new URL(url).searchParams.get('text')!)).toContain('https://erp.test/documents/public/v1/shares/tok/file');
	});

	test('without a valid number the chat picker opens with the same message', () => {
		expect(whatsAppUrl(null, 'Halo & terima kasih')).toBe('https://wa.me/?text=Halo%20%26%20terima%20kasih');
	});
});

describe('mailtoUrl (B-41)', () => {
	test('address kept readable, subject and body encoded (line breaks survive)', () => {
		expect(mailtoUrl('rina@maju.test', 'Faktur 0001/INV', 'Yth. Rina,\nTautan: https://x.test/a?b=1')).toBe(
			'mailto:rina@maju.test?subject=Faktur%200001%2FINV&body=Yth.%20Rina%2C%0ATautan%3A%20https%3A%2F%2Fx.test%2Fa%3Fb%3D1',
		);
	});

	test('no address leaves the recipient empty', () => {
		expect(mailtoUrl(null, 'S', 'B')).toBe('mailto:?subject=S&body=B');
	});
});
