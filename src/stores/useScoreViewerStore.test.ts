import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORE_ZOOM,
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
} from '../services/score/OsmdScoreService';
import { useScoreViewerStore } from './useScoreViewerStore';

describe('useScoreViewerStore', () => {
  beforeEach(() => {
    useScoreViewerStore.getState().reset();
    useScoreViewerStore.getState().setZoom(DEFAULT_SCORE_ZOOM);
    useScoreViewerStore.getState().setCursorVisible(true);
    useScoreViewerStore.getState().setFollowMode(true);
  });

  it('has clean defaults and handles loaded/error/reset transitions', () => {
    expect(useScoreViewerStore.getState().status).toBe('idle');

    useScoreViewerStore.getState().setLoading();
    expect(useScoreViewerStore.getState().status).toBe('loading');

    useScoreViewerStore.getState().setLoaded(
      {
        id: 'demo-100',
        title: 'Demo',
        format: 'musicxml',
        fileName: 'demo.musicxml',
        sizeBytes: 100,
      },
      {
        measureIndex: 0,
        stepIndex: 0,
        isEndReached: false,
        notesUnderCursor: [60],
        trebleNotes: [60],
        bassNotes: [],
      },
    );
    expect(useScoreViewerStore.getState().status).toBe('ready');
    expect(useScoreViewerStore.getState().document?.title).toBe('Demo');

    useScoreViewerStore.getState().setError('Parse failed');
    expect(useScoreViewerStore.getState().status).toBe('error');
    expect(useScoreViewerStore.getState().error).toBe('Parse failed');

    useScoreViewerStore.getState().reset();
    expect(useScoreViewerStore.getState().status).toBe('idle');
    expect(useScoreViewerStore.getState().document).toBeNull();
    expect(useScoreViewerStore.getState().cursor).toBeNull();
  });

  it('clamps zoom and toggles cursor/follow flags', () => {
    useScoreViewerStore.getState().setZoom(5);
    expect(useScoreViewerStore.getState().zoom).toBe(MAX_SCORE_ZOOM);

    useScoreViewerStore.getState().setZoom(0.1);
    expect(useScoreViewerStore.getState().zoom).toBe(MIN_SCORE_ZOOM);

    useScoreViewerStore.getState().setCursorVisible(false);
    expect(useScoreViewerStore.getState().cursorVisible).toBe(false);

    useScoreViewerStore.getState().setFollowMode(false);
    expect(useScoreViewerStore.getState().followMode).toBe(false);
  });
});
