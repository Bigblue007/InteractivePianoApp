import { useTranslation } from 'react-i18next';
import type { Song } from '../../stores/useSongLibraryStore';

interface SongListProps {
  songs: Song[];
  onSelectSong: (song: Song) => void;
  selectedSongId?: string;
}

export function SongList({ songs, onSelectSong, selectedSongId }: SongListProps) {
  const { t } = useTranslation('drawer');
  if (songs.length === 0) {
    return (
      <div className="rounded-xl border border-h-border bg-h-elevated p-4 text-center text-h-muted">
        {t('songs.empty')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      {songs.map((song) => {
        const selected = selectedSongId === song.id;
        return (
          <button
            key={song.id}
            type="button"
            onClick={() => onSelectSong(song)}
            className={`w-full rounded-xl border p-2.5 text-left transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-h-brand ${
              selected
                ? 'border-h-brand bg-h-elevated'
                : 'border-h-border bg-h-elevated hover:border-h-brand/60'
            }`}
          >
            <div className="truncate font-semibold text-h-text">{song.title}</div>
            <div className="mt-0.5 truncate text-h-muted">{song.artist}</div>
          </button>
        );
      })}
    </div>
  );
}
