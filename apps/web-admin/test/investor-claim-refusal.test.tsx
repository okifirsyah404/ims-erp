/**
 * G19 (ERP-0254): web-admin's claim page refuses an investor invitation and
 * points at the investor portal link instead of showing the claim form.
 * Runs against happy-dom (`test/setup-dom.ts`) in Indonesian.
 */
import { afterAll, describe, expect, test } from 'bun:test';

const { cleanup, render, screen } = await import('@testing-library/react');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');
const { id } = await import('@ims-erp/locales/id');
const { claimableInWebAdmin, InvestorClaimRefusal } = await import('@/components/invite/investor-claim-refusal');

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({
	lng: 'id',
	fallbackLng: 'en',
	resources: { en, id },
	defaultNS: 'common',
	keySeparator: false,
	interpolation: { escapeValue: false },
});

afterAll(() => cleanup());

describe('claim page and investor invitations (G19)', () => {
	test('only app and organization invitations are claimed in web-admin', () => {
		expect(claimableInWebAdmin({ type: 'app' })).toBe(true);
		expect(claimableInWebAdmin({ type: 'org' })).toBe(true);
		expect(claimableInWebAdmin({ type: 'investor' })).toBe(false);
	});

	test('an investor invitation shows the translated refusal, with no claim form', () => {
		const { container } = render(
			<I18nextProvider i18n={i18n}>
				<InvestorClaimRefusal email='sari@example.test' />
			</I18nextProvider>,
		);
		expect(screen.getByText('Buka tautan portal investor')).toBeTruthy();
		expect(screen.getByText(/Ini undangan portal investor untuk sari@example\.test/)).toBeTruthy();
		expect(container.querySelector('form')).toBeNull();
		expect(container.querySelector('input')).toBeNull();
	});
});
