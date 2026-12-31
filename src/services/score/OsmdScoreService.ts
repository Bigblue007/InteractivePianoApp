import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import {
  DEFAULT_SCORE_ZOOM,
  MAX_MUSICXML_FILE_BYTES,
  MAX_SCORE_ZOOM,
  MIN_SCORE_ZOOM,
  NotationDocumentSchema,
  ScoreCursorSnapshotSchema,
  type NotationDocument,
  type ScoreCursorSnapshot,
} from './schemas/notation.schema';

export { DEFAULT_SCORE_ZOOM, MAX_SCORE_ZOOM, MIN_SCORE_ZOOM };
export const DEFAULT_SPLIT_MIDI = 60;

export interface OsmdNoteLike {
  halfTone: number;
  isRest?: () => boolean;
  ParentSourceMeasure?: { MeasureNumber?: number };
  SourceMeasure?: { MeasureNumber?: number };
}

export interface OsmdCursorLike {
  iterator?: {
    EndReached?: boolean;
    CurrentMeasureIndex?: number;
  };
  show(): void;
  hide(): void;
  next(): void;
  previous(): void;
  reset(): void;
  NotesUnderCursor(): readonly OsmdNoteLike[];
}

export interface OsmdSheetLike {
  TitleString?: string;
  ComposerString?: string;
}

export interface OsmdInstanceAdapter {
  zoom: number;
  cursor: OsmdCursorLike;
  Sheet?: OsmdSheetLike;
  load(content: string | Document | Blob, tempTitle?: string): Promise<unknown>;
  render(): void;
  setLogLevel(level: string): void;
  destroy(): void;
}

export interface ScoreFileInput {
  name: string;
  size: number;
  content: string | Blob;
}

export interface ScoreLoadResult {
  document: NotationDocument;
  cursor: ScoreCursorSnapshot;
}

export interface ScoreStepResult {
  matched: boolean;
  advanced: boolean;
  cursor: ScoreCursorSnapshot;
}

export interface OsmdScoreServiceOptions {
  initialZoom?: number;
  splitMidi?: number;
  cursorVisible?: boolean;
  followMode?: boolean;
  createInstance?: (container: HTMLElement) => OsmdInstanceAdapter;
}

function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return DEFAULT_SCORE_ZOOM;
  }
  return Math.max(MIN_SCORE_ZOOM, Math.min(MAX_SCORE_ZOOM, zoom));
}

function detectNotationFormat(fileName: string): NotationDocument['format'] {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.musicxml')) {
    return 'musicxml';
  }
  if (lower.endsWith('.xml')) {
    return 'xml';
  }
  if (lower.endsWith('.mxl')) {
    return 'mxl';
  }
  throw new Error(
    `Nepodporovaný formát notového souboru "${fileName}" (podporováno: .musicxml, .xml, .mxl)`,
  );
}

function deriveTitleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.(musicxml|xml|mxl)$/i, '').trim();
  return (withoutExt || 'Partitura').slice(0, 160);
}

function buildDocumentId(fileName: string, sizeBytes: number): string {
  const slug =
    fileName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'score';
  return `${slug}-${String(sizeBytes)}`.slice(0, 64);
}

export function validateNotationFileInput(
  fileName: string,
  sizeBytes: number,
): NotationDocument {
  if (typeof fileName !== 'string' || fileName.trim() === '') {
    throw new Error('Název notového souboru nesmí být prázdný');
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new Error('Notový soubor je prázdný');
  }
  if (sizeBytes > MAX_MUSICXML_FILE_BYTES) {
    throw new Error(
      `Notový soubor překračuje maximální povolenou velikost 15 MB (${String(sizeBytes)} B)`,
    );
  }

  const format = detectNotationFormat(fileName);
  return NotationDocumentSchema.parse({
    id: buildDocumentId(fileName, Math.round(sizeBytes)),
    title: deriveTitleFromFileName(fileName),
    format,
    fileName: fileName.slice(0, 200),
    sizeBytes: Math.round(sizeBytes),
  });
}

