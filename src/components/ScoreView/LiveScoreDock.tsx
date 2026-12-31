import { Suspense, lazy } from 'react';
import { Music, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ScoreView = lazy(() =>
  import('./ScoreView').then((module) => ({
    default: module.ScoreView,
  })),
);

interface LiveScoreDockProps {
  displayNotes: number[];
  onClose: () => void;
}

export function LiveScoreDock({ displayNotes, onClose }: LiveScoreDockProps) {
  const { t } = useTranslation(['music', 'common']);
  return (
    <section
      data-testid="live-score-dock"
      aria-label={t('music:liveScore.ariaLabel')}
      className="absolute top-16 right-3 z-10 w-[336px] max-w-[calc(100%-1.5rem)] rounded-2xl border border-h-border bg-h-surface/95 p-2.5 shadow-xl backdrop-blur-md"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Music className="h-3.5 w-3.5 flex-shrink-0 text-h-brand" aria-hidden="true" />
          <span className="truncate font-semibold text-h-text">
            {t('music:liveScore.title')}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t('music:liveScore.hideAria')}
          aria-label={t('music:liveScore.hideAria')}
          className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border border-h-border bg-h-elevated text-h-text transition-colors hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="w-full min-w-0 overflow-hidden rounded-lg border border-h-border bg-h-surface p-1">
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
    </section>
  );
}
