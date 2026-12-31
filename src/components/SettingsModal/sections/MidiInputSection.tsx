import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { audioRuntime } from '../../../services/audio/AudioRuntime';
import { useMIDIStore } from '../../../stores/useMIDIStore';
import { usePracticeStore } from '../../../stores/usePracticeStore';
import { DropdownSelect } from '../../common/DropdownSelect/DropdownSelect';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function MidiInputSection() {
  const available = useMIDIStore((state) => state.available);
  const inputs = useMIDIStore((state) => state.inputs);
  const selectedInputId = useMIDIStore((state) => state.selectedInputId);
  const midiError = useMIDIStore((state) => state.error);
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
        <h3 className="text-sm font-semibold text-h-text">MIDI & Vstupy</h3>
        <p className="mt-0.5 text-h-muted">
          Připojení hardwarové MIDI klaviatury a kompletní konfigurace PC klávesnice (QWERTY).
        </p>
      </div>

      {/* Připojená MIDI zařízení */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">Připojená MIDI zařízení</span>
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
              ? 'Web MIDI nedostupné'
              : inputs.length > 0 && selectedInputId
                ? 'Připojeno'
                : 'Nepřipojeno'}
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
              ariaLabel="Aktivní MIDI vstup"
              inModal
              disabled={!available || inputs.length === 0}
              value={selectedInputId ?? ''}
              options={[
                { value: '', label: inputs.length === 0 ? 'Žádný port nenalezen' : '— Nevybráno —' },
                ...inputs.map((input) => ({
                  value: input.id,
                  label: input.manufacturer ? `${input.name} (${input.manufacturer})` : input.name,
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
            <span>{refreshing ? 'Hledám…' : 'Obnovit'}</span>
          </button>
        </div>

        <PlannedFeatureCard
          title="Auto-reconnect, VelocityCurve & živý MIDI monitor"
          issueTag="Plánováno · budoucí"
          description="Automatické obnovení posledního portu po restartu, globální křivka dynamiky (linear / soft / hard / gamma) a živý monitor not/CC64."
        >
          <label className="flex items-center gap-2 text-h-muted">
            <input type="checkbox" disabled defaultChecked className="cursor-not-allowed" />
            <span>Automaticky znovu připojit poslední MIDI zařízení</span>
          </label>
        </PlannedFeatureCard>
      </div>

      {/* PC klávesnice (QWERTY) */}
      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-h-text">PC klávesnice (QWERTY)</span>
          <label className="flex cursor-pointer items-center gap-2 text-h-text">
            <input
              type="checkbox"
              checked={qwertyConfig.enabled}
              onChange={(event) =>
                audioRuntime.setQwertyConfig({ enabled: event.target.checked })
              }
              className="h-4 w-4 accent-h-brand"
            />
            <span>Povoleno</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="block text-h-muted">Základní oktáva (1–6)</span>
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
            <span className="block text-h-muted">Výchozí velocity (1–127)</span>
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
            <span className="block text-h-muted">Shift boost (0–40)</span>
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

        <p className="text-h-muted">
          Při otevřeném okně nastavení je QWERTY hraní automaticky pozastaveno (DAW Focus
          Guard), aby bylo možné bezpečně upravovat číselná pole.
        </p>
      </div>

      <PlannedFeatureCard
        title="88klávesové ghosting-safe mapování pro editor"
        issueTag="Plánováno · #34"
        description="Rozšířené mapování celé klaviatury A0–C8 vznikne společně s Piano Roll editorem (#32)."
      />
    </div>
  );
}
