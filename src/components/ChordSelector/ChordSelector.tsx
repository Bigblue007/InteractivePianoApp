import { logger } from '../../utils/logger';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import {
  buildRootPositionMidiChord,
  formatInvertedChordName,
  invertMidiChord,
} from '../../services/chord/ChordDetector';
import { useAudioStore } from '../../stores/useAudioStore';
import { useChordSelectionStore } from '../../stores/useChordSelectionStore';
import { useNotationStore } from '../../stores/useNotationStore';
import {
  getPitchClassesForPreference,
  midiToNoteName,
  respellPitchClass,
} from '../../utils/notes';
import { DropdownSelect } from '../common/DropdownSelect/DropdownSelect';

interface ChordSelectorProps {
  onChordSelect?: (chordName: string, midiNotes: number[]) => void;
  keyboardHintSuppressed?: boolean;
}

const CHORD_TYPES = [
  { name: '', label: 'maj' },
  { name: 'm', label: 'm' },
  { name: '5', label: '5' },
  { name: '7', label: '7' },
  { name: 'm7', label: 'm7' },
  { name: 'maj7', label: 'maj7' },
  { name: 'dim', label: 'dim' },
  { name: 'aug', label: 'aug' },
  { name: 'sus2', label: 'sus2' },
  { name: 'sus4', label: 'sus4' },
  { name: '7sus4', label: '7sus4' },
  { name: 'add9', label: 'add9' },
  { name: '6', label: '6' },
  { name: 'm6', label: 'm6' },
  { name: '9', label: '9' },
  { name: 'm9', label: 'm9' },
  { name: 'maj9', label: 'maj9' },
  { name: '11', label: '11' },
];

const DEFAULT_OCTAVE = 4; // C4 jako základní oktáva

function isSameVoicing(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((note, index) => note === b[index]);
}

function computeVoicingForOffset(
  chordName: string,
  offset: number,
  inversion: number,
): number[] {
  const candidateRoot = buildRootPositionMidiChord(chordName, DEFAULT_OCTAVE + offset);
  const candidateMaxInversion = Math.min(3, Math.max(0, candidateRoot.length - 1));
  return invertMidiChord(candidateRoot, Math.min(inversion, candidateMaxInversion));
}

