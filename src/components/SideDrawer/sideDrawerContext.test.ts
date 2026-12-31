import { describe, expect, it } from 'vitest';
import {
  getRecommendedDrawerTab,
  resolveDrawerTabForModeChange,
  resolveKeyboardHighlightOwner,
} from './sideDrawerContext';

describe('sideDrawerContext', () => {
  it('recommends a contextual drawer tab for each workspace mode', () => {
    expect(getRecommendedDrawerTab('free')).toBe('chords');
    expect(getRecommendedDrawerTab('practice')).toBe('library');
    expect(getRecommendedDrawerTab('score')).toBe('dsp');
  });

  it('switches content tabs on mode change while keeping global tool tabs sticky', () => {
    expect(resolveDrawerTabForModeChange('chords', 'practice')).toBe('library');
    expect(resolveDrawerTabForModeChange('library', 'free')).toBe('chords');
    expect(resolveDrawerTabForModeChange('library', 'score')).toBe('dsp');

    expect(resolveDrawerTabForModeChange('dsp', 'free')).toBe('dsp');
    expect(resolveDrawerTabForModeChange('dsp', 'practice')).toBe('dsp');
    expect(resolveDrawerTabForModeChange('palettes', 'practice')).toBe('palettes');
    expect(resolveDrawerTabForModeChange('palettes', 'score')).toBe('palettes');
  });

  it('resolves keyboard highlight ownership with deterministic priority', () => {
    const scoreOwner = resolveKeyboardHighlightOwner({
      mode: 'score',
      playbackStatus: 'playing',
      isWaiting: true,
      hasChordSelection: true,
    });
    expect(scoreOwner.owner).toBe('score-cursor');
    expect(scoreOwner.suppressesChordHints).toBe(true);
    expect(scoreOwner.noticeMessage).toContain('kurzor');

    const waitOwner = resolveKeyboardHighlightOwner({
      mode: 'practice',
      playbackStatus: 'playing',
      isWaiting: true,
      hasChordSelection: true,
    });
    expect(waitOwner.owner).toBe('wait-mode');
    expect(waitOwner.suppressesChordHints).toBe(true);

    const playbackOwner = resolveKeyboardHighlightOwner({
      mode: 'practice',
      playbackStatus: 'playing',
      isWaiting: false,
      hasChordSelection: true,
    });
    expect(playbackOwner.owner).toBe('playback');
    expect(playbackOwner.suppressesChordHints).toBe(true);

    const chordOwner = resolveKeyboardHighlightOwner({
      mode: 'free',
      playbackStatus: 'stopped',
      isWaiting: false,
      hasChordSelection: true,
    });
    expect(chordOwner.owner).toBe('chord-hint');
    expect(chordOwner.suppressesChordHints).toBe(false);
    expect(chordOwner.noticeMessage).toBeNull();

    const freeOwner = resolveKeyboardHighlightOwner({
      mode: 'free',
      playbackStatus: 'stopped',
      isWaiting: false,
      hasChordSelection: false,
    });
    expect(freeOwner.owner).toBe('free-play');
    expect(freeOwner.suppressesChordHints).toBe(false);
    expect(freeOwner.badgeLabel).toBeNull();
  });
});
