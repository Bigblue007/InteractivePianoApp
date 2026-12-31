import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NOTATION_STORAGE_KEY,
  loadStoredNotationStandard,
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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates notation standard with fail-fast Zod schema', () => {
    expect(parseNotationStandard('jazz')).toBe('jazz');
    expect(parseNotationStandard('classical')).toBe('classical');
    expect(() => parseNotationStandard('german')).toThrow(/Neplatný standard zápisu/);
  });

  it('persists notation standard to localStorage and toggles between jazz and classical', () => {
    expect(useNotationStore.getState().standard).toBe('jazz');

    useNotationStore.getState().toggleStandard();
    expect(useNotationStore.getState().standard).toBe('classical');
    expect(loadStoredNotationStandard()).toBe('classical');

    useNotationStore.getState().toggleStandard();
    expect(useNotationStore.getState().standard).toBe('jazz');
    expect(loadStoredNotationStandard()).toBe('jazz');
  });

  it('falls back to jazz when localStorage contains invalid or corrupted data', () => {
    storage.setItem(NOTATION_STORAGE_KEY, '{"standard":"unknown"}');
    expect(loadStoredNotationStandard()).toBe('jazz');

    storage.setItem(NOTATION_STORAGE_KEY, '{broken-json');
    expect(loadStoredNotationStandard()).toBe('jazz');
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
