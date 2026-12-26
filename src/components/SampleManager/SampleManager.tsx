import React, { useState, useEffect, useCallback } from 'react';
import { SampleLibraryManager } from '../../services/sampleLibrary/SampleLibraryManager';
import { OFFICIAL_SAMPLE_PACKS } from '../../services/sampleLibrary/SamplePackRegistry';

interface DownloadingState {
  [key: string]: number;
}

export const SampleManager: React.FC = () => {
  const [installedPacks, setInstalledPacks] = useState<string[]>([]);
  const [downloading, setDownloading] = useState<DownloadingState>({});
  const [error, setError] = useState<string | null>(null);
  const manager = SampleLibraryManager.getInstance();

  const refreshInstalledList = useCallback(async () => {
    const list = await manager.scanInstalledPacks();
    setInstalledPacks(list);
  }, [manager]);

  useEffect(() => {
    void refreshInstalledList();
  }, [refreshInstalledList]);

  const handleInstall = async (packId: string) => {
    setError(null);
    try {
      setDownloading((prev) => ({ ...prev, [packId]: 0 }));
      await manager.downloadAndInstallPack(packId, (progress) => {
        setDownloading((prev) => ({ ...prev, [packId]: progress }));
      });
      setDownloading((prev) => {
        const copy = { ...prev };
        delete copy[packId];
        return copy;
      });
      await refreshInstalledList();
    } catch (err: any) {
      setError(`Instalace selhala: ${err.message || err}`);
      setDownloading((prev) => {
        const copy = { ...prev };
        delete copy[packId];
        return copy;
      });
    }
  };

  const handleUninstall = async (packId: string) => {
    setError(null);
    try {
      if (confirm('Opravdu chcete tento balíček samplů smazat?')) {
        await manager.uninstallPack(packId);
        await refreshInstalledList();
      }
    } catch (err: any) {
      setError(`Odinstalace selhala: ${err.message || err}`);
    }
  };

  if (!manager.isElectron()) {
    return (
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-5 text-center text-h-text">
        <h3 className="text-base font-semibold">Rozšířené zvukové knihovny</h3>
        <p className="text-xs text-h-muted">
          V plné verzi Harmonia Desktop získáte přístup k velkým akustickým sample setům a
          přímému čtení z disku.
        </p>
        <div className="inline-block rounded-lg border border-h-brand/40 bg-h-brand/15 px-3 py-1 text-xs font-medium text-h-brand">
          Dostupné v desktopové verzi
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs text-h-text">
      <div>
        <h2 className="text-base font-semibold">Správce zvukových knihoven</h2>
        <p className="mt-1 text-h-muted">
          Přizpůsobte si zvuk klavíru stažením doplňujících bank přímo do aplikace.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-h-danger/50 bg-h-danger/10 px-3 py-2 text-h-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {OFFICIAL_SAMPLE_PACKS.map((pack) => {
          const isInstalled = installedPacks.includes(pack.id);
          const isDownloading = pack.id in downloading;
          const progress = downloading[pack.id] || 0;

          return (
            <div
              key={pack.id}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-4 ${
                isInstalled
                  ? 'border-h-success/50 bg-h-elevated'
                  : 'border-h-border bg-h-elevated'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-h-text">{pack.name}</h3>
                  <span className="font-mono text-h-muted">{pack.size}</span>
                </div>
                <p className="leading-relaxed text-h-muted">{pack.description}</p>
              </div>

              <div>
                {isInstalled ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-h-success/20 px-2 py-1 font-semibold text-h-success">
                      Nainstalováno
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleUninstall(pack.id)}
                      className="h-7 rounded-lg border border-h-danger/40 bg-h-danger/10 px-2.5 font-medium text-h-danger hover:bg-h-danger/20"
                    >
                      Odstranit
                    </button>
                  </div>
                ) : isDownloading ? (
                  <div className="space-y-1">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-h-bg">
                      <div
                        className="h-full rounded-full bg-h-brand transition-all"
                        style={{ width: `${String(progress)}%` }}
                      />
                    </div>
                    <span className="text-h-muted">
                      Stahuje se… {Math.floor(progress)}%
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleInstall(pack.id)}
                    className="h-8 w-full rounded-lg bg-h-brand px-3 font-semibold text-h-bg hover:opacity-90"
                  >
                    Stáhnout a aktivovat
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
