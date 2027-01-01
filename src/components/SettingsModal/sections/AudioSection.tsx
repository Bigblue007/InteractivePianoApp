import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../../services/audio/AudioRuntime';
import type {
  AudioBackendPreference,
  NativeBufferFrames,
  NativeSampleRate,
  NativeShareMode,
} from '../../../services/audio/schemas/nativeAudio.schema';
import { useAudioStore } from '../../../stores/useAudioStore';
import {
  DropdownSelect,
  type DropdownSelectOption,
} from '../../common/DropdownSelect/DropdownSelect';
import { SampleManager } from '../../SampleManager/SampleManager';

const DEFAULT_DEVICE_OPTION_VALUE = '__default__';
const BUFFER_OPTIONS: readonly NativeBufferFrames[] = [64, 128, 256, 512, 1024];
const SAMPLE_RATE_OPTIONS: readonly NativeSampleRate[] = [48000, 44100];

export function AudioSection() {
  const { t } = useTranslation(['modals', 'common']);
  const initialized = useAudioStore((state) => state.initialized);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const presets = useAudioStore((state) => state.presets);
  const latencyStats = useAudioStore((state) => state.latencyStats);
  const nativeAvailability = useAudioStore((state) => state.nativeAvailability);
  const nativeConfig = useAudioStore((state) => state.nativeConfig);
  const activeBackend = useAudioStore((state) => state.activeBackend);
  const nativeFallbackReason = useAudioStore((state) => state.nativeFallbackReason);
  const nativeOutputDevices = useAudioStore((state) => state.nativeOutputDevices);
  const switchingBackend = useAudioStore((state) => state.switchingBackend);
  const audioError = useAudioStore((state) => state.error);

  useEffect(() => {
    void audioRuntime.probeNativeAudioAvailability().then((availability) => {
      if (availability.available) {
        void audioRuntime.refreshNativeAudioDevices();
      }
    });
  }, []);

  const activePresetName =
    presets.find((preset) => preset.id === activePresetId)?.name ?? activePresetId;

  const isNativeAvailable = nativeAvailability?.available === true;
  const activeSampleRate = latencyStats?.sampleRate ?? nativeConfig.sampleRate;
  const activeBackendLabel =
    activeBackend === 'native-napi-rs'
      ? t('modals:audio.backendNative')
      : t('modals:audio.backendWebAudio');

  const backendOptions = useMemo<DropdownSelectOption[]>(
    () => [
      {
        value: 'native-napi-rs',
        label: t('modals:audio.backendNative'),
        disabled: !isNativeAvailable,
      },
      {
        value: 'webaudio-spessasynth',
        label: t('modals:audio.backendWebAudio'),
      },
    ],
    [isNativeAvailable, t],
  );

  const deviceOptions = useMemo<DropdownSelectOption[]>(() => {
    const items: DropdownSelectOption[] = [
      {
        value: DEFAULT_DEVICE_OPTION_VALUE,
        label: t('modals:audio.outputDefault'),
      },
    ];
    for (const dev of nativeOutputDevices) {
      items.push({
        value: dev.id,
        label: dev.isDefault ? `${dev.name} ★` : dev.name,
      });
    }
    return items;
  }, [nativeOutputDevices, t]);

  const bufferOptions = useMemo<DropdownSelectOption[]>(
    () =>
      BUFFER_OPTIONS.map((frames) => ({
        value: String(frames),
        label: t('modals:audio.bufferOption', {
          frames,
          ms: ((frames / nativeConfig.sampleRate) * 1000).toFixed(1),
        }),
      })),
    [nativeConfig.sampleRate, t],
  );

  const sampleRateOptions = useMemo<DropdownSelectOption[]>(
    () =>
      SAMPLE_RATE_OPTIONS.map((sr) => ({
        value: String(sr),
        label: `${String(sr)} Hz`,
      })),
    [],
  );

  const handleBackendChange = useCallback((value: string) => {
    const backend = value as AudioBackendPreference;
    void audioRuntime.updateNativeAudioConfig({ backend }).catch(() => {
      // Error surfaced via store state
    });
  }, []);

  const handleDeviceChange = useCallback((value: string) => {
    const deviceId = value === DEFAULT_DEVICE_OPTION_VALUE ? null : value;
    void audioRuntime.updateNativeAudioConfig({ deviceId }).catch(() => {
      // Error surfaced via store state
    });
  }, []);

  const handleShareModeChange = useCallback((shareMode: NativeShareMode) => {
    void audioRuntime.updateNativeAudioConfig({ shareMode }).catch(() => {
      // Error surfaced via store state
    });
  }, []);

  const handleBufferChange = useCallback((value: string) => {
    const parsed = Number(value) as NativeBufferFrames;
    void audioRuntime.updateNativeAudioConfig({ bufferFrames: parsed }).catch(() => {
      // Error surfaced via store state
    });
  }, []);

  const handleSampleRateChange = useCallback((value: string) => {
    const parsed = Number(value) as NativeSampleRate;
    void audioRuntime.updateNativeAudioConfig({ sampleRate: parsed }).catch(() => {
      // Error surfaced via store state
    });
  }, []);

  const handleRefreshDevices = useCallback(() => {
    void audioRuntime.refreshNativeAudioDevices();
  }, []);

  const handleTestTone = useCallback(() => {
    if (!initialized) {
      void audioRuntime.initializeAudio().then((ok) => {
        if (ok) {
          audioRuntime.playTestTone();
        }
      });
      return;
    }
    audioRuntime.playTestTone();
  }, [initialized]);

  const showNativeControls =
    isNativeAvailable && nativeConfig.backend === 'native-napi-rs';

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
            {switchingBackend
              ? t('modals:audio.applying')
              : initialized
                ? t('modals:audio.statusActive', { sampleRate: activeSampleRate })
                : t('modals:audio.statusUninitialized')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-h-muted">
          <span>
            {t('modals:audio.activeBackend')}{' '}
            <strong className="text-h-text">{activeBackendLabel}</strong>
          </span>
          <span>
            · {t('modals:audio.activePreset')}{' '}
            <strong className="text-h-text">{activePresetName}</strong>
          </span>
          {latencyStats?.totalEstimatedLatencyMs !== null &&
            latencyStats?.totalEstimatedLatencyMs !== undefined && (
              <span>
                · {t('modals:audio.latencyEstimate')}{' '}
                <strong className="font-mono text-h-text">
                  {latencyStats.totalEstimatedLatencyMs.toFixed(1)} ms
                </strong>
              </span>
            )}
        </div>
        {latencyStats?.driverName && (
          <div className="truncate font-mono text-[11px] text-h-muted">
            {latencyStats.driverName}
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div>
          <h4 className="font-semibold text-h-text">{t('modals:audio.outputTitle')}</h4>
          <p className="mt-0.5 text-h-muted">{t('modals:audio.outputDescription')}</p>
        </div>

        {nativeAvailability && !nativeAvailability.available && (
          <p className="rounded-lg border border-h-border bg-h-bg px-3 py-2 text-h-muted">
            {t('modals:audio.nativeUnavailable', {
              reason: nativeAvailability.reason ?? nativeAvailability.platform,
            })}
          </p>
        )}

        {nativeFallbackReason && isNativeAvailable && (
          <p
            role="status"
            className="rounded-lg border border-h-wait/40 bg-h-bg px-3 py-2 text-h-wait"
          >
            {t('modals:audio.fallbackNotice', { reason: nativeFallbackReason })}
          </p>
        )}

        {audioError && (
          <p
            role="alert"
            className="rounded-lg border border-h-danger/40 bg-h-danger/10 px-3 py-2 text-h-danger"
          >
            {audioError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="settings-audio-backend"
              className="block font-medium text-h-text"
            >
              {t('modals:audio.backendLabel')}
            </label>
            <DropdownSelect
              id="settings-audio-backend"
              value={isNativeAvailable ? nativeConfig.backend : 'webaudio-spessasynth'}
              options={backendOptions}
              onChange={handleBackendChange}
              ariaLabel={t('modals:audio.backendAria')}
              disabled={switchingBackend}
              inModal
              triggerClassName="w-full"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleTestTone}
              disabled={switchingBackend}
              className="h-8 rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-text transition-colors hover:border-h-brand disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              {t('modals:audio.testSound')}
            </button>
            {isNativeAvailable && (
              <button
                type="button"
                onClick={handleRefreshDevices}
                disabled={switchingBackend}
                className="h-8 rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-text transition-colors hover:border-h-brand disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand"
              >
                {t('modals:audio.refreshDevices')}
              </button>
            )}
          </div>
        </div>

        {showNativeControls && (
          <div className="space-y-3 border-t border-h-border pt-3">
            <div className="min-w-0 space-y-1">
              <label
                htmlFor="settings-audio-device"
                className="block font-medium text-h-text"
              >
                {t('modals:audio.outputDeviceLabel')}
              </label>
              <DropdownSelect
                id="settings-audio-device"
                value={nativeConfig.deviceId ?? DEFAULT_DEVICE_OPTION_VALUE}
                options={deviceOptions}
                onChange={handleDeviceChange}
                ariaLabel={t('modals:audio.outputAria')}
                disabled={switchingBackend}
                inModal
                triggerClassName="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block font-medium text-h-text">
                {t('modals:audio.shareModeLabel')}
              </span>
              <div className="flex flex-wrap gap-2" role="group" aria-label={t('modals:audio.shareModeLabel')}>
                <button
                  type="button"
                  aria-pressed={nativeConfig.shareMode === 'exclusive'}
                  disabled={switchingBackend}
                  onClick={() => handleShareModeChange('exclusive')}
                  className={`h-8 rounded-lg border px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    nativeConfig.shareMode === 'exclusive'
                      ? 'border-transparent bg-h-brand text-h-bg'
                      : 'border-h-border bg-h-surface text-h-text hover:border-h-brand'
                  }`}
                >
                  {t('modals:audio.shareModeExclusive')}
                </button>
                <button
                  type="button"
                  aria-pressed={nativeConfig.shareMode === 'shared-low-latency'}
                  disabled={switchingBackend}
                  onClick={() => handleShareModeChange('shared-low-latency')}
                  className={`h-8 rounded-lg border px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    nativeConfig.shareMode === 'shared-low-latency'
                      ? 'border-transparent bg-h-brand text-h-bg'
                      : 'border-h-border bg-h-surface text-h-text hover:border-h-brand'
                  }`}
                >
                  {t('modals:audio.shareModeShared')}
                </button>
              </div>
              <p className="text-[11px] text-h-muted">
                {nativeConfig.shareMode === 'exclusive'
                  ? t('modals:audio.shareModeExclusiveHint')
                  : t('modals:audio.shareModeSharedHint')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="settings-audio-buffer"
                  className="block font-medium text-h-text"
                >
                  {t('modals:audio.bufferLabel')}
                </label>
                <DropdownSelect
                  id="settings-audio-buffer"
                  value={String(nativeConfig.bufferFrames)}
                  options={bufferOptions}
                  onChange={handleBufferChange}
                  ariaLabel={t('modals:audio.bufferAria')}
                  disabled={switchingBackend}
                  inModal
                  triggerClassName="w-full"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="settings-audio-samplerate"
                  className="block font-medium text-h-text"
                >
                  {t('modals:audio.sampleRateLabel')}
                </label>
                <DropdownSelect
                  id="settings-audio-samplerate"
                  value={String(nativeConfig.sampleRate)}
                  options={sampleRateOptions}
                  onChange={handleSampleRateChange}
                  ariaLabel={t('modals:audio.sampleRateAria')}
                  disabled={switchingBackend}
                  inModal
                  triggerClassName="w-full"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-h-border bg-h-elevated p-4">
        <SampleManager />
      </div>
    </div>
  );
}
