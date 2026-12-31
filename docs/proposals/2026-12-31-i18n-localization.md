# Spec Proposal: Lokalizační systém aplikace (`i18next` + `cs`/`en` JSON balíčky)

- **ID:** `PROP-20261231-i18n-localization`
- **Autor / Iniciátor:** Antigravity (na základě Issue `#54` a [ROADMAP.md](../ROADMAP.md))
- **Datum návrhu:** `2026-12-31`
- **Status:** `IMPLEMENTED` *(implementováno v `#54`, `2026-12-31`, archivováno v [i18n-localization-spec.md](../specs/i18n-localization-spec.md))*
- **Vazby:** GitHub Issue `#54` | [ROADMAP.md](../ROADMAP.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [ARCHITECTURE.md](../ARCHITECTURE.md) | [proposal `#60` (app-settings-ui)](./2026-12-31-app-settings-ui.md) | [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md) | Navazující Epicy: `#30`, `#56`, `#32`, `#34`, `#11`
- **Dotčené moduly:** `package.json`, `src/locales/**` (nový modul), `src/stores/useLocaleStore.ts`, `src/services/settings/resetAllSettings.ts`, `src/main.tsx`, `src/App.tsx`, `src/components/**`, `src/main/i18n/mainStrings.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/preload/types.d.ts`, `playwright.config.ts`, `tests/e2e/ui-layout.spec.ts`, `docs/i18n.md`, `docs/ARCHITECTURE.md`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Harmonia Desktop má aktuálně české texty napevno ve ~32 React komponentách, kořenovém `src/App.tsx`, `ErrorBoundary`, `WelcomeDialog`, kontextovém helperu `src/components/SideDrawer/sideDrawerContext.ts`, metadatech presetů/palet/katalogu i v nativním dialogu Electron Main (`src/main/index.ts`).

Zavedení lokalizačního systému na konci Fáze 2 (hned po `#55` a `#60`) zajistí, že všechny následující velké OpenSpec Epicy (`#30` Unified Music Library, `#56` Harmonie & Chord Trail, `#32` MIDI Rec & Piano Roll Editor, `#34` 88-key PC mapování a `#11` AI Piano Coach) se budou psát rovnou lokalizovaně přes `useTranslation()` bez drahého zpětného přepisování.

### 1.2 Klíčové požadavky (Must-Have)

- [ ] **Jádro `i18next` + `react-i18next`:** Striktní typová kontrola překladových klíčů přes `CustomTypeOptions`, nativní CLDR pluralizace (`Intl.PluralRules`: `_one` / `_few` / `_other` pro `cs`, `_one` / `_other` pro `en` — nahradí ruční `getNotesText()` v `src/components/ChordSelector/ChordSelector.tsx`) a fallback řetězec `['en', 'cs']`.
- [ ] **Vestavěné offline balíčky `cs` a `en`:** Rozdělené do 5 doménových namespace — `common`, `hud`, `drawer`, `modals`, `music` (`src/locales/{cs,en}/{common,hud,drawer,modals,music}.json`), validované přes Zod v4 schéma `LocalePackSchema`.
- [ ] **Stav a přepínání za běhu (`useLocaleStore`):** Zustand store se stavem `{ preference: 'auto' | 'cs' | 'en', resolvedLocale: 'cs' | 'en' }`, autodetekcí jazyka OS při prvním spuštění (`cs`/`sk` → `cs`, ostatní → `en`), perzistencí v `localStorage` pod klíčem `harmonia:locale-preference:v1`, okamžitým přepnutím bez reloadu, synchronizací `<html lang="...">` a integrací do `resetAllApplicationSettings()`.
- [ ] **UI přepínač jazyka:** V `SettingsModal → Obecné & Jazyk` nahradí stávající `PlannedFeatureCard` (`Plánováno · #54`) funkčním bezbariérovým `DropdownSelect` (`id="locale-select"`, `inModal`), bez přidávání redundantního tlačítka do `TopHudBar`.
- [ ] **Electron Main hranice:** Přeložené popisky nativního dialogu `dialog.showOpenDialog` v `src/main/index.ts` přes lehký slovník `src/main/i18n/mainStrings.ts` a samostatný Zod-validovaný IPC kanál `app:set-locale` (Varianta B — synchronizováno při startu i každém přepnutí jazyka, bez narušení bezpečnostních hranic z `#48`).
- [ ] **Automatický test parity (`src/locales/localeParity.test.ts`):** Zod validace `LocalePackSchema`, 100% shoda normalizovaných klíčů mezi `cs` a `en`, ověření všech CLDR plurálových kategorií (`Intl.PluralRules`), 100% shoda interpolačních placeholderů (`{{...}}`) a 0 prázdných řetězců.
- [ ] **Playwright E2E & WCAG 2.1 AA:** Deterministické výchozí `locale: 'cs-CZ'` v `playwright.config.ts` pro stávající 40stavovou matici + nový E2E test přepnutí `cs → en` (ověření `<html lang="en">`, přeloženého UI, perzistence po reloadu, `0` horizontálního overflow na `1280×720`, `0` critical/serious WCAG 2.1 AA nálezů) a test prvního spuštění s `en-US` → `en`.
- [ ] **Dokumentace pro přidání dalšího jazyka (`docs/i18n.md`):** Stručný návod, jak přidat nový jazyk (složka `src/locales/<lang>/`, registrace v `SupportedLocaleSchema` a `resources`, spuštění `localeParity.test.ts`).

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Načítání externích uživatelských lokalizačních balíčků z `userData/locales/` nebo přes HTTP za běhu.
- Překlad interních vývojářských `logger` zpráv a Zod validačních chybových hlášek testovaných v existujících unit testech.
- Změna hudebního zápisu not a akordů (`C`, `Cmaj7`, `H`/`B`, `#`/`b`) — ten zůstává striktně nezávislý na jazyku UI a řídí se výhradně `useNotationStore` (`#55`).
- Překlad vlastních názvů skladeb a interpretů v `src/data/popularSongs.ts` (případně pouze UI štítky typů sekcí jako `Verse`/`Chorus`, pokud jsou zobrazovány).

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Zod schémata (`src/locales/localePack.schema.ts`)

```typescript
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
```

#### B. Typová augmentace (`src/locales/i18next.d.ts`)

```typescript
import 'i18next';
import type { defaultNS, resources } from './index';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    returnNull: false;
    resources: (typeof resources)['cs'];
  }
}
```

#### C. Synchronní inicializace a autodetekce (`src/locales/index.ts`)

- Export `defaultNS = 'common'`, `LOCALE_NAMESPACES = ['common', 'hud', 'drawer', 'modals', 'music'] as const` a `resources = { cs: { ... }, en: { ... } } as const`.
- Čistý detektor `detectSystemLocale(languages?: readonly string[]): SupportedLocale` — mapuje preferované jazyky `cs*` / `sk*` na `'cs'`, ostatní na `'en'`.
- Synchronní inicializace:
  - `i18next.use(initReactI18next).init({ resources, lng: initialLocale, fallbackLng: ['en', 'cs'], defaultNS, ns: [...LOCALE_NAMESPACES], interpolation: { escapeValue: false }, initImmediate: false, returnNull: false, react: { useSuspense: false } })`.

#### D. Stavový store (`src/stores/useLocaleStore.ts`)

- `LOCALE_PREFERENCE_STORAGE_KEY = 'harmonia:locale-preference:v1'`
- Stav: `{ preference: LocalePreference; resolvedLocale: SupportedLocale }`
- Akce:
  - `setPreference(preference: LocalePreference)`: zvaliduje vstup přes `parseLocalePreference`, uloží do `localStorage`, přepočte `resolvedLocale`, zavolá `void i18n.changeLanguage(resolvedLocale)` a nastaví `document.documentElement.lang = resolvedLocale`.
  - `resetLocalePreference()`: obnoví `preference: 'auto'` a znovu vyhodnotí `detectSystemLocale()`.
- Při poškozené hodnotě v `localStorage` zaloguje `logger.warn` a bezpečně obnoví `'auto'`.

#### E. Electron Main & IPC kontrakt (Varianta B: `app:set-locale`)

- `src/main/i18n/mainStrings.ts`: lehký typovaný slovník `MAIN_STRINGS: Record<SupportedLocale, MainStrings>` + `resolveMainLocale(rawLocale?: string): SupportedLocale` (nulový runtime overhead `i18next` v Main procesu).
- `src/preload/types.d.ts` & `src/preload/index.ts`:
  - `AppAPI { setLocale: (locale: SupportedLocale) => Promise<void> }` exponováno jako `window.electronAPI.app.setLocale`.
- `src/main/index.ts`:
  - In-memory `let activeLocale: SupportedLocale | null = null` s fallbackem `resolveMainLocale(app.getLocale())`.
  - IPC handler `app:set-locale` validuje argument přes `SupportedLocaleSchema.parse(rawLocale)` a uloží aktivní jazyk pro všechny stávající i budoucí systémové dialogy (vč. `samples:import-local`, `#30`, `#32`).

#### F. Kontext bočního panelu a metadata

- `src/components/SideDrawer/sideDrawerContext.ts`:
  - Přechod od natvrdo vrácených českých textů `badgeLabel` / `noticeMessage` na typované i18n klíče (nebo překlad podle `owner` přímo v `SideDrawer.tsx`) při zachování čisté logiky priority vlastnictví klaviatury.
- Překlad metadat (`THEME_PRESETS`, `DEFAULT_SOUND_PRESETS`, `OFFICIAL_SAMPLE_CATALOG`):
  - Překlad až v UI vrstvě podle stabilního `id` (např. `t('music:themePresets.eben-slonovina', { defaultValue: preset.name })`), takže existující Zod schémata a unit testy datových katalogů zůstanou nedotčené.

### 2.2 Zvolené knihovny a závislosti (ověřeno přes Context7 & npm registry dne `2026-12-31`)

- **`i18next` (`^27.2.17`, licence `MIT`)** — ověřeno přes Context7 `/websites/i18next` a `pnpm view i18next` (`2026-12-31`). Standardní i18n jádro, nativní `Intl.PluralRules` CLDR pluralizace bez externích polyfillů (Chromium/Electron), `CustomTypeOptions` pro compile-time typovou bezpečnost klíčů.
- **`react-i18next` (`^18.0.5`, licence `MIT`)** — ověřeno přes Context7 `/websites/i18next_react` a `pnpm view react-i18next` (`2026-12-31`). Peer dependencies: `react >= 18.0.0`, `i18next >= 27.0.1`, `typescript ^5 || ^6 || ^7`. Nativní podpora React 19 (`useTranslation`, `initReactI18next`, `react.useSuspense: false` pro synchronní vestavěné balíčky).
- **Rozpočtový dopad bundlu:** cca `+40–60 kB` minifikovaného JS (aktuálně `1 304 kB`, cíl `< 2 200 kB` dle [CONSTRAINTS.md](../CONSTRAINTS.md) zůstává bezpečně splněn).

### 2.3 Architektonický dopad & Přehled namespace

- **`common.json`:** Obecná tlačítka/akce (Zavřít, Obnovit, Zrušit, Ano/Ne), `ErrorBoundary`, `WelcomeDialog`, `PlannedFeatureCard`, `DropdownSelect`, stavy načítání.
- **`hud.json`:** `TopHudBar` (3 režimy scény, transport, auto-rec, MIDI, Tmavý/Světlý, Nastavení, Panel), `InstrumentSelector`, `MIDIConnector`, QWERTY status badge v `App.tsx`, HUD tooltipy a `aria-label`.
- **`drawer.json`:** `SideDrawer` (3 záložky, banner vlastnictví klaviatury), `LibraryTab`, `ChordsTab`, `LiveMixTab`, `SongLibrary/*` (`SearchBar`, `SongList`, `SongDetail`, `ChordProgression`).
- **`modals.json`:** `SettingsModal` (navigace + všech 7 sekcí včetně nového přepínače jazyka v `GeneralSection`), `SampleManager`, `DiagnosticsPanel`, `NotationSelector`.
- **`music.json`:** `ChordSelector` (vč. CLDR plurálu `notesCount_one`/`_few`/`_other`, obraty), `ChordPanel`, `ScoreView` & `LiveScoreDock`, `MusicXmlViewer`, `PianoStage` (`aria-label`), překlady názvů/popisů kategorií, palet a katalogu presetů.

### 2.4 Open Questions / Rozhodnutí potvrzená v Gate G2

- [x] **1. Umístění přepínače jazyka:** Primárně pouze v `Nastavení → Obecné & Jazyk` (`#locale-select` přes `DropdownSelect`), bez duplicitního tlačítka v `TopHudBar` (v souladu s Variantou A z `#58`/`#60`).
- [x] **2. Autodetekce slovenštiny (`sk` / `sk-SK`):** Mapovat `sk*` na `'cs'` *(potvrzeno uživatelem)*.
- [x] **3. Electron Main lokalizace:** Zvolena **Varianta B** — samostatný Zod-validovaný IPC kanál `app:set-locale` s lehkým slovníkem `src/main/i18n/mainStrings.ts` *(čistší příprava pro budoucí systémové dialogy v `#30`/`#32`, 0 extra deps v Main)*.

---

## 3. Ochranné mantinely (Guardrails)

- [ ] **Fail-Fast:** Validace `LocalePreferenceSchema`, `SupportedLocaleSchema` a `LocalePackSchema` přes Zod v4; poškozená hodnota v `localStorage` zaloguje `logger.warn` a bezpečně obnoví `'auto'`; žádný tichý fallback na prázdný řetězec.
- [ ] **Bezpečnost & CSP:** Veškeré JSON slovníky jsou staticky zabalené v bundlu (offline-first, nulová síťová volání, žádná změna CSP v `index.html`, žádný přístup k `userData/locales/`). IPC parametr `locale` v `samples:import-local` prochází `SupportedLocaleSchema.optional()`.
- [ ] **UI Layout & A11y:** Texty v `en` i `cs` nesmí způsobit horizontální přetečení na `1280×720` (`min-w-0`, `truncate`, `whitespace-nowrap` jen u krátkých štítků), všechny `aria-label` a `title` přeloženy, `<html lang>` se mění reaktivně pro čtečky obrazovky.
- [ ] **Playwright CI determinismus:** V `playwright.config.ts` nastavit `locale: 'cs-CZ'` pro projekt `chromium-renderer` (jinak by headless Chromium na CI s výchozím `en-US` rozbil stávající české selektory) + přidat explicitní E2E test autodetekce `en-US` i přepnutí `cs → en`.
- [ ] **Floor ([CONSTRAINTS.md](../CONSTRAINTS.md)):** 0 nových `any`, 0 `eslint-disable`, 0 absolutních cest v dokumentaci, `pnpm audit` = `0 high/critical`.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [ ] **Task 1 (`M`, 14+ souborů, agent: Antigravity):** Instalace `i18next` + `react-i18next` (`pnpm audit`), vytvoření `src/locales/localePack.schema.ts`, `src/locales/index.ts`, `src/locales/i18next.d.ts`, všech 10 JSON souborů (`cs` + `en` × 5 namespace), `src/stores/useLocaleStore.ts` a unit testy `src/locales/localeParity.test.ts` + `src/stores/useLocaleStore.test.ts` (`verify: pnpm run typecheck && pnpm test`).
- [ ] **Task 2 (`S`, 5 souborů, agent: Antigravity):** Napojení entrypointu (`src/main.tsx`), `src/components/ErrorBoundary/ErrorBoundary.tsx`, `src/components/WelcomeDialog/WelcomeDialog.tsx`, `src/services/settings/resetAllSettings.ts`, nahrazení `PlannedFeatureCard (#54)` v `src/components/SettingsModal/sections/GeneralSection.tsx` funkčním `DropdownSelect` přepínačem jazyka (`#locale-select`) (`verify: pnpm run typecheck && pnpm test`).
- [ ] **Task 3 (`M`, 9 souborů, agent: Antigravity / Kilo):** Lokalizace HUD a hlavní scény (`src/App.tsx`, `TopHudBar.tsx`, `InstrumentSelector.tsx`, `MIDIConnector.tsx`, `LiveScoreDock.tsx`, `ScoreView.tsx`, `MusicXmlViewer.tsx`, `PianoStage.tsx`, `DropdownSelect.tsx`) (`verify: pnpm run typecheck && pnpm run lint`).
- [ ] **Task 4 (`M`, 9+ souborů, agent: Antigravity / Kilo):** Lokalizace bočního panelu a hudebních nástrojů (`SideDrawer.tsx`, `sideDrawerContext.ts` + `sideDrawerContext.test.ts`, `LibraryTab.tsx`, `ChordsTab.tsx`, `LiveMixTab.tsx`, `ChordPanel.tsx`, `ChordSelector.tsx` s CLDR plurály, `SongLibrary/*`) (`verify: pnpm run typecheck && pnpm test`).
- [ ] **Task 5 (`M`, 12 souborů, agent: Antigravity / Kilo):** Lokalizace `SettingsModal` (`SettingsModal.tsx`, `PlannedFeatureCard.tsx`, všech 7 sekcí `SettingsModal/sections/*`, `NotationSelector.tsx`, `SampleManager.tsx`, `DiagnosticsPanel.tsx`) (`verify: pnpm run typecheck && pnpm run lint`).
- [ ] **Task 6 (`S`, 4 soubory, agent: Antigravity):** Lokalizace nativního dialogu v Electron Main přes `app:set-locale` (`src/main/i18n/mainStrings.ts` + test, `src/main/index.ts`, `src/preload/index.ts`, `src/preload/types.d.ts`) (`verify: pnpm run typecheck && pnpm test && pnpm run build`).
- [ ] **Task 7 (`S`, 7 souborů, agent: Antigravity):** E2E a dokumentace (`playwright.config.ts`, `tests/e2e/ui-layout.spec.ts` pro `cs → en` + `en-US` autodetekci + WCAG 2.1 AA, `docs/i18n.md`, aktualizace `docs/ARCHITECTURE.md`, `docs/CONSTRAINTS.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md` a archivace do `docs/specs/i18n-localization-spec.md`).
- [ ] **Checkpoint:** Plná verifikace dle [CONSTRAINTS.md](../CONSTRAINTS.md): `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build && pnpm run test:e2e && pnpm audit`.
