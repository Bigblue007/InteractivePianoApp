import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_NAME, APP_VERSION_LABEL } from '../../../config/version';
import { DiagnosticsPanel } from '../../DiagnosticsModal/DiagnosticsPanel';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function DiagnosticsSection() {
  const { t } = useTranslation(['modals', 'common']);
  const [appDataPath, setAppDataPath] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);

  const isElectron = window.electronAPI?.isElectron === true;
  const platformLabel = window.electronAPI?.platform ?? 'web';

  useEffect(() => {
    let active = true;
    const api = window.electronAPI;
    if (!api) {
      return;
    }
    void api
      .getAppDataPath()
      .then((path) => {
        if (active) {
          setAppDataPath(path);
        }
      })
      .catch(() => {
        if (active) {
          setAppDataPath(null);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyPath = async () => {
    if (!appDataPath || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(appDataPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      setCopiedPath(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">
          {t('modals:diagnostics.title')}
        </h3>
        <p className="mt-0.5 text-h-muted">{t('modals:diagnostics.subtitle')}</p>
      </div>

      {/* System info */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-lg border border-h-border bg-h-bg p-2.5">
            <div className="text-h-muted">{t('modals:diagnostics.appLabel')}</div>
            <div className="mt-1 truncate font-semibold text-h-text">
              {APP_NAME} {APP_VERSION_LABEL}
            </div>
          </div>
          <div className="rounded-lg border border-h-border bg-h-bg p-2.5">
            <div className="text-h-muted">{t('modals:diagnostics.envLabel')}</div>
            <div className="mt-1 font-mono font-semibold text-h-text">
              {isElectron
                ? `Electron (${platformLabel})`
                : t('modals:diagnostics.envBrowser')}
            </div>
          </div>
          <div className="col-span-2 rounded-lg border border-h-border bg-h-bg p-2.5 sm:col-span-1">
            <div className="text-h-muted">{t('modals:diagnostics.sandboxLabel')}</div>
            <div className="mt-1 font-mono font-semibold text-h-success">
              {isElectron
                ? t('modals:diagnostics.sandboxActive')
                : t('modals:diagnostics.sandboxNa')}
            </div>
          </div>
        </div>

        {appDataPath && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-h-border bg-h-bg px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="text-h-muted">{t('modals:diagnostics.userDataPath')}</div>
              <div className="truncate font-mono text-h-text" title={appDataPath}>
                {appDataPath}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyPath()}
              className="inline-flex h-7 flex-shrink-0 items-center gap-1 rounded-md border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>
                {copiedPath ? t('common:actions.copiedShort') : t('common:actions.copy')}
              </span>
            </button>
          </div>
        )}
      </div>

      <PlannedFeatureCard
        title={t('modals:diagnostics.libraryTitle')}
        issueTag={t('common:planned.badgeIssue', { ref: '#30' })}
        description={t('modals:diagnostics.libraryDescription')}
      />

      <div className="rounded-xl border border-h-border bg-h-elevated p-4">
        <DiagnosticsPanel />
      </div>
    </div>
  );
}
