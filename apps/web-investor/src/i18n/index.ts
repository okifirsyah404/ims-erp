import { en, id, isLanguageCode, LANGUAGES, NAMESPACES, type LanguageCode } from '@ims-erp/locales';
// Type-only: registers the `i18next` augmentation that types every `t()` key.
import type {} from '@ims-erp/locales/i18next';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/** localStorage key holding the user's explicit language choice. */
export const LANGUAGE_STORAGE_KEY = 'ui-locale';

/**
 * The investor portal opens in Indonesian (decision 19) until the investor
 * picks English; the browser language is deliberately not consulted.
 */
export const PORTAL_DEFAULT_LANGUAGE: LanguageCode = 'id';

function storedLanguage(): LanguageCode | null {
	try {
		const value = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? null;
		return isLanguageCode(value) ? value : null;
	} catch {
		return null;
	}
}

function storeLanguage(code: LanguageCode): void {
	try {
		globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, code);
	} catch {
		// Private mode or no storage: the choice lasts for this tab only.
	}
}

/**
 * App i18next instance.
 *
 * @remarks
 * Same resources and options as web-employee (flat keys, every namespace
 * registered, no escaping because React escapes), but the language comes from
 * the stored choice or {@link PORTAL_DEFAULT_LANGUAGE}, never the browser.
 */
export const i18nInstance = i18n.createInstance();

/** Result of the single `init` call; i18next forbids a second one. */
const ready = i18nInstance.use(initReactI18next).init({
	resources: { en, id },
	lng: storedLanguage() ?? PORTAL_DEFAULT_LANGUAGE,
	supportedLngs: LANGUAGES.map((language) => language.code),
	fallbackLng: PORTAL_DEFAULT_LANGUAGE,
	load: 'languageOnly',
	ns: [...NAMESPACES],
	defaultNS: 'common',
	interpolation: { escapeValue: false },
	react: { useSuspense: false },
});

/** Current language narrowed to a shipped code (never `undefined`). */
export function currentLanguage(): LanguageCode {
	const base = (i18nInstance.language ?? PORTAL_DEFAULT_LANGUAGE).split('-')[0];
	return isLanguageCode(base) ? base : PORTAL_DEFAULT_LANGUAGE;
}

/** Switches language, remembers the choice and keeps `<html lang>` in sync. */
export async function changeLanguage(code: LanguageCode): Promise<void> {
	await i18nInstance.changeLanguage(code);
	storeLanguage(code);
	document.documentElement.lang = code;
}

/** Boots i18n before the first render, so the first paint is never raw keys. */
export async function setupI18n(): Promise<void> {
	await ready;
	document.documentElement.lang = currentLanguage();
}
