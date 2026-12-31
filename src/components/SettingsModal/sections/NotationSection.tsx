import { useTranslation } from 'react-i18next';
import { useNotationStore } from '../../../stores/useNotationStore';
import { midiToNoteName } from '../../../utils/notes';
import { NotationSelector } from '../../NotationSelector/NotationSelector';
import { PlannedFeatureCard } from '../PlannedFeatureCard';

export function NotationSection() {
  const { t } = useTranslation(['modals', 'common']);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const normalizeChordName = useNotationStore((state) => state.normalizeChordName);

  const previewChords = ['CM', 'FM', 'GM', 'Am'].map((chord) => normalizeChordName(chord));
  const previewNotes = [61, 63].map((midi) => midiToNoteName(midi, accidentalPreference));

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-h-text">{t('modals:notation.title')}</h3>
        <p className="mt-0.5 text-h-muted">{t('modals:notation.subtitle')}</p>
      </div>

      <div className="space-y-3 rounded-xl border border-h-border bg-h-elevated p-4">
        <NotationSelector />

        <div className="rounded-lg border border-h-border bg-h-bg px-3 py-2 text-h-muted">
          {t('modals:notation.livePreview')}{' '}
          <strong className="font-mono text-h-text">
            {[...previewChords, ...previewNotes].join(' · ')}
          </strong>
        </div>
      </div>

      <PlannedFeatureCard
        title={t('modals:notation.harmonyTitle')}
        issueTag={t('common:planned.badgeIssue', { ref: '#56' })}
        description={t('modals:notation.harmonyDescription')}
      >
        <label className="flex items-center justify-between gap-2">
          <span className="text-h-muted">{t('modals:notation.harmonyMinBass')}</span>
          <input
            type="checkbox"
            disabled
            defaultChecked
            className="h-4 w-4 cursor-not-allowed accent-h-brand"
          />
        </label>
      </PlannedFeatureCard>
    </div>
  );
}
