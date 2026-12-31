import { useEffect, useState } from 'react';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { DspFxChainConfig } from '../../services/audio/schemas/soundPreset.schema';
import { useAudioStore } from '../../stores/useAudioStore';
import { usePracticeStore } from '../../stores/usePracticeStore';
import { useVisualStore } from '../../stores/useVisualStore';
import type {
  KeyboardRangePreset,
  OutOfRangeStrategy,
  VisualFxStyle,
} from '../../services/visual/schemas/visualConfig.schema';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';
import { NotationSelector } from '../NotationSelector/NotationSelector';

const RANGE_OPTIONS: readonly KeyboardRangePreset[] = [88, 61, 49, 25];
const FX_STYLE_OPTIONS: readonly { id: VisualFxStyle; label: string }[] = [
  { id: 'clean', label: 'Čistý' },
  { id: 'subtle', label: 'Jemný' },
  { id: 'rich', label: 'Plný' },
];

export function DspStageTab() {
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const activePreset = presets.find((preset) => preset.id === activePresetId);

  const visualConfig = useVisualStore((state) => state.visualConfig);
  const qwertyConfig = usePracticeStore((state) => state.qwertyConfig);
  const qwertyOctaveOffset = usePracticeStore((state) => state.qwertyOctaveOffset);

  const [fx, setFx] = useState<DspFxChainConfig | null>(activePreset?.fx ?? null);

  useEffect(() => {
    setFx(activePreset ? structuredClone(activePreset.fx) : null);
  }, [activePreset]);

  const applyFxUpdate = (nextFx: DspFxChainConfig) => {
    setFx(nextFx);
    audioRuntime.updateActiveFx(nextFx);
  };

  const handleRangeChange = (range: KeyboardRangePreset) => {
    useVisualStore.getState().setKeyboardRange(range);
    audioRuntime.syncKeyboardRange(range);
  };

  return (
    <div className="space-y-4">
      {/* Live DSP FX Mixer */}
      <div className="space-y-2.5 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-h-text">Live DSP FX Mixer</span>
          <span className="font-mono text-h-muted">48 kHz</span>
        </div>

        {!fx ? (
          <p className="text-h-muted">Vyberte aktivní zvukový preset pro úpravu efektů.</p>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">EQ Basy</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eq.lowGainDb}
                onChange={(event) =>
                  applyFxUpdate({
                    ...fx,
                    eq: { ...fx.eq, enabled: true, lowGainDb: Number(event.target.value) },
                  })
                }
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {fx.eq.lowGainDb > 0 ? `+${fx.eq.lowGainDb}` : fx.eq.lowGainDb} dB
              </span>
            </label>

            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">EQ Středy</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eq.midGainDb}
                onChange={(event) =>
                  applyFxUpdate({
                    ...fx,
                    eq: { ...fx.eq, enabled: true, midGainDb: Number(event.target.value) },
                  })
                }
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {fx.eq.midGainDb > 0 ? `+${fx.eq.midGainDb}` : fx.eq.midGainDb} dB
              </span>
            </label>

            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">EQ Výšky</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={fx.eq.highGainDb}
                onChange={(event) =>
                  applyFxUpdate({
                    ...fx,
                    eq: { ...fx.eq, enabled: true, highGainDb: Number(event.target.value) },
                  })
                }
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {fx.eq.highGainDb > 0 ? `+${fx.eq.highGainDb}` : fx.eq.highGainDb} dB
              </span>
            </label>

            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">Chorus</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(fx.chorus.mix * 100)}
                onChange={(event) => {
                  const mix = Number(event.target.value) / 100;
                  applyFxUpdate({
                    ...fx,
                    chorus: { ...fx.chorus, enabled: mix > 0, mix },
                  });
                }}
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {Math.round(fx.chorus.mix * 100)}%
              </span>
            </label>

            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">Reverb</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(fx.reverb.mix * 100)}
                onChange={(event) => {
                  const mix = Number(event.target.value) / 100;
                  applyFxUpdate({
                    ...fx,
                    reverb: { ...fx.reverb, enabled: mix > 0, mix },
                  });
                }}
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {Math.round(fx.reverb.mix * 100)}%
              </span>
            </label>

            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">Dozvuk</span>
              <input
                type="range"
                min={0.3}
                max={6.0}
                step={0.1}
                value={fx.reverb.decaySec}
                onChange={(event) =>
                  applyFxUpdate({
                    ...fx,
                    reverb: { ...fx.reverb, decaySec: Number(event.target.value) },
                  })
                }
                className="flex-1 accent-h-brand"
              />
              <span className="w-12 text-right font-mono tabular-nums text-h-text">
                {fx.reverb.decaySec.toFixed(1)} s
              </span>
            </label>

            <label className="flex cursor-pointer items-center justify-between border-t border-h-border pt-2">
              <span className="text-h-text">Soft Limiter ({fx.limiter.thresholdDb} dB)</span>
              <input
                type="checkbox"
                checked={fx.limiter.enabled}
                onChange={(event) =>
                  applyFxUpdate({
                    ...fx,
                    limiter: { ...fx.limiter, enabled: event.target.checked },
                  })
                }
                className="h-4 w-4 accent-h-brand"
              />
            </label>
          </div>
        )}
      </div>

      {/* Nastavení scény, vstupů & notace */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="font-semibold text-h-text">Nastavení scény, vstupů & notace</div>

        <div className="border-b border-h-border pb-2.5">
          <NotationSelector />
        </div>

        <label className="flex cursor-pointer items-center justify-between">
          <span>Živá notová osnova ve Volné hře</span>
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

        <div className="space-y-1.5">
          <div className="text-h-muted">Rozsah klaviatury (počet kláves)</div>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Počet kláves">
            {RANGE_OPTIONS.map((range) => {
              const active = visualConfig.keyboardRange === range;
              return (
                <button
                  key={range}
                  type="button"
                  onClick={() => handleRangeChange(range)}
                  className={`h-7 rounded-md border font-mono font-medium transition-colors ${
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

        <div className="flex items-center justify-between gap-2">
          <span id="out-of-range-label" className="text-h-muted">
            Mimo rozsah
          </span>
          <DropdownSelect
            id="out-of-range-select"
            ariaLabelledBy="out-of-range-label"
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
            menuWidthClassName="min-w-[155px]"
            triggerClassName="h-7 rounded-md border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between">
          <span>Popisky kláves (C3, C4…)</span>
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

        <label className="flex cursor-pointer items-center justify-between">
          <span>Nápověda QWERTY na klávesách</span>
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

        <div className="flex items-center justify-between gap-2 border-t border-h-border pt-2">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={qwertyConfig.enabled}
              onChange={(event) =>
                audioRuntime.setQwertyConfig({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-h-brand"
            />
            <span>QWERTY vstup</span>
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => audioRuntime.shiftQwertyOctave(-1)}
              className="h-6 w-6 rounded border border-h-border bg-h-bg font-mono hover:border-h-brand"
              aria-label="Nižší oktáva"
            >
              −
            </button>
            <span className="w-8 text-center font-mono text-h-muted">
              {qwertyOctaveOffset >= 0 ? `+${qwertyOctaveOffset}` : qwertyOctaveOffset}
            </span>
            <button
              type="button"
              onClick={() => audioRuntime.shiftQwertyOctave(1)}
              className="h-6 w-6 rounded border border-h-border bg-h-bg font-mono hover:border-h-brand"
              aria-label="Vyšší oktáva"
            >
              +
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between gap-2">
          <span className="text-h-muted">Rychlost not</span>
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
            className="w-28 accent-h-brand"
          />
          <span className="w-12 text-right font-mono tabular-nums text-h-text">
            {visualConfig.fallingNotesSpeedPxPerSec} px
          </span>
        </label>

        <div className="space-y-1.5">
          <div className="text-h-muted">Styl vizuálních efektů</div>
          <div className="grid grid-cols-3 gap-1">
            {FX_STYLE_OPTIONS.map((option) => {
              const active = visualConfig.fxStyle === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() =>
                    useVisualStore.getState().updateVisualConfig({ fxStyle: option.id })
                  }
                  className={`h-7 rounded-md border transition-colors ${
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
