import { z } from 'zod';

export const SupportedLocaleSchema = z.enum(['cs', 'en']);
export const LocalePreferenceSchema = z.enum(['auto', 'cs', 'en']);
export const LocaleNamespaceSchema = z.enum([
  'common',
  'hud',
  'drawer',
  'modals',
  'music',
]);

export const LOCALE_NAMESPACES = [
  'common',
  'hud',
  'drawer',
  'modals',
  'music',
] as const;

export type SupportedLocale = z.infer<typeof SupportedLocaleSchema>;
export type LocalePreference = z.infer<typeof LocalePreferenceSchema>;
export type LocaleNamespace = z.infer<typeof LocaleNamespaceSchema>;

export interface LocaleTree {
  readonly [key: string]: string | LocaleTree;
}

export const LocaleTreeSchema: z.ZodType<LocaleTree> = z.lazy(() =>
  z.record(
    z.string().min(1),
    z.union([z.string().trim().min(1), LocaleTreeSchema]),
  ),
);

export const LocalePackSchema = z.object({
  common: LocaleTreeSchema,
  hud: LocaleTreeSchema,
  drawer: LocaleTreeSchema,
  modals: LocaleTreeSchema,
  music: LocaleTreeSchema,
});

export type LocalePack = z.infer<typeof LocalePackSchema>;

export function parseSupportedLocale(input: unknown): SupportedLocale {
  return SupportedLocaleSchema.parse(input);
}

export function parseLocalePreference(input: unknown): LocalePreference {
  return LocalePreferenceSchema.parse(input);
}

export function parseLocalePack(input: unknown): LocalePack {
  return LocalePackSchema.parse(input);
}
