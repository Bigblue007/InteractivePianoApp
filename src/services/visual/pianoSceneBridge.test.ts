import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FREE_PLAY_RETENTION_MS,
  MAX_FREE_PLAY_LIVE_NOTES,
  createPianoSceneBridge,
} from './pianoSceneBridge';

describe('PianoSceneBridge', () => {
  it('stores note velocities, timestamps, and emits strike events', () => {
    const bridge = createPianoSceneBridge();
    const strikeSpy = vi.fn();
    const unsubscribe = bridge.onNoteStrike(strikeSpy);

    bridge.noteOn(60, 96, 1000, true);
    expect(bridge.noteVelocities[60]).toBe(96);
    expect(bridge.noteOnTimestamps[60]).toBe(1000);
    expect(bridge.freePlayLiveNotes).toHaveLength(1);
    expect(bridge.freePlayLiveNotes[0]).toMatchObject({
      midi: 60,
      velocity: 96,
      startMs: 1000,
      endMs: null,
    });
    expect(strikeSpy).toHaveBeenCalledWith(60, 96, 1000);

    bridge.noteOff(60, 1450);
    expect(bridge.noteVelocities[60]).toBe(0);
    expect(bridge.freePlayLiveNotes[0]?.endMs).toBe(1450);

    unsubscribe();
    bridge.noteOn(64, 80, 1500, false);
    expect(strikeSpy).toHaveBeenCalledTimes(1);
    expect(bridge.freePlayLiveNotes).toHaveLength(1);
  });

  it('prunes expired completed free-play notes and enforces max capacity', () => {
    const bridge = createPianoSceneBridge();

    bridge.noteOn(60, 80, 100, true);
    bridge.noteOff(60, 300);
    bridge.noteOn(64, 80, 1000, true);

    bridge.pruneFreePlayNotes(300 + DEFAULT_FREE_PLAY_RETENTION_MS + 1);
    expect(bridge.freePlayLiveNotes).toHaveLength(1);
    expect(bridge.freePlayLiveNotes[0]?.midi).toBe(64);

    for (let index = 0; index < MAX_FREE_PLAY_LIVE_NOTES + 10; index += 1) {
      bridge.noteOn(60, 70, 20_000 + index, true);
    }
    expect(bridge.freePlayLiveNotes.length).toBeLessThanOrEqual(MAX_FREE_PLAY_LIVE_NOTES);
  });

  it('tracks auto notes, pedals, highlighted/wait sets, and render stats', () => {
    const bridge = createPianoSceneBridge();
    const statsSpy = vi.fn();
    const strikeSpy = vi.fn();
    bridge.onRenderStats(statsSpy);
    bridge.onNoteStrike(strikeSpy);

    bridge.setAutoNote(67, 100);
    expect(bridge.autoActiveNotes[67]).toBe(100);
    expect(strikeSpy).toHaveBeenCalledTimes(1);
    bridge.setAutoNote(67, 0);
    expect(bridge.autoActiveNotes[67]).toBe(0);
    expect(strikeSpy).toHaveBeenCalledTimes(1);

    bridge.setPedal('sustain', 127);
    bridge.setPedal('sostenuto', 64);
    bridge.setPedal('soft', 32);
    expect(bridge.pedals).toEqual({ sustain: 127, sostenuto: 64, soft: 32 });

    bridge.setHighlightedNotes([60, 64, 67]);
    bridge.setWaitTargetNotes([72, 76]);
    expect(Array.from(bridge.highlightedNotes)).toEqual([60, 64, 67]);
    expect(Array.from(bridge.waitTargetNotes)).toEqual([72, 76]);

    bridge.setRenderStats({
      rendererType: 'webgpu',
      fps: 120,
      frameTimeMs: 8.3,
      activeParticles: 16,
    });
    expect(bridge.getRenderStats()).toEqual({
      rendererType: 'webgpu',
      fps: 120,
      frameTimeMs: 8.3,
      activeParticles: 16,
    });
    expect(statsSpy).toHaveBeenCalledTimes(1);

    bridge.clearAllNotes(5000);
    expect(bridge.noteVelocities[60]).toBe(0);
    expect(bridge.pedals.sustain).toBe(0);
  });

  it('fails fast on invalid MIDI notes, velocities, and CC values', () => {
    const bridge = createPianoSceneBridge();

    expect(() => bridge.noteOn(-1, 100, 0)).toThrow(RangeError);
    expect(() => bridge.noteOn(128, 100, 0)).toThrow(RangeError);
    expect(() => bridge.noteOn(60, 0, 0)).toThrow(RangeError);
    expect(() => bridge.noteOn(60, 128, 0)).toThrow(RangeError);
    expect(() => bridge.noteOff(200, 0)).toThrow(RangeError);
    expect(() => bridge.setPedal('sustain', 128)).toThrow(RangeError);
    expect(() => bridge.setPlaybackTimeSec(-1)).toThrow(RangeError);
    expect(() => bridge.setHighlightedNotes([60, 999])).toThrow(RangeError);
  });
});
