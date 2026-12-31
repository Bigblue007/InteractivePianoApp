import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function AiConnectionsSection() {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">AI & Externí služby</h3>
        <p className="mt-0.5 text-h-muted">
          Připravené místo pro bezpečnou integraci OpenRouteru a lokálních modelů.
        </p>
      </div>

      <PlannedFeatureCard
        title="AI poskytovatel (Coach & Sound Designer)"
        issueTag="Plánováno · #11"
        description="Volání AI modelů poběží výhradně přes Electron Main proces. API klíč se nikdy neukládá do localStorage ani do logů — pouze do OS Keychainu (safeStorage)."
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">Vypnuto / Offline</div>
            <div className="mt-0.5 text-h-muted">Žádná síťová komunikace</div>
          </div>
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">OpenRouter (Cloud)</div>
            <div className="mt-0.5 text-h-muted">Přes Electron Main IPC</div>
          </div>
          <div className="rounded-lg border border-h-border bg-h-surface p-2.5">
            <div className="font-semibold text-h-text">Lokální AI</div>
            <div className="mt-0.5 text-h-muted">Ollama / LM Studio</div>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-h-border pt-3">
          <label className="block space-y-1">
            <span className="text-h-muted">OpenRouter API klíč (OS Keychain / safeStorage)</span>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                disabled
                placeholder="Bude aktivováno v #11"
                className="h-8 min-w-[180px] flex-1 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-2.5 font-mono text-h-muted"
              />
              <button
                type="button"
                disabled
                className="h-8 cursor-not-allowed rounded-lg border border-h-border bg-h-surface px-3 font-medium text-h-muted"
              >
                Uložit klíč
              </button>
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-h-muted">
              Lokální endpoint (strict loopback: 127.0.0.1 / localhost)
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
                Otestovat
              </button>
            </div>
          </label>
        </div>
      </PlannedFeatureCard>
    </div>
  );
}
