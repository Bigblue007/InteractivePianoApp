import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../../services/audio/AudioRuntime';
import { useMIDIStore } from '../../../stores/useMIDIStore';
import { usePracticeStore } from '../../../stores/usePracticeStore';
import { DropdownSelect } from '../../common/DropdownSelect/DropdownSelect';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function MidiInputSection() {
  const { t } = useTranslation(['modals', 'common']);
  const available = useMIDIStore((state) => state.available);
  const inputs = useMIDIStore((state) => state.inputs);
  const selectedInputId = useMIDIStore((state) => state.selectedInputId);
  const midiError = useMIDIStore((state) => state.error);
  const autoConnect = useMIDIStore((state) => state.autoConnect);
  const preferredDeviceName = useMIDIStore((state) => state.preferredDeviceName);
  const qwertyConfig = usePracticeStore((state) => state.qwertyConfig);

  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshMidi = async () => {
    setRefreshing(true);
    try {
      await audioRuntime.initializeMidi();
    } catch {
      // Chyba je uložena v useMIDIStore
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">{t('modals:midiInput.title')}</h3>
        <p className="mt-0.5 text-h-muted">{t('modals:midiInput.subtitle')}</p>
      </div>

      {/* Connected MIDI devices */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">
            {t('modals:midiInput.devicesTitle')}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              !available
                ? 'border-h-danger/40 bg-h-bg text-h-danger'
                : inputs.length > 0 && selectedInputId
                  ? 'border-h-success/40 bg-h-bg text-h-success'
                  : 'border-h-border bg-h-bg text-h-muted'
            }`}
          >
            {!available
              ? t('modals:midiInput.statusUnavailable')
              : inputs.length > 0 && selectedInputId
                ? t('modals:midiInput.statusConnected')
                : t('modals:midiInput.statusDisconnected')}
          </span>
        </div>

        {midiError && (
          <div
            role="alert"
            className="rounded-lg border border-h-danger/40 bg-h-danger/10 px-3 py-2 text-h-danger"
          >
            {midiError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[200px] flex-1">
            <DropdownSelect
              id="settings-midi-input-select"
              ariaLabel={t('modals:midiInput.selectAria')}
              inModal
              disabled={!available || inputs.length === 0}
              value={selectedInputId ?? ''}
              options={[
                {
                  value: '',
                  label:
                    inputs.length === 0
                      ? t('modals:midiInput.noPort')
                      : t('modals:midiInput.noneSelected'),
                },
                ...inputs.map((input) => ({
                  value: input.id,
                  label: input.manufacturer
                    ? `${input.name} (${input.manufacturer})`
                    : input.name,
                })),
              ]}
              onChange={(inputId) =>
                audioRuntime.selectMidiInput(inputId.length > 0 ? inputId : null)
              }
              menuWidthClassName="min-w-[240px]"
              triggerClassName="h-8 w-full rounded-lg border border-h-border bg-h-bg px-2.5 text-xs text-h-text hover:border-h-brand"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshMidi()}
            disabled={!available || refreshing}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-h-border bg-h-bg px-3 font-medium text-h-text transition-colors hover:border-h-brand disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {refreshing ? t('modals:midiInput.searching') : t('common:actions.refresh')}
            </span>
          </button>
        </div>

        <div className="space-y-1.5 border-t border-h-border/70 pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-h-text">
            <input
              type="checkbox"
              data-testid="midi-auto-connect-checkbox"
              checked={autoConnect}
              onChange={(event) => audioRuntime.setMidiAutoConnect(event.target.checked)}
              className="h-4 w-4 accent-h-brand"
            />
            <span>{t('modals:midiInput.autoReconnect')}</span>
          </label>
          <p className="text-h-muted">{t('modals:midiInput.autoReconnectHint')}</p>
          {preferredDeviceName && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-h-muted">
              <span className="truncate">
                {t('modals:midiInput.preferredDeviceLabel')}{' '}
                <strong className="font-medium text-h-text">{preferredDeviceName}</strong>
              </span>
              <button
                type="button"
                onClick={() => useMIDIStore.getState().setPreferredDeviceName(null)}
                className="text-[11px] font-medium text-h-muted underline-offset-2 hover:text-h-text hover:underline focus-visible:outline-2 focus-visible:outline-h-brand"
              >
                {t('modals:midiInput.clearPreferredDevice')}
              </button>
            </div>
          )}
        </div>

        <PlannedFeatureCard
          title={t('modals:midiInput.plannedTitle')}
          issueTag={t('common:planned.badgeFuture')}
          description={t('modals:midiInput.plannedDescription')}
        />
      </div>

      {/* PC keyboard (QWERTY) */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">
            {t('modals:midiInput.qwertyTitle')}
          </span>
          <label className="flex cursor-pointer items-center gap-2 text-h-text">
            <input
              type="checkbox"
              checked={qwertyConfig.enabled}
              onChange={(event) =>
                audioRuntime.setQwertyConfig({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-h-brand"
            />
            <span>{t('modals:midiInput.enabled')}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="block text-h-muted">{t('modals:midiInput.baseOctave')}</span>
            <input
              type="number"
              min={1}
              max={6}
              value={qwertyConfig.baseOctave}
              onChange={(event) => {
                const raw = Number(event.target.value);
                if (Number.isFinite(raw)) {
                  const clamped = Math.min(6, Math.max(1, Math.round(raw)));
                  audioRuntime.setQwertyConfig({ baseOctave: clamped });
                }
              }}
              className="h-8 w-full rounded-lg border border-h-border bg-h-bg px-2.5 font-mono text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-h-muted">{t('modals:midiInput.defaultVelocity')}</span>
            <input
              type="number"
              min={1}
              max={127}
              value={qwertyConfig.defaultVelocity}
              onChange={(event) => {
                const raw = Number(event.target.value);
                if (Number.isFinite(raw)) {
                  const clamped = Math.min(127, Math.max(1, Math.round(raw)));
                  audioRuntime.setQwertyConfig({ defaultVelocity: clamped });
                }
              }}
              className="h-8 w-full rounded-lg border border-h-border bg-h-bg px-2.5 font-mono text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-h-muted">{t('modals:midiInput.shiftBoost')}</span>
            <input
              type="number"
              min={0}
              max={40}
              value={qwertyConfig.shiftVelocityBoost}
              onChange={(event) => {
                const raw = Number(event.target.value);
                if (Number.isFinite(raw)) {
                  const clamped = Math.min(40, Math.max(0, Math.round(raw)));
                  audioRuntime.setQwertyConfig({ shiftVelocityBoost: clamped });
                }
              }}
              className="h-8 w-full rounded-lg border border-h-border bg-h-bg px-2.5 font-mono text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
            />
          </label>
        </div>

        <p className="text-h-muted">{t('modals:midiInput.focusGuardNote')}</p>
      </div>

      <PlannedFeatureCard
        title={t('modals:midiInput.mapping88Title')}
        issueTag={t('common:planned.badgeIssue', { ref: '#34' })}
        description={t('modals:midiInput.mapping88Description')}
      />
    </div>
  );
}
