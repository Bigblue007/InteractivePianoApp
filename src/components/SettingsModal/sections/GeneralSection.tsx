import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { resetAllApplicationSettings } from '../../../services/settings/resetAllSettings';
import {
  useAppSettingsStore,
  type DefaultStartMode,
} from '../../../stores/useAppSettingsStore';
import { DropdownSelect } from '../../common/DropdownSelect/DropdownSelect';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function GeneralSection() {
  const defaultStartMode = useAppSettingsStore(
    (state) => state.preferences.defaultStartMode,
  );
  const setDefaultStartMode = useAppSettingsStore((state) => state.setDefaultStartMode);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleResetAll = () => {
    resetAllApplicationSettings();
    setResetMessage('Všechna nastavení byla obnovena na výchozí hodnoty.');
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">Obecné & Jazyk</h3>
        <p className="mt-0.5 text-h-muted">
          Výchozí chování aplikace po spuštění a připravená lokalizace.
        </p>
      </div>

      <PlannedFeatureCard
        title="Jazyk rozhraní"
        issueTag="Plánováno · #54"
        description="Přepínač jazyka bude doplněn po nasazení lokalizačního systému (i18next + vestavěné balíčky cs/en)."
      >
        <select
          aria-label="Jazyk rozhraní (plánováno)"
          disabled
          className="h-8 w-56 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2 text-xs text-h-muted"
        >
          <option>Automaticky podle OS (Čeština)</option>
        </select>
      </PlannedFeatureCard>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="font-semibold text-h-text">Start aplikace</div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span id="default-start-mode-label" className="text-h-muted">
            Výchozí režim po spuštění
          </span>
          <DropdownSelect
            id="default-start-mode-select"
            ariaLabelledBy="default-start-mode-label"
            inModal
            value={defaultStartMode}
            options={[
              { value: 'free', label: 'Volná hra' },
              { value: 'practice', label: 'Skladba / Cvičení' },
              { value: 'score', label: 'Noty' },
            ]}
            onChange={(value) => setDefaultStartMode(value as DefaultStartMode)}
            menuAlign="right"
            menuWidthClassName="min-w-[175px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2.5 text-xs text-h-text hover:border-h-brand"
          />
        </div>
      </div>

      <PlannedFeatureCard
        title="Pravidla Auto-Rec & nahrávání"
        issueTag="Plánováno · #32"
        description="Automatické ukončení záznamu po pauze, výchozí pojmenování Takes a správa nahrávek přibudou s Piano Roll editorem."
      >
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-h-muted">Automaticky ukončit záznam po tichu (s)</span>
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
            <div className="font-semibold text-h-text">Obnovit výchozí nastavení</div>
            <p className="mt-0.5 text-h-muted">
              Vrátí motiv, klaviaturu, notaci, výchozí režim i QWERTY do původního stavu.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-h-border bg-h-bg px-3 font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Obnovit výchozí</span>
          </button>
        </div>
        {resetMessage && (
          <div
            role="status"
            className="rounded-lg border border-h-success/40 bg-h-bg px-3 py-1.5 font-medium text-h-success"
          >
            {resetMessage}
          </div>
        )}
      </div>
    </div>
  );
}
