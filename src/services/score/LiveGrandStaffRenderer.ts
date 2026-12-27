import {
  Accidental,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  TextBracket,
  Voice,
} from 'vexflow/bravura';
import { logger } from '../../utils/logger';
import {
  MAX_STAFF_MIDI,
  MIN_STAFF_MIDI,
  mapMidiNotesToGrandStaff,
  type GrandStaffMapping,
  type MappedStaffNote,
} from './midiToStaffMapper';
import {
  GrandStaffOptionsSchema,
  type GrandStaffOptions,
} from './schemas/notation.schema';

export const TREBLE_STAVE_Y = 24;
export const BASS_STAVE_Y = 118;
export const GRAND_STAFF_HEIGHT = 230;
export const MIN_STAVE_WIDTH = 220;
export const DEFAULT_STAVE_WIDTH = 290;
export const STAVE_LEFT_MARGIN = 22;
export const STAVE_RIGHT_MARGIN = 12;

export interface GrandStaffThemePalette {
  background: string;
  ink: string;
}

export const GRAND_STAFF_THEMES: Record<GrandStaffOptions['theme'], GrandStaffThemePalette> = {
  paper: { background: '#ffffff', ink: '#18181b' },
  light: { background: 'transparent', ink: '#1c1e24' },
  dark: { background: 'transparent', ink: '#f2f0eb' },
};

export interface GrandStaffFrame {
  mapping: GrandStaffMapping;
  options: GrandStaffOptions;
  width: number;
  height: number;
  trebleY: number;
  bassY: number;
  palette: GrandStaffThemePalette;
  renderKey: string;
}

export interface LiveGrandStaffRendererOptions {
  initialWidth?: number;
  initialOptions?: Partial<GrandStaffOptions>;
  scheduleFrame?: (callback: () => void) => number;
  cancelFrame?: (handle: number) => void;
  fontsReady?: Promise<unknown>;
  drawFrame?: (frame: GrandStaffFrame) => void;
}

function sanitizeMidiNotes(midiNotes: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const rawMidi of midiNotes) {
    if (!Number.isInteger(rawMidi)) {
      continue;
    }
    if (rawMidi < MIN_STAFF_MIDI || rawMidi > MAX_STAFF_MIDI) {
      continue;
    }
    unique.add(rawMidi);
  }
  return Array.from(unique).sort((left, right) => left - right);
}

function createVexStaveNote(
  notes: readonly MappedStaffNote[],
  clef: 'treble' | 'bass',
  ink: string,
): StaveNote | null {
  if (notes.length === 0) {
    return null;
  }

  const staveNote = new StaveNote({
    keys: notes.map((note) => note.vexKey),
    duration: 'w',
    clef,
  });

  staveNote.setStyle({ fillStyle: ink, strokeStyle: ink });

  for (let index = 0; index < notes.length; index += 1) {
    const accidental = notes[index].displayAccidental;
    if (accidental !== null) {
      staveNote.addModifier(new Accidental(accidental), index);
    }
  }

  return staveNote;
}

