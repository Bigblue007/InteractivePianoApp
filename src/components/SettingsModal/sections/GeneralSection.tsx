import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { detectSystemLocale } from '../../../locales';
import type { LocalePreference } from '../../../locales/localePack.schema';
import { resetAllApplicationSettings } from '../../../services/settings/resetAllSettings';
import {
  useAppSettingsStore,
  type DefaultStartMode,
} from '../../../stores/useAppSettingsStore';
import { useLocaleStore } from '../../../stores/useLocaleStore';
import { DropdownSelect } from '../../common/DropdownSelect/DropdownSelect';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function GeneralSection() {
  const { t } = useTranslation(['modals', 'common', 'hud']);
  const defaultStartMode = useAppSettingsStore(
    (state) => state.preferences.defaultStartMode,
  );
  const setDefaultStartMode = useAppSettingsStore((state) => state.setDefaultStartMode);
  const localePreference = useLocaleStore((state) => state.preference);
  const setLocalePreference = useLocaleStore((state) => state.setPreference);
  const [showResetNotice, setShowResetNotice] = useState(false);

  const detectedLanguageLabel =
    detectSystemLocale() === 'cs'
      ? t('common:languages.cs')
      : t('common:languages.en');

  const handleResetAll = () => {
    resetAllApplicationSettings();
    setShowResetNotice(true);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">{t('modals:general.title')}</h3>
        <p className="mt-0.5 text-h-muted">{t('modals:general.subtitle')}</p>
      </div>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="font-semibold text-h-text">{t('modals:general.languageTitle')}</div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id="locale-select-label" className="text-h-muted">
            {t('modals:general.languageLabel')}
          </span>
          <DropdownSelect
            id="locale-select"
            ariaLabelledBy="locale-select-label"
            inModal
            value={localePreference}
            options={[
              {
                value: 'auto',
                label: t('common:languages.auto', { language: detectedLanguageLabel }),
              },
              { value: 'cs', label: t('common:languages.cs') },
              { value: 'en', label: t('common:languages.en') },
            ]}
            onChange={(value) => setLocalePreference(value as LocalePreference)}
            menuAlign="right"
            menuWidthClassName="min-w-[230px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2.5 text-xs text-h-text hover:border-h-brand"
          />
        </div>
        <p className="text-h-muted">{t('modals:general.languageDescription')}</p>
      </div>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="font-semibold text-h-text">{t('modals:general.startupTitle')}</div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id="default-start-mode-label" className="text-h-muted">
            {t('modals:general.defaultStartMode')}
          </span>
          <DropdownSelect
            id="default-start-mode-select"
            ariaLabelledBy="default-start-mode-label"
            inModal
            value={defaultStartMode}
            options={[
              { value: 'free', label: t('hud:modes.free') },
              { value: 'practice', label: t('hud:modes.practice') },
              { value: 'score', label: t('hud:modes.score') },
            ]}
            onChange={(value) => setDefaultStartMode(value as DefaultStartMode)}
            menuAlign="right"
            menuWidthClassName="min-w-[175px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2.5 text-xs text-h-text hover:border-h-brand"
          />
        </div>
      </div>

      <PlannedFeatureCard
        title={t('modals:general.autoRecTitle')}
        issueTag={t('common:planned.badgeIssue', { ref: '#32' })}
        description={t('modals:general.autoRecDescription')}
      >
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-h-muted">{t('modals:general.autoRecSilence')}</span>
          <input
            type="number"
            disabled
            defaultValue={8}
            className="h-8 w-20 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2 text-right font-mono text-h-muted"
          />
        </label>
      </PlannedFeatureCard>

      <div className="space-y-2.5 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-semibold text-h-text">{t('modals:general.resetTitle')}</div>
            <p className="mt-0.5 text-h-muted">{t('modals:general.resetDescription')}</p>
          </div>
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-h-border bg-h-bg px-3 font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('modals:general.resetButton')}</span>
          </button>
        </div>
        {showResetNotice && (
          <div
            role="status"
            className="rounded-lg border border-h-success/40 bg-h-bg px-3 py-1.5 font-medium text-h-success"
          >
            {t('modals:general.resetSuccess')}
          </div>
        )}
      </div>
    </div>
  );
}
