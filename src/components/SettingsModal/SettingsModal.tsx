import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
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
  readonly id: string;
  readonly label: string;
  readonly items: readonly { readonly id: SettingsSectionId; readonly label: string }[];
}

export function SettingsModal() {
  const { t } = useTranslation('modals');
  const activeSection = useAppSettingsStore((state) => state.activeSection);
  const setActiveSection = useAppSettingsStore((state) => state.setActiveSection);
  const closeSettings = useAppSettingsStore((state) => state.closeSettings);

  const navGroups = useMemo<readonly NavGroup[]>(
    () => [
      {
        id: 'app',
        label: t('settings.groups.app'),
        items: [
          { id: 'general', label: t('settings.sections.general') },
          { id: 'appearance', label: t('settings.sections.appearance') },
          { id: 'notation', label: t('settings.sections.notation') },
        ],
      },
      {
        id: 'connections',
        label: t('settings.groups.connections'),
        items: [
          { id: 'audio', label: t('settings.sections.audio') },
          { id: 'midi-input', label: t('settings.sections.midiInput') },
          { id: 'ai-connections', label: t('settings.sections.aiConnections') },
        ],
      },
      {
        id: 'system',
        label: t('settings.groups.system'),
        items: [{ id: 'diagnostics', label: t('settings.sections.diagnostics') }],
      },
    ],
    [t],
  );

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
        <header className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-h-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="settings-modal-title" className="text-sm font-semibold text-h-text">
              {t('settings.title')}
            </h2>
            <p className="mt-0.5 text-h-muted">{t('settings.subtitle')}</p>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <kbd className="hidden rounded-md border border-h-border bg-h-elevated px-2 py-0.5 font-mono text-[11px] text-h-muted sm:inline-flex">
              Ctrl+,
            </kbd>
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('settings.closeAria')}
              autoFocus
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-base text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              ×
            </button>
          </div>
        </header>

        <div className="flex flex-1 min-h-0 overflow-hidden">
          <nav
            aria-label={t('settings.navAria')}
            className="w-56 flex-shrink-0 min-h-0 space-y-4 overflow-y-auto border-r border-h-border bg-h-bg p-2.5"
          >
            {navGroups.map((group) => (
              <div key={group.id} className="space-y-1">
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
            aria-label={t('settings.contentAria')}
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
