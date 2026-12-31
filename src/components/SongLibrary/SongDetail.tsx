import { ArrowLeft, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Song } from '../../stores/useSongLibraryStore';
import { ChordProgression } from './ChordProgression';

interface SongDetailProps {
  song: Song;
  onChordClick: (chordName: string) => void;
  onChordStart?: (
    chordName: string,
    index: number,
    sectionIndex: number,
    chordIndexInSection: number,
  ) => void;
  onChordStop?: () => void;
  onPracticeSong?: (song: Song) => void;
  onBack: () => void;
  selectedChordIndex?: number;
  selectedSectionIndex?: number;
  selectedChordIndexInSection?: number;
}

export function SongDetail({
  song,
  onChordClick,
  onChordStart,
  onChordStop,
  onPracticeSong,
  onBack,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: SongDetailProps) {
  const { t } = useTranslation('drawer');
  return (
    <div className="flex flex-col gap-3 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            title={t('songs.backToList')}
            aria-label={t('songs.backToList')}
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-h-text hover:border-h-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <div className="min-w-0 leading-tight">
            <div className="truncate font-semibold text-h-text">{song.title}</div>
            <div className="truncate text-h-muted">{song.artist}</div>
          </div>
        </div>
        {onPracticeSong && (
          <button
            type="button"
            onClick={() => onPracticeSong(song)}
            className="inline-flex h-7 flex-shrink-0 items-center gap-1 rounded-lg bg-h-brand px-2.5 font-semibold text-h-bg hover:opacity-90"
            title={t('songs.playTitle')}
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            <span>{t('songs.play')}</span>
          </button>
        )}
      </div>

      <ChordProgression
        chords={song.chords}
        sections={song.sections}
        onChordClick={onChordClick}
        onChordStart={onChordStart}
        onChordStop={onChordStop}
        selectedChordIndex={selectedChordIndex}
        selectedSectionIndex={selectedSectionIndex}
        selectedChordIndexInSection={selectedChordIndexInSection}
      />
    </div>
  );
}
