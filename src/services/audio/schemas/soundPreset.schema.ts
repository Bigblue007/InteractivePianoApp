import { z } from 'zod';

export const MidiNoteSchema = z.number().int().min(0).max(127);
export const MidiVelocitySchema = z.number().int().min(0).max(127);
export const MidiChannelSchema = z.number().int().min(0).max(15);

export const VelocityCurveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('linear') }),
  z.object({ kind: z.literal('soft') }),
  z.object({ kind: z.literal('hard') }),
  z.object({
    kind: z.literal('gamma'),
    exponent: z.number().min(0.25).max(4.0),
  }),
]);

export const SoundFontRelativePathSchema = z
  .string()
  .min(1)
  .regex(/^[a-zA-Z0-9._/\- ]+\.(sf2|SF2|sf3|SF3|sfogg|dls|DLS)$/, {
    message: 'Cesta musí ukazovat na podporovaný soubor (.sf2, .sf3, .sfogg, .dls)',
  })
  .refine(
    (path) => !path.includes('..') && !path.startsWith('/') && !path.includes('\\'),
    { message: 'Cesta musí být bezpečná relativní cesta bez path traversal' },
  );

export const SoundLayerSourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('soundfont'),
    sourceRoot: z.enum(['resources', 'userData']),
    relativePath: SoundFontRelativePathSchema,
    bank: z.number().int().min(0).max(16383),
    program: z.number().int().min(0).max(127),
  }),
  z.object({
    kind: z.literal('synth'),
    engine: z.enum(['acoustic-piano', 'fm-epiano', 'warm-pad']),
  }),
]);

export const MidiRangeSchema = z
  .object({
    min: MidiNoteSchema,
    max: MidiNoteSchema,
  })
  .refine((range) => range.min <= range.max, {
    message: 'Dolní mez rozsahu (min) nesmí být vyšší než horní mez (max)',
  });

export const SoundLayerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  enabled: z.boolean(),
  source: SoundLayerSourceSchema,
  gain: z.number().min(0).max(2),
  pan: z.number().min(-1).max(1),
  transpose: z.number().int().min(-24).max(24),
  detuneCents: z.number().min(-100).max(100),
  velocityRange: MidiRangeSchema,
  keyRange: MidiRangeSchema,
  releaseMs: z.number().min(20).max(2000),
});

export const ReverbFxSchema = z.object({
  enabled: z.boolean(),
  mix: z.number().min(0).max(1),
  decaySec: z.number().min(0.2).max(8.0),
  preDelayMs: z.number().min(0).max(120),
  dampingHz: z.number().min(500).max(18000),
});

export const EqFxSchema = z.object({
  enabled: z.boolean(),
  lowGainDb: z.number().min(-12).max(12),
  midGainDb: z.number().min(-12).max(12),
  midFrequencyHz: z.number().min(200).max(5000),
  highGainDb: z.number().min(-12).max(12),
});

export const ChorusFxSchema = z.object({
  enabled: z.boolean(),
  mix: z.number().min(0).max(1),
  rateHz: z.number().min(0.1).max(5.0),
  depthMs: z.number().min(0.5).max(15.0),
});

export const LimiterFxSchema = z.object({
  enabled: z.boolean(),
  thresholdDb: z.number().min(-12).max(0),
  releaseMs: z.number().min(20).max(500),
});

export const DspFxChainConfigSchema = z.object({
  eq: EqFxSchema,
  chorus: ChorusFxSchema,
  reverb: ReverbFxSchema,
  limiter: LimiterFxSchema,
});

export const SoundPresetSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: z.enum(['piano', 'epiano', 'organ', 'strings', 'synth', 'layered']),
  description: z.string().max(240).optional(),
  velocityCurve: VelocityCurveSchema,
  layers: z.array(SoundLayerSchema).min(1).max(3),
  fx: DspFxChainConfigSchema,
});

export type VelocityCurve = z.infer<typeof VelocityCurveSchema>;
export type SoundLayerSource = z.infer<typeof SoundLayerSourceSchema>;
export type SoundLayer = z.infer<typeof SoundLayerSchema>;
export type DspFxChainConfig = z.infer<typeof DspFxChainConfigSchema>;
export type SoundPreset = z.infer<typeof SoundPresetSchema>;

export function parseSoundPreset(input: unknown): SoundPreset {
  const result = SoundPresetSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatný sound preset: ${details}`);
  }
  return result.data;
}
