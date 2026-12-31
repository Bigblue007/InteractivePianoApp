import { z } from 'zod';
import { MidiNoteSchema } from '../../audio/schemas/soundPreset.schema';

export const MAX_MUSICXML_FILE_BYTES = 15 * 1024 * 1024;
export const MIN_SCORE_ZOOM = 0.5;
export const MAX_SCORE_ZOOM = 1.6;
export const DEFAULT_SCORE_ZOOM = 1.0;

export const KeySignatureSchema = z.enum([
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'F',
  'Bb',
  'Eb',
  'Ab',
  'Db',
  'Gb',
  'Am',
  'Em',
  'Bm',
  'Dm',
  'Gm',
  'Cm',
]);

export const AccidentalPreferenceSchema = z.enum(['auto', 'sharp', 'flat']);

export const GrandStaffOptionsSchema = z.object({
  splitMidi: z.number().int().min(36).max(84).default(60),
  keySignature: KeySignatureSchema.default('C'),
  accidentalPreference: AccidentalPreferenceSchema.default('auto'),
  showOctaveBrackets: z.boolean().default(true),
  theme: z.enum(['light', 'dark', 'paper']).default('light'),
});

export const NotationDocumentSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(160),
  composer: z.string().max(120).optional(),
  format: z.enum(['musicxml', 'xml', 'mxl']),
  fileName: z.string().min(1).max(200),
  sizeBytes: z.number().int().positive().max(MAX_MUSICXML_FILE_BYTES),
});

export const ScoreCursorSnapshotSchema = z.object({
  measureIndex: z.number().int().nonnegative(),
  stepIndex: z.number().int().nonnegative(),
  isEndReached: z.boolean(),
  notesUnderCursor: z.array(MidiNoteSchema),
  trebleNotes: z.array(MidiNoteSchema),
  bassNotes: z.array(MidiNoteSchema),
});

export type KeySignature = z.infer<typeof KeySignatureSchema>;
export type AccidentalPreference = z.infer<typeof AccidentalPreferenceSchema>;
export type GrandStaffOptions = z.infer<typeof GrandStaffOptionsSchema>;
export type NotationDocument = z.infer<typeof NotationDocumentSchema>;
export type ScoreCursorSnapshot = z.infer<typeof ScoreCursorSnapshotSchema>;