function defaultDrawGrandStaff(
  container: HTMLDivElement,
  frame: GrandStaffFrame,
): void {
  container.innerHTML = '';

  const renderer = new Renderer(container, Renderer.Backends.SVG);
  renderer.resize(frame.width, frame.height);

  const ctx = renderer.getContext();
  ctx.clear();

  if (frame.palette.background !== 'transparent') {
    ctx.setFillStyle(frame.palette.background);
    ctx.fillRect(0, 0, frame.width, frame.height);
  }

  ctx.setFillStyle(frame.palette.ink);
  ctx.setStrokeStyle(frame.palette.ink);

  const staveWidth = Math.max(
    120,
    frame.width - STAVE_LEFT_MARGIN - STAVE_RIGHT_MARGIN,
  );

  // Klavírní dvoj-osnova: houslový klíč vždy nahoře, basový vždy dole
  const trebleStave = new Stave(STAVE_LEFT_MARGIN, frame.trebleY, staveWidth);
  trebleStave.addClef('treble');
  if (frame.options.keySignature !== 'C' && frame.options.keySignature !== 'Am') {
    trebleStave.addKeySignature(frame.options.keySignature);
  }
  trebleStave.setStyle({ fillStyle: frame.palette.ink, strokeStyle: frame.palette.ink });
  trebleStave.setContext(ctx).draw();

  const bassStave = new Stave(STAVE_LEFT_MARGIN, frame.bassY, staveWidth);
  bassStave.addClef('bass');
  if (frame.options.keySignature !== 'C' && frame.options.keySignature !== 'Am') {
    bassStave.addKeySignature(frame.options.keySignature);
  }
  bassStave.setStyle({ fillStyle: frame.palette.ink, strokeStyle: frame.palette.ink });
  bassStave.setContext(ctx).draw();

  const braceConnector = new StaveConnector(trebleStave, bassStave);
  braceConnector.setType(StaveConnector.type.BRACE);
  braceConnector.setContext(ctx).draw();

  const leftLineConnector = new StaveConnector(trebleStave, bassStave);
  leftLineConnector.setType(StaveConnector.type.SINGLE_LEFT);
  leftLineConnector.setContext(ctx).draw();

  const rightLineConnector = new StaveConnector(trebleStave, bassStave);
  rightLineConnector.setType(StaveConnector.type.SINGLE_RIGHT);
  rightLineConnector.setContext(ctx).draw();

  const formatWidth = Math.max(60, trebleStave.getNoteEndX() - trebleStave.getNoteStartX() - 16);

  const trebleNote = createVexStaveNote(
    frame.mapping.trebleNotes,
    'treble',
    frame.palette.ink,
  );
  if (trebleNote) {
    const trebleVoice = new Voice({ numBeats: 4, beatValue: 4 });
    trebleVoice.addTickables([trebleNote]);
    new Formatter().joinVoices([trebleVoice]).format([trebleVoice], formatWidth);
    trebleVoice.draw(ctx, trebleStave);

    if (frame.mapping.needsOttavaAlta) {
      const ottavaAlta = new TextBracket({
        start: trebleNote,
        stop: trebleNote,
        text: '8va',
        position: TextBracket.Position.TOP,
      });
      ottavaAlta.setDashed(true, [5, 5]);
      ottavaAlta.setFont({ family: 'serif', size: 12, weight: 'italic' });
      ottavaAlta.setContext(ctx).draw();
    }
  }

  const bassNote = createVexStaveNote(
    frame.mapping.bassNotes,
    'bass',
    frame.palette.ink,
  );
  if (bassNote) {
    const bassVoice = new Voice({ numBeats: 4, beatValue: 4 });
    bassVoice.addTickables([bassNote]);
    new Formatter().joinVoices([bassVoice]).format([bassVoice], formatWidth);
    bassVoice.draw(ctx, bassStave);

    if (frame.mapping.needsOttavaBassa) {
      const ottavaBassa = new TextBracket({
        start: bassNote,
        stop: bassNote,
        text: '8vb',
        position: TextBracket.Position.BOTTOM,
      });
      ottavaBassa.setDashed(true, [5, 5]);
      ottavaBassa.setFont({ family: 'serif', size: 12, weight: 'italic' });
      ottavaBassa.setContext(ctx).draw();
    }
  }
}

export class LiveGrandStaffRenderer {
  private readonly container: HTMLDivElement;
  private readonly scheduleFrame: (callback: () => void) => number;
  private readonly cancelFrame: (handle: number) => void;
  private readonly drawFrame: (frame: GrandStaffFrame) => void;

