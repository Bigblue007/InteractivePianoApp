import { z } from 'zod';

export const PracticeHandSchema = z.enum(['left', 'right']);
export const PracticeHandFilterSchema = z.enum(['both', 'left', 'right']);
export const SequencePedalTypeSchema = z.enum(['sustain']);

export const SequencePedalEventSchema = z.object({
  timeSec: z.number().min(0),
  pedal: SequencePedalTypeSchema,
  value: z.number().int().min(0).max(127),
});

export const SequenceNoteSchema = z.object({
  id: z.string().min(1),
  midi: z.number().int().min(0).max(127),
  startSec: z.number().min(0),
  durationSec: z.number().positive(),
  velocity: z.number().int().min(1).max(127),
  hand: PracticeHandSchema,
  channel: z.number().int().min(0).max(15),
});

export const NoteSequenceSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1),
    title: z.string().min(1).max(160),
    source: z.enum(['midi-file', 'chord-progression', 'free-play-recording', 'builtin']),
    bpm: z.number().min(20).max(300),
    durationSec: z.number().min(0),
    minMidi: z.number().int().min(0).max(127),
    maxMidi: z.number().int().min(0).max(127),
    notes: z.array(SequenceNoteSchema),
    pedalEvents: z.array(SequencePedalEventSchema).default([]),
  })
  .refine((sequence) => sequence.minMidi <= sequence.maxMidi, {
    message: 'minMidi nesmí být vyšší než maxMidi',
    path: ['minMidi'],
  });

export type PracticeHand = z.infer<typeof PracticeHandSchema>;
export type PracticeHandFilter = z.infer<typeof PracticeHandFilterSchema>;
export type SequencePedalType = z.infer<typeof SequencePedalTypeSchema>;
export type SequencePedalEvent = z.infer<typeof SequencePedalEventSchema>;
export type SequenceNote = z.infer<typeof SequenceNoteSchema>;
export type NoteSequence = z.infer<typeof NoteSequenceSchema>;

export function parseSequenceNote(input: unknown): SequenceNote {
  const result = SequenceNoteSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná nota sekvence: ${details}`);
  }
  return result.data;
}

export function parseSequencePedalEvent(input: unknown): SequencePedalEvent {
  const result = SequencePedalEventSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná pedálová událost sekvence: ${details}`);
  }
  return result.data;
}

export function parseNoteSequence(input: unknown): NoteSequence {
  const result = NoteSequenceSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatná sekvence not: ${details}`);
  }
  return result.data;
}

export function parsePracticeHandFilter(input: unknown): PracticeHandFilter {
  const result = PracticeHandFilterSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatný filtr rukou: ${details}`);
  }
  return result.data;
}
