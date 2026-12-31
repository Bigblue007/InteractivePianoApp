import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import {
  MAX_MIDI_FILE_BYTES,
  convertChordProgressionToNoteSequence,
  parseMidiToNoteSequence,
} from '../../services/practice/midiSongParser';
import type { Song } from '../../stores/useSongLibraryStore';
import { SongLibrary } from '../SongLibrary/SongLibrary';

interface LibraryTabProps {
  onChordClick: (chordName: string) => void;
  onChordStart: (
    chordName: string,
    index: number,
    sectionIndex: number,
    chordIndexInSection: number,
  ) => void;
  onChordStop: () => void;
  selectedChordIndex?: number;
  selectedSectionIndex?: number;
  selectedChordIndexInSection?: number;
}

export function LibraryTab({
  onChordClick,
  onChordStart,
  onChordStop,
  selectedChordIndex,
  selectedSectionIndex,
  selectedChordIndexInSection,
}: LibraryTabProps) {
  const { t } = useTranslation('drawer');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importInfo, setImportInfo] = useState<string | null>(null);

  const handleMidiImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setImportError(null);
    setImportInfo(null);

    if (file.size > MAX_MIDI_FILE_BYTES) {
      setImportError(t('library.fileTooLarge'));
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const sequence = parseMidiToNoteSequence(buffer, { fileName: file.name });
      audioRuntime.loadPracticeSequence(sequence);
      audioRuntime.setStageMode('practice');
      setImportInfo(
        t('library.loaded', { title: sequence.title, count: sequence.notes.length }),
      );
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : t('library.loadError'),
      );
    }
  };

  const handlePracticeSong = (song: Song) => {
    setImportError(null);
    try {
      const sequence = convertChordProgressionToNoteSequence({
        id: song.id,
        title: song.title,
        artist: song.artist,
        chords: song.chords,
        sections: song.sections,
      });
      audioRuntime.loadPracticeSequence(sequence);
      audioRuntime.setStageMode('practice');
      audioRuntime.playPractice();
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : t('library.convertError'),
      );
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-h-text">{t('library.title')}</span>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('library.importMid')}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".mid,.midi"
          onChange={(event) => {
            void handleMidiImport(event);
          }}
          className="hidden"
        />
      </div>

      {importError && (
        <div
          role="alert"
          className="rounded-lg border border-h-danger/50 bg-h-danger/10 px-2.5 py-2 text-h-danger"
        >
          {importError}
        </div>
      )}

      {importInfo && (
        <div className="rounded-lg border border-h-success/40 bg-h-success/10 px-2.5 py-2 text-h-success">
          {importInfo}
        </div>
      )}

      <SongLibrary
        onChordClick={onChordClick}
        onChordStart={onChordStart}
        onChordStop={onChordStop}
        onPracticeSong={handlePracticeSong}
        selectedChordIndex={selectedChordIndex}
        selectedSectionIndex={selectedSectionIndex}
        selectedChordIndexInSection={selectedChordIndexInSection}
      />
    </div>
  );
}
