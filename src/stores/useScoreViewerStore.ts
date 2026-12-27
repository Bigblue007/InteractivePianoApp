import { create } from 'zustand';
import {
  DEFAULT_SCORE_ZOOM,
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
} from '../services/score/OsmdScoreService';
import type {
  NotationDocument,
  ScoreCursorSnapshot,
} from '../services/score/schemas/notation.schema';

export type ScoreViewerStatus = 'idle' | 'loading' | 'ready' | 'error';

interface ScoreViewerState {
  document: NotationDocument | null;
  status: ScoreViewerStatus;
  error: string | null;
  zoom: number;
  cursorVisible: boolean;
  followMode: boolean;
  cursor: ScoreCursorSnapshot | null;

  setLoading: () => void;
  setLoaded: (document: NotationDocument, cursor: ScoreCursorSnapshot) => void;
  setError: (error: string | null) => void;
  setZoom: (zoom: number) => void;
  setCursorVisible: (visible: boolean) => void;
  setFollowMode: (enabled: boolean) => void;
  setCursor: (cursor: ScoreCursorSnapshot | null) => void;
  reset: () => void;
}

function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return DEFAULT_SCORE_ZOOM;
  }
  return Math.max(MIN_SCORE_ZOOM, Math.min(MAX_SCORE_ZOOM, zoom));
}

export const useScoreViewerStore = create<ScoreViewerState>((set) => ({
  document: null,
  status: 'idle',
  error: null,
  zoom: DEFAULT_SCORE_ZOOM,
  cursorVisible: true,
  followMode: true,
  cursor: null,

  setLoading: () => set({ status: 'loading', error: null }),

  setLoaded: (document, cursor) =>
    set({
      document,
      cursor,
      status: 'ready',
      error: null,
    }),

  setError: (error) =>
    set((state) => ({
      error,
      status: error ? 'error' : state.status,
    })),

  setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),

  setCursorVisible: (cursorVisible) => set({ cursorVisible }),

  setFollowMode: (followMode) => set({ followMode }),

  setCursor: (cursor) => set({ cursor }),

  reset: () =>
    set({
      document: null,
      status: 'idle',
      error: null,
      cursor: null,
    }),
}));
