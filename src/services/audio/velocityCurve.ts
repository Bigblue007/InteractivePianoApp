import {
  MidiVelocitySchema,
  type VelocityCurve,
} from './schemas/soundPreset.schema';

const SOFT_EXPONENT = 0.65;
const HARD_EXPONENT = 1.55;
const MAX_VELOCITY = 127;

function resolveExponent(curve: VelocityCurve): number {
  switch (curve.kind) {
    case 'linear':
      return 1;
    case 'soft':
      return SOFT_EXPONENT;
    case 'hard':
      return HARD_EXPONENT;
    case 'gamma':
      return curve.exponent;
  }
}

export function applyVelocityCurve(velocity: number, curve: VelocityCurve): number {
  const validatedVelocity = MidiVelocitySchema.parse(velocity);
  const normalized = validatedVelocity / MAX_VELOCITY;
  const shaped = Math.pow(normalized, resolveExponent(curve));
  return Math.min(MAX_VELOCITY, Math.max(0, Math.round(shaped * MAX_VELOCITY)));
}
