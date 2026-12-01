/**
 * The claim page's username rule (M12-10): Better Auth's username plugin
 * takes letters, numbers and underscores only, so the message must not offer
 * a hyphen. Runs against happy-dom (`test/setup-dom.ts`) in Indonesian, with
 * its own i18n instance so other test files keep theirs.
 */
import { afterAll, describe, expect, test } from 'bun:test';

const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { cleanup, fireEvent, render, screen } = await import('@testing-library/react');
const { default: i18next } = await import('i18next');
const { I18nextProvider, initReactI18next } = await import('react-i18next');
const { en } = await import('@ims-erp/locales/en');
const { id } = await import('@ims-erp/locales/id');
const { ClaimInvitationForm } = await import('@/components/form/claim-invitation-form');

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

describe('claim page username message (M12-10)', () => {
	test('a hyphenated username is refused with a message that names the allowed characters only', async () => {
		const { container } = render(
			<QueryClientProvider client={new QueryClient()}>
				<I18nextProvider i18n={i18n}>
					<ClaimInvitationForm token='t' target={{ email: 'budi@example.test', name: 'Budi', type: 'org' }} />
				</I18nextProvider>
			</QueryClientProvider>,
		);
		const input = container.querySelector('input#claim-username') as HTMLInputElement | null;
		expect(input).not.toBeNull();
		fireEvent.change(input!, { target: { value: 'budi-santoso' } });
		fireEvent.submit(container.querySelector('form')!);
		const message = await screen.findByText('Gunakan 3-30 huruf, angka, atau garis bawah (tanpa spasi atau tanda hubung).');
		expect(message).toBeTruthy();
	});
});
