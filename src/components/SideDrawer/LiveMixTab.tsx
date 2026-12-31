import { RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { DspFxChainConfig } from '../../services/audio/schemas/soundPreset.schema';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { usePracticeStore } from '../../stores/usePracticeStore';
import { useVisualStore } from '../../stores/useVisualStore';

export function LiveMixTab() {
  const { t } = useTranslation('drawer');
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const masterVolume = useAudioStore((state) => state.masterVolume);
  const muted = useAudioStore((state) => state.muted);
  const activePreset = presets.find((preset) => preset.id === activePresetId);
  const isEffectivelyMuted = muted || masterVolume === 0;
  const volumePct = Math.round(masterVolume * 100);
  const displayedVolumePct = isEffectivelyMuted ? 0 : volumePct;

  const fallingNotesSpeedPxPerSec = useVisualStore(
    (state) => state.visualConfig.fallingNotesSpeedPxPerSec,
  );
  const qwertyEnabled = usePracticeStore((state) => state.qwertyConfig.enabled);
  const qwertyOctaveOffset = usePracticeStore((state) => state.qwertyOctaveOffset);

  const [fx, setFx] = useState<DspFxChainConfig | null>(activePreset?.fx ?? null);

  useEffect(() => {
    setFx(activePreset ? structuredClone(activePreset.fx) : null);
  }, [activePreset]);

  const applyFxUpdate = (nextFx: DspFxChainConfig) => {
    setFx(nextFx);
    audioRuntime.updateActiveFx(nextFx);
  };

  const handleResetFx = () => {
    if (!activePreset) {
      return;
    }
    const resetFx = structuredClone(activePreset.fx);
    applyFxUpdate(resetFx);
  };

  return (
    <div className="space-y-4">
      {/* Hlasitost výstupu (Master Volume + Mute) */}
      <div className="space-y-2.5 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-h-text">
            {t('liveMix.masterVolumeTitle')}
          </span>
          <button
            type="button"
            data-testid="live-mix-mute-toggle"
            aria-pressed={isEffectivelyMuted}
            onClick={() => audioRuntime.toggleMute()}
            title={
              isEffectivelyMuted
                ? t('liveMix.unmuteTitle')
                : t('liveMix.muteTitle')
            }
            className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
              isEffectivelyMuted
                ? 'border-transparent bg-h-danger font-semibold text-h-bg'
                : 'border-h-border bg-h-bg text-h-text hover:border-h-brand'
            }`}
          >
            {isEffectivelyMuted ? (
              <VolumeX className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {isEffectivelyMuted ? t('liveMix.muted') : t('liveMix.mute')}
            </span>
          </button>
        </div>

        <label className="flex items-center justify-between gap-2">
          <span className="w-16 text-h-muted">{t('liveMix.masterVolume')}</span>
          <input
            type="range"
            data-testid="master-volume-slider"
            min={0}
            max={150}
            step={5}
            value={displayedVolumePct}
            aria-label={t('liveMix.masterVolumeSliderAria')}
            onChange={(event) =>
              audioRuntime.setMasterVolume(Number(event.target.value) / 100)
            }
            className="flex-1 accent-h-brand"
          />
          <span className="w-12 text-right font-mono tabular-nums text-h-text">
            {displayedVolumePct}%
          </span>
        </label>

        {isEffectivelyMuted && (
          <p className="text-[11px] leading-snug text-h-muted">
            {t('liveMix.mutedHint')}
          </p>
        )}
      </div>

      {/* Live DSP FX Mixer */}
      <div className="space-y-2.5 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-semibold text-h-text">{t('liveMix.title')}</span>
            <span className="ml-2 font-mono text-[11px] text-h-muted">48 kHz</span>
          </div>
          {fx && (
            <button
              type="button"
              onClick={handleResetFx}
              title={t('liveMix.resetFxTitle')}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-h-border bg-h-bg px-2 text-[11px] font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{t('liveMix.resetFx')}</span>
            </button>
          )}
        </div>

        {!fx ? (
          <p className="text-h-muted">{t('liveMix.noPreset')}</p>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-2">
              <span className="w-16 text-h-muted">{t('liveMix.eqLow')}</span>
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
              <span className="w-16 text-h-muted">{t('liveMix.eqMid')}</span>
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
              <span className="w-16 text-h-muted">{t('liveMix.eqHigh')}</span>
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
              <span className="w-16 text-h-muted">{t('liveMix.chorus')}</span>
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
              <span className="w-16 text-h-muted">{t('liveMix.reverb')}</span>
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
              <span className="w-16 text-h-muted">{t('liveMix.decay')}</span>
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
              <span className="text-h-text">
                {t('liveMix.softLimiter', { threshold: fx.limiter.thresholdDb })}
              </span>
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

      {/* Rychlé ovládání při hraní */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="font-semibold text-h-text">{t('liveMix.quickControls')}</div>

        <label className="flex items-center justify-between gap-2">
          <span className="text-h-muted">{t('liveMix.notesSpeed')}</span>
          <input
            type="range"
            min={80}
            max={480}
            step={10}
            value={fallingNotesSpeedPxPerSec}
            onChange={(event) =>
              useVisualStore.getState().updateVisualConfig({
                fallingNotesSpeedPxPerSec: Number(event.target.value),
              })
            }
            className="w-28 accent-h-brand"
          />
          <span className="w-12 text-right font-mono tabular-nums text-h-text">
            {fallingNotesSpeedPxPerSec} px
          </span>
        </label>

        {qwertyEnabled && (
          <div className="flex items-center justify-between gap-2 border-t border-h-border pt-2">
            <span className="text-h-muted">{t('liveMix.qwertyOctave')}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => audioRuntime.shiftQwertyOctave(-1)}
                className="h-6 w-6 rounded border border-h-border bg-h-bg font-mono hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
                aria-label={t('liveMix.octaveDown')}
              >
                −
              </button>
              <span className="w-8 text-center font-mono text-h-text">
                {qwertyOctaveOffset >= 0 ? `+${qwertyOctaveOffset}` : qwertyOctaveOffset}
              </span>
              <button
                type="button"
                onClick={() => audioRuntime.shiftQwertyOctave(1)}
                className="h-6 w-6 rounded border border-h-border bg-h-bg font-mono hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
                aria-label={t('liveMix.octaveUp')}
              >
                +
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Odkaz do Nastavení aplikace */}
      <button
        type="button"
        onClick={() => useAppSettingsStore.getState().openSettings('appearance')}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-h-border bg-h-elevated px-3 py-2.5 text-left font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Settings className="h-4 w-4 flex-shrink-0 text-h-brand" aria-hidden="true" />
          <span className="truncate">{t('liveMix.openSettings')}</span>
        </span>
        <span className="flex-shrink-0 font-mono text-[11px] text-h-muted">Ctrl+,</span>
      </button>
    </div>
  );
}
