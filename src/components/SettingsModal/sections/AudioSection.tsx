import { useTranslation } from 'react-i18next';
import { useAudioStore } from '../../../stores/useAudioStore';
import { SampleManager } from '../../SampleManager/SampleManager';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function AudioSection() {
  const { t } = useTranslation(['modals', 'common']);
  const initialized = useAudioStore((state) => state.initialized);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const presets = useAudioStore((state) => state.presets);
  const latencyStats = useAudioStore((state) => state.latencyStats);

  const activePresetName =
    presets.find((preset) => preset.id === activePresetId)?.name ?? activePresetId;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">{t('modals:audio.title')}</h3>
        <p className="mt-0.5 text-h-muted">{t('modals:audio.subtitle')}</p>
      </div>

      <div className="space-y-2 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">{t('modals:audio.engineTitle')}</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              initialized
                ? 'border-h-success/40 bg-h-bg text-h-success'
                : 'border-h-border bg-h-bg text-h-muted'
            }`}
          >
            {initialized
              ? t('modals:audio.statusActive')
              : t('modals:audio.statusUninitialized')}
          </span>
        </div>
        <div className="text-h-muted">
          {t('modals:audio.activePreset')}{' '}
          <strong className="text-h-text">{activePresetName}</strong>
          {latencyStats?.totalEstimatedLatencyMs !== null &&
            latencyStats?.totalEstimatedLatencyMs !== undefined && (
              <>
                {' '}
                · {t('modals:audio.latencyEstimate')}{' '}
                <strong className="font-mono text-h-text">
                  {latencyStats.totalEstimatedLatencyMs.toFixed(1)} ms
                </strong>
              </>
            )}
        </div>
      </div>

      <PlannedFeatureCard
        title={t('modals:audio.outputTitle')}
        issueTag={t('common:planned.badgeFuture')}
        description={t('modals:audio.outputDescription')}
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('modals:audio.outputAria')}
            disabled
            className="h-8 min-w-[200px] flex-1 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2 text-xs text-h-muted"
          >
            <option>{t('modals:audio.outputDefault')}</option>
          </select>
          <button
            type="button"
            disabled
            className="h-8 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-muted"
          >
            {t('modals:audio.testSound')}
          </button>
        </div>
      </PlannedFeatureCard>

      <div className="rounded-xl border border-h-border bg-h-elevated p-4">
        <SampleManager />
      </div>
    </div>
  );
}
