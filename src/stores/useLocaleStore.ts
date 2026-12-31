import { create } from 'zustand';
import {
  i18n,
  loadStoredLocalePreference,
  persistLocalePreference,
  resolveLocalePreference,
} from '../locales';
import {
  parseLocalePreference,
  type LocalePreference,
  type SupportedLocale,
} from '../locales/localePack.schema';
import { logger } from '../utils/logger';

interface LocaleStoreState {
  preference: LocalePreference;
  resolvedLocale: SupportedLocale;
  setPreference: (preference: LocalePreference) => void;
  resetLocalePreference: () => void;
  syncLocaleRuntime: () => void;
}

function applyLocaleToRuntime(locale: SupportedLocale): void {
  if (i18n.language !== locale) {
    void i18n.changeLanguage(locale);
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
  if (typeof window !== 'undefined' && window.electronAPI?.app?.setLocale) {
    void window.electronAPI.app.setLocale(locale).catch((error: unknown) => {
      logger.warn('LocaleStore', 'Failed to sync locale to Electron main', error);
    });
  }
}

const initialPreference = loadStoredLocalePreference();
const initialResolvedLocale = resolveLocalePreference(initialPreference);

export const useLocaleStore = create<LocaleStoreState>((set, get) => ({
  preference: initialPreference,
  resolvedLocale: initialResolvedLocale,

  setPreference: (rawPreference) => {
    const preference = parseLocalePreference(rawPreference);
    const resolvedLocale = resolveLocalePreference(preference);
    persistLocalePreference(preference);
    applyLocaleToRuntime(resolvedLocale);
    set({ preference, resolvedLocale });
  },

  resetLocalePreference: () => {
    const resolvedLocale = resolveLocalePreference('auto');
    persistLocalePreference('auto');
    applyLocaleToRuntime(resolvedLocale);
    set({ preference: 'auto', resolvedLocale });
  },

  syncLocaleRuntime: () => {
    applyLocaleToRuntime(get().resolvedLocale);
  },
}));
