import { useCallback, useEffect } from 'react';
import { returnFocusToStage, stageFocusGuard } from '../../services/input/stageFocusGuard';
import {
  useAppSettingsStore,
  type SettingsSectionId,
} from '../../stores/useAppSettingsStore';
import { AiConnectionsSection } from './sections/AiConnectionsSection';
import { AppearanceSection } from './sections/AppearanceSection';
import { AudioSection } from './sections/AudioSection';
import { DiagnosticsSection } from './sections/DiagnosticsSection';
import { GeneralSection } from './sections/GeneralSection';
import { MidiInputSection } from './sections/MidiInputSection';
import { NotationSection } from './sections/NotationSection';

interface NavGroup {
  readonly label: string;
  readonly items: readonly { readonly id: SettingsSectionId; readonly label: string }[];
}

const SETTINGS_NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Aplikace',
    items: [
      { id: 'general', label: 'Obecné & Jazyk' },
      { id: 'appearance', label: 'Vzhled & Klaviatura' },
      { id: 'notation', label: 'Notace & Teorie' },
    ],
  },
  {
    label: 'Připojení & Hardware',
    items: [
      { id: 'audio', label: 'Audio & Zvukové banky' },
      { id: 'midi-input', label: 'MIDI & Vstupy' },
      { id: 'ai-connections', label: 'AI & Externí služby' },
    ],
  },
  {
    label: 'Systém',
    items: [{ id: 'diagnostics', label: 'Diagnostika & Úložiště' }],
  },
];

export function SettingsModal() {
  const activeSection = useAppSettingsStore((state) => state.activeSection);
  const setActiveSection = useAppSettingsStore((state) => state.setActiveSection);
  const closeSettings = useAppSettingsStore((state) => state.closeSettings);

  const handleClose = useCallback(() => {
    closeSettings();
    queueMicrotask(() => {
      returnFocusToStage();
      stageFocusGuard.refresh();
    });
  }, [closeSettings]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      if (document.querySelector('[data-menu-open="true"]') !== null) {
        return;
      }
      event.preventDefault();
      handleClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="z-50 flex h-[86vh] max-h-[760px] w-full max-w-4xl flex-col min-h-0 overflow-hidden rounded-2xl border border-h-border bg-h-surface text-xs text-h-text shadow-2xl"
      >
        {/* Hlavička */}
        <header className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-h-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="settings-modal-title" className="text-sm font-semibold text-h-text">
              Nastavení aplikace
            </h2>
            <p className="mt-0.5 text-h-muted">
              Globální předvolby, připojení hardwaru a systémové nástroje
            </p>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <kbd className="hidden rounded-md border border-h-border bg-h-elevated px-2 py-0.5 font-mono text-[11px] text-h-muted sm:inline-flex">
              Ctrl+,
            </kbd>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Zavřít nastavení"
              autoFocus
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-base text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              ×
            </button>
          </div>
        </header>

        {/* 2sloupcové tělo */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <nav
            aria-label="Kategorie nastavení"
            className="w-56 flex-shrink-0 min-h-0 space-y-4 overflow-y-auto border-r border-h-border bg-h-bg p-2.5"
          >
            {SETTINGS_NAV_GROUPS.map((group) => (
              <div key={group.label} className="space-y-1">
                <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wide text-h-muted">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const active = item.id === activeSection;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-settings-section={item.id}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setActiveSection(item.id)}
                      className={`flex w-full items-center rounded-lg px-2.5 py-2 text-left font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                        active
                          ? 'bg-h-brand font-semibold text-h-bg'
                          : 'text-h-text hover:bg-h-elevated'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <section
            aria-label="Obsah sekce nastavení"
            className="flex-1 min-w-0 min-h-0 overflow-y-auto p-5"
          >
            {activeSection === 'general' && <GeneralSection />}
            {activeSection === 'appearance' && <AppearanceSection />}
            {activeSection === 'notation' && <NotationSection />}
            {activeSection === 'audio' && <AudioSection />}
            {activeSection === 'midi-input' && <MidiInputSection />}
            {activeSection === 'ai-connections' && <AiConnectionsSection />}
            {activeSection === 'diagnostics' && <DiagnosticsSection />}
          </section>
        </div>
      </div>
    </div>
  );
}
