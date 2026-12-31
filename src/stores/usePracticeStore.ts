import { z } from 'zod';
import { create } from 'zustand';
import {
  DEFAULT_QWERTY_MAPPING_CONFIG,
  type QwertyMappingConfig,
} from '../services/input/qwertyMapper';
import type {
  PlaybackStateSnapshot,
  PlaybackStatus,
} from '../services/practice/playbackEngine';
import type {
  NoteSequence,
  PracticeHandFilter,
} from '../services/practice/schemas/noteSequence.schema';
import { loadStoredAppPreferences } from './useAppSettingsStore';

export const StageModeSchema = z.enum(['free', 'practice', 'score']);
export type StageMode = z.infer<typeof StageModeSchema>;
export type RecordingStatus = 'idle' | 'recording' | 'stopped';

export function parseStageMode(input: unknown): StageMode {
  const result = StageModeSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatný režim scény: ${String(input)}`);
  }
  return result.data;
}

interface PracticeStoreState {
  mode: StageMode;
  activeSequence: NoteSequence | null;
  playbackStatus: PlaybackStatus;
  positionSec: number;
  durationSec: number;
  tempoMultiplier: number;
  handFilter: PracticeHandFilter;
  waitMode: boolean;
  isWaiting: boolean;
  waitTargetNotes: readonly number[];
  loopA: number | null;
  loopB: number | null;
  qwertyConfig: QwertyMappingConfig;
  qwertyOctaveOffset: number;
  autoRecordInFreePlay: boolean;
  recordingStatus: RecordingStatus;
  recordedEventCount: number;
  recordedDurationSec: number;
  lastError: string | null;

  setMode: (mode: StageMode) => void;
  setActiveSequence: (sequence: NoteSequence | null) => void;
  syncPlaybackSnapshot: (snapshot: PlaybackStateSnapshot) => void;
  setQwertyConfig: (config: QwertyMappingConfig) => void;
  setQwertyOctaveOffset: (offset: number) => void;
  setAutoRecordInFreePlay: (enabled: boolean) => void;
  syncRecordingState: (
    status: RecordingStatus,
    eventCount: number,
    durationSec: number,
  ) => void;
  setLastError: (error: string | null) => void;
}

function extractPendingWaitNotes(snapshot: PlaybackStateSnapshot): readonly number[] {
  const waitTarget = snapshot.waitTarget;
  if (!waitTarget) {
    return [];
  }
  const unique = new Set<number>();
  for (const note of waitTarget.notes) {
    if (!note.matched) {
      unique.add(note.requiredMidi);
    }
  }
  return Array.from(unique).sort((left, right) => left - right);
}

export const usePracticeStore = create<PracticeStoreState>((set) => ({
  mode: loadStoredAppPreferences().defaultStartMode,
  activeSequence: null,
  playbackStatus: 'stopped',
  positionSec: 0,
  durationSec: 0,
  tempoMultiplier: 1,
  handFilter: 'both',
  waitMode: false,
  isWaiting: false,
  waitTargetNotes: [],
  loopA: null,
  loopB: null,
  qwertyConfig: { ...DEFAULT_QWERTY_MAPPING_CONFIG },
  qwertyOctaveOffset: 0,
  autoRecordInFreePlay: true,
  recordingStatus: 'idle',
  recordedEventCount: 0,
  recordedDurationSec: 0,
  lastError: null,

  setMode: (mode) => set({ mode: parseStageMode(mode) }),

  setActiveSequence: (activeSequence) =>
    set({
      activeSequence,
      durationSec: activeSequence?.durationSec ?? 0,
      positionSec: 0,
      isWaiting: false,
      waitTargetNotes: [],
    }),

  syncPlaybackSnapshot: (snapshot) =>
    set({
      playbackStatus: snapshot.status,
      positionSec: snapshot.positionSec,
      durationSec: snapshot.durationSec,
      tempoMultiplier: snapshot.tempoMultiplier,
      handFilter: snapshot.handFilter,
      waitMode: snapshot.waitMode,
      isWaiting: snapshot.isWaiting,
      waitTargetNotes: extractPendingWaitNotes(snapshot),
      loopA: snapshot.loopA,
      loopB: snapshot.loopB,
    }),

  setQwertyConfig: (qwertyConfig) => set({ qwertyConfig: { ...qwertyConfig } }),

  setQwertyOctaveOffset: (qwertyOctaveOffset) => set({ qwertyOctaveOffset }),

  setAutoRecordInFreePlay: (autoRecordInFreePlay) => set({ autoRecordInFreePlay }),

  syncRecordingState: (recordingStatus, recordedEventCount, recordedDurationSec) =>
    set({
      recordingStatus,
      recordedEventCount,
      recordedDurationSec,
    }),

  setLastError: (lastError) => set({ lastError }),
}));
