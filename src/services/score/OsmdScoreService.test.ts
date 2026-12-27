import { describe, expect, it, vi } from 'vitest';
import { MAX_MUSICXML_FILE_BYTES } from './schemas/notation.schema';
import {
  DEFAULT_SCORE_ZOOM,
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
  OsmdScoreService,
  extractCursorSnapshot,
  validateNotationFileInput,
  type OsmdInstanceAdapter,
  type OsmdNoteLike,
} from './OsmdScoreService';

interface FakeOsmdState {
  adapter: OsmdInstanceAdapter;
  setSteps: (steps: Array<{ measureIndex: number; notes: OsmdNoteLike[] }>) => void;
  getDestroyed: () => boolean;
  getLogLevels: () => string[];
  getRenderCount: () => number;
  isCursorVisible: () => boolean;
}

function createFakeOsmd(): FakeOsmdState {
  let steps: Array<{ measureIndex: number; notes: OsmdNoteLike[] }> = [];
  let index = 0;
  let destroyed = false;
  let renderCount = 0;
  let cursorVisible = false;
  const logLevels: string[] = [];

  const iterator = {
    get EndReached() {
      return index >= steps.length;
    },
    get CurrentMeasureIndex() {
      if (index >= steps.length) {
        return Math.max(0, steps.length - 1);
      }
      return steps[index].measureIndex;
    },
  };

  const adapter: OsmdInstanceAdapter = {
    zoom: DEFAULT_SCORE_ZOOM,
    Sheet: {
      TitleString: 'Prelude in C',
      ComposerString: 'Anonymous',
    },
    cursor: {
      iterator,
      show: () => {
        cursorVisible = true;
      },
      hide: () => {
        cursorVisible = false;
      },
      next: () => {
        if (index < steps.length) {
          index += 1;
        }
      },
      previous: () => {
        if (index > 0) {
          index -= 1;
        }
      },
      reset: () => {
        index = 0;
      },
      NotesUnderCursor: () => (index < steps.length ? steps[index].notes : []),
    },
    load: vi.fn(async () => undefined),
    render: () => {
      renderCount += 1;
    },
    setLogLevel: (level: string) => {
      logLevels.push(level);
    },
    destroy: () => {
      destroyed = true;
    },
  };

  return {
    adapter,
    setSteps: (nextSteps) => {
      steps = nextSteps;
      index = 0;
    },
    getDestroyed: () => destroyed,
    getLogLevels: () => logLevels,
    getRenderCount: () => renderCount,
    isCursorVisible: () => cursorVisible,
  };
}

describe('OsmdScoreService', () => {
  it('validates supported extensions and rejects files over 15 MB', () => {
    expect(validateNotationFileInput('sonata.musicxml', 1024).format).toBe('musicxml');
    expect(validateNotationFileInput('etude.xml', 1024).format).toBe('xml');
    expect(validateNotationFileInput('prelude.mxl', 2048).format).toBe('mxl');

    expect(() => validateNotationFileInput('song.pdf', 1024)).toThrow(/Nepodporovaný formát/);
    expect(() =>
      validateNotationFileInput('huge.musicxml', MAX_MUSICXML_FILE_BYTES + 1),
    ).toThrow(/15 MB/);
  });

  it('extracts cursor notes skipping rests, converts halfTone to MIDI and splits hands', () => {
    const fake = createFakeOsmd();
    fake.setSteps([
      {
        measureIndex: 2,
        notes: [
          { halfTone: 36 }, // C3 -> MIDI 48 (bass)
          { halfTone: 48 }, // C4 -> MIDI 60 (treble)
          { halfTone: 52 }, // E4 -> MIDI 64 (treble)
          { halfTone: 60, isRest: () => true }, // rest -> ignored
        ],
      },
    ]);

    const snapshot = extractCursorSnapshot(fake.adapter.cursor, 3, 60);
    expect(snapshot).toEqual({
      measureIndex: 2,
      stepIndex: 3,
      isEndReached: false,
      notesUnderCursor: [48, 60, 64],
      trebleNotes: [60, 64],
      bassNotes: [48],
    });
  });

  it('loads a score, sets warn log level, manages cursor visibility and clamps zoom', async () => {
    const fake = createFakeOsmd();
    fake.setSteps([
      { measureIndex: 0, notes: [{ halfTone: 48 }] },
      { measureIndex: 0, notes: [{ halfTone: 50 }] },
    ]);

    const service = new OsmdScoreService({} as HTMLElement, {
      createInstance: () => fake.adapter,
    });

    expect(fake.getLogLevels()).toContain('warn');

    const loaded = await service.loadFile({
      name: 'demo.musicxml',
      size: 512,
      content: '<score-partwise/>',
    });

    expect(loaded.document.title).toBe('Prelude in C');
    expect(loaded.document.composer).toBe('Anonymous');
    expect(loaded.cursor.notesUnderCursor).toEqual([60]);
    expect(fake.isCursorVisible()).toBe(true);

    service.setCursorVisible(false);
    expect(fake.isCursorVisible()).toBe(false);

    expect(service.setZoom(3.0)).toBe(MAX_SCORE_ZOOM);
    expect(service.setZoom(0.1)).toBe(MIN_SCORE_ZOOM);
    expect(fake.getRenderCount()).toBeGreaterThanOrEqual(3);

    expect(service.next().notesUnderCursor).toEqual([62]);
    expect(service.previous().notesUnderCursor).toEqual([60]);
    expect(service.next().notesUnderCursor).toEqual([62]);
    expect(service.reset().stepIndex).toBe(0);
  });

  it('advances cursor in Follow mode only after all chord notes under cursor are played', async () => {
    const fake = createFakeOsmd();
    fake.setSteps([
      { measureIndex: 0, notes: [{ halfTone: 48 }, { halfTone: 52 }] }, // C4 + E4
      { measureIndex: 0, notes: [{ halfTone: 55 }] }, // G4
    ]);

    const service = new OsmdScoreService({} as HTMLElement, {
      createInstance: () => fake.adapter,
      followMode: true,
    });

    await service.loadFile({
      name: 'chord.mxl',
      size: 1000,
      content: new Blob(['mxl']),
    });

    // Wrong note
    expect(service.handleUserNoteOn(61)).toEqual(
      expect.objectContaining({ matched: false, advanced: false }),
    );
    // First note of chord
    expect(service.handleUserNoteOn(60)).toEqual(
      expect.objectContaining({ matched: true, advanced: false }),
    );
    // Second note completes chord -> advances to G4
    const advanced = service.handleUserNoteOn(64);
    expect(advanced.matched).toBe(true);
    expect(advanced.advanced).toBe(true);
    expect(advanced.cursor.notesUnderCursor).toEqual([67]);

    // Single note advances to end
    const end = service.handleUserNoteOn(67);
    expect(end.advanced).toBe(true);
    expect(end.cursor.isEndReached).toBe(true);
  });

  it('disposes OSMD instance idempotently', () => {
    const fake = createFakeOsmd();
    const service = new OsmdScoreService({} as HTMLElement, {
      createInstance: () => fake.adapter,
    });

    service.dispose();
    service.dispose();
    expect(fake.getDestroyed()).toBe(true);
    expect(() => service.next()).toThrow(/dispose/);
  });
});
