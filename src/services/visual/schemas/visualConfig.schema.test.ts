import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PREFERENCES,
  DEFAULT_THEME_PRESET_ID,
  DEFAULT_VISUAL_CONFIG,
  THEME_PRESETS,
  ThemePaletteSchema,
  ThemePreferencesSchema,
  VisualConfigSchema,
  contrastRatio,
  createDefaultThemePreferences,
  evaluatePaletteContrast,
  getThemePresetById,
  meetsWcagContrast,
  parseHexColor,
  parseThemePalette,
  parseThemePreferences,
  parseVisualConfig,
  relativeLuminance,
} from './visualConfig.schema';

describe('visualConfig.schema — palety a kontrast', () => {
  it('parses valid HEX colors and rejects invalid formats', () => {
    expect(parseHexColor('#1a2B3c')).toBe('#1a2B3c');
    expect(() => parseHexColor('1a2b3c')).toThrow(/Neplatná HEX barva/);
    expect(() => parseHexColor('#fff')).toThrow(/Neplatná HEX barva/);
    expect(() => parseHexColor('#gggggg')).toThrow(/Neplatná HEX barva/);
    expect(() => parseHexColor(123)).toThrow(/Neplatná HEX barva/);
  });

  it('computes relative luminance and WCAG contrast ratios', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(meetsWcagContrast('#ffffff', '#000000')).toBe(true);
    expect(meetsWcagContrast('#ffffff', '#ffffff')).toBe(false);
    expect(meetsWcagContrast('#777777', '#ffffff', 3)).toBe(true);
    expect(() => contrastRatio('invalid', '#ffffff')).toThrow(/Neplatná HEX barva/);
  });

  it('provides 3 original palette pairs with the default eben-slonovina', () => {
    expect(THEME_PRESETS).toHaveLength(3);
    expect(THEME_PRESETS.map((preset) => preset.id)).toEqual([
      'eben-slonovina',
      'nordic-slate',
      'safir-pergamen',
    ]);
    expect(DEFAULT_THEME_PRESET_ID).toBe('eben-slonovina');
    expect(getThemePresetById('nordic-slate').name).toBe('Nordic Slate & Mist');
    expect(() => getThemePresetById('missing')).toThrow(/Neznámý preset palety: missing/);
  });

  it('every preset pair passes WCAG AA for text and muted tokens', () => {
    for (const preset of THEME_PRESETS) {
      const darkReport = evaluatePaletteContrast(preset.dark);
      const lightReport = evaluatePaletteContrast(preset.light);

      expect(darkReport.passesWcagAA, `${preset.id} dark`).toBe(true);
      expect(lightReport.passesWcagAA, `${preset.id} light`).toBe(true);
      expect(darkReport.textOnSurface).toBeGreaterThanOrEqual(7);
      expect(lightReport.textOnSurface).toBeGreaterThanOrEqual(7);
    }
  });

  it('every light preset passes WCAG AA for semantic brand, wait, success, and danger tokens', () => {
    const blendHex = (foreground: string, background: string, alpha: number): string => {
      const channel = (offset: number): string => {
        const fg = parseInt(foreground.slice(offset, offset + 2), 16);
        const bg = parseInt(background.slice(offset, offset + 2), 16);
        return Math.round(fg * alpha + bg * (1 - alpha))
          .toString(16)
          .padStart(2, '0');
      };
      return `#${channel(1)}${channel(3)}${channel(5)}`;
    };

    for (const preset of THEME_PRESETS) {
      const { bg, surface, brand, wait, success, danger } = preset.light;
      expect(contrastRatio(bg, brand), `${preset.id} light brand on bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(bg, wait), `${preset.id} light wait on bg`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(bg, danger), `${preset.id} light danger on bg`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrastRatio(brand, blendHex(brand, bg, 0.15)),
        `${preset.id} light brand on brand/15 over bg`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(success, blendHex(success, bg, 0.2)),
        `${preset.id} light success on success/20 over bg`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(success, blendHex(success, surface, 0.2)),
        `${preset.id} light success on success/20 over surface`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(danger, blendHex(danger, surface, 0.2)),
        `${preset.id} light danger on danger/20 over surface`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('matches the approved default palette colors', () => {
    const preset = getThemePresetById('eben-slonovina');
    expect(preset.dark.bg).toBe('#111317');
    expect(preset.dark.surface).toBe('#181b22');
    expect(preset.light.bg).toBe('#eae6de');
    expect(preset.light.surface).toBe('#f7f4ee');
    expect(contrastRatio(preset.dark.text, preset.dark.surface)).toBeGreaterThan(13);
    expect(contrastRatio(preset.light.text, preset.light.surface)).toBeGreaterThan(14);
    expect(contrastRatio(preset.light.muted, preset.light.surface)).toBeGreaterThan(4.5);
  });

  it('rejects palettes with missing tokens or invalid colors', () => {
    const preset = getThemePresetById('eben-slonovina');
    expect(() =>
      parseThemePalette({ ...preset.dark, bg: undefined }),
    ).toThrow(/Neplatná paleta motivu: bg:/);
    expect(() =>
      parseThemePalette({ ...preset.dark, border: '#12345' }),
    ).toThrow(/Neplatná paleta motivu: border:/);
    expect(ThemePaletteSchema.safeParse({ ...preset.dark, extra: '#ffffff' }).success).toBe(true);
  });

  it('creates and validates default theme preferences', () => {
    expect(ThemePreferencesSchema.safeParse(DEFAULT_THEME_PREFERENCES).success).toBe(true);
    expect(DEFAULT_THEME_PREFERENCES.mode).toBe('dark');
    expect(DEFAULT_THEME_PREFERENCES.activePresetId).toBe('eben-slonovina');

    const light = createDefaultThemePreferences('light', 'safir-pergamen');
    expect(light.mode).toBe('light');
    expect(light.activePresetId).toBe('safir-pergamen');
    expect(light.palettes.dark).toEqual(getThemePresetById('safir-pergamen').dark);
    expect(light.palettes.dark).not.toBe(getThemePresetById('safir-pergamen').dark);
    expect(createDefaultThemePreferences('light', 'safir-pergamen').palettes).not.toBe(
      light.palettes,
    );

    expect(() => createDefaultThemePreferences('dark', 'unknown')).toThrow(
      /Neznámý preset palety: unknown/,
    );
    expect(() =>
      parseThemePreferences({ ...DEFAULT_THEME_PREFERENCES, mode: 'sepia' }),
    ).toThrow(/Neplatné předvolby motivu: mode:/);
    expect(() =>
      parseThemePreferences({ ...DEFAULT_THEME_PREFERENCES, activePresetId: '' }),
    ).toThrow(/Neplatné předvolby motivu: activePresetId:/);
  });
});

describe('visualConfig.schema — vizuální konfigurace', () => {
  it('parses a valid visual config and provides a valid default', () => {
    const parsed = parseVisualConfig({
      showNoteLabels: false,
      showQwertyHints: true,
      fxStyle: 'rich',
      fallingNotesSpeedPxPerSec: 320,
      keyboardRange: 61,
      octaveOffset: -2,
      outOfRangeStrategy: 'highlight-edge',
    });

    expect(parsed.keyboardRange).toBe(61);
    expect(parsed.fxStyle).toBe('rich');
    expect(parsed.showLiveScoreInFreePlay).toBe(false);
    expect(
      parseVisualConfig({
        ...DEFAULT_VISUAL_CONFIG,
        showLiveScoreInFreePlay: true,
      }).showLiveScoreInFreePlay,
    ).toBe(true);
    expect(VisualConfigSchema.safeParse(DEFAULT_VISUAL_CONFIG).success).toBe(true);
    expect(DEFAULT_VISUAL_CONFIG.keyboardRange).toBe(88);
    expect(DEFAULT_VISUAL_CONFIG.showLiveScoreInFreePlay).toBe(false);
  });

  it('accepts every supported keyboard range preset', () => {
    for (const keyboardRange of [25, 49, 61, 88]) {
      expect(
        parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, keyboardRange }).keyboardRange,
      ).toBe(keyboardRange);
    }
    expect(VisualConfigSchema.safeParse({ ...DEFAULT_VISUAL_CONFIG, keyboardRange: 76 }).success).toBe(
      false,
    );
  });

  it('rejects out-of-range values and wrong types', () => {
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, fallingNotesSpeedPxPerSec: 79 }),
    ).toThrow(/Neplatná vizuální konfigurace: fallingNotesSpeedPxPerSec:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, fallingNotesSpeedPxPerSec: 481 }),
    ).toThrow(/Neplatná vizuální konfigurace: fallingNotesSpeedPxPerSec:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, octaveOffset: 4 }),
    ).toThrow(/Neplatná vizuální konfigurace: octaveOffset:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, octaveOffset: 1.5 }),
    ).toThrow(/Neplatná vizuální konfigurace: octaveOffset:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, fxStyle: 'neon' }),
    ).toThrow(/Neplatná vizuální konfigurace: fxStyle:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, outOfRangeStrategy: 'clamp' }),
    ).toThrow(/Neplatná vizuální konfigurace: outOfRangeStrategy:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, showNoteLabels: 'yes' }),
    ).toThrow(/Neplatná vizuální konfigurace: showNoteLabels:/);
    expect(() =>
      parseVisualConfig({ ...DEFAULT_VISUAL_CONFIG, showLiveScoreInFreePlay: 'yes' }),
    ).toThrow(/Neplatná vizuální konfigurace: showLiveScoreInFreePlay:/);
    expect(() => parseVisualConfig(null)).toThrow(/Neplatná vizuální konfigurace:/);
  });
});
