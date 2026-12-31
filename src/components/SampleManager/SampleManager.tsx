import { useEffect, useState } from 'react';
import { Check, Download, HardDrive, RefreshCw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { OFFICIAL_SAMPLE_CATALOG } from '../../services/sampleLibrary/officialSampleCatalog';
import type {
  DownloadProgressEvent,
  InstalledSamplePack,
  SampleLicenseId,
  SamplePackCatalogEntry,
} from '../../services/sampleLibrary/schemas/samplePack.schema';
import { useAudioStore } from '../../stores/useAudioStore';
import { useSampleLibraryStore } from '../../stores/useSampleLibraryStore';

const ACTIVE_PHASES: readonly DownloadProgressEvent['phase'][] = [
  'connecting',
  'downloading',
  'verifying',
  'installing',
];

function isActiveProgress(
  progress: DownloadProgressEvent | undefined,
): progress is DownloadProgressEvent {
  return progress !== undefined && ACTIVE_PHASES.includes(progress.phase);
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} kB`;
  }
  return `${String(bytes)} B`;
}

function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

interface PackPresetsProps {
  pack: InstalledSamplePack;
  activePresetId: string;
  audioInitialized: boolean;
  loadingPresetId: string | null;
  onActivate: (presetId: string) => Promise<void>;
}

function PackPresets({
  pack,
  activePresetId,
  audioInitialized,
  loadingPresetId,
  onActivate,
}: PackPresetsProps) {
  const { t } = useTranslation('modals');
  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-medium tracking-wide text-h-muted uppercase">
        {t('sampleManager.availablePresets')}
      </span>
      <ul className="space-y-1.5">
        {pack.presets.map((preset) => {
          const isActive = activePresetId === preset.id && audioInitialized;
          const isLoadingPreset = loadingPresetId === preset.id;
          return (
            <li
              key={preset.id}
              className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-h-border/70 bg-h-bg/60 px-2.5 py-1.5"
            >
              <span className="min-w-0 flex-1 truncate text-h-text" title={preset.name}>
                {preset.name}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {isActive && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-h-success/20 px-1.5 py-0.5 text-[11px] font-semibold text-h-success">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {t('sampleManager.active')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void onActivate(preset.id)}
                  disabled={isActive || loadingPresetId !== null}
                  className="h-7 rounded-md border border-h-brand/50 bg-h-brand/10 px-2.5 font-medium text-h-brand hover:bg-h-brand/20 focus-visible:outline-2 focus-visible:outline-h-brand disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isLoadingPreset ? t('sampleManager.loading') : t('sampleManager.activate')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface InstalledPackCardProps {
  pack: InstalledSamplePack;
  activePresetId: string;
  audioInitialized: boolean;
  loadingPresetId: string | null;
  onActivate: (presetId: string) => Promise<void>;
  onUninstall: (packId: string) => Promise<boolean>;
}

function InstalledPackCard({
  pack,
  activePresetId,
  audioInitialized,
  loadingPresetId,
  onActivate,
  onUninstall,
}: InstalledPackCardProps) {
  const { t } = useTranslation('modals');
  const getLicenseLabel = (id: SampleLicenseId): string => t(`sampleManager.licenses.${id}`);
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-h-success/40 bg-h-elevated p-4">
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-h-text" title={pack.name}>
              {pack.name}
            </h3>
            <p className="text-h-muted">
              {pack.format.toUpperCase()} · {formatBytes(pack.sizeBytes)} · v{pack.version}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-h-success/20 px-2 py-1 text-[11px] font-semibold text-h-success">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            {getLicenseLabel(pack.licenseId)}
          </span>
        </div>
        <p className="leading-relaxed text-h-muted">{pack.attribution}</p>
      </div>

      <PackPresets
        pack={pack}
        activePresetId={activePresetId}
        audioInitialized={audioInitialized}
        loadingPresetId={loadingPresetId}
        onActivate={onActivate}
      />

      <div className="flex items-center justify-between gap-2 border-t border-h-border/60 pt-2.5">
        <span className="text-h-muted">
          {pack.source === 'local-import'
            ? t('sampleManager.sourceLocal')
            : t('sampleManager.sourceCatalog')}
        </span>
        <button
          type="button"
          onClick={() => void onUninstall(pack.packId)}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-h-danger/40 bg-h-danger/10 px-2.5 font-medium text-h-danger hover:bg-h-danger/20 focus-visible:outline-2 focus-visible:outline-h-danger"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t('sampleManager.remove')}
        </button>
      </div>
    </div>
  );
}

export function SampleManager() {
  const { t } = useTranslation(['modals', 'common', 'music']);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const isAvailable = useSampleLibraryStore((state) => state.isAvailable);
  const isLoading = useSampleLibraryStore((state) => state.isLoading);
  const installedPacks = useSampleLibraryStore((state) => state.installedPacks);
  const downloadByPackId = useSampleLibraryStore((state) => state.downloadByPackId);
  const error = useSampleLibraryStore((state) => state.error);
  const initialize = useSampleLibraryStore((state) => state.initialize);
  const refreshInstalled = useSampleLibraryStore((state) => state.refreshInstalled);
  const installPack = useSampleLibraryStore((state) => state.installPack);
  const cancelDownload = useSampleLibraryStore((state) => state.cancelDownload);
  const uninstallPack = useSampleLibraryStore((state) => state.uninstallPack);
  const importLocalSoundFont = useSampleLibraryStore((state) => state.importLocalSoundFont);
  const clearError = useSampleLibraryStore((state) => state.clearError);

  const activePresetId = useAudioStore((state) => state.activePresetId);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const loadingPresetId = useAudioStore((state) => state.loadingPresetId);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const handleActivate = async (presetId: string) => {
    setActionError(null);
    try {
      await audioRuntime.loadPreset(presetId);
    } catch (err) {
      setActionError(toErrorMessage(err, t('modals:sampleManager.actionError')));
    }
  };

  const handleUninstall = async (packId: string): Promise<boolean> => {
    setActionError(null);
    if (!window.confirm(t('modals:sampleManager.confirmUninstall'))) {
      return false;
    }
    const removed = await uninstallPack(packId);
    if (!removed) {
      const storeError = useSampleLibraryStore.getState().error;
      if (storeError !== null) {
        setActionError(storeError);
      }
    }
    return removed;
  };

  const handleImport = async () => {
    setActionError(null);
    setImporting(true);
    try {
      await importLocalSoundFont();
    } catch (err) {
      setActionError(toErrorMessage(err, t('modals:sampleManager.actionError')));
    } finally {
      setImporting(false);
    }
  };

  const handleRefresh = async () => {
    setActionError(null);
    clearError();
    await refreshInstalled();
  };

  const localPacks = installedPacks.filter((pack) => pack.source === 'local-import');
  const installedByCatalogId = new Map(
    installedPacks
      .filter((pack) => pack.source === 'catalog')
      .map((pack) => [pack.packId, pack] as const),
  );

  if (!isAvailable) {
    return (
      <div className="min-w-0 space-y-3 rounded-xl border border-h-border bg-h-elevated p-5 text-center text-h-text">
        <HardDrive className="mx-auto h-6 w-6 text-h-muted" aria-hidden="true" />
        <h3 className="text-base font-semibold">
          {t('modals:sampleManager.unavailableTitle')}
        </h3>
        <p className="text-xs text-h-muted">
          {t('modals:sampleManager.unavailableDescription')}
        </p>
        <div className="inline-block rounded-lg border border-h-brand/40 bg-h-brand/15 px-3 py-1 text-xs font-medium text-h-brand">
          {t('modals:sampleManager.unavailableBadge')}
        </div>
      </div>
    );
  }

  const visibleError = error ?? actionError;

  return (
    <div className="min-w-0 space-y-4 text-xs text-h-text">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{t('modals:sampleManager.title')}</h2>
          <p className="mt-1 text-h-muted">{t('modals:sampleManager.subtitle')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isLoading}
            title={t('modals:sampleManager.refreshTitle')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('common:actions.refresh')}
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={importing}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {importing
              ? t('modals:sampleManager.importing')
              : t('modals:sampleManager.importLocal')}
          </button>
        </div>
      </div>

      {visibleError !== null && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-lg border border-h-danger/50 bg-h-danger/10 px-3 py-2 text-h-danger"
        >
          <span className="min-w-0 break-words">{visibleError}</span>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              clearError();
            }}
            aria-label={t('common:actions.closeErrorMessage')}
            className="shrink-0 rounded p-0.5 hover:bg-h-danger/20 focus-visible:outline-2 focus-visible:outline-h-danger"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-h-text">
          {t('modals:sampleManager.officialCatalog')}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {OFFICIAL_SAMPLE_CATALOG.map((entry: SamplePackCatalogEntry) => {
            const installed = installedByCatalogId.get(entry.id);
            const progress = downloadByPackId[entry.id];
            const isDownloading = isActiveProgress(progress);
            const totalBytes = progress?.totalBytes ?? entry.sizeBytes;
            const entryDescription =
              entry.id === 'musescore-general-sf3'
                ? t('music:sampleCatalog.musescore-general-sf3')
                : entry.description;

            if (installed !== undefined) {
              return (
                <InstalledPackCard
                  key={entry.id}
                  pack={installed}
                  activePresetId={activePresetId}
                  audioInitialized={audioInitialized}
                  loadingPresetId={loadingPresetId}
                  onActivate={handleActivate}
                  onUninstall={handleUninstall}
                />
              );
            }

            return (
              <div
                key={entry.id}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-h-border bg-h-elevated p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="truncate font-semibold text-h-text" title={entry.name}>
                      {entry.name}
                    </h4>
                    <span className="shrink-0 font-mono text-h-muted">
                      {formatBytes(entry.sizeBytes)}
                    </span>
                  </div>
                  <p className="leading-relaxed text-h-muted">{entryDescription}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-h-brand/40 bg-h-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-h-brand">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {t(`modals:sampleManager.licenses.${entry.licenseId}`)}
                    </span>
                    <span className="rounded-md bg-h-bg px-1.5 py-0.5 font-mono text-[11px] text-h-muted">
                      {entry.format.toUpperCase()}
                    </span>
                    <span className="rounded-md bg-h-bg px-1.5 py-0.5 font-mono text-[11px] text-h-muted">
                      v{entry.version}
                    </span>
                  </div>
                  <p className="leading-relaxed text-h-muted">{entry.attribution}</p>
                  <a
                    href={entry.licenseUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-h-brand underline underline-offset-2 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-h-brand"
                  >
                    {t('modals:sampleManager.licenseText', { license: entry.licenseId })}
                  </a>
                </div>

                <div>
                  {isDownloading ? (
                    <div className="space-y-1.5">
                      <div
                        className="h-2 w-full overflow-hidden rounded-full bg-h-bg"
                        role="progressbar"
                        aria-label={t('modals:sampleManager.downloadProgressAria', {
                          name: entry.name,
                        })}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(progress.percent)}
                      >
                        <div
                          className="h-full rounded-full bg-h-brand transition-all"
                          style={{ width: `${String(progress.percent)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-h-muted">
                          {t(`modals:sampleManager.phases.${progress.phase}`)}{' '}
                          {Math.floor(progress.percent)}% (
                          {formatBytes(progress.receivedBytes)} / {formatBytes(totalBytes)})
                        </span>
                        <button
                          type="button"
                          onClick={() => void cancelDownload(entry.id)}
                          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-h-danger/40 bg-h-danger/10 px-2.5 font-medium text-h-danger hover:bg-h-danger/20 focus-visible:outline-2 focus-visible:outline-h-danger"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('common:actions.cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void installPack(entry)}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('modals:sampleManager.downloadInstall')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {localPacks.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-h-text">
            {t('modals:sampleManager.localImports')}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {localPacks.map((pack) => (
              <InstalledPackCard
                key={pack.packId}
                pack={pack}
                activePresetId={activePresetId}
                audioInitialized={audioInitialized}
                loadingPresetId={loadingPresetId}
                onActivate={handleActivate}
                onUninstall={handleUninstall}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
