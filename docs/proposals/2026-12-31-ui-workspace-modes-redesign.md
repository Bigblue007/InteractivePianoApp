# Spec Proposal: Redesign horních režimů (3 pracovní režimy), globální notace a kontextový boční panel

- **ID:** `PROP-20261231-ui-workspace-modes-redesign`
- **Autor / Iniciátor:** Antigravity (na základě GitHub Issue `#55` a [ROADMAP.md](../ROADMAP.md))
- **Datum návrhu:** `2026-12-31`
- **Status:** `IMPLEMENTED` *(archivováno `2026-12-31` do [SPEC-ui-workspace-modes](../specs/ui-workspace-modes-spec.md))*
- **Vazby:** GitHub Issue `#55` | [ROADMAP.md](../ROADMAP.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [SPEC-modern-ui-pixijs](../specs/modern-ui-pixijs-spec.md) | [SPEC-sample-manager-notation](../specs/sample-manager-notation-spec.md) | [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md) | Navazující: `#54` (Lokalizace), `#30` (Unified Music Library), `#56` (Obousměrná Harmonie)
- **Dotčené moduly:** `src/stores/usePracticeStore.ts`, `src/stores/useNotationStore.ts`, `src/stores/useVisualStore.ts`, `src/services/visual/schemas/visualConfig.schema.ts`, `src/services/audio/AudioRuntime.ts`, `src/components/TopHudBar/`, `src/components/SideDrawer/`, `src/components/ChordPanel/`, `src/components/ChordSelector/`, `src/components/NotationSelector/`, `src/components/ScoreView/`, `src/App.tsx`, `tests/e2e/ui-layout.spec.ts`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Při implementaci obratů akordů (`#31`) a stabilizaci desktopového UI (`#47`, `#49`, `#51`) se ukázaly 4 strukturální nedostatky v současné informační architektuře Harmonia Desktop, které je potřeba vyřešit **před lokalizací (`#54`)** a **před velkými Epicy (`#30`, `#56`, `#32`, `#11`)**:

1. **Duplicitní horní režimy (`TopHudBar.tsx`):** Režimy `Falling Notes` (`'falling'`) a `Cvičení` (`'practice'`) jsou dnes funkčně totožné — jediný rozdíl je, že kliknutí na `Cvičení` automaticky zapne `waitMode = true`, přičemž tlačítko `Wait` je v obou režimech vedle sebe.
2. **Skryté globální nastavení notace (`NotationSelector.tsx`):** Přepínač `Standard zápisu` (`Jazz (C, Am)` vs. `Klasická (CM, Am)`) je uvězněný uvnitř `SideDrawer → Akordy` (`ChordsTab.tsx`), přestože globálně ovlivňuje `ChordPanel` v horním HUD i `SongLibrary` v záložce `Knihovna`, a navíc se jeho volba dosud neperzistuje.
3. **Izolovaný živý VexFlow `ScoreView` (`ChordsTab.tsx`):** Živá notová dvoj-osnova VexFlow 5 se zobrazuje pouze uvnitř záložky `Akordy`. Solo pianista ve `Volné hře` ji nevidí, jakmile otevře `Knihovnu`, `DSP & Scéna`, `Moje palety` nebo zavře boční panel.
4. **Nekontextový `SideDrawer` a neviditelné „vlastnictví“ klaviatury:** Pravý panel ukazuje vždy stejné 4 záložky bez vazby na aktivní pracovní režim a `App.tsx` potichu maže `selectedChordNotes` při vstupu do `Noty`, spuštění přehrávání nebo `Wait Mode`, aniž by uživateli vysvětlil, proč je statická nápověda akordu potlačena.

### 1.2 Klíčové požadavky (Must-Have)

- [x] **3 čisté pracovní režimy v `TopHudBar` (`StageMode = 'free' | 'practice' | 'score'`):**
  - **`Volná hra`** (`'free'`) — improvizace, živá detekce akordů, Auto-Rec / Rec / Přehrát / `.mid`, a rychlý přepínač živé osnovy **`Osnova`**.
  - **`Skladba / Cvičení`** (`'practice'`) — Falling Notes + transport (Restart, Hrát/Pauza, Stop, timeline, Tempo) + výrazný přepínač **`Wait Mode`** (`aria-pressed`) + filtr rukou (`Obě | L | P`). Přepnutí režimu nenutí zapínání `waitMode` — uživatel si jej ovládá explicitně.
  - **`Noty`** (`'score'`) — OSMD 3 MusicXML prohlížeč + Follow kurzor + spodní živá PixiJS klaviatura.
- [x] **Globální nastavení notace mimo `Akordy`:**
  - `NotationSelector` přesunut z `ChordsTab` do globálního nastavení v `DspStageTab` (sekce `Nastavení scény, vstupů & notace`) + volitelně kompaktní 1-click přepínač (`Jazz` / `Klas.`) přímo v horním `ChordPanel` HUD (viz Gate G2 Rozhodnutí 1).
  - `useNotationStore` validován přes Zod v4 (`NotationStandardSchema`) a perzistován v `localStorage` (`harmonia:notation-preferences:v1`).
- [x] **Volitelný živý VexFlow 5 `ScoreView` ve `Volné hře`:**
  - Nezávislý na otevřené záložce v `SideDrawer` i na tom, zda je `SideDrawer` zavřený.
  - Ovládaný přepínačem **`Osnova`** v `TopHudBar` (v režimu `Volná hra`) a zrcadlený v `DspStageTab`, perzistovaný ve `VisualConfig` (`showLiveScoreInFreePlay`, výchozí `false` kvůli zachování lazy-loadingu VexFlow 5 bundlu).
  - Zachovává `React.lazy` + `Suspense` pro `ScoreView`, takže nevzrůstá velikost vstupního renderer bundlu (`< 2 200 kB`).
- [x] **Kontextový `SideDrawer` a indikace vlastnictví klaviatury:**
  - Deterministická funkce doporučené záložky podle aktivního režimu (`getRecommendedDrawerTab`) + vizuální označení doporučené záložky a šetrné kontextové přepínání bez narušení globálních nástrojových záložek (`DSP & Scéna`, `Moje palety`).
  - Deterministický výpočet vlastníka zvýraznění klaviatury (`resolveKeyboardHighlightOwner`: `'score-cursor' | 'wait-mode' | 'playback' | 'chord-hint' | 'free-play'`) s jasným WCAG-compliant informačním pruhem v `SideDrawer` ve chvílích, kdy je nápověda akordu potlačena (aktivní playback, Wait Mode, kurzor v `Noty`).
- [x] **Zelená E2E & WCAG 2.1 AA matice:**
  - Aktualizovaná Playwright + `@axe-core/playwright` sada (`Dark` i `Light`, `1920×1080` i `1280×720`) vč. ověření 3 režimů, `Osnova` docku ve `Volné hře`, globálního `NotationSelector`, kontextového banneru vlastnictví klaviatury a DAW Focus Guardu (`#47`).

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Překlad UI textů a integrace `i18next` (řeší bezprostředně navazující `#54`).
- Nový datový model `LibraryItem`, perzistentní knihovna skladeb/not (`userData/library/`) a propojení MusicXML do `Knihovny` (řeší `#30`).
- Přestavba `Akordů` na obousměrný modul `Harmonie` s `Chord Trail` a stavitelem progresí (řeší `#56`).
- Změna layoutu `MusicXmlViewer` nebo úprava OSMD 3 kurzoru mimo napojení na nový kontextový indikátor.
- Přidávání nových npm závislostí.

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Sjednocený režim scény (`src/stores/usePracticeStore.ts`)

```typescript
import { z } from 'zod';

export const StageModeSchema = z.enum(['free', 'practice', 'score']);
export type StageMode = z.infer<typeof StageModeSchema>;
```

- Odstranění redundantního `'falling'` ze `StageMode`.
- Všechna místa přepínající na Falling Notes (`LibraryTab.tsx` při importu `.mid` a `Hrát` u skladby, `AudioRuntime.loadRecordingIntoPractice`) přepínají na `'practice'`.
- `FallingNotesLayer.ts` (`mode === 'score'` vs. `mode === 'free'` vs. fallback sekvence) a `PianoStageApp.ts` (`isKeyboardOnlyMode(mode)`) již rozlišují přesně tyto 3 větve beze změny renderovací logiky.

#### B. Perzistentní konfigurace notace (`src/stores/useNotationStore.ts`)

```typescript
import { z } from 'zod';

export const NOTATION_STORAGE_KEY = 'harmonia:notation-preferences:v1';

export const NotationStandardSchema = z.enum(['jazz', 'classical']);
export const NotationPreferencesSchema = z.object({
  standard: NotationStandardSchema,
});

export type NotationStandard = z.infer<typeof NotationStandardSchema>;
export type NotationPreferences = z.infer<typeof NotationPreferencesSchema>;

export function parseNotationStandard(input: unknown): NotationStandard {
  const result = NotationStandardSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatný standard zápisu akordů: ${String(input)}`);
  }
  return result.data;
}
```

- `setStandard(standard)` validuje přes `parseNotationStandard` (Fail-Fast) a ukládá do `localStorage` pod klíčem `NOTATION_STORAGE_KEY`.
- Při čtení poškozeného `localStorage` zaloguje varování přes `logger.warn` a obnoví výchozí `'jazz'` (stejný vzor jako `useVisualStore.ts`).

#### C. Rozšíření vizuální konfigurace (`src/services/visual/schemas/visualConfig.schema.ts`)

```typescript
export const VisualConfigSchema = z.object({
  showNoteLabels: z.boolean(),
  showQwertyHints: z.boolean(),
  showLiveScoreInFreePlay: z.boolean().default(false),
  fxStyle: VisualFxStyleSchema,
  fallingNotesSpeedPxPerSec: z.number().min(80).max(480),
  keyboardRange: KeyboardRangePresetSchema,
  octaveOffset: z.number().int().min(-3).max(3),
  outOfRangeStrategy: OutOfRangeStrategySchema,
});
```

- `.default(false)` zajišťuje zpětnou kompatibilitu se stávajícím `harmonia:visual-config:v1` v `localStorage` (starší záznamy bez tohoto klíče nezhodí konfiguraci uživatele), zatímco neplatná hodnota (např. string místo booleanu) nadále Fail-Fast selže.
- `DEFAULT_VISUAL_CONFIG` explicitně obsahuje `showLiveScoreInFreePlay: false`.

#### D. Kontext bočního panelu a vlastnictví klaviatury (`src/components/SideDrawer/sideDrawerContext.ts`)

```typescript
import type { PlaybackStatus } from '../../services/practice/playbackEngine';
import type { StageMode } from '../../stores/usePracticeStore';

