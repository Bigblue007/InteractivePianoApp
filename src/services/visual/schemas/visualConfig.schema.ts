import { z } from 'zod';

export const WCAG_AA_MIN_CONTRAST = 4.5;
export const WCAG_AAA_MIN_CONTRAST = 7;

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, { message: 'Barva musí být ve formátu #RRGGBB' });

export const ThemeModeSchema = z.enum(['dark', 'light']);

export const ThemePaletteSchema = z.object({
  bg: HexColorSchema,
  surface: HexColorSchema,
  elevated: HexColorSchema,
  border: HexColorSchema,
  text: HexColorSchema,
  muted: HexColorSchema,
  brand: HexColorSchema,
  rh: HexColorSchema,
  lh: HexColorSchema,
  wait: HexColorSchema,
  success: HexColorSchema,
  danger: HexColorSchema,
});

export const ThemePreferencesSchema = z.object({
  mode: ThemeModeSchema,
  activePresetId: z.string().min(1).max(64),
  palettes: z.object({
    dark: ThemePaletteSchema,
    light: ThemePaletteSchema,
  }),
});

export const KeyboardRangePresetSchema = z.union([
  z.literal(88),
  z.literal(61),
  z.literal(49),
  z.literal(25),
]);

export const OutOfRangeStrategySchema = z.enum(['highlight-edge', 'octave-fold']);

export const VisualFxStyleSchema = z.enum(['clean', 'subtle', 'rich']);

export const VisualConfigSchema = z.object({
  showNoteLabels: z.boolean(),
  showQwertyHints: z.boolean(),
  showLiveScoreInFreePlay: z.boolean().default(false),
  fxStyle: VisualFxStyleSchema,
  fallingNotesSpeedPxPerSec: z.number().min(80).max(480),
  keyboardRange: KeyboardRangePresetSchema,
  octaveOffset: z.number().int().min(-3).max(3),
  outOfRangeStrategy: OutOfRangeStrategySchema,
});

export const ThemePresetSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  dark: ThemePaletteSchema,
  light: ThemePaletteSchema,
});

export type ThemeMode = z.infer<typeof ThemeModeSchema>;
export type ThemePalette = z.infer<typeof ThemePaletteSchema>;
export type ThemePreferences = z.infer<typeof ThemePreferencesSchema>;
export type KeyboardRangePreset = z.infer<typeof KeyboardRangePresetSchema>;
export type OutOfRangeStrategy = z.infer<typeof OutOfRangeStrategySchema>;
export type VisualFxStyle = z.infer<typeof VisualFxStyleSchema>;
export type VisualConfig = z.infer<typeof VisualConfigSchema>;
export type ThemePreset = z.infer<typeof ThemePresetSchema>;

export function parseHexColor(input: unknown): string {
  const result = HexColorSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná HEX barva: ${details}`);
  }
  return result.data;
}

export function parseThemePalette(input: unknown): ThemePalette {
  const result = ThemePaletteSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná paleta motivu: ${details}`);
  }
  return result.data;
}

export function parseThemePreferences(input: unknown): ThemePreferences {
  const result = ThemePreferencesSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatné předvolby motivu: ${details}`);
  }
  return result.data;
}

export function parseThemePreset(input: unknown): ThemePreset {
  const result = ThemePresetSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatný preset palety: ${details}`);
  }
  return result.data;
}

