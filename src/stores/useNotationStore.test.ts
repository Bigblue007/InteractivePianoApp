import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NOTATION_STORAGE_KEY,
  loadStoredNotationPreferences,
  loadStoredNotationStandard,
  parseAccidentalPreference,
  parseNotationStandard,
  useNotationStore,
} from './useNotationStore';

function createMemoryStorage(): Storage {
  const backing = new Map<string, string>();
  return {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? (backing.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, value);
    },
  };
}

describe('useNotationStore', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    useNotationStore.getState().setStandard('jazz');
    useNotationStore.getState().setAccidentalPreference('auto');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates notation standard and accidental preference with fail-fast Zod schemas', () => {
    expect(parseNotationStandard('jazz')).toBe('jazz');
    expect(parseNotationStandard('classical')).toBe('classical');
    expect(() => parseNotationStandard('german')).toThrow(/Neplatný standard zápisu/);

    expect(parseAccidentalPreference('auto')).toBe('auto');
    expect(parseAccidentalPreference('sharp')).toBe('sharp');
    expect(parseAccidentalPreference('flat')).toBe('flat');
    expect(() => parseAccidentalPreference('double-sharp')).toThrow(
      /Neplatná preference posuvek/,
    );
  });

  it('persists notation standard and accidental preference to localStorage', () => {
    expect(useNotationStore.getState().standard).toBe('jazz');
    expect(useNotationStore.getState().accidentalPreference).toBe('auto');

    useNotationStore.getState().toggleStandard();
    expect(useNotationStore.getState().standard).toBe('classical');
    expect(loadStoredNotationStandard()).toBe('classical');

    useNotationStore.getState().setAccidentalPreference('flat');
    expect(loadStoredNotationPreferences()).toEqual({
      standard: 'classical',
      accidentalPreference: 'flat',
    });

    useNotationStore.getState().toggleStandard();
    expect(loadStoredNotationPreferences()).toEqual({
      standard: 'jazz',
      accidentalPreference: 'flat',
    });
  });

  it('loads legacy stored preferences without accidentalPreference using auto default', () => {
    storage.setItem(NOTATION_STORAGE_KEY, '{"standard":"classical"}');
    expect(loadStoredNotationPreferences()).toEqual({
      standard: 'classical',
      accidentalPreference: 'auto',
    });
  });

  it('falls back to jazz/auto when localStorage contains invalid or corrupted data', () => {
    storage.setItem(NOTATION_STORAGE_KEY, '{"standard":"unknown"}');
    expect(loadStoredNotationPreferences()).toEqual({
      standard: 'jazz',
      accidentalPreference: 'auto',
    });

    storage.setItem(NOTATION_STORAGE_KEY, '{broken-json');
    expect(loadStoredNotationPreferences()).toEqual({
      standard: 'jazz',
      accidentalPreference: 'auto',
    });
  });

  it('normalizes regular and slash chord names according to active standard', () => {
    useNotationStore.getState().setStandard('jazz');
    expect(useNotationStore.getState().normalizeChordName('CM')).toBe('C');
    expect(useNotationStore.getState().normalizeChordName('CM/E')).toBe('C/E');
    expect(useNotationStore.getState().normalizeChordName('CM7')).toBe('C7');
    expect(useNotationStore.getState().normalizeChordName('CMadd9')).toBe('Cadd9');
    expect(useNotationStore.getState().normalizeChordName('Am')).toBe('Am');
    expect(useNotationStore.getState().normalizeChordName('Cmaj7')).toBe('Cmaj7');

    useNotationStore.getState().setStandard('classical');
    expect(useNotationStore.getState().normalizeChordName('CM')).toBe('CM');
    expect(useNotationStore.getState().normalizeChordName('CM/E')).toBe('CM/E');
    expect(useNotationStore.getState().normalizeChordName('Am')).toBe('Am');
  });
});
