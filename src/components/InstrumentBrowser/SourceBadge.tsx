import type { SoundSourceBadgeKind } from '../../services/audio/schemas/soundPreset.schema';

interface SourceBadgeProps {
  readonly kind: SoundSourceBadgeKind;
  readonly className?: string;
}

const BADGE_STYLE_BY_KIND: Record<SoundSourceBadgeKind, string> = {
  sf3: 'border-h-rh/50 bg-h-bg text-h-rh',
  sf2: 'border-h-lh/50 bg-h-bg text-h-lh',
  sfogg: 'border-h-lh/50 bg-h-bg text-h-lh',
  dls: 'border-h-lh/50 bg-h-bg text-h-lh',
  synth: 'border-h-brand/50 bg-h-bg text-h-brand',
  layered: 'border-h-border bg-h-bg text-h-text',
  sfz: 'border-h-border bg-h-bg text-h-muted',
};

export function SourceBadge({ kind, className = '' }: SourceBadgeProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase leading-none ${BADGE_STYLE_BY_KIND[kind]} ${className}`}
    >
      {kind}
    </span>
  );
}
