import { describe, expect, it } from 'vitest';
import { MAIN_STRINGS, resolveMainLocale } from './mainStrings';

describe('mainStrings (#54)', () => {
  it('maps Czech and Slovak OS locales to cs and others to en', () => {
    expect(resolveMainLocale('cs-CZ')).toBe('cs');
    expect(resolveMainLocale('cs')).toBe('cs');
    expect(resolveMainLocale('sk-SK')).toBe('cs');
    expect(resolveMainLocale('sk')).toBe('cs');
    expect(resolveMainLocale('en-US')).toBe('en');
    expect(resolveMainLocale('de-DE')).toBe('en');
    expect(resolveMainLocale(undefined)).toBe('en');
    expect(resolveMainLocale('')).toBe('en');
  });

  it('provides non-empty dialog strings for both supported locales', () => {
    expect(MAIN_STRINGS.cs.importSoundFontTitle.length).toBeGreaterThan(0);
    expect(MAIN_STRINGS.en.importSoundFontTitle.length).toBeGreaterThan(0);
    expect(MAIN_STRINGS.cs.soundFontFilterName).toBe('SoundFont / DLS');
    expect(MAIN_STRINGS.en.soundFontFilterName).toBe('SoundFont / DLS');
    expect(MAIN_STRINGS.cs.importSoundFontTitle).not.toBe(
      MAIN_STRINGS.en.importSoundFontTitle,
    );
  });
});
