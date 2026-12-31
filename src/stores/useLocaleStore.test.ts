import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCALE_PREFERENCE_STORAGE_KEY,
  detectSystemLocale,
  i18n,
  loadStoredLocalePreference,
} from '../locales';
import { useLocaleStore } from './useLocaleStore';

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
      return map.has(key) ? (map.get(key) ?? null) : null;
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

describe('useLocaleStore & detectSystemLocale (#54)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    useLocaleStore.getState().setPreference('auto');
    vi.unstubAllGlobals();
  });

  it('detects Czech and Slovak system locales as cs and others as en', () => {
    expect(detectSystemLocale(['cs-CZ'])).toBe('cs');
    expect(detectSystemLocale(['cs'])).toBe('cs');
    expect(detectSystemLocale(['sk-SK'])).toBe('cs');
    expect(detectSystemLocale(['sk'])).toBe('cs');
    expect(detectSystemLocale(['en-US'])).toBe('en');
    expect(detectSystemLocale(['de-DE'])).toBe('en');
    expect(detectSystemLocale(['fr-FR', 'sk'])).toBe('en');
    expect(detectSystemLocale(['', 'sk-SK'])).toBe('cs');
    expect(detectSystemLocale([])).toBe('en');
  });

  it('persists manual locale preference and switches i18next immediately', () => {
    useLocaleStore.getState().setPreference('en');
    expect(useLocaleStore.getState().preference).toBe('en');
    expect(useLocaleStore.getState().resolvedLocale).toBe('en');
    expect(localStorage.getItem(LOCALE_PREFERENCE_STORAGE_KEY)).toBe('en');
    expect(i18n.language).toBe('en');

    useLocaleStore.getState().setPreference('cs');
    expect(useLocaleStore.getState().preference).toBe('cs');
    expect(useLocaleStore.getState().resolvedLocale).toBe('cs');
    expect(localStorage.getItem(LOCALE_PREFERENCE_STORAGE_KEY)).toBe('cs');
    expect(i18n.language).toBe('cs');
  });

  it('recovers gracefully from corrupted localStorage values', () => {
    localStorage.setItem(LOCALE_PREFERENCE_STORAGE_KEY, 'invalid-locale');
    expect(loadStoredLocalePreference()).toBe('auto');
  });

  it('resets preference back to auto', () => {
    useLocaleStore.getState().setPreference('en');
    useLocaleStore.getState().resetLocalePreference();
    expect(useLocaleStore.getState().preference).toBe('auto');
    expect(localStorage.getItem(LOCALE_PREFERENCE_STORAGE_KEY)).toBe('auto');
  });
});
