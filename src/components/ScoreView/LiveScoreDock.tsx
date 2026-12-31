import { Suspense, lazy } from 'react';
import { Music, X } from 'lucide-react';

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
  return (
    <section
      data-testid="live-score-dock"
      aria-label="Živá notová osnova"
      className="absolute top-16 right-3 z-10 w-[336px] max-w-[calc(100%-1.5rem)] rounded-2xl border border-h-border bg-h-surface/95 p-2.5 shadow-xl backdrop-blur-md"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Music className="h-3.5 w-3.5 flex-shrink-0 text-h-brand" aria-hidden="true" />
          <span className="truncate font-semibold text-h-text">Živá osnova</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Skrýt živou notovou osnovu"
          aria-label="Skrýt živou notovou osnovu"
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
              Načítání notové osnovy…
            </div>
          }
        >
          <ScoreView displayNotes={displayNotes.length > 0 ? displayNotes : undefined} />
        </Suspense>
      </div>
    </section>
  );
}