export type DrawerTabId = 'library' | 'chords' | 'dsp' | 'palettes';

export type KeyboardHighlightOwner =
  | 'score-cursor'
  | 'wait-mode'
  | 'playback'
  | 'chord-hint'
  | 'free-play';

export interface KeyboardOwnershipInput {
  readonly mode: StageMode;
  readonly playbackStatus: PlaybackStatus;
  readonly isWaiting: boolean;
  readonly hasChordSelection: boolean;
}

export interface KeyboardOwnershipStatus {
  readonly owner: KeyboardHighlightOwner;
  readonly suppressesChordHints: boolean;
  readonly badgeLabel: string | null;
  readonly noticeMessage: string | null;
}

const GLOBAL_TOOL_TABS: ReadonlySet<DrawerTabId> = new Set(['dsp', 'palettes']);

export function getRecommendedDrawerTab(mode: StageMode): DrawerTabId {
  switch (mode) {
    case 'free':
      return 'chords';
    case 'practice':
      return 'library';
    case 'score':
      return 'dsp';
  }
}

export function resolveDrawerTabForModeChange(
  currentTab: DrawerTabId,
  nextMode: StageMode,
): DrawerTabId {
  if (GLOBAL_TOOL_TABS.has(currentTab)) {
    return currentTab;
  }
  return getRecommendedDrawerTab(nextMode);
}

