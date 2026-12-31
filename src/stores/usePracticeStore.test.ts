import { beforeEach, describe, expect, it } from 'vitest';
import { BasicMIDI } from 'spessasynth_core';
import { audioRuntime } from '../services/audio/AudioRuntime';
import { parseStageMode, usePracticeStore } from './usePracticeStore';

describe('usePracticeStore & AudioRuntime integration', () => {
  beforeEach(() => {
    audioRuntime.setStageMode('free');
    audioRuntime.clearFreePlayRecording();
    audioRuntime.setAutoRecordInFreePlay(true);
    audioRuntime.stopPractice();
  });

  it('records free-play notes automatically, updates bridge, and exports valid SMF .mid', () => {
    const bridge = audioRuntime.getSceneBridge();

    audioRuntime.handleUserNoteOn(60, 95, 1000);
    expect(bridge.noteVelocities[60]).toBe(95);
    expect(bridge.freePlayLiveNotes.length).toBeGreaterThanOrEqual(1);
    expect(usePracticeStore.getState().recordingStatus).toBe('recording');

    audioRuntime.handleUserPedal('sustain', 127);
    expect(bridge.pedals.sustain).toBe(127);

    audioRuntime.handleUserNoteOff(60, 1400);
    expect(bridge.noteVelocities[60]).toBe(0);

    audioRuntime.handleUserPedal('sustain', 0);
    expect(bridge.pedals.sustain).toBe(0);

    const midiBytes = audioRuntime.exportFreePlayMidi(120);
    expect(midiBytes.length).toBeGreaterThan(14);
    expect(String.fromCharCode(midiBytes[0], midiBytes[1], midiBytes[2], midiBytes[3])).toBe(
      'MThd',
    );

    const arrayBuffer = new Uint8Array(midiBytes).buffer;
    const parsed = BasicMIDI.fromArrayBuffer(arrayBuffer);
    expect(parsed.tracks.length).toBeGreaterThanOrEqual(1);
    expect(usePracticeStore.getState().recordingStatus).toBe('stopped');
  });

  it('converts a free-play recording into a practice sequence in practice mode', () => {
    audioRuntime.handleUserNoteOn(64, 100, 100);
    audioRuntime.handleUserNoteOff(64, 500);
    audioRuntime.handleUserNoteOn(67, 100, 550);
    audioRuntime.handleUserNoteOff(67, 950);

    const sequence = audioRuntime.loadRecordingIntoPractice('Moje improvizace');
    expect(sequence.source).toBe('free-play-recording');
    expect(sequence.title).toBe('Moje improvizace');
    expect(sequence.notes).toHaveLength(2);
    expect(usePracticeStore.getState().mode).toBe('practice');
    expect(usePracticeStore.getState().activeSequence?.id).toBe(sequence.id);
    expect(audioRuntime.getSceneBridge().activeSequence?.id).toBe(sequence.id);
  });

  it('validates StageMode strictly and rejects removed legacy falling mode', () => {
    expect(parseStageMode('free')).toBe('free');
    expect(parseStageMode('practice')).toBe('practice');
    expect(parseStageMode('score')).toBe('score');
    expect(() => parseStageMode('falling')).toThrow(/Neplatný režim scény/);
  });

  it('syncs unique sorted pending wait target notes from playback snapshots', () => {
    usePracticeStore.getState().syncPlaybackSnapshot({
      status: 'playing',
      isPlaying: true,
      isWaiting: true,
      positionSec: 1.0,
      durationSec: 10.0,
      tempoMultiplier: 0.75,
      handFilter: 'right',
      waitMode: true,
      waitToleranceMs: 150,
      loopA: 0,
      loopB: 4,
      activeAutoNoteIds: [],
      waitTarget: {
        active: true,
        timeSec: 1.0,
        notes: [
          { noteId: 'n1', originalMidi: 67, requiredMidi: 67, matched: false },
          { noteId: 'n2', originalMidi: 60, requiredMidi: 60, matched: false },
          { noteId: 'n3', originalMidi: 64, requiredMidi: 64, matched: true },
          { noteId: 'n4', originalMidi: 67, requiredMidi: 67, matched: false },
        ],
      },
    });

    const state = usePracticeStore.getState();
    expect(state.isWaiting).toBe(true);
    expect(state.tempoMultiplier).toBe(0.75);
    expect(state.waitTargetNotes).toEqual([60, 67]);
  });

  it('switches to score mode, clears auto/wait notes, and clears score highlights on exit', () => {
    const bridge = audioRuntime.getSceneBridge();
    bridge.setWaitTargetNotes([60, 64]);
    bridge.setAutoNote(67, 90);

    audioRuntime.setStageMode('score');
    expect(usePracticeStore.getState().mode).toBe('score');
    expect(bridge.waitTargetNotes.size).toBe(0);
    expect(bridge.autoActiveNotes[67]).toBe(0);

    audioRuntime.syncScoreCursorHighlights([60, 64, 67]);
    expect(Array.from(bridge.highlightedNotes)).toEqual([60, 64, 67]);

    audioRuntime.setStageMode('free');
    expect(usePracticeStore.getState().mode).toBe('free');
    expect(bridge.highlightedNotes.size).toBe(0);
  });
});
