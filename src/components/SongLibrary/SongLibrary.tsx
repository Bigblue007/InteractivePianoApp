import { useEffect } from 'react';
import {
  useSongLibraryStore,
  type Song,
} from '../../stores/useSongLibraryStore';
import { SearchBar } from './SearchBar';
import { SongList } from './SongList';
import { SongDetail } from './SongDetail';

interface SongLibraryProps {
  onChordClick: (chordName: string) => void;
  onChordStart?: (
    chordName: string,
    index: number,
    sectionIndex: number,
    chordIndexInSection: number,
  ) => void;
  onChordStop?: () => void;
  onPracticeSong?: (song: Song) => void;
  selectedChordIndex?: number;
  selectedSectionIndex?: number;
  selectedChordIndexInSection?: number;
}

export function SongLibrary({
  onChordClick,
  onChordStart,
  onChordStop,
  onPracticeSong,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: SongLibraryProps) {
  const songs = useSongLibraryStore((state) => state.songs);
  const selectedSongId = useSongLibraryStore((state) => state.selectedSongId);
  const searchQuery = useSongLibraryStore((state) => state.searchQuery);
  const setSearchQuery = useSongLibraryStore((state) => state.setSearchQuery);
  const selectSong = useSongLibraryStore((state) => state.selectSong);
  const searchSongs = useSongLibraryStore((state) => state.searchSongs);
  const initializeDefaultSongs = useSongLibraryStore(
    (state) => state.initializeDefaultSongs,
  );

  useEffect(() => {
    initializeDefaultSongs();
  }, [initializeDefaultSongs]);

  const filteredSongs = searchSongs(searchQuery);
  const selectedSong = selectedSongId
    ? songs.find((song) => song.id === selectedSongId)
    : null;

  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      {!selectedSong ? (
        <>
          <SearchBar onSearch={setSearchQuery} />
          <SongList
            songs={filteredSongs}
            onSelectSong={(song) => selectSong(song.id)}
            selectedSongId={selectedSongId ?? undefined}
          />
        </>
      ) : (
        <SongDetail
          song={selectedSong}
          onChordClick={onChordClick}
          onChordStart={onChordStart}
          onChordStop={onChordStop}
          onPracticeSong={onPracticeSong}
          onBack={() => selectSong(null)}
          selectedChordIndex={selectedChordIndex}
          selectedSectionIndex={selectedSectionIndex}
          selectedChordIndexInSection={selectedChordIndexInSection}
        />
      )}
    </div>
  );
}