export function resolveKeyboardHighlightOwner(
  input: KeyboardOwnershipInput,
): KeyboardOwnershipStatus {
  if (input.mode === 'score') {
    return {
      owner: 'score-cursor',
      suppressesChordHints: true,
      badgeLabel: 'Kurzor not',
      noticeMessage:
        'Klaviaturu řídí kurzor v režimu Noty. Statické zvýraznění akordů je pozastaveno; tlačítko Přehrát akord stále zní i svítí.',
    };
  }
  if (input.mode === 'practice' && input.isWaiting) {
    return {
      owner: 'wait-mode',
      suppressesChordHints: true,
      badgeLabel: 'Wait Mode',
      noticeMessage:
        'Klaviaturu řídí Wait Mode — čeká se na stisk požadovaných kláves skladby.',
    };
  }
  if (input.mode === 'practice' && input.playbackStatus === 'playing') {
    return {
      owner: 'playback',
      suppressesChordHints: true,
      badgeLabel: 'Přehrávání',
      noticeMessage:
        'Klaviaturu řídí aktivní přehrávání skladby. Statická nápověda akordů je dočasně potlačena.',
    };
  }
  if (input.hasChordSelection) {
    return {
      owner: 'chord-hint',
      suppressesChordHints: false,
      badgeLabel: 'Nápověda akordu',
      noticeMessage: null,
    };
  }
  return {
    owner: 'free-play',
    suppressesChordHints: false,
    badgeLabel: null,
    noticeMessage: null,
  };
}
```

### 2.2 Zvolené knihovny a závislosti

**Žádné nové závislosti nepřidáváme.** Využíváme výhradně ověřený stávající stack z [package.json](../../package.json) (ověřeno `2026-12-31`):
- `react` `^19.3.1` (MIT) — `React.lazy` + `Suspense` pro zachování lazy bundlu VexFlow 5
- `zustand` `^5.1.1` (MIT) — `usePracticeStore`, `useNotationStore`, `useVisualStore`
- `zod` `^4.6.7` (MIT) — Fail-Fast validace `StageModeSchema`, `NotationPreferencesSchema`, `VisualConfigSchema`
- `vexflow` `^5.12.0` (MIT) — stávající `ScoreView` / `LiveGrandStaffRenderer`
- `lucide-react` `^1.96.0` (ISC) — ikona pro přepínač `Osnova` a banner vlastnictví klaviatury
- `tailwindcss` `^4.3.5` (MIT) — sémantické tokeny `h-*` ověřené pro WCAG 2.1 AA Dark/Light
- `@playwright/test` `^1.66.1` & `@axe-core/playwright` `^4.14.1` (Apache-2.0 / MPL-2.0) — layout & WCAG ověření

### 2.3 Architektonický dopad & Layout (`1920×1080` i `1280×720`)

```mermaid
flowchart TB
    HUD["TopHudBar (z-20): Volná hra | Skladba / Cvičení | Noty"]
    subgraph STAGE["main (z-0, flex-1 min-w-0 min-h-0 overflow-hidden)"]
        FLOATING["Plovoucí HUD odznaky (z-10, top-3): ChordPanel (+ pill Jazz/Klas.) | Režim | L/P | QWERTY | FPS"]
        DOCK["Volitelný LiveScoreDock (z-10, jen Volná hra, top-16 right-3, w-80 / max-w-[340px])"]
        PIXI["PianoStage (PixiJS v8, plná výška 671px @ 1280x720, klaviatura od y=483px)"]
    end
    subgraph DRAWER["SideDrawer (z-30, w-80)"]
        TABS["Záložky s indikátorem doporučené pro režim: Knihovna | Akordy | DSP & Scéna | Moje palety"]
        BANNER["Kontextový banner vlastnictví klaviatury (zobrazen jen při potlačení nápovědy)"]
        CONTENT["Obsah záložky (min-h-0 overflow-y-auto)"]
    end
    HUD --> STAGE
    HUD --> DRAWER
