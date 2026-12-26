import { useState } from 'react';
import { Copy, RotateCcw } from 'lucide-react';
import {
  THEME_PRESETS,
  evaluatePaletteContrast,
  type ThemeMode,
  type ThemePalette,
} from '../../services/visual/schemas/visualConfig.schema';
import {
  formatThemePreferencesCss,
  useVisualStore,
} from '../../stores/useVisualStore';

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

export function PaletteEditorTab() {
  const theme = useVisualStore((state) => state.theme);
  const [copied, setCopied] = useState(false);

  const editMode: ThemeMode = theme.mode;
  const activePalette = theme.palettes[editMode];
  const contrast = evaluatePaletteContrast(activePalette);
  const cssExport = formatThemePreferencesCss(theme);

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
    <div className="space-y-3">
      <div className="space-y-1">
        <div className="font-semibold text-h-text">Moje palety (Tmavý & Světlý)</div>
        <p className="leading-relaxed text-h-muted">
          Upravte si libovolnou barvu níže — změna se okamžitě projeví v celém UI, na
          klaviatuře i v notách.
        </p>
      </div>

      {/* Výběr výchozího páru */}
      <div className="space-y-1.5">
        <div className="text-h-muted">Originální výchozí páry</div>
        <div className="space-y-1.5">
          {THEME_PRESETS.map((preset) => {
            const active = theme.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => useVisualStore.getState().applyThemePreset(preset.id)}
                className={`w-full rounded-xl border p-2 text-left transition-colors ${
                  active
                    ? 'border-h-brand bg-h-elevated'
                    : 'border-h-border bg-h-elevated hover:border-h-brand/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-h-text truncate">{preset.name}</span>
                  <div className="flex flex-shrink-0 items-center gap-0.5">
                    <span
                      className="h-3 w-3 rounded-sm border border-black/20"
                      style={{ backgroundColor: preset.dark.bg }}
                    />
                    <span
                      className="h-3 w-3 rounded-sm border border-black/20"
                      style={{ backgroundColor: preset.dark.brand }}
                    />
                    <span
                      className="h-3 w-3 rounded-sm border border-black/20"
                      style={{ backgroundColor: preset.light.bg }}
                    />
                    <span
                      className="h-3 w-3 rounded-sm border border-black/20"
                      style={{ backgroundColor: preset.light.brand }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Přepínač editovaného režimu */}
      <div className="flex items-center rounded-lg border border-h-border bg-h-bg p-0.5">
        {(['dark', 'light'] as const).map((modeOption) => {
          const active = editMode === modeOption;
          return (
            <button
              key={modeOption}
              type="button"
              onClick={() => useVisualStore.getState().setThemeMode(modeOption)}
              className={`flex-1 rounded-md py-1.5 font-medium transition-colors ${
                active ? 'bg-h-elevated text-h-text' : 'text-h-muted hover:text-h-text'
              }`}
            >
              {modeOption === 'dark' ? 'Tmavý režim' : 'Světlý režim'}
            </button>
          );
        })}
      </div>

      {/* WCAG kontrast */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-h-border bg-h-elevated p-2.5">
        <div>
          <div className="text-h-muted">Kontrast textu (WCAG ≥ 4.5)</div>
          <div className="mt-0.5 font-mono text-h-text">
            Text: <strong>{contrast.textOnSurface.toFixed(1)}:1</strong> · Tlumený:{' '}
            <strong>{contrast.mutedOnSurface.toFixed(1)}:1</strong>
          </div>
        </div>
        <span
          className={`rounded-md px-2 py-0.5 font-semibold ${
            contrast.passesWcagAA
              ? 'bg-h-success/20 text-h-success'
              : 'bg-h-danger/20 text-h-danger'
          }`}
        >
          {contrast.passesWcagAA ? 'AA OK' : 'Nízký'}
        </span>
      </div>

      {/* Color pickery */}
      <div className="space-y-1.5">
        {EDITABLE_TOKENS.map(({ key, label }) => {
          const value = activePalette[key];
          return (
            <label
              key={key}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-h-border bg-h-elevated px-2.5 py-1.5"
            >
              <span className="truncate text-h-text">{label}</span>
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

      {/* Akce */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => useVisualStore.getState().resetThemePreferences()}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-h-border bg-h-elevated px-2.5 text-h-text hover:border-h-brand"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Výchozí</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopyCss()}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copied ? 'Zkopírováno!' : 'Kopírovat CSS'}</span>
        </button>
      </div>

      <pre className="overflow-x-auto rounded-lg border border-h-border bg-h-elevated p-2 font-mono text-xs leading-snug text-h-muted">
        {cssExport}
      </pre>
    </div>
  );
}
