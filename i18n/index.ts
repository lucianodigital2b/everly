import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, NativeModules, Platform } from 'react-native';

import en from './locales/en.json';
import pt from './locales/pt.json';
import es from './locales/es.json';

export type AppLanguage = 'en' | 'pt' | 'es';

// The device's preferred locale tag ("pt-BR", "en_US").
// expo-localization is required lazily: in a binary built before it was added
// the native module is missing and a top-level import throws, taking every
// screen down with it. Without it, fall back to what React Native exposes. On
// iOS that is AppleLanguages, not Intl: Intl is capped by the localizations the
// bundle declares and reads "en" on a Portuguese phone (see nameSuggestions.ts).
function deviceLocaleTag(): string {
  try {
    const Localization = require('expo-localization');
    const tag = Localization.getLocales()[0]?.languageTag;
    if (tag) return String(tag);
  } catch {
    // Native module not in this build.
  }

  try {
    if (Platform.OS === 'ios') {
      const manager: any = NativeModules.SettingsManager;
      const settings = manager?.settings ?? manager?.getConstants?.().settings;
      const preferred = settings?.AppleLanguages?.[0] ?? settings?.AppleLocale;
      if (preferred) return String(preferred);
    } else if (Platform.OS === 'android') {
      const tag = I18nManager.getConstants?.().localeIdentifier;
      if (tag) return String(tag);
    }
  } catch {
    // Fall through.
  }

  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

// The device language, read once at startup. Portuguese (any region) gets pt-BR
// copy, Spanish (any region) gets neutral Latin American Spanish; everything
// else gets English.
function deviceLanguage(): AppLanguage {
  const tag = deviceLocaleTag().toLowerCase();
  if (tag.startsWith('pt')) return 'pt';
  if (tag.startsWith('es')) return 'es';
  return 'en';
}

// The language picked in Settings, kept in a small file. It has to be read
// synchronously: i18n is initialised at import and several modules build copy at
// load time from LANGUAGE, so an async store (AsyncStorage) would answer too late.
const LANGUAGE_FILE = 'app-language.txt';

function languageFile() {
  const { File, Paths } = require('expo-file-system');
  return new File(Paths.document, LANGUAGE_FILE);
}

function storedLanguage(): AppLanguage | null {
  try {
    const file = languageFile();
    if (!file.exists) return null;
    const value = String(file.textSync()).trim();
    return value === 'en' || value === 'pt' || value === 'es' ? value : null;
  } catch {
    return null;
  }
}

export const DEVICE_LANGUAGE: AppLanguage = deviceLanguage();
/** What the user picked in Settings; null = follow the device. */
export const LANGUAGE_CHOICE: AppLanguage | null = storedLanguage();
export const LANGUAGE: AppLanguage = LANGUAGE_CHOICE ?? DEVICE_LANGUAGE;
/** BCP 47 tag for dates and numbers (toLocaleDateString, Intl). */
// Spanish keeps the phone's own region (es-MX, es-ES, es-CO) when the phone is in
// Spanish, and falls back to es-MX when Spanish was picked in Settings.
function spanishLocaleTag(): string {
  const tag = deviceLocaleTag().replace(/_/g, '-');
  return /^es(-|$)/i.test(tag) ? tag : 'es-MX';
}
export const LOCALE_TAG =
  LANGUAGE === 'pt' ? 'pt-BR' : LANGUAGE === 'es' ? spanishLocaleTag() : 'en-US';

// Initialised synchronously at import, so modules that build copy at load time
// (the plan's task list, option labels) can call i18n.t() right after importing
// this file.
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, pt: { translation: pt }, es: { translation: es } },
  lng: LANGUAGE,
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
  returnNull: false,
});

export const t = i18n.t.bind(i18n);

/**
 * Saves the language picked in Settings (null = follow the device) and reloads
 * the JS bundle so every screen, and the copy built at module load, comes back
 * in it. Swapping i18n.language alone would leave those modules in the old one.
 */
export async function setAppLanguage(choice: AppLanguage | null): Promise<void> {
  const file = languageFile();
  if (choice) {
    if (!file.exists) file.create();
    file.write(choice);
  } else if (file.exists) {
    file.delete();
  }

  if ((choice ?? DEVICE_LANGUAGE) === LANGUAGE) return;

  const { DevSettings } = require('react-native');
  if (__DEV__) {
    DevSettings.reload();
    return;
  }
  try {
    const Updates = require('expo-updates');
    await Updates.reloadAsync();
  } catch {
    DevSettings.reload();
  }
}
export default i18n;