export function ChordSelector({
  onChordSelect,
  keyboardHintSuppressed = false,
}: ChordSelectorProps) {
  const { t } = useTranslation('music');
  const selectedRoot = useChordSelectionStore((state) => state.selectedRoot);
  const selectedType = useChordSelectionStore((state) => state.selectedType);
  const octaveOffset = useChordSelectionStore((state) => state.octaveOffset);
  const inversion = useChordSelectionStore((state) => state.inversion);
  const showOnKeyboard = useChordSelectionStore((state) => state.showOnKeyboard);
  const setSelectedRoot = useChordSelectionStore((state) => state.setSelectedRoot);
  const setSelectedType = useChordSelectionStore((state) => state.setSelectedType);
  const setOctaveOffset = useChordSelectionStore((state) => state.setOctaveOffset);
  const setInversion = useChordSelectionStore((state) => state.setInversion);
  const toggleShowOnKeyboard = useChordSelectionStore(
    (state) => state.toggleShowOnKeyboard,
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isAutoInitializing, setIsAutoInitializing] = useState(false);
  const playingNotesRef = useRef<number[]>([]);
  const hasSyncedSelectionRef = useRef<boolean>(false);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const standard = useNotationStore((state) => state.standard);
  const accidentalPreference = useNotationStore((state) => state.accidentalPreference);
  const normalizeChord = useNotationStore((state) => state.normalizeChordName);
  // Uložit normalizeChord do ref, aby se neměnila reference při každém renderu
  const normalizeChordRef = useRef(normalizeChord);
  normalizeChordRef.current = normalizeChord;

  const rootNotes = useMemo(
    () => getPitchClassesForPreference(accidentalPreference),
    [accidentalPreference],
  );

  const effectiveRoot = useMemo(
    () => respellPitchClass(selectedRoot, accidentalPreference),
    [selectedRoot, accidentalPreference],
  );

  // Dynamicky generovat labely podle standardu
  const chordTypesWithLabels = useMemo(() => {
    return CHORD_TYPES.map((type) => {
      if (type.name === '') {
        return {
          ...type,
          label: standard === 'jazz' ? '' : 'maj',
        };
      }
      return type;
    });
  }, [standard]);

  // Základní tvar akordu v aktuální oktávě
  const rootPositionNotes = useMemo(
    () =>
      buildRootPositionMidiChord(
        effectiveRoot + selectedType,
        DEFAULT_OCTAVE + octaveOffset,
      ),
    [effectiveRoot, selectedType, octaveOffset],
  );

  const maxInversion = Math.min(3, Math.max(0, rootPositionNotes.length - 1));
  const effectiveInversion = Math.min(inversion, maxInversion);

  // MIDI noty po aplikování zvoleného obratu
  const chordMidiNotes = useMemo(
    () => invertMidiChord(rootPositionNotes, effectiveInversion),
    [rootPositionNotes, effectiveInversion],
  );

  // Zobrazit název akordu podle standardu vč. slash notace obratu
  const currentChordName = useMemo(() => {
    const rawChordName =
      standard === 'classical' && selectedType === ''
        ? `${effectiveRoot}M`
        : effectiveRoot + selectedType;
    const withInversion = formatInvertedChordName(
      rawChordName,
      chordMidiNotes,
      effectiveInversion,
    );
    return normalizeChord(withInversion);
  }, [effectiveRoot, selectedType, standard, chordMidiNotes, effectiveInversion, normalizeChord]);

  // Synchronizovat výběr s klaviaturou pouze pokud uživatel zvýraznění aktivoval
  useEffect(() => {
    if (!onChordSelect) {
      return;
    }
    if (showOnKeyboard && chordMidiNotes.length > 0) {
      hasSyncedSelectionRef.current = true;
      onChordSelect(currentChordName, chordMidiNotes);
      return;
    }
    if (!showOnKeyboard && hasSyncedSelectionRef.current) {
      hasSyncedSelectionRef.current = false;
      onChordSelect('', []);
    }
  }, [showOnKeyboard, currentChordName, chordMidiNotes, onChordSelect]);

  const canTransposeUp = useMemo(() => {
    if (chordMidiNotes.length === 0 || octaveOffset >= 3) {
      return false;
    }
    const nextNotes = computeVoicingForOffset(
      effectiveRoot + selectedType,
      octaveOffset + 1,
      effectiveInversion,
    );
    return nextNotes.length > 0 && !isSameVoicing(nextNotes, chordMidiNotes);
  }, [effectiveRoot, selectedType, octaveOffset, effectiveInversion, chordMidiNotes]);

  const canTransposeDown = useMemo(() => {
    if (chordMidiNotes.length === 0 || octaveOffset <= -3) {
      return false;
    }
    const prevNotes = computeVoicingForOffset(
      effectiveRoot + selectedType,
      octaveOffset - 1,
      effectiveInversion,
    );
    return prevNotes.length > 0 && !isSameVoicing(prevNotes, chordMidiNotes);
  }, [effectiveRoot, selectedType, octaveOffset, effectiveInversion, chordMidiNotes]);

  const handleRootChange = (nextRoot: string) => {
    setSelectedRoot(nextRoot);
  };

  const handleTypeChange = (nextType: string) => {
    setSelectedType(nextType);
  };

  const handleInversionChange = (nextInversion: number) => {
    setInversion(nextInversion);
  };

  // Funkce pro transpozici nahoru
  const transposeUp = () => {
    if (canTransposeUp) {
      setOctaveOffset(octaveOffset + 1);
    }
  };

  // Funkce pro transpozici dolů
  const transposeDown = () => {
    if (canTransposeDown) {
      setOctaveOffset(octaveOffset - 1);
    }
  };

  // Funkce pro spuštění přehrávání akordu (hold)
  const startPlayingChord = async (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();

    if (chordMidiNotes.length === 0 || isPlaying) return;

    // Automatická inicializace při prvním kliknutí, pokud audio není inicializováno
    if (!audioInitialized && !isAutoInitializing) {
      setIsAutoInitializing(true);
      const initialized = await audioRuntime.initializeAudio();
      setIsAutoInitializing(false);
      if (!initialized) {
        logger.warn('ChordSelector', 'Nepodařilo se automaticky inicializovat audio');
        return;
      }
    }

    const engine = audioRuntime.getAudioEngine();
    if (engine.getState() !== 'ready') return;

    const sceneBridge = audioRuntime.getSceneBridge();
    const notesToPlay = [...chordMidiNotes];
    playingNotesRef.current = notesToPlay;
    setIsPlaying(true);

    // Přehrát noty a vizuálně je stisknout na klaviatuře ve všech režimech
    notesToPlay.forEach((midi) => {
      engine.noteOn(midi, 127);
      sceneBridge.setAutoNote(midi, 110);
    });
  };

  // Funkce pro zastavení přehrávání akordu
  const stopPlayingChord = useCallback(
    (e?: React.MouseEvent | React.TouchEvent) => {
      if (e) {
        e.preventDefault();
      }
      const heldNotes = playingNotesRef.current;
      if (heldNotes.length === 0) {
        setIsPlaying(false);
        return;
      }

      playingNotesRef.current = [];
      const sceneBridge = audioRuntime.getSceneBridge();
      const engine = audioRuntime.getAudioEngine();
      const engineReady = engine.getState() === 'ready';

      // Zastavit přesně ty noty, které byly spuštěny (zvuk i vizuál)
      heldNotes.forEach((midi) => {
        sceneBridge.setAutoNote(midi, 0);
        if (engineReady) {
          engine.noteOff(midi);
        }
      });

      setIsPlaying(false);
    },
    [],
  );

  // Uvolnit držené noty při ztrátě fokusu okna nebo odmontování komponenty
  useEffect(() => {
    const handleWindowBlur = () => {
      stopPlayingChord();
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      stopPlayingChord();
    };
  }, [stopPlayingChord]);

  const inversionOptions = useMemo(
    () => [
      { value: 0, shortLabel: t('chord.inversions.rootShort'), title: t('chord.inversions.rootTitle') },
      { value: 1, shortLabel: t('chord.inversions.firstShort'), title: t('chord.inversions.firstTitle') },
      { value: 2, shortLabel: t('chord.inversions.secondShort'), title: t('chord.inversions.secondTitle') },
      { value: 3, shortLabel: t('chord.inversions.thirdShort'), title: t('chord.inversions.thirdTitle') },
    ],
    [t],
  );

  return (
    <div className="space-y-3 text-xs text-h-text">
      <div className="font-semibold text-h-text">{t('chord.title')}</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <span id="root-select-label" className="text-h-muted">
            {t('chord.rootLabel')}
          </span>
          <DropdownSelect
            id="root-select"
            ariaLabelledBy="root-select-label"
            value={effectiveRoot}
            options={rootNotes.map((note) => ({ value: note, label: note }))}
            onChange={handleRootChange}
            menuWidthClassName="min-w-[110px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
          />
        </div>

        <div className="flex flex-col gap-1">
          <span id="type-select-label" className="text-h-muted">
            {t('chord.typeLabel')}
          </span>
          <DropdownSelect
            id="type-select"
            ariaLabelledBy="type-select-label"
            value={selectedType}
            options={chordTypesWithLabels.map((type) => ({
              value: type.name,
              label:
                type.name === ''
                  ? standard === 'jazz'
                    ? t('chord.majorLabel')
                    : 'maj'
                  : type.label,
            }))}
            onChange={handleTypeChange}
            menuAlign="right"
            menuWidthClassName="min-w-[120px]"
            triggerClassName="h-8 rounded-lg border border-h-border bg-h-bg px-2 text-xs text-h-text hover:border-h-brand"
          />
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-h-border bg-h-bg p-2.5 text-center">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={transposeDown}
            disabled={!canTransposeDown}
            title={t('chord.transposeDownTitle')}
            className="h-7 rounded-md border border-h-border bg-h-elevated px-2 font-mono text-h-text hover:border-h-brand disabled:opacity-45"
          >
            − oct.
          </button>
          <div className="text-lg font-semibold text-h-brand">{currentChordName}</div>
          <button
            type="button"
            onClick={transposeUp}
            disabled={!canTransposeUp}
            title={t('chord.transposeUpTitle')}
            className="h-7 rounded-md border border-h-border bg-h-elevated px-2 font-mono text-h-text hover:border-h-brand disabled:opacity-45"
          >
            + oct.
          </button>
        </div>
        {maxInversion >= 1 && (
          <div
            role="radiogroup"
            aria-label={t('chord.inversionAria')}
            className="flex items-center justify-center gap-1"
          >
            {inversionOptions.filter((option) => option.value <= maxInversion).map((option) => {
              const selected = effectiveInversion === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={option.title}
                  onClick={() => handleInversionChange(option.value)}
                  className={`h-6 min-w-[40px] rounded-md px-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                    selected
                      ? 'bg-h-brand font-semibold text-h-bg'
                      : 'border border-h-border bg-h-elevated text-h-text hover:border-h-brand'
                  }`}
                >
                  {option.shortLabel}
                </button>
              );
            })}
          </div>
        )}
        {chordMidiNotes.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-h-muted">
            <span className="font-mono">
              {chordMidiNotes.map((midi) => midiToNoteName(midi, accidentalPreference)).join(' · ')}
            </span>
            <span>({t('chord.notesCount', { count: chordMidiNotes.length })})</span>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={startPlayingChord}
            onMouseUp={stopPlayingChord}
            onMouseLeave={stopPlayingChord}
            onTouchStart={startPlayingChord}
            onTouchEnd={stopPlayingChord}
            onContextMenu={(e) => e.preventDefault()}
            disabled={chordMidiNotes.length === 0 || isAutoInitializing}
            className={`h-8 flex-1 rounded-lg font-semibold transition-colors disabled:opacity-45 ${
              isPlaying
                ? 'bg-h-wait text-h-bg'
                : 'bg-h-brand text-h-bg hover:opacity-90'
            }`}
          >
            {isAutoInitializing
              ? t('chord.initializing')
              : isPlaying
                ? t('chord.holding')
                : t('chord.holdToPlay')}
          </button>
          <button
            type="button"
            aria-pressed={!keyboardHintSuppressed && showOnKeyboard}
            disabled={keyboardHintSuppressed}
            onClick={toggleShowOnKeyboard}
            title={
              keyboardHintSuppressed
                ? t('chord.keyboardBusyTitle')
                : t('chord.keyboardTitle')
            }
            className={`h-8 flex-shrink-0 rounded-lg px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-h-brand ${
              !keyboardHintSuppressed && showOnKeyboard
                ? 'bg-h-brand font-semibold text-h-bg'
                : 'border border-h-border bg-h-elevated text-h-text hover:border-h-brand'
            }`}
          >
            {keyboardHintSuppressed
              ? t('chord.keyboardBusy')
              : showOnKeyboard
                ? t('chord.keyboardActive')
                : t('chord.keyboard')}
          </button>
        </div>
      </div>
    </div>
  );
}

