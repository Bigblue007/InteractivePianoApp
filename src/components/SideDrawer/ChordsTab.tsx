import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { usePracticeStore } from '../../stores/usePracticeStore';
import { useVisualStore } from '../../stores/useVisualStore';
import { ChordSelector } from '../ChordSelector/ChordSelector';

const ScoreView = lazy(() =>
  import('../ScoreView/ScoreView').then((module) => ({
    default: module.ScoreView,
  })),
);

interface ChordsTabProps {
  displayNotes: number[];
  keyboardHintSuppressed: boolean;
  onChordSelect: (chordName: string, midiNotes: number[]) => void;
}

export function ChordsTab({
  displayNotes,
  keyboardHintSuppressed,
  onChordSelect,
}: ChordsTabProps) {
  const { t } = useTranslation(['drawer', 'common']);
  const mode = usePracticeStore((state) => state.mode);
  const showLiveScoreInFreePlay = useVisualStore(
    (state) => state.visualConfig.showLiveScoreInFreePlay,
  );
  const isDockedOnStage = mode === 'free' && showLiveScoreInFreePlay;

  const toggleStageDock = () => {
    useVisualStore.getState().updateVisualConfig({
      showLiveScoreInFreePlay: !showLiveScoreInFreePlay,
    });
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-h-border bg-h-elevated p-3">
        <ChordSelector
          onChordSelect={onChordSelect}
          keyboardHintSuppressed={keyboardHintSuppressed}
        />
      </div>

      <div className="space-y-2 rounded-xl border border-h-border bg-h-elevated p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-h-text">
            {t('drawer:chordsTab.staffTitle')}
          </span>
          {mode === 'free' && (
            <button
              type="button"
              onClick={toggleStageDock}
              className="rounded-md border border-h-border bg-h-bg px-2 py-1 text-xs font-medium text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              {isDockedOnStage
                ? t('drawer:chordsTab.hideFromStage')
                : t('drawer:chordsTab.pinToStage')}
            </button>
          )}
        </div>

        {isDockedOnStage ? (
          <p className="rounded-lg border border-h-border bg-h-surface px-2.5 py-2 leading-snug text-h-muted">
            {t('drawer:chordsTab.dockedNotice')}
          </p>
        ) : (
          <div className="w-full min-w-0 overflow-hidden rounded-lg border border-h-border bg-h-surface p-1.5">
            <Suspense
              fallback={
                <div
                  role="status"
                  className="flex h-[230px] w-full items-center justify-center text-h-muted"
                >
                  {t('common:loading.liveScore')}
                </div>
              }
            >
              <ScoreView displayNotes={displayNotes.length > 0 ? displayNotes : undefined} />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
}