```

**Geometrické ověření `LiveScoreDock` ve `Volné hře` na nejmenším cílovém rozlišení (`1280×720`, otevřený `SideDrawer` `320px`):**
- Šířka `<main>`: `1280 - 320 = 960px`; výška `<main>`: `720 - ~49 = 671px`.
- Výška klaviatury podle `computeStageLayout` (`stageLayout.ts`): `round(671 * 0.28) = 188px` → `keyboardTopY = 483px`.
- Plovoucí `LiveScoreDock` (`position: absolute`, `top-16` = `64px`, `right-3`, `w-[336px]`, celková výška `~272px` = `32px` hlavička + `230px` `GRAND_STAFF_HEIGHT` + padding):
  - Spodní hrana: `64 + 272 = 336px` → **147 px nad klaviaturou** (nulový překryv s klaviaturou).
  - Horní hrana `64px` → pod horní řadou HUD odznaků (`top-3`, výška `~44px`) → **nulový překryv s FPS / QWERTY / ChordPanel**.
  - Nevytváří vertikální skok PixiJS plátna při zapnutí/vypnutí osnovy a nevyvolává zbytečný resize WebGPU/WebGL rendereru.
- **Vyhnutí se dvojitému VexFlow renderingu:** Pokud je aktivní `mode === 'free'` a zároveň `showLiveScoreInFreePlay === true`, zobrazí karta `Notová osnova` v `ChordsTab` místo druhé instance VexFlow kompaktní stavovou informaci s tlačítkem „Skrýt ze scény“ (tím běží vždy nejvýše jedna instance `LiveGrandStaffRenderer`). V ostatních případech (nebo v režimech `practice` / `score`) zůstává `ScoreView` v `ChordsTab` k dispozici jako dříve.

**Dopad na soubory:**
- **Schemas & Stores:**
  - `src/services/visual/schemas/visualConfig.schema.ts` (+ test) — `showLiveScoreInFreePlay`
  - `src/stores/usePracticeStore.ts` (+ test) — `StageModeSchema` (`'free' | 'practice' | 'score'`)
  - `src/stores/useNotationStore.ts` (+ nový unit test) — `NotationStandardSchema` + `localStorage` perzistence
- **Services:**
  - `src/services/audio/AudioRuntime.ts` — `loadRecordingIntoPractice` přepíná na `'practice'`
- **UI Komponenty:**
  - `src/components/TopHudBar/TopHudBar.tsx` — 3 režimy (`Volná hra | Skladba / Cvičení | Noty`), tlačítko `Osnova` ve `Volné hře`, výrazný `Wait Mode` přepínač s `aria-pressed` v `Skladba / Cvičení`
  - `src/components/SideDrawer/sideDrawerContext.ts` (+ nový unit test) — `getRecommendedDrawerTab`, `resolveDrawerTabForModeChange`, `resolveKeyboardHighlightOwner`
  - `src/components/SideDrawer/SideDrawer.tsx` — kontextové doporučení záložky + banner vlastnictví klaviatury
  - `src/components/SideDrawer/ChordsTab.tsx` — odebrání `NotationSelector`, propojení na `showLiveScoreInFreePlay` a `keyboardOwnership`
  - `src/components/SideDrawer/DspStageTab.tsx` — umístění globálního `NotationSelector` + checkbox `Živá notová osnova ve Volné hře`
  - `src/components/SideDrawer/LibraryTab.tsx` — přepínání na `'practice'` místo `'falling'`
  - `src/components/ChordPanel/ChordPanel.tsx` — volitelný kompaktní 1-click pill přepínač `Jazz` / `Klas.` (dle Gate G2)
  - `src/components/ChordSelector/ChordSelector.tsx` — předání `keyboardHintSuppressed` pro srozumitelný vizuální stav tlačítka `Klaviatura`
  - `src/components/ScoreView/LiveScoreDock.tsx` (nová lehká komponenta s `React.lazy` `ScoreView`) — dockovatelný panel živé osnovy pro `Volnou hru`
  - `src/App.tsx` — propojení `LiveScoreDock`, `resolveKeyboardHighlightOwner`, předání kontextu do `SideDrawer`
- **E2E & Dokumentace:**
  - `tests/e2e/ui-layout.spec.ts` — aktualizace testů 3 režimů + nové ověření `Osnova` docku, globálního `NotationSelector` a WCAG 2.1 AA v Dark i Light
  - `docs/ARCHITECTURE.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`

### 2.4 Rozhodnutí ke schválení (Gate G2 — schváleno `2026-12-31`)

1. **Umístění globálního `NotationSelector`:** **Schváleno — Volba A:** plný `NotationSelector` přesunut do `SideDrawer → DSP & Scéna` + kompaktní 1-click přepínač (`Jazz` / `Klas.`) přímo v horním `ChordPanel` HUD.
2. **Umístění živého `ScoreView` (`Osnova`) ve `Volné hře`:** **Schváleno — Volba A:** plovoucí karta `LiveScoreDock` vpravo nahoře nad PixiJS scénou (`top-16 right-3`, `z-10`, s tlačítkem zavřít `×`).
3. **Kontextové přepínání záložek v `SideDrawer`:** **Schváleno — Volba A (chytré sticky nástroje):** indikátor doporučené záložky, automatické přepínání obsahových záložek (`Knihovna` / `Akordy`) při změně režimu a zachování globálních nástrojových záložek (`DSP & Scéna`, `Moje palety`).

---

## 3. Ochranné mantinely (Guardrails)

- [x] **Fail-Fast:** `StageModeSchema`, `NotationPreferencesSchema` a `VisualConfigSchema` validují vstupy přes Zod v4; žádné tiché polyfilly `||` / `?? ""` ani nové `any` / `eslint-disable`.
- [x] **DAW Focus Guard (`#47`):** Všechna nová tlačítka (`Osnova`, zavření `LiveScoreDock`, volitelný HUD pill `Jazz`/`Klas.`) vrací fokus na `[data-piano-stage="true"]` a neblokují QWERTY hraní.
- [x] **Lazy Bundle Budget (`#51`):** `LiveScoreDock` načítá `ScoreView` přes `React.lazy` + `Suspense`, takže vstupní renderer chunk zůstává pod `2 200 kB` (dnes `1 316 kB`) a VexFlow 5 se načte až na vyžádání.
- [x] **UI Layout Guard & WCAG 2.1 AA:** Striktní `h-screen w-screen overflow-hidden`, `min-w-0` u všech flex potomků, Z-Index stupnice `0–60` (`LiveScoreDock` na `z-10`, pod `TopHudBar` `z-20` a `SideDrawer` `z-30`), kontrast ≥ `4.5:1` v Dark i Light režimu bez překryvu s klaviaturou či dropdowny na `1920×1080` i `1280×720`.
- [x] **Relativní cesty:** `0` absolutních cest v dokumentaci a konfiguracích.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`S`, 4–5 souborů, agent: Antigravity):** Datové kontrakty a story — sjednocení `StageMode` (`'free' | 'practice' | 'score'`) v `usePracticeStore.ts` a `AudioRuntime.ts`, Zod + perzistence v `useNotationStore.ts`, `showLiveScoreInFreePlay` ve `visualConfig.schema.ts`, čistý modul `sideDrawerContext.ts` + kompletní unit testy.
  - *Verify:* `pnpm test src/stores/ src/services/visual/ src/components/SideDrawer/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 2 (`M`, 4–5 souborů, agent: Antigravity):** `TopHudBar` (3 pracovní režimy `Volná hra | Skladba / Cvičení | Noty`, přepínač `Osnova`, výrazný `Wait Mode` s `aria-pressed`) + přesun `NotationSelector` do `DspStageTab` (+ volitelný pill v `ChordPanel` dle Gate G2) + aktualizace `LibraryTab`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test`
- [x] **Task 3 (`M`, 5 souborů, agent: Antigravity):** `LiveScoreDock` (`React.lazy` VexFlow 5 ve `Volné hře`) + kontextový `SideDrawer` (indikátor doporučené záložky, chytré přepínání, banner vlastnictví klaviatury) + aktualizace `ChordsTab`, `ChordSelector` a `App.tsx`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Task 4 (`S`, 3–4 soubory, agent: Antigravity):** Aktualizace Playwright E2E + WCAG 2.1 AA sady (`tests/e2e/ui-layout.spec.ts` pro 3 režimy, `Osnova` dock, globální `NotationSelector`, banner vlastnictví klaviatury, Focus Guard) + aktualizace `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/CHANGELOG.md` a archivace do `docs/specs/ui-workspace-modes-spec.md`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build && pnpm run test:e2e`
