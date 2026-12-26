import { create } from 'zustand';
import { audioRuntime } from '../services/audio/AudioRuntime';
import type { MIDINote } from '../types';
import { logger } from '../utils/logger';

interface PianoState {
  activeNotes: Set<MIDINote>;
  sustain: boolean;

  noteOn: (midi: MIDINote, velocity?: number) => void;
  noteOff: (midi: MIDINote) => void;
  setSustain: (sustain: boolean) => void;
  setNoteVisual: (midi: MIDINote, pressed: boolean) => void;
  setSustainVisual: (sustain: boolean) => void;
  clearAll: () => void;
}

export const usePianoStore = create<PianoState>((set) => ({
  activeNotes: new Set(),
  sustain: false,

  noteOn: (midi: MIDINote, velocity = 100) => {
    // C5 fix: ověřit stav enginu a ošetřit chyby — nerozsvítit klávesu bez zvuku
    const engine = audioRuntime.getAudioEngine();
    if (engine.getState() !== 'ready') {
      logger.warn('usePianoStore', `noteOn(${String(midi)}) ignorován: audio engine není připraven`);
      return;
    }

    try {
      engine.noteOn(midi, velocity);
    } catch (error) {
      logger.error('usePianoStore', `noteOn(${String(midi)}) selhal`, error);
      return;
    }

    set((state) => {
      const nextActiveNotes = new Set(state.activeNotes);
      nextActiveNotes.add(midi);
      return { activeNotes: nextActiveNotes };
    });
  },

  noteOff: (midi: MIDINote) => {
    const engine = audioRuntime.getAudioEngine();
    if (engine.getState() === 'ready') {
      try {
        engine.noteOff(midi);
      } catch (error) {
        logger.error('usePianoStore', `noteOff(${String(midi)}) selhal`, error);
      }
    }

    set((state) => {
      const nextActiveNotes = new Set(state.activeNotes);
      nextActiveNotes.delete(midi);
      return { activeNotes: nextActiveNotes };
    });
  },

  setSustain: (sustain: boolean) => {
    const engine = audioRuntime.getAudioEngine();
    if (engine.getState() === 'ready') {
      try {
        engine.setPedal('sustain', sustain ? 127 : 0);
      } catch (error) {
        logger.error('usePianoStore', 'setSustain selhal', error);
      }
    }

    set({ sustain });
  },

  setNoteVisual: (midi: MIDINote, pressed: boolean) => {
    set((state) => {
      const hasNote = state.activeNotes.has(midi);
      if (pressed === hasNote) {
        return state;
      }
      const nextActiveNotes = new Set(state.activeNotes);
      if (pressed) {
        nextActiveNotes.add(midi);
      } else {
        nextActiveNotes.delete(midi);
      }
      return { activeNotes: nextActiveNotes };
    });
  },

  setSustainVisual: (sustain: boolean) => {
    set({ sustain });
  },

  clearAll: () => {
    // C4 fix: uvolnit pedál a zastavit noty místo předčasného dispose()
    const engine = audioRuntime.getAudioEngine();
    if (engine.getState() === 'ready') {
      try {
        engine.setPedal('sustain', 0);
        engine.stopAllNotes(true);
      } catch (error) {
        logger.error('usePianoStore', 'clearAll selhal při zastavování not', error);
      }
    }

    set({
      activeNotes: new Set(),
      sustain: false,
    });
  },
}));
