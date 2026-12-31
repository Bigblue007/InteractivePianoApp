import { useTranslation } from 'react-i18next';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function AiConnectionsSection() {
  const { t } = useTranslation(['modals', 'common']);
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">
          {t('modals:aiConnections.title')}
        </h3>
        <p className="mt-0.5 text-h-muted">{t('modals:aiConnections.subtitle')}</p>
      </div>

      <PlannedFeatureCard
        title={t('modals:aiConnections.providerTitle')}
        issueTag={t('common:planned.badgeIssue', { ref: '#11' })}
        description={t('modals:aiConnections.providerDescription')}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">
              {t('modals:aiConnections.offlineTitle')}
            </div>
            <div className="mt-0.5 text-h-muted">
              {t('modals:aiConnections.offlineDescription')}
            </div>
          </div>
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">
              {t('modals:aiConnections.openRouterTitle')}
            </div>
            <div className="mt-0.5 text-h-muted">
              {t('modals:aiConnections.openRouterDescription')}
            </div>
          </div>
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">
              {t('modals:aiConnections.localTitle')}
            </div>
            <div className="mt-0.5 text-h-muted">
              {t('modals:aiConnections.localDescription')}
            </div>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-h-border pt-3">
          <label className="block space-y-1">
            <span className="text-h-muted">{t('modals:aiConnections.apiKeyLabel')}</span>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                disabled
                placeholder={t('modals:aiConnections.apiKeyPlaceholder')}
                className="h-8 min-w-[180px] flex-1 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2.5 font-mono text-h-muted"
              />
              <button
                type="button"
                disabled
                className="h-8 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-muted"
              >
                {t('modals:aiConnections.saveKey')}
              </button>
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-h-muted">
              {t('modals:aiConnections.localEndpointLabel')}
            </span>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                disabled
                defaultValue="http://127.0.0.1:11434"
                className="h-8 min-w-[180px] flex-1 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2.5 font-mono text-h-muted"
              />
              <button
                type="button"
                disabled
                className="h-8 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-muted"
              >
                {t('modals:aiConnections.testEndpoint')}
              </button>
            </div>
          </label>
        </div>
      </PlannedFeatureCard>
    </div>
  );
}
