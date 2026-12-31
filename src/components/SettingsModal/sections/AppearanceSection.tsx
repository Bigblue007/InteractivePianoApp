import { ChevronDown, ChevronUp, Copy, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../../services/audio/AudioRuntime';
import {
  THEME_PRESETS,
  evaluatePaletteContrast,
  type KeyboardRangePreset,
  type OutOfRangeStrategy,
  type ThemeMode,
  type ThemePalette,
  type VisualFxStyle,
} from '../../../services/visual/schemas/visualConfig.schema';
import {
  formatThemePreferencesCss,
  useVisualStore,
} from '../../../stores/useVisualStore';
import { DropdownSelect } from '../../common/DropdownSelect/DropdownSelect';

const RANGE_OPTIONS: readonly KeyboardRangePreset[] = [88, 61, 49, 25];
const FX_STYLE_IDS: readonly VisualFxStyle[] = ['clean', 'subtle', 'rich'];

const EDITABLE_TOKEN_KEYS: readonly (keyof ThemePalette)[] = [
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
];

export function AppearanceSection() {
  const { t } = useTranslation(['modals', 'common', 'music']);
  const theme = useVisualStore((state) => state.theme);
  const visualConfig = useVisualStore((state) => state.visualConfig);
  const [editorOpen, setEditorOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const editMode: ThemeMode = theme.mode;
  const activePalette = theme.palettes[editMode];
  const contrast = evaluatePaletteContrast(activePalette);
  const cssExport = formatThemePreferencesCss(theme);

  const getTokenLabel = (key: keyof ThemePalette): string => {
    switch (key) {
      case 'bg': return t('modals:appearance.tokens.bg');
      case 'surface': return t('modals:appearance.tokens.surface');
      case 'elevated': return t('modals:appearance.tokens.elevated');
      case 'border': return t('modals:appearance.tokens.border');
      case 'text': return t('modals:appearance.tokens.text');
      case 'muted': return t('modals:appearance.tokens.muted');
      case 'brand': return t('modals:appearance.tokens.brand');
      case 'rh': return t('modals:appearance.tokens.rh');
      case 'lh': return t('modals:appearance.tokens.lh');
      case 'wait': return t('modals:appearance.tokens.wait');
      default: return key;
    }
  };

  const getPresetName = (id: string, fallback: string): string => {
    if (id === 'eben-slonovina') return t('music:themePresets.eben-slonovina');
    if (id === 'nordic-slate') return t('music:themePresets.nordic-slate');
    if (id === 'midnight-aurora') return t('music:themePresets.midnight-aurora');
    return fallback;
  };

  const getFxStyleLabel = (id: VisualFxStyle): string => {
    if (id === 'clean') return t('modals:appearance.fxClean');
    if (id === 'subtle') return t('modals:appearance.fxSubtle');
    return t('modals:appearance.fxRich');
  };

  const handleRangeChange = (range: KeyboardRangePreset) => {
    useVisualStore.getState().setKeyboardRange(range);
    audioRuntime.syncKeyboardRange(range);
  };

  const handleCopyCss = async () => {
    try {
      await navigator.clipboard.writeText(cssExport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">{t('modals:appearance.title')}</h3>
        <p className="mt-0.5 text-h-muted">{t('modals:appearance.subtitle')}</p>
      </div>

      {/* Theme & palettes */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">{t('modals:appearance.themeTitle')}</span>
          <div className="flex items-center rounded-lg border border-h-border bg-h-bg p-0.5">
            {(['dark', 'light'] as const).map((modeOption) => {
              const active = editMode === modeOption;
              return (
                <button
                  key={modeOption}
                  type="button"
                  aria-pressed={active}
                  onClick={() => useVisualStore.getState().setThemeMode(modeOption)}
                  className={`rounded-md px-3 py-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    active
                      ? 'bg-h-elevated text-h-text'
                      : 'text-h-muted hover:text-h-text'
                  }`}
                >
                  {modeOption === 'dark'
                    ? t('modals:appearance.darkMode')
                    : t('modals:appearance.lightMode')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {THEME_PRESETS.map((preset) => {
            const active = theme.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => useVisualStore.getState().applyThemePreset(preset.id)}
                className={`rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                  active
                    ? 'border-h-brand bg-h-bg'
                    : 'border-h-border bg-h-bg hover:border-h-brand/60'
                }`}
              >
                <div className="mb-2 truncate font-semibold text-h-text">
                  {getPresetName(preset.id, preset.name)}
                </div>
                <div className="flex items-center gap-1">
                  <span
                    className="h-4 flex-1 rounded-sm border border-black/20"
                    style={{ backgroundColor: preset.dark.bg }}
                  />
                  <span
                    className="h-4 flex-1 rounded-sm border border-black/20"
                    style={{ backgroundColor: preset.dark.brand }}
                  />
                  <span
                    className="h-4 flex-1 rounded-sm border border-black/20"
                    style={{ backgroundColor: preset.light.bg }}
                  />
                  <span
                    className="h-4 flex-1 rounded-sm border border-black/20"
                    style={{ backgroundColor: preset.light.brand }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Collapsible palette editor */}
        <div className="border-t border-h-border pt-3">
          <button
            type="button"
            aria-expanded={editorOpen}
            onClick={() => setEditorOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 font-medium text-h-text hover:text-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <span>{t('modals:appearance.paletteEditorToggle')}</span>
            {editorOpen ? (
              <ChevronUp className="h-4 w-4 flex-shrink-0 text-h-muted" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="h-4 w-4 flex-shrink-0 text-h-muted"
                aria-hidden="true"
              />
            )}
          </button>

          {editorOpen && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-h-border bg-h-bg p-2.5">
                <div>
                  <div className="text-h-muted">{t('modals:appearance.contrastLabel')}</div>
                  <div className="mt-0.5 font-mono text-h-text">
                    {t('modals:appearance.contrastSummary', {
                      text: contrast.textOnSurface.toFixed(1),
                      muted: contrast.mutedOnSurface.toFixed(1),
                    })}
                  </div>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                    contrast.passesWcagAA
                      ? 'border-h-success/40 bg-h-surface text-h-success'
                      : 'border-h-danger/40 bg-h-surface text-h-danger'
                  }`}
                >
                  {contrast.passesWcagAA
                    ? t('modals:appearance.contrastOk')
                    : t('modals:appearance.contrastLow')}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {EDITABLE_TOKEN_KEYS.map((key) => {
                  const value = activePalette[key];
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-h-border bg-h-bg px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate text-h-text">{getTokenLabel(key)}</span>
                      <div className="flex flex-shrink-0 items-center gap-2">
                        <span className="font-mono uppercase text-h-muted">{value}</span>
                        <input
                          type="color"
                          value={value}
                          onChange={(event) =>
                            useVisualStore
                              .getState()
                              .setPaletteColor(editMode, key, event.target.value)
                          }
                          className="h-7 w-9 cursor-pointer rounded-md border border-h-border bg-transparent p-0.5"
                        />
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => useVisualStore.getState().resetThemePreferences()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-bg px-2.5 text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('modals:appearance.resetDefaults')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCss()}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {copied ? t('common:actions.copied') : t('modals:appearance.copyCss')}
                  </span>
                </button>
              </div>

              <pre className="overflow-x-auto rounded-lg border border-h-border bg-h-bg p-2.5 font-mono text-xs leading-snug text-h-muted">
                {cssExport}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Keyboard & stage */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="font-semibold text-h-text">{t('modals:appearance.keyboardTitle')}</div>

        <div className="space-y-1.5">
          <div className="text-h-muted">{t('modals:appearance.keyboardRangeLabel')}</div>
          <div
            className="grid grid-cols-4 gap-1.5"
            role="group"
            aria-label={t('modals:appearance.keyboardRangeAria')}
          >
            {RANGE_OPTIONS.map((range) => {
              const active = visualConfig.keyboardRange === range;
              return (
                <button
                  key={range}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleRangeChange(range)}
                  className={`h-8 rounded-lg border font-mono font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    active
                      ? 'border-transparent bg-h-brand text-h-bg'
                      : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
                  }`}
                >
                  {range}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id="settings-out-of-range-label" className="text-h-muted">
            {t('modals:appearance.outOfRangeLabel')}
          </span>
          <DropdownSelect
            id="out-of-range-select"
            ariaLabelledBy="settings-out-of-range-label"
            inModal
            value={visualConfig.outOfRangeStrategy}
            options={[
              { value: 'octave-fold', label: t('modals:appearance.outOfRangeFold') },
              { value: 'highlight-edge', label: t('modals:appearance.outOfRangeEdge') },
            ]}
            onChange={(nextValue) =>
              useVisualStore.getState().updateVisualConfig({
                outOfRangeStrategy: nextValue as OutOfRangeStrategy,
              })
            }
            menuAlign="right"
            menuWidthClassName="min-w-[165px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2.5 text-xs text-h-text hover:border-h-brand"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2">
          <span className="text-h-text">{t('modals:appearance.showNoteLabels')}</span>
          <input
            type="checkbox"
            checked={visualConfig.showNoteLabels}
            onChange={(event) =>
              useVisualStore
                .getState()
                .updateVisualConfig({ showNoteLabels: event.target.checked })
            }
            className="h-4 w-4 accent-h-brand"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2">
          <span className="text-h-text">{t('modals:appearance.showQwertyHints')}</span>
          <input
            type="checkbox"
            checked={visualConfig.showQwertyHints}
            onChange={(event) =>
              useVisualStore
                .getState()
                .updateVisualConfig({ showQwertyHints: event.target.checked })
            }
            className="h-4 w-4 accent-h-brand"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2">
          <span className="text-h-text">{t('modals:appearance.showLiveScore')}</span>
          <input
            type="checkbox"
            checked={visualConfig.showLiveScoreInFreePlay}
            onChange={(event) =>
              useVisualStore
                .getState()
                .updateVisualConfig({ showLiveScoreInFreePlay: event.target.checked })
            }
            className="h-4 w-4 accent-h-brand"
          />
        </label>

        <label className="flex items-center justify-between gap-2">
          <span className="text-h-muted">{t('modals:appearance.fallingNotesSpeed')}</span>
          <input
            type="range"
            min={80}
            max={480}
            step={10}
            value={visualConfig.fallingNotesSpeedPxPerSec}
            onChange={(event) =>
              useVisualStore.getState().updateVisualConfig({
                fallingNotesSpeedPxPerSec: Number(event.target.value),
              })
            }
            className="w-36 accent-h-brand"
          />
          <span className="w-12 text-right font-mono tabular-nums text-h-text">
            {visualConfig.fallingNotesSpeedPxPerSec} px
          </span>
        </label>

        <div className="space-y-1.5">
          <div className="text-h-muted">{t('modals:appearance.fxStyleLabel')}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {FX_STYLE_IDS.map((styleId) => {
              const active = visualConfig.fxStyle === styleId;
              return (
                <button
                  key={styleId}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    useVisualStore.getState().updateVisualConfig({ fxStyle: styleId })
                  }
                  className={`h-8 rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    active
                      ? 'border-transparent bg-h-brand font-medium text-h-bg'
                      : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
                  }`}
                >
                  {getFxStyleLabel(styleId)}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
