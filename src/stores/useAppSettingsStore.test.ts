import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_PREFERENCES_STORAGE_KEY,
  loadStoredAppPreferences,
  parseAppPreferences,
  parseSettingsSectionId,
  useAppSettingsStore,
} from './useAppSettingsStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('useAppSettingsStore', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createMemoryStorage() });
    useAppSettingsStore.getState().closeSettings();
    useAppSettingsStore.getState().setActiveSection('general');
    useAppSettingsStore.getState().resetAppPreferences();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates settings section IDs strictly (Fail-Fast)', () => {
    expect(parseSettingsSectionId('general')).toBe('general');
    expect(parseSettingsSectionId('midi-input')).toBe('midi-input');
    expect(parseSettingsSectionId('ai-connections')).toBe('ai-connections');
    expect(() => parseSettingsSectionId('unknown-section')).toThrow(/Neplatná sekce/);
  });

  it('validates app preferences schema and applies default start mode', () => {
    expect(parseAppPreferences({})).toEqual({ defaultStartMode: 'free' });
    expect(parseAppPreferences({ defaultStartMode: 'practice' })).toEqual({
      defaultStartMode: 'practice',
    });
    expect(() => parseAppPreferences({ defaultStartMode: 'falling' })).toThrow(
      /Neplatné předvolby/,
    );
  });

  it('opens and closes modal with optional deep-link section', () => {
    useAppSettingsStore.getState().openSettings('midi-input');
    expect(useAppSettingsStore.getState().isOpen).toBe(true);
    expect(useAppSettingsStore.getState().activeSection).toBe('midi-input');

    useAppSettingsStore.getState().openSettings();
    expect(useAppSettingsStore.getState().isOpen).toBe(true);
    expect(useAppSettingsStore.getState().activeSection).toBe('midi-input');

    useAppSettingsStore.getState().closeSettings();
    expect(useAppSettingsStore.getState().isOpen).toBe(false);
  });

  it('persists defaultStartMode to localStorage and resets cleanly', () => {
    useAppSettingsStore.getState().setDefaultStartMode('score');
    expect(useAppSettingsStore.getState().preferences.defaultStartMode).toBe('score');
    expect(loadStoredAppPreferences()).toEqual({ defaultStartMode: 'score' });

    const stored = window.localStorage.getItem(APP_PREFERENCES_STORAGE_KEY);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored as string)).toEqual({ defaultStartMode: 'score' });

    useAppSettingsStore.getState().resetAppPreferences();
    expect(useAppSettingsStore.getState().preferences.defaultStartMode).toBe('free');
    expect(loadStoredAppPreferences()).toEqual({ defaultStartMode: 'free' });
  });

  it('falls back safely when localStorage contains malformed or invalid data', () => {
    window.localStorage.setItem(APP_PREFERENCES_STORAGE_KEY, '{broken-json');
    expect(loadStoredAppPreferences()).toEqual({ defaultStartMode: 'free' });

    window.localStorage.setItem(
      APP_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ defaultStartMode: 'invalid-mode' }),
    );
    expect(loadStoredAppPreferences()).toEqual({ defaultStartMode: 'free' });
  });
});