export function parseVisualConfig(input: unknown): VisualConfig {
  const result = VisualConfigSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná vizuální konfigurace: ${details}`);
  }
  return result.data;
}

function channelToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hexColor: string): number {
  const color = parseHexColor(hexColor);
  const red = channelToLinear(parseInt(color.slice(1, 3), 16));
  const green = channelToLinear(parseInt(color.slice(3, 5), 16));
  const blue = channelToLinear(parseInt(color.slice(5, 7), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagContrast(
  foreground: string,
  background: string,
  minimumRatio: number = WCAG_AA_MIN_CONTRAST,
): boolean {
  return contrastRatio(foreground, background) >= minimumRatio;
}

export interface PaletteContrastReport {
  readonly textOnBackground: number;
  readonly textOnSurface: number;
  readonly mutedOnBackground: number;
  readonly mutedOnSurface: number;
  readonly passesWcagAA: boolean;
}

export function evaluatePaletteContrast(palette: ThemePalette): PaletteContrastReport {
  const textOnBackground = contrastRatio(palette.text, palette.bg);
  const textOnSurface = contrastRatio(palette.text, palette.surface);
  const mutedOnBackground = contrastRatio(palette.muted, palette.bg);
  const mutedOnSurface = contrastRatio(palette.muted, palette.surface);
  return {
    textOnBackground,
    textOnSurface,
    mutedOnBackground,
    mutedOnSurface,
    passesWcagAA:
      meetsWcagContrast(palette.text, palette.bg) &&
      meetsWcagContrast(palette.text, palette.surface) &&
      meetsWcagContrast(palette.muted, palette.bg) &&
      meetsWcagContrast(palette.muted, palette.surface),
  };
}

const rawThemePresets: readonly ThemePreset[] = [
  {
    id: 'eben-slonovina',
    name: 'Konzertní Eben & Slonovina',
    dark: {
      bg: '#111317',
      surface: '#181b22',
      elevated: '#212530',
      border: '#2d3342',
      text: '#f2f0eb',
      muted: '#9ca3b5',
      brand: '#d49b4b',
      rh: '#4f8ef7',
      lh: '#2ea88a',
      wait: '#e5a93b',
      success: '#34c78a',
      danger: '#e85d63',
    },
    light: {
      bg: '#eae6de',
      surface: '#f7f4ee',
      elevated: '#ffffff',
      border: '#dcd6c8',
      text: '#1c1e24',
      muted: '#5c6270',
      brand: '#7b4c12',
      rh: '#2463c4',
      lh: '#1a7f68',
      wait: '#834f0e',
      success: '#125838',
      danger: '#a62630',
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Slate & Mist',
    dark: {
      bg: '#0f1418',
      surface: '#151c22',
      elevated: '#1d262e',
      border: '#2a3742',
      text: '#edf2f4',
      muted: '#a3b1ba',
      brand: '#6fa8b8',
      rh: '#5b9bd5',
      lh: '#4fae9a',
      wait: '#d9a441',
      success: '#43c08c',
      danger: '#e5656b',
    },
    light: {
      bg: '#e8edf0',
      surface: '#f4f7f9',
      elevated: '#ffffff',
      border: '#cfd9df',
      text: '#14202a',
      muted: '#4e5f6c',
      brand: '#1f5663',
      rh: '#2563b8',
      lh: '#1b7f68',
      wait: '#7c4a0d',
      success: '#105736',
      danger: '#a12a34',
    },
  },
  {
    id: 'safir-pergamen',
    name: 'Hluboký Safír & Pergamen',
    dark: {
      bg: '#0d1324',
      surface: '#141c33',
      elevated: '#1c2643',
      border: '#2b3a5e',
      text: '#f1eee6',
      muted: '#a9b0c4',
      brand: '#c98a4b',
      rh: '#5e9cf0',
      lh: '#3fb39a',
      wait: '#e0a43f',
      success: '#38c48a',
      danger: '#e8636b',
    },
    light: {
      bg: '#efe7d6',
      surface: '#f8f2e6',
      elevated: '#fffdf8',
      border: '#dfd2b8',
      text: '#26201a',
      muted: '#6a5d4c',
      brand: '#84343e',
      rh: '#2f62b8',
      lh: '#1f7f69',
      wait: '#7f4d0b',
      success: '#135a38',
      danger: '#9c2935',
    },
  },
];

export const THEME_PRESETS: readonly ThemePreset[] = rawThemePresets.map((preset) =>
  parseThemePreset(preset),
);

export const DEFAULT_THEME_PRESET_ID = 'eben-slonovina';

export function getThemePresetById(id: string): ThemePreset {
  const preset = THEME_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) {
    throw new Error(`Neznámý preset palety: ${id}`);
  }
  return preset;
}

export function createDefaultThemePreferences(
  mode: ThemeMode = 'dark',
  presetId: string = DEFAULT_THEME_PRESET_ID,
): ThemePreferences {
  const preset = getThemePresetById(presetId);
  return parseThemePreferences({
    mode,
    activePresetId: preset.id,
    palettes: {
      dark: { ...preset.dark },
      light: { ...preset.light },
    },
  });
}

export const DEFAULT_THEME_PREFERENCES: ThemePreferences = createDefaultThemePreferences();

export const DEFAULT_VISUAL_CONFIG: VisualConfig = parseVisualConfig({
  showNoteLabels: true,
  showQwertyHints: true,
  showLiveScoreInFreePlay: false,
  fxStyle: 'subtle',
  fallingNotesSpeedPxPerSec: 180,
  keyboardRange: 88,
  octaveOffset: 0,
  outOfRangeStrategy: 'octave-fold',
});
