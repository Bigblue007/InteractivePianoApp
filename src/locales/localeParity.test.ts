import { describe, expect, it } from 'vitest';
import { i18n, resources } from './index';
import {
  LOCALE_NAMESPACES,
  LocalePackSchema,
  type LocaleTree,
} from './localePack.schema';

const PLURAL_SUFFIX_RE = /_(zero|one|two|few|many|other)$/;
const INTERPOLATION_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function flattenLocaleTree(
  tree: LocaleTree,
  prefix = '',
): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      result.set(fullKey, value);
    } else {
      for (const [nestedKey, nestedValue] of flattenLocaleTree(value, fullKey)) {
        result.set(nestedKey, nestedValue);
      }
    }
  }
  return result;
}

function normalizePluralKey(key: string): string {
  return key.replace(PLURAL_SUFFIX_RE, '');
}

function extractPlaceholders(value: string): string[] {
  const matches = new Set<string>();
  INTERPOLATION_RE.lastIndex = 0;
  let match = INTERPOLATION_RE.exec(value);
  while (match !== null) {
    if (match[1]) {
      matches.add(match[1]);
    }
    match = INTERPOLATION_RE.exec(value);
  }
  return Array.from(matches).sort();
}

describe('locale parity & Zod validation (#54)', () => {
  it('validates both cs and en packs against LocalePackSchema', () => {
    expect(() => LocalePackSchema.parse(resources.cs)).not.toThrow();
    expect(() => LocalePackSchema.parse(resources.en)).not.toThrow();
  });

  it('maintains 100% normalized key parity across all namespaces', () => {
    for (const ns of LOCALE_NAMESPACES) {
      const csFlat = flattenLocaleTree(resources.cs[ns]);
      const enFlat = flattenLocaleTree(resources.en[ns]);

      const csNormalized = new Set(Array.from(csFlat.keys(), normalizePluralKey));
      const enNormalized = new Set(Array.from(enFlat.keys(), normalizePluralKey));

      const missingInEn = Array.from(csNormalized).filter((k) => !enNormalized.has(k));
      const missingInCs = Array.from(enNormalized).filter((k) => !csNormalized.has(k));

      expect(missingInEn, `Missing in en/${ns}.json: ${missingInEn.join(', ')}`).toEqual([]);
      expect(missingInCs, `Missing in cs/${ns}.json: ${missingInCs.join(', ')}`).toEqual([]);
    }
  });

  it('defines required CLDR integer plural forms for every pluralized key', () => {
    for (const ns of LOCALE_NAMESPACES) {
      const csFlat = flattenLocaleTree(resources.cs[ns]);
      const enFlat = flattenLocaleTree(resources.en[ns]);

      const pluralBases = new Set<string>();
      for (const key of csFlat.keys()) {
        if (PLURAL_SUFFIX_RE.test(key)) {
          pluralBases.add(normalizePluralKey(key));
        }
      }
      for (const key of enFlat.keys()) {
        if (PLURAL_SUFFIX_RE.test(key)) {
          pluralBases.add(normalizePluralKey(key));
        }
      }

      for (const base of pluralBases) {
        for (const cat of ['one', 'few', 'other'] as const) {
          expect(
            csFlat.has(`${base}_${cat}`),
            `cs/${ns}.json missing plural key ${base}_${cat}`,
          ).toBe(true);
        }
        for (const cat of ['one', 'other'] as const) {
          expect(
            enFlat.has(`${base}_${cat}`),
            `en/${ns}.json missing plural key ${base}_${cat}`,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps interpolation placeholders identical between cs and en', () => {
    for (const ns of LOCALE_NAMESPACES) {
      const csFlat = flattenLocaleTree(resources.cs[ns]);
      const enFlat = flattenLocaleTree(resources.en[ns]);

      const csByBase = new Map<string, Set<string>>();
      const enByBase = new Map<string, Set<string>>();

      for (const [key, value] of csFlat.entries()) {
        const base = normalizePluralKey(key);
        const set = csByBase.get(base) ?? new Set<string>();
        for (const placeholder of extractPlaceholders(value)) {
          set.add(placeholder);
        }
        csByBase.set(base, set);
      }

      for (const [key, value] of enFlat.entries()) {
        const base = normalizePluralKey(key);
        const set = enByBase.get(base) ?? new Set<string>();
        for (const placeholder of extractPlaceholders(value)) {
          set.add(placeholder);
        }
        enByBase.set(base, set);
      }

      for (const [base, csPlaceholders] of csByBase.entries()) {
        const enPlaceholders = enByBase.get(base) ?? new Set<string>();
        expect(
          Array.from(enPlaceholders).sort(),
          `Placeholder mismatch in ${ns}:${base}`,
        ).toEqual(Array.from(csPlaceholders).sort());
      }
    }
  });

  it('resolves CLDR integer plurals accurately via i18next', async () => {
    await i18n.changeLanguage('cs');
    expect(i18n.t('music:chord.notesCount', { count: 0 })).toBe('0 not');
    expect(i18n.t('music:chord.notesCount', { count: 1 })).toBe('1 nota');
    expect(i18n.t('music:chord.notesCount', { count: 2 })).toBe('2 noty');
    expect(i18n.t('music:chord.notesCount', { count: 4 })).toBe('4 noty');
    expect(i18n.t('music:chord.notesCount', { count: 5 })).toBe('5 not');

    await i18n.changeLanguage('en');
    expect(i18n.t('music:chord.notesCount', { count: 0 })).toBe('0 notes');
    expect(i18n.t('music:chord.notesCount', { count: 1 })).toBe('1 note');
    expect(i18n.t('music:chord.notesCount', { count: 2 })).toBe('2 notes');
    expect(i18n.t('music:chord.notesCount', { count: 5 })).toBe('5 notes');
  });
});
