import { z } from 'zod';
import { create } from 'zustand';
import { logger } from '../utils/logger';

export const APP_PREFERENCES_STORAGE_KEY = 'harmonia:app-preferences:v1';

export const SettingsSectionIdSchema = z.enum([
  'general',
  'appearance',
  'notation',
  'audio',
  'midi-input',
  'ai-connections',
  'diagnostics',
]);

export type SettingsSectionId = z.infer<typeof SettingsSectionIdSchema>;

const DefaultStartModeSchema = z.enum(['free', 'practice', 'score']);
export type DefaultStartMode = z.infer<typeof DefaultStartModeSchema>;

export const AppPreferencesSchema = z.object({
  defaultStartMode: DefaultStartModeSchema.default('free'),
});

export type AppPreferences = z.infer<typeof AppPreferencesSchema>;

const DEFAULT_APP_PREFERENCES: AppPreferences = {
  defaultStartMode: 'free',
};

export function parseSettingsSectionId(input: unknown): SettingsSectionId {
  const result = SettingsSectionIdSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatná sekce nastavení: ${String(input)}`);
  }
  return result.data;
}

export function parseAppPreferences(input: unknown): AppPreferences {
  const result = AppPreferencesSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatné předvolby aplikace: ${details}`);
  }
  return result.data;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredAppPreferences(): AppPreferences {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_APP_PREFERENCES };
  }
  const raw = storage.getItem(APP_PREFERENCES_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_APP_PREFERENCES };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = AppPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useAppSettingsStore',
        'Uložené předvolby aplikace jsou neplatné, obnovuji výchozí',
      );
      return { ...DEFAULT_APP_PREFERENCES };
    }
    return result.data;
  } catch (error) {
    logger.warn(
      'useAppSettingsStore',
      'Nepodařilo se načíst předvolby aplikace z localStorage',
      error,
    );
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

function saveAppPreferences(preferences: AppPreferences): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(APP_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    logger.warn(
      'useAppSettingsStore',
      'Nepodařilo se uložit předvolby aplikace do localStorage',
      error,
    );
  }
}

interface AppSettingsState {
  isOpen: boolean;
  activeSection: SettingsSectionId;
  instrumentBrowserOpen: boolean;
  instrumentBrowserBankId: string | null;
  preferences: AppPreferences;

  openSettings: (section?: SettingsSectionId) => void;
  closeSettings: () => void;
  openInstrumentBrowser: (bankId?: string | null) => void;
  closeInstrumentBrowser: () => void;
  setActiveSection: (section: SettingsSectionId) => void;
  setDefaultStartMode: (mode: DefaultStartMode) => void;
  resetAppPreferences: () => void;
}

const initialPreferences = loadStoredAppPreferences();

export const useAppSettingsStore = create<AppSettingsState>((set, get) => ({
  isOpen: false,
  activeSection: 'general',
  instrumentBrowserOpen: false,
  instrumentBrowserBankId: null,
  preferences: initialPreferences,

  openSettings: (section) => {
    if (section !== undefined) {
      set({
        isOpen: true,
        instrumentBrowserOpen: false,
        activeSection: parseSettingsSectionId(section),
      });
      return;
    }
    set({ isOpen: true, instrumentBrowserOpen: false });
  },

  closeSettings: () => set({ isOpen: false }),

  openInstrumentBrowser: (bankId = null) =>
    set({
      instrumentBrowserOpen: true,
      instrumentBrowserBankId: bankId,
      isOpen: false,
    }),

  closeInstrumentBrowser: () =>
    set({
      instrumentBrowserOpen: false,
      instrumentBrowserBankId: null,
    }),

  setActiveSection: (section) => set({ activeSection: parseSettingsSectionId(section) }),

  setDefaultStartMode: (mode) => {
    const nextPreferences = parseAppPreferences({
      ...get().preferences,
      defaultStartMode: mode,
    });
    saveAppPreferences(nextPreferences);
    set({ preferences: nextPreferences });
  },

  resetAppPreferences: () => {
    const nextPreferences: AppPreferences = { ...DEFAULT_APP_PREFERENCES };
    saveAppPreferences(nextPreferences);
    set({ preferences: nextPreferences });
  },
}));
