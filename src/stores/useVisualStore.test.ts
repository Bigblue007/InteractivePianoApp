import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_PRESET_ID,
  THEME_PRESETS,
} from '../services/visual/schemas/visualConfig.schema';
import {
  formatThemePreferencesCss,
  getActiveThemePalette,
  useVisualStore,
} from './useVisualStore';

describe('useVisualStore', () => {
  beforeEach(() => {
    useVisualStore.getState().resetThemePreferences();
    useVisualStore.getState().setThemeMode('dark');
    useVisualStore.getState().updateVisualConfig({
      showNoteLabels: true,
      showQwertyHints: true,
      showLiveScoreInFreePlay: false,
      fxStyle: 'subtle',
      fallingNotesSpeedPxPerSec: 180,
      keyboardRange: 88,
      octaveOffset: 0,
      outOfRangeStrategy: 'octave-fold',
    });
  });

  it('toggles dark/light theme mode and resolves active palette', () => {
    const initial = useVisualStore.getState().theme;
    expect(initial.mode).toBe('dark');
    expect(initial.activePresetId).toBe(DEFAULT_THEME_PRESET_ID);
    expect(getActiveThemePalette(initial).bg).toBe(initial.palettes.dark.bg);

    useVisualStore.getState().toggleThemeMode();
    const afterToggle = useVisualStore.getState().theme;
    expect(afterToggle.mode).toBe('light');
    expect(getActiveThemePalette(afterToggle).bg).toBe(afterToggle.palettes.light.bg);
  });

  it('applies theme presets and custom palette colors with fail-fast hex validation', () => {
    const preset = THEME_PRESETS.find((item) => item.id === 'nordic-slate');
    expect(preset).toBeDefined();

    useVisualStore.getState().applyThemePreset('nordic-slate');
    expect(useVisualStore.getState().theme.activePresetId).toBe('nordic-slate');
    expect(useVisualStore.getState().theme.palettes.dark.brand).toBe(preset?.dark.brand);

    useVisualStore.getState().setPaletteColor('dark', 'brand', '#12ab34');
    const updated = useVisualStore.getState().theme;
    expect(updated.activePresetId).toBe('custom');
    expect(updated.palettes.dark.brand).toBe('#12ab34');

    expect(() =>
      useVisualStore.getState().setPaletteColor('dark', 'brand', 'not-a-color'),
    ).toThrow();
  });

  it('updates visual config with Zod validation and exports CSS variables for both palettes', () => {
    useVisualStore.getState().setKeyboardRange(61);
    useVisualStore.getState().updateVisualConfig({
      fxStyle: 'rich',
      fallingNotesSpeedPxPerSec: 260,
      showLiveScoreInFreePlay: true,
    });

    const config = useVisualStore.getState().visualConfig;
    expect(config.keyboardRange).toBe(61);
    expect(config.fxStyle).toBe('rich');
    expect(config.fallingNotesSpeedPxPerSec).toBe(260);
    expect(config.showLiveScoreInFreePlay).toBe(true);

    expect(() =>
      useVisualStore.getState().updateVisualConfig({ fallingNotesSpeedPxPerSec: 9999 }),
    ).toThrow();

    const css = formatThemePreferencesCss(useVisualStore.getState().theme);
    expect(css).toContain('[data-theme="dark"]');
    expect(css).toContain('[data-theme="light"]');
    expect(css).toContain('--h-brand:');
  });
});
