import { useAudioStore } from '../../../stores/useAudioStore';
import { SampleManager } from '../../SampleManager/SampleManager';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function AudioSection() {
  const initialized = useAudioStore((state) => state.initialized);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const presets = useAudioStore((state) => state.presets);
  const latencyStats = useAudioStore((state) => state.latencyStats);

  const activePresetName =
    presets.find((preset) => preset.id === activePresetId)?.name ?? activePresetId;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">Audio & Zvukové banky</h3>
        <p className="mt-0.5 text-h-muted">
          Stav zvukového enginu, budoucí výběr výstupního zařízení a správa SF3/SF2 bank.
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">Audio Engine</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              initialized
                ? 'border-h-success/40 bg-h-bg text-h-success'
                : 'border-h-border bg-h-bg text-h-muted'
            }`}
          >
            {initialized ? 'Aktivní · 48 kHz' : 'Neinicializováno'}
          </span>
        </div>
        <div className="text-h-muted">
          Aktivní preset: <strong className="text-h-text">{activePresetName}</strong>
          {latencyStats?.totalEstimatedLatencyMs !== null &&
            latencyStats?.totalEstimatedLatencyMs !== undefined && (
              <>
                {' '}
                · Odhad latence:{' '}
                <strong className="font-mono text-h-text">
                  {latencyStats.totalEstimatedLatencyMs.toFixed(1)} ms
                </strong>
              </>
            )}
        </div>
      </div>

      <PlannedFeatureCard
        title="Výstupní zařízení & audio backend"
        issueTag="Plánováno · budoucí"
        description="Volba výstupního audio zařízení (setSinkId), testovací tón a přepínač backendu Web Audio / napi-rs (ADR-0001)."
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Výstupní audio zařízení (plánováno)"
            disabled
            className="h-8 min-w-[200px] flex-1 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2 text-xs text-h-muted"
          >
            <option>Výchozí systémový výstup</option>
          </select>
          <button
            type="button"
            disabled
            className="h-8 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-muted"
          >
            Otestovat zvuk
          </button>
        </div>
      </PlannedFeatureCard>

      <div className="rounded-xl border border-h-border bg-h-elevated p-4">
        <SampleManager />
      </div>
    </div>
  );
}
