import { ChevronDown, ChevronUp, Copy, RotateCcw } from 'lucide-react';
import { useState } from 'react';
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
const FX_STYLE_OPTIONS: readonly { id: VisualFxStyle; label: string }[] = [
  { id: 'clean', label: 'Čistý' },
  { id: 'subtle', label: 'Jemný' },
  { id: 'rich', label: 'Plný' },
];

const EDITABLE_TOKENS: readonly { key: keyof ThemePalette; label: string }[] = [
  { key: 'bg', label: 'Pozadí scény (bg)' },
  { key: 'surface', label: 'HUD & Boční panel (surface)' },
  { key: 'elevated', label: 'Karty & tlačítka (elevated)' },
  { key: 'border', label: 'Rámečky (border)' },
  { key: 'text', label: 'Hlavní text (text)' },
  { key: 'muted', label: 'Tlumený text (muted)' },
  { key: 'brand', label: 'Značka / akcent (brand)' },
  { key: 'rh', label: 'Pravá ruka (rh)' },
  { key: 'lh', label: 'Levá ruka (lh)' },
  { key: 'wait', label: 'Wait Mode / akord (wait)' },
];

export function AppearanceSection() {
  const theme = useVisualStore((state) => state.theme);
  const visualConfig = useVisualStore((state) => state.visualConfig);
  const [editorOpen, setEditorOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const editMode: ThemeMode = theme.mode;
  const activePalette = theme.palettes[editMode];
  const contrast = evaluatePaletteContrast(activePalette);
  const cssExport = formatThemePreferencesCss(theme);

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
        <h3 className="text-sm font-semibold text-h-text">Vzhled & Klaviatura</h3>
        <p className="mt-0.5 text-h-muted">
          Motiv aplikace, barevné palety a zobrazení klaviatury. Změny se projeví okamžitě
          i pod oknem nastavení.
        </p>
      </div>

      {/* Motiv & palety */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">Motiv aplikace</span>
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
                  {modeOption === 'dark' ? 'Tmavý režim' : 'Světlý režim'}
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
                <div className="mb-2 truncate font-semibold text-h-text">{preset.name}</div>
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

        {/* Sbalitelný pokročilý editor palet */}
        <div className="border-t border-h-border pt-3">
          <button
            type="button"
            aria-expanded={editorOpen}
            onClick={() => setEditorOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 font-medium text-h-text hover:text-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <span>Pokročilý editor palet (10 tokenů & WCAG kontrast)</span>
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
                  <div className="text-h-muted">Kontrast textu (WCAG ≥ 4.5)</div>
                  <div className="mt-0.5 font-mono text-h-text">
                    Text: <strong>{contrast.textOnSurface.toFixed(1)}:1</strong> · Tlumený:{' '}
                    <strong>{contrast.mutedOnSurface.toFixed(1)}:1</strong>
                  </div>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 font-semibold ${
                    contrast.passesWcagAA
                      ? 'border-h-success/40 bg-h-surface text-h-success'
                      : 'border-h-danger/40 bg-h-surface text-h-danger'
                  }`}
                >
                  {contrast.passesWcagAA ? 'AA OK' : 'Nízký'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {EDITABLE_TOKENS.map(({ key, label }) => {
                  const value = activePalette[key];
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-h-border bg-h-bg px-2.5 py-1.5"
                    >
                      <span className="min-w-0 truncate text-h-text">{label}</span>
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
                  <span>Výchozí</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCss()}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copied ? 'Zkopírováno!' : 'Kopírovat CSS'}</span>
                </button>
              </div>

              <pre className="overflow-x-auto rounded-lg border border-h-border bg-h-bg p-2.5 font-mono text-xs leading-snug text-h-muted">
                {cssExport}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Klaviatura & scéna */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="font-semibold text-h-text">Klaviatura & scéna</div>

        <div className="space-y-1.5">
          <div className="text-h-muted">Rozsah klaviatury (počet kláves)</div>
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Počet kláves">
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
            Mimo rozsah
          </span>
          <DropdownSelect
            id="out-of-range-select"
            ariaLabelledBy="settings-out-of-range-label"
            inModal
            value={visualConfig.outOfRangeStrategy}
            options={[
              { value: 'octave-fold', label: 'Skládat oktávy' },
              { value: 'highlight-edge', label: 'Zvýraznit okraj' },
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
          <span className="text-h-text">Popisky kláves (C3, C4…)</span>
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
          <span className="text-h-text">Nápověda QWERTY na klávesách</span>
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
          <span className="text-h-text">Živá notová osnova ve Volné hře</span>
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
          <span className="text-h-muted">Rychlost padajících not</span>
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
          <div className="text-h-muted">Styl vizuálních efektů</div>
          <div className="grid grid-cols-3 gap-1.5">
            {FX_STYLE_OPTIONS.map((option) => {
              const active = visualConfig.fxStyle === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    useVisualStore.getState().updateVisualConfig({ fxStyle: option.id })
                  }
                  className={`h-8 rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    active
                      ? 'border-transparent bg-h-brand font-medium text-h-bg'
                      : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
