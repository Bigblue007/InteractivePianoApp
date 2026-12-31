import { ChordDetector } from '../../services/chord/ChordDetector';
import { useTranslation } from 'react-i18next';
import { useNotationStore } from '../../stores/useNotationStore';
import { usePianoStore } from '../../stores/usePianoStore';

export function ChordPanel() {
  const { t } = useTranslation('hud');
  const activeNotes = usePianoStore((state) => state.activeNotes);
  const standard = useNotationStore((state) => state.standard);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const toggleStandard = useNotationStore((state) => state.toggleStandard);

  void accidentalPreference;
  const chordName = ChordDetector.detectChord(activeNotes);
  const standardName =
    standard === 'jazz'
      ? t('chordPanel.standardJazz')
      : t('chordPanel.standardClassical');

  return (
    <div className="flex items-center gap-2.5">
      <div className="flex flex-col">
        <span className="text-xs leading-none text-h-muted">{t('chordPanel.label')}</span>
        <div className="mt-1 text-base font-semibold leading-none tracking-tight text-h-brand">
          {chordName ?? '—'}
        </div>
      </div>
      <button
        type="button"
        data-testid="hud-notation-toggle"
        onClick={toggleStandard}
        aria-label={t('chordPanel.toggleAria', { standard: standardName })}
        title={t('chordPanel.toggleTitle', {
          standard: standard === 'jazz' ? 'Jazz (C, Am)' : `${standardName} (CM, Am)`,
        })}
        className="pointer-events-auto rounded-md border border-h-border bg-h-elevated px-1.5 py-0.5 text-[11px] font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
      >
        {standard === 'jazz' ? t('chordPanel.pillJazz') : t('chordPanel.pillClassical')}
      </button>
    </div>
  );
}