  private options: GrandStaffOptions;
  private pendingMidiNotes: number[] = [];
  private containerWidth: number;
  private pendingFrameId: number | null = null;
  private lastRenderedKey: string | null = null;
  private fontsAreReady = false;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLDivElement,
    rendererOptions?: LiveGrandStaffRendererOptions,
  ) {
    this.container = container;
    this.options = GrandStaffOptionsSchema.parse(rendererOptions?.initialOptions ?? {});
    this.containerWidth = Math.max(
      MIN_STAVE_WIDTH,
      Math.floor(rendererOptions?.initialWidth ?? this.measureContainerWidth()),
    );

    this.scheduleFrame =
      rendererOptions?.scheduleFrame ??
      ((callback: () => void) => requestAnimationFrame(callback));
    this.cancelFrame =
      rendererOptions?.cancelFrame ??
      ((handle: number) => cancelAnimationFrame(handle));
    this.drawFrame =
      rendererOptions?.drawFrame ??
      ((frame: GrandStaffFrame) => defaultDrawGrandStaff(this.container, frame));

    const fontsPromise =
      rendererOptions?.fontsReady ??
      (typeof document !== 'undefined' && 'fonts' in document
        ? document.fonts.ready
        : Promise.resolve());

    void fontsPromise
      .catch((error: unknown) => {
        logger.warn('LiveGrandStaffRenderer', 'Čekání na fonty selhalo', error);
      })
      .finally(() => {
        this.fontsAreReady = true;
        if (!this.disposed) {
          this.scheduleFlush();
        }
      });

    this.setupResizeObserver();
  }

  renderNotes(
    midiNotes: readonly number[],
    optionsPatch?: Partial<GrandStaffOptions>,
  ): void {
    if (this.disposed) {
      return;
    }

    if (optionsPatch) {
      this.options = GrandStaffOptionsSchema.parse({
        ...this.options,
        ...optionsPatch,
      });
    }

    this.pendingMidiNotes = sanitizeMidiNotes(midiNotes);
    this.scheduleFlush();
  }

  setOptions(optionsPatch: Partial<GrandStaffOptions>): void {
    if (this.disposed) {
      return;
    }

    this.options = GrandStaffOptionsSchema.parse({
      ...this.options,
      ...optionsPatch,
    });
    this.scheduleFlush();
  }

  setWidth(width: number): void {
    if (this.disposed) {
      return;
    }

    const nextWidth = Math.max(MIN_STAVE_WIDTH, Math.floor(width));
    if (nextWidth === this.containerWidth) {
      return;
    }
    this.containerWidth = nextWidth;
    this.scheduleFlush();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    if (this.pendingFrameId !== null) {
      this.cancelFrame(this.pendingFrameId);
      this.pendingFrameId = null;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  private measureContainerWidth(): number {
    const measured = this.container.clientWidth;
    return measured > 0 ? measured : DEFAULT_STAVE_WIDTH;
  }

  private setupResizeObserver(): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) {
        return;
      }
      const entry = entries[0];
      const nextWidth = Math.max(
        MIN_STAVE_WIDTH,
        Math.floor(entry ? entry.contentRect.width : this.measureContainerWidth()),
      );
      if (nextWidth !== this.containerWidth) {
        this.containerWidth = nextWidth;
        this.scheduleFlush();
      }
    });

    this.resizeObserver.observe(this.container);
  }

  private scheduleFlush(): void {
    if (this.disposed || !this.fontsAreReady || this.pendingFrameId !== null) {
      return;
    }

    this.pendingFrameId = this.scheduleFrame(() => {
      this.pendingFrameId = null;
      this.flush();
    });
  }

  private flush(): void {
    if (this.disposed) {
      return;
    }

    const mapping = mapMidiNotesToGrandStaff(this.pendingMidiNotes, this.options);
    const renderKey = `${mapping.fingerprint}|${this.containerWidth}x${GRAND_STAFF_HEIGHT}`;

    if (renderKey === this.lastRenderedKey) {
      return;
    }

    const frame: GrandStaffFrame = {
      mapping,
      options: this.options,
      width: this.containerWidth,
      height: GRAND_STAFF_HEIGHT,
      trebleY: TREBLE_STAVE_Y,
      bassY: BASS_STAVE_Y,
      palette: GRAND_STAFF_THEMES[this.options.theme],
      renderKey,
    };

    try {
      this.drawFrame(frame);
      this.lastRenderedKey = renderKey;
    } catch (error) {
      logger.error('LiveGrandStaffRenderer', 'Chyba při vykreslování dvoj-osnovy', error);
    }
  }
}