function defaultCreateOsmdInstance(container: HTMLElement): OsmdInstanceAdapter {
  const osmd = new OpenSheetMusicDisplay(container, {
    autoResize: true,
    backend: 'svg',
    drawingParameters: 'default',
    followCursor: true,
  });
  osmd.setLogLevel('warn');
  return {
    get zoom() {
      return osmd.zoom;
    },
    set zoom(value: number) {
      osmd.zoom = value;
    },
    get Sheet() {
      return osmd.Sheet;
    },
    cursor: {
      get iterator() {
        return osmd.cursor.iterator;
      },
      show: () => osmd.cursor.show(),
      hide: () => osmd.cursor.hide(),
      next: () => osmd.cursor.next(),
      previous: () => osmd.cursor.previous(),
      reset: () => osmd.cursor.reset(),
      NotesUnderCursor: () => osmd.cursor.NotesUnderCursor(),
    },
    load: (content, tempTitle) => osmd.load(content, tempTitle),
    render: () => osmd.render(),
    setLogLevel: (level) => osmd.setLogLevel(level),
    destroy: () => osmd.destroy(),
  };
}

export function extractCursorSnapshot(
  cursor: OsmdCursorLike,
  stepIndex: number,
  splitMidi = DEFAULT_SPLIT_MIDI,
): ScoreCursorSnapshot {
  const isEndReached = Boolean(cursor.iterator?.EndReached);
  const rawMeasureIndex = cursor.iterator?.CurrentMeasureIndex ?? 0;
  const measureIndex = Math.max(0, Math.floor(rawMeasureIndex));

  const uniqueMidi = new Set<number>();
  if (!isEndReached) {
    const rawNotes = cursor.NotesUnderCursor();
    for (const note of rawNotes) {
      if (note.isRest?.()) {
        continue;
      }
      if (!Number.isFinite(note.halfTone)) {
        continue;
      }
      // OSMD halfTone uses C4 = 48, MIDI uses C4 = 60 (+12 offset)
      const midi = Math.round(note.halfTone + 12);
      if (midi >= 0 && midi <= 127) {
        uniqueMidi.add(midi);
      }
    }
  }

  const notesUnderCursor = Array.from(uniqueMidi).sort((left, right) => left - right);
  const trebleNotes = notesUnderCursor.filter((midi) => midi >= splitMidi);
  const bassNotes = notesUnderCursor.filter((midi) => midi < splitMidi);

  return ScoreCursorSnapshotSchema.parse({
    measureIndex,
    stepIndex: Math.max(0, Math.floor(stepIndex)),
    isEndReached,
    notesUnderCursor,
    trebleNotes,
    bassNotes,
  });
}

export class OsmdScoreService {
  private readonly osmd: OsmdInstanceAdapter;
  private readonly splitMidi: number;
  private zoom: number;
  private cursorVisible: boolean;
  private followMode: boolean;
  private hasLoadedScore = false;
  private stepIndex = 0;
  private matchedNotesInStep = new Set<number>();
  private disposed = false;

  constructor(container: HTMLElement, options?: OsmdScoreServiceOptions) {
    this.splitMidi = options?.splitMidi ?? DEFAULT_SPLIT_MIDI;
    this.zoom = clampZoom(options?.initialZoom ?? DEFAULT_SCORE_ZOOM);
    this.cursorVisible = options?.cursorVisible ?? true;
    this.followMode = options?.followMode ?? true;

    const createInstance = options?.createInstance ?? defaultCreateOsmdInstance;
    this.osmd = createInstance(container);
    this.osmd.setLogLevel('warn');
    this.osmd.zoom = this.zoom;
  }

  async loadFile(input: File | ScoreFileInput): Promise<ScoreLoadResult> {
    this.assertNotDisposed();

    const baseDocument = validateNotationFileInput(input.name, input.size);
    const content = 'content' in input ? input.content : input;

    await this.osmd.load(content, baseDocument.title);
    this.osmd.zoom = this.zoom;
    this.osmd.render();

    this.hasLoadedScore = true;
    this.stepIndex = 0;
    this.matchedNotesInStep.clear();
    this.osmd.cursor.reset();
    if (this.cursorVisible) {
      this.osmd.cursor.show();
    } else {
      this.osmd.cursor.hide();
    }

    const sheetTitle = this.osmd.Sheet?.TitleString?.trim();
    const sheetComposer = this.osmd.Sheet?.ComposerString?.trim();
    const document = NotationDocumentSchema.parse({
      ...baseDocument,
      title: sheetTitle ? sheetTitle.slice(0, 160) : baseDocument.title,
      ...(sheetComposer ? { composer: sheetComposer.slice(0, 120) } : {}),
    });

    return {
      document,
      cursor: this.getCursorSnapshot(),
    };
  }

