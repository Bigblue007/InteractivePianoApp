import { create } from 'zustand';
import type { StageRenderStats } from '../services/visual/pianoSceneBridge';
import {
  DEFAULT_VISUAL_CONFIG,
  ThemePreferencesSchema,
  VisualConfigSchema,
  createDefaultThemePreferences,
  getThemePresetById,
  parseHexColor,
  parseThemePreferences,
  parseVisualConfig,
  type KeyboardRangePreset,
  type ThemeMode,
  type ThemePalette,
  type ThemePreferences,
  type VisualConfig,
} from '../services/visual/schemas/visualConfig.schema';
import { logger } from '../utils/logger';

export const THEME_STORAGE_KEY = 'harmonia:theme-preferences:v1';
export const VISUAL_CONFIG_STORAGE_KEY = 'harmonia:visual-config:v1';

const THEME_TOKEN_KEYS: readonly (keyof ThemePalette)[] = [
  'bg',
  'surface',
  'elevated',
  'border',
  'text',
  'muted',
  'brand',
  'rh',
  'lh',
  'wait',
  'success',
  'danger',
];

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

function loadThemePreferences(): ThemePreferences {
  const storage = getStorage();
  if (!storage) {
    return createDefaultThemePreferences();
  }
  const raw = storage.getItem(THEME_STORAGE_KEY);
  if (raw === null) {
    return createDefaultThemePreferences();
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = ThemePreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn('useVisualStore', 'Uložené předvolby motivu jsou neplatné, obnovuji výchozí');
      return createDefaultThemePreferences();
    }
    return result.data;
  } catch (error) {
    logger.warn('useVisualStore', 'Nepodařilo se načíst předvolby motivu z localStorage', error);
    return createDefaultThemePreferences();
  }
}

function loadVisualConfig(): VisualConfig {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_VISUAL_CONFIG };
  }
  const raw = storage.getItem(VISUAL_CONFIG_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_VISUAL_CONFIG };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = VisualConfigSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn('useVisualStore', 'Uložená vizuální konfigurace je neplatná, obnovuji výchozí');
      return { ...DEFAULT_VISUAL_CONFIG };
    }
    return result.data;
  } catch (error) {
    logger.warn('useVisualStore', 'Nepodařilo se načíst vizuální konfiguraci z localStorage', error);
    return { ...DEFAULT_VISUAL_CONFIG };
  }
}

function saveToStorage(key: string, value: unknown): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (error) {
    logger.warn('useVisualStore', `Nepodařilo se uložit klíč ${key} do localStorage`, error);
  }
}

export function getActiveThemePalette(preferences: ThemePreferences): ThemePalette {
  return preferences.palettes[preferences.mode];
}

export function applyThemePreferencesToDom(preferences: ThemePreferences): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  root.setAttribute('data-theme', preferences.mode);
  const activePalette = getActiveThemePalette(preferences);
  for (const token of THEME_TOKEN_KEYS) {
    root.style.setProperty(`--h-${token}`, activePalette[token]);
  }
}

function formatPaletteBlock(palette: ThemePalette): string {
  return THEME_TOKEN_KEYS.map((token) => `  --h-${token}: ${palette[token]};`).join('\n');
}

export function formatThemePreferencesCss(preferences: ThemePreferences): string {
  return [
    '/* Harmonia Desktop — Dark Palette */',
    '[data-theme="dark"] {',
    formatPaletteBlock(preferences.palettes.dark),
    '}',
    '',
    '/* Harmonia Desktop — Light Palette */',
    '[data-theme="light"] {',
    formatPaletteBlock(preferences.palettes.light),
    '}',
  ].join('\n');
}

const DEFAULT_RENDER_STATS: StageRenderStats = {
  rendererType: 'unknown',
  fps: 0,
  frameTimeMs: 0,
  activeParticles: 0,
};

interface VisualStoreState {
  theme: ThemePreferences;
  visualConfig: VisualConfig;
  renderStats: StageRenderStats;

  setThemeMode: (mode: ThemeMode) => void;
  toggleThemeMode: () => void;
  applyThemePreset: (presetId: string) => void;
  setPaletteColor: (mode: ThemeMode, token: keyof ThemePalette, hexColor: string) => void;
  resetThemePreferences: () => void;
  updateVisualConfig: (patch: Partial<VisualConfig>) => void;
  setKeyboardRange: (range: KeyboardRangePreset) => void;
  setRenderStats: (stats: StageRenderStats) => void;
  exportThemeCss: () => string;
}

const initialTheme = loadThemePreferences();
const initialVisualConfig = loadVisualConfig();

if (typeof document !== 'undefined') {
  applyThemePreferencesToDom(initialTheme);
}

export const useVisualStore = create<VisualStoreState>((set, get) => ({
  theme: initialTheme,
  visualConfig: initialVisualConfig,
  renderStats: { ...DEFAULT_RENDER_STATS },

  setThemeMode: (mode) => {
    const nextTheme = parseThemePreferences({
      ...get().theme,
      mode,
    });
    applyThemePreferencesToDom(nextTheme);
    saveToStorage(THEME_STORAGE_KEY, nextTheme);
    set({ theme: nextTheme });
  },

  toggleThemeMode: () => {
    const nextMode: ThemeMode = get().theme.mode === 'dark' ? 'light' : 'dark';
    get().setThemeMode(nextMode);
  },

  applyThemePreset: (presetId) => {
    const preset = getThemePresetById(presetId);
    const nextTheme = parseThemePreferences({
      mode: get().theme.mode,
      activePresetId: preset.id,
      palettes: {
        dark: { ...preset.dark },
        light: { ...preset.light },
      },
    });
    applyThemePreferencesToDom(nextTheme);
    saveToStorage(THEME_STORAGE_KEY, nextTheme);
    set({ theme: nextTheme });
  },

  setPaletteColor: (mode, token, hexColor) => {
    const validColor = parseHexColor(hexColor);
    const current = get().theme;
    const nextTheme = parseThemePreferences({
      mode: current.mode,
      activePresetId: 'custom',
      palettes: {
        dark:
          mode === 'dark'
            ? { ...current.palettes.dark, [token]: validColor }
            : { ...current.palettes.dark },
        light:
          mode === 'light'
            ? { ...current.palettes.light, [token]: validColor }
            : { ...current.palettes.light },
      },
    });
    applyThemePreferencesToDom(nextTheme);
    saveToStorage(THEME_STORAGE_KEY, nextTheme);
    set({ theme: nextTheme });
  },

  resetThemePreferences: () => {
    const nextTheme = createDefaultThemePreferences(get().theme.mode);
    applyThemePreferencesToDom(nextTheme);
    saveToStorage(THEME_STORAGE_KEY, nextTheme);
    set({ theme: nextTheme });
  },

  updateVisualConfig: (patch) => {
    const nextConfig = parseVisualConfig({
      ...get().visualConfig,
      ...patch,
    });
    saveToStorage(VISUAL_CONFIG_STORAGE_KEY, nextConfig);
    set({ visualConfig: nextConfig });
  },

  setKeyboardRange: (range) => {
    get().updateVisualConfig({ keyboardRange: range });
  },

  setRenderStats: (stats) => {
    set({
      renderStats: {
        rendererType: stats.rendererType,
        fps: stats.fps,
        frameTimeMs: stats.frameTimeMs,
        activeParticles: stats.activeParticles,
      },
    });
  },

  exportThemeCss: () => formatThemePreferencesCss(get().theme),
}));
