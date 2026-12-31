import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { logger } from '../utils/logger';
import csCommon from './cs/common.json';
import csDrawer from './cs/drawer.json';
import csHud from './cs/hud.json';
import csModals from './cs/modals.json';
import csMusic from './cs/music.json';
import enCommon from './en/common.json';
import enDrawer from './en/drawer.json';
import enHud from './en/hud.json';
import enModals from './en/modals.json';
import enMusic from './en/music.json';
import {
  LOCALE_NAMESPACES,
  LocalePreferenceSchema,
  type LocalePreference,
  type SupportedLocale,
} from './localePack.schema';

export const LOCALE_PREFERENCE_STORAGE_KEY = 'harmonia:locale-preference:v1';
export const defaultNS = 'common' as const;

export const resources = {
  cs: {
    common: csCommon,
    hud: csHud,
    drawer: csDrawer,
    modals: csModals,
    music: csMusic,
  },
  en: {
    common: enCommon,
    hud: enHud,
    drawer: enDrawer,
    modals: enModals,
    music: enMusic,
  },
} as const;

function getNavigatorLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') {
    return [];
  }
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return typeof navigator.language === 'string' && navigator.language.length > 0
    ? [navigator.language]
    : [];
}

/**
 * Maps OS/browser language tags to a supported application locale.
 * Czech and Slovak tags resolve to `'cs'`; all others default to `'en'`.
 */
export function detectSystemLocale(languages?: readonly string[]): SupportedLocale {
  const candidates = languages ?? getNavigatorLanguages();
  for (const rawTag of candidates) {
    const primary = rawTag.trim().toLowerCase().split(/[-_]/)[0];
    if (primary === 'cs' || primary === 'sk') {
      return 'cs';
    }
    if (primary && primary.length > 0) {
      return 'en';
    }
  }
  return 'en';
}

export function resolveLocalePreference(
  preference: LocalePreference,
  systemLanguages?: readonly string[],
): SupportedLocale {
  if (preference === 'auto') {
    return detectSystemLocale(systemLanguages);
  }
  return preference;
}

export function loadStoredLocalePreference(): LocalePreference {
  if (typeof localStorage === 'undefined') {
    return 'auto';
  }
  const raw = localStorage.getItem(LOCALE_PREFERENCE_STORAGE_KEY);
  if (raw === null) {
    return 'auto';
  }
  const parsed = LocalePreferenceSchema.safeParse(raw);
  if (!parsed.success) {
    logger.warn(
      'i18n',
      `Neplatná uložená preference jazyka ("${raw}"), obnovuji "auto"`,
    );
    return 'auto';
  }
  return parsed.data;
}

export function persistLocalePreference(preference: LocalePreference): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(LOCALE_PREFERENCE_STORAGE_KEY, preference);
  } catch (error) {
    logger.warn('i18n', 'Nepodařilo se uložit preferenci jazyka do localStorage', error);
  }
}

const initialPreference = loadStoredLocalePreference();
const initialLocale = resolveLocalePreference(initialPreference);

if (!i18next.isInitialized) {
  void i18next.use(initReactI18next).init({
    resources,
    lng: initialLocale,
    fallbackLng: ['en', 'cs'],
    defaultNS,
    ns: [...LOCALE_NAMESPACES],
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
    react: {
      useSuspense: false,
    },
  });
}

export { i18next as i18n };