  getCursorSnapshot(): ScoreCursorSnapshot {
    if (!this.hasLoadedScore || this.disposed) {
      return ScoreCursorSnapshotSchema.parse({
        measureIndex: 0,
        stepIndex: 0,
        isEndReached: true,
        notesUnderCursor: [],
        trebleNotes: [],
        bassNotes: [],
      });
    }
    return extractCursorSnapshot(this.osmd.cursor, this.stepIndex, this.splitMidi);
  }

  next(): ScoreCursorSnapshot {
    this.assertNotDisposed();
    if (!this.hasLoadedScore) {
      return this.getCursorSnapshot();
    }
    if (!this.osmd.cursor.iterator?.EndReached) {
      this.osmd.cursor.next();
      this.stepIndex += 1;
      this.matchedNotesInStep.clear();
    }
    return this.getCursorSnapshot();
  }

  previous(): ScoreCursorSnapshot {
    this.assertNotDisposed();
    if (!this.hasLoadedScore) {
      return this.getCursorSnapshot();
    }
    if (this.stepIndex > 0) {
      this.osmd.cursor.previous();
      this.stepIndex -= 1;
      this.matchedNotesInStep.clear();
    }
    return this.getCursorSnapshot();
  }

  reset(): ScoreCursorSnapshot {
    this.assertNotDisposed();
    if (!this.hasLoadedScore) {
      return this.getCursorSnapshot();
    }
    this.osmd.cursor.reset();
    this.stepIndex = 0;
    this.matchedNotesInStep.clear();
    if (this.cursorVisible) {
      this.osmd.cursor.show();
    }
    return this.getCursorSnapshot();
  }

  setCursorVisible(visible: boolean): void {
    this.assertNotDisposed();
    this.cursorVisible = visible;
    if (!this.hasLoadedScore) {
      return;
    }
    if (visible) {
      this.osmd.cursor.show();
    } else {
      this.osmd.cursor.hide();
    }
  }

  setFollowMode(enabled: boolean): void {
    this.followMode = enabled;
    this.matchedNotesInStep.clear();
  }

  isFollowMode(): boolean {
    return this.followMode;
  }

  setZoom(nextZoom: number): number {
    this.assertNotDisposed();
    const clamped = clampZoom(nextZoom);
    if (clamped === this.zoom) {
      return this.zoom;
    }
    this.zoom = clamped;
    this.osmd.zoom = clamped;
    if (this.hasLoadedScore) {
      this.osmd.render();
      if (this.cursorVisible) {
        this.osmd.cursor.show();
      }
    }
    return this.zoom;
  }

  getZoom(): number {
    return this.zoom;
  }

  handleUserNoteOn(midi: number): ScoreStepResult {
    const current = this.getCursorSnapshot();
    if (
      !this.followMode ||
      !this.hasLoadedScore ||
      this.disposed ||
      current.isEndReached ||
      current.notesUnderCursor.length === 0
    ) {
      return { matched: false, advanced: false, cursor: current };
    }

    if (!current.notesUnderCursor.includes(midi)) {
      return { matched: false, advanced: false, cursor: current };
    }

    this.matchedNotesInStep.add(midi);
    const allMatched = current.notesUnderCursor.every((note) =>
      this.matchedNotesInStep.has(note),
    );

    if (allMatched) {
      const nextCursor = this.next();
      return { matched: true, advanced: true, cursor: nextCursor };
    }

    return { matched: true, advanced: false, cursor: current };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.hasLoadedScore = false;
    this.matchedNotesInStep.clear();
    this.osmd.destroy();
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('OsmdScoreService byla již uvolněna (dispose)');
    }
  }
}
