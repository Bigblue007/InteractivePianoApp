import type { ReactNode } from 'react';

interface PlannedFeatureCardProps {
  title: string;
  issueTag: string;
  description?: string;
  children?: ReactNode;
}

export function PlannedFeatureCard({
  title,
  issueTag,
  description,
  children,
}: PlannedFeatureCardProps) {
  return (
    <div
      aria-disabled="true"
      className="space-y-2.5 rounded-xl border border-dashed border-h-border bg-h-bg p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-h-text">{title}</span>
        <span className="inline-flex flex-shrink-0 items-center rounded-md border border-h-border bg-h-elevated px-2 py-0.5 text-[11px] font-semibold text-h-muted">
          {issueTag}
        </span>
      </div>
      {description && <p className="leading-relaxed text-h-muted">{description}</p>}
      {children}
    </div>
  );
}
