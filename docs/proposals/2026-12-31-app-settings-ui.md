# Spec Proposal: Dedikované okno Nastavení aplikace (`SettingsModal`) & zjednodušení `SideDrawer` a `TopHudBar`

- **ID:** `PROP-20261231-app-settings-ui`
- **Autor / Iniciátor:** Antigravity (na základě schváleného auditu `#58` a [ROADMAP.md](../ROADMAP.md))
- **Datum návrhu:** `2026-12-31`
- **Status:** `IMPLEMENTED` *(implementováno v `#60`, `2026-12-31`)*
- **Vazby:** GitHub Issue `#60` (implementace) | `#58` (schválený audit [2026-12-31-settings-ux-ia-audit.md](../audit/2026-12-31-settings-ux-ia-audit.md)) | [ROADMAP.md](../ROADMAP.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [SPEC-ui-workspace-modes](../specs/ui-workspace-modes-spec.md) | [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md) | Navazující: `#54` (Lokalizace), `#30`, `#56`, `#32`, `#34`, `#11`
- **Dotčené moduly:** `src/stores/useAppSettingsStore.ts`, `src/stores/usePracticeStore.ts`, `src/services/input/qwertyMapper.ts`, `src/services/audio/AudioRuntime.ts`, `src/services/settings/resetAllSettings.ts`, `src/components/common/DropdownSelect/`, `src/components/TopHudBar/`, `src/components/InstrumentSelector/`, `src/components/MIDIConnector/`, `src/components/SideDrawer/`, `src/components/DiagnosticsModal/`, `src/components/SampleManager/`, `src/components/SettingsModal/` (nový modul), `src/App.tsx`, `tests/e2e/ui-layout.spec.ts`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Po dokončení `#55` (3 pracovní režimy) zůstala systémová konfigurace aplikace promíchaná s hudebními nástroji v úzkém `SideDrawer` (`w-80`, 320 px): `DSP & Scéna` spojuje Live DSP FX Mixer s globálními předvolbami (`NotationSelector`, rozsah klaviatury, `outOfRangeStrategy`, popisky, QWERTY, `fxStyle`), zatímco `Moje palety` zabírá celou záložku pro vzácně měněný editor motivů. Systémové dialogy (`SampleManager`, `DiagnosticsModal`) jsou roztroušené v `TopHudBar` a pro budoucí nastavení a možnosti připojení (`#54`, `#11`, `#32`, `#34`, `#30`) není prostor.

Tento návrh rozpracovává schválený audit [2026-12-31-settings-ux-ia-audit.md](../audit/2026-12-31-settings-ux-ia-audit.md) (`#58`) a uživatelem potvrzený interaktivní prototyp do implementačního plánu realizovaného **před `#54` (Lokalizace)**, aby lokalizace rovnou vložila přepínač jazyka do `Nastavení → Obecné & Jazyk` a přeložila finální strukturu bez dvojí práce.

### 1.2 Klíčové požadavky (Must-Have)

- [ ] **Zjednodušení `SideDrawer` ze 4 na 3 čistě hudební záložky:** `Knihovna` | `Akordy` | `Live Mix`.
  - Odebrání záložky `Moje palety` ze `SideDrawer`.
  - Náhrada `DspStageTab.tsx` za `LiveMixTab.tsx`: pouze **Live DSP FX Mixer** (+ tlačítko **`Reset FX`**), **Rychlost padajících not**, kompaktní **`QWERTY oktáva −/+`** (pokud je QWERTY zapnuté) a spodní odkaz **`Nastavení aplikace (Ctrl+,)`**.
- [ ] **Vyčištění `TopHudBar` dle schválené Variant A:**
  - Odebrání samostatných ikon `Zvukové knihovny` (`FolderOpen`) a `Diagnostika` (`Activity`).
  - Přidání výrazného tlačítka **`Nastavení`** (ikona ozubeného kola, globální zkratka `Ctrl+,` / `Cmd+,`).
  - Deep-link patička v `InstrumentSelector` (**„Spravovat zvukové banky…“** → `audio`).
  - Deep-link patička v `MIDIConnector` (**„Nastavit MIDI a vstupy…“** → `midi-input`).
  - Klikatelný `QWERTY` status badge nad scénou (→ `midi-input`).
- [ ] **Nový lazy-loaded 2sloupcový `SettingsModal`** (`React.lazy`, `z-40`/`z-50`, `max-w-4xl`, `h-[86vh] max-h-[760px]`) se 3 navigačními skupinami a **7 kategoriemi**:
  1. **`Obecné & Jazyk`** (`general`) — funkční `defaultStartMode` + `Obnovit výchozí nastavení`; neaktivní náhledy `Plánováno · #54` (jazyk) a `Plánováno · #32` (pravidla Auto-Rec).
  2. **`Vzhled & Klaviatura`** (`appearance`) — funkční `Tmavý`/`Světlý`, 3 karty `THEME_PRESETS`, sbalitelný **Pokročilý editor palet** (10 color pickerů, WCAG AA metr, Výchozí, Kopírovat CSS), rozsah klaviatury (`88/61/49/25`), `outOfRangeStrategy`, `showNoteLabels`, `showQwertyHints`, `fallingNotesSpeedPxPerSec`, `fxStyle`, `showLiveScoreInFreePlay`.
  3. **`Notace & Hudební teorie`** (`notation`) — funkční `NotationSelector` (`jazz`/`classical`, `auto`/`sharp`/`flat`) + živý náhled; neaktivní náhled `Plánováno · #56` (Harmonie & Auto Voice Leading).
  4. **`Audio & Zvukové banky`** (`audio`) — stav Audio Enginu (`SpessaSynth`, 48 kHz, latence, aktivní preset), vložený **`SampleManager`** (bez vnořeného scrollbaru); neaktivní náhled `Plánováno · budoucí` (`setSinkId`, testovací tón, backend `napi-rs`).
  5. **`MIDI & Vstupy`** (`midi-input`) — připojená MIDI zařízení (`WebMidiProvider`: vyhledat/obnovit, výběr portu + výrobce/stav), kompletní existující QWERTY konfigurace (`enabled`, `baseOctave 1–6`, `defaultVelocity 1–127`, `shiftVelocityBoost 0–40` s perzistencí); neaktivní náhledy `Plánováno · budoucí` (Auto-reconnect, `VelocityCurve`, živý MIDI monitor) a `Plánováno · #34` (88-key editor mapování).
  6. **`AI & Externí služby`** (`ai-connections`) — neaktivní náhled `Plánováno · #11` (výběr poskytovatele Offline / OpenRouter / Lokální AI, OS Keychain `safeStorage` klíč, loopback endpoint `http://127.0.0.1:11434`).
  7. **`Diagnostika & Úložiště`** (`diagnostics`) — systémové informace (verze, platforma, sandbox, `userData` cesta přes `getAppDataPath`), vložený **`DiagnosticsPanel`** (FPS, renderer, latence, filtr logů, Kopírovat jako Markdown, Smazat logy — bez vnořeného scrollbaru); neaktivní náhled `Plánováno · #30` (`userData/library/`).
- [ ] **Rozšíření `DropdownSelect`:**
  - Podpora `footerAction` (vykresleného **mimo** `role="listbox"` pro 100 % WCAG validitu).
  - Kontext uvnitř modálu (`inModal` / auto-detekce `[role="dialog"]` → portál `z-[60]` a návrat fokusu na `trigger` namísto `PianoStage`).
  - Bezpečná hierarchie klávesy `Escape` (nejdříve zavře otevřený dropdown, teprve pak `SettingsModal`).
- [ ] **Zelená E2E & WCAG 2.1 AA matice:** `Dark` + `Light`, `1920×1080` + `1280×720`, 0 `unexpectedNestedScrollContainers`, 0 `critical`/`serious` WCAG nálezů, 0 console/page chyb.

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Implementace dosud neexistujících backendových funkcí: lokalizace `i18next` (`#54`), výběr výstupního audio zařízení `setSinkId`, globální `VelocityCurve`, auto-reconnect persistence a živý MIDI monitor, OpenRouter/Ollama AI volání (`#11`), pravidla Auto-Rec (`#32`), 88klávesové PC mapování (`#34`), perzistentní `userData/library/` (`#30`). Tyto položky jsou pouze neaktivními zešedlými náhledy **`Plánováno`**.
- Žádné nové npm závislosti.
- Žádné změny audio syntézy, PixiJS renderovací smyčky nebo IPC bezpečnostního modelu (`#48`).

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Nový store `src/stores/useAppSettingsStore.ts`

```typescript
import { z } from 'zod';
import { StageModeSchema, type StageMode } from './usePracticeStore';

export const APP_PREFERENCES_STORAGE_KEY = 'harmonia:app-preferences:v1';

export const SettingsSectionIdSchema = z.enum([
  'general',
  'appearance',
  'notation',
  'audio',
  'midi-input',
  'ai-connections',
  'diagnostics',
]);

export const AppPreferencesSchema = z.object({
  defaultStartMode: StageModeSchema.default('free'),
});

export type SettingsSectionId = z.infer<typeof SettingsSectionIdSchema>;
export type AppPreferences = z.infer<typeof AppPreferencesSchema>;
```

- **Fail-Fast validátory:** `parseSettingsSectionId(input)` a `parseAppPreferences(input)`.
- **Perzistence:** Načítání z `localStorage` pod `APP_PREFERENCES_STORAGE_KEY`; při poškozených datech zaloguje `logger.warn` a obnoví `{ defaultStartMode: 'free' }`.
- **Stav a akce:** `isOpen`, `activeSection`, `preferences`, `openSettings(section?: SettingsSectionId)`, `closeSettings()`, `setActiveSection(section: SettingsSectionId)`, `setDefaultStartMode(mode: StageMode)`, `resetAppPreferences()`.
- **`usePracticeStore.ts`:** Počáteční `mode` se inicializuje z `loadStoredAppPreferences().defaultStartMode` (výchozí `'free'`).

#### B. Perzistence QWERTY konfigurace (`src/services/input/qwertyMapper.ts` + `src/services/audio/AudioRuntime.ts`)

- Export `QWERTY_CONFIG_STORAGE_KEY = 'harmonia:qwerty-config:v1'` a helper `loadStoredQwertyMappingConfig()` validující přes stávající `QwertyMappingConfigSchema` (Fail-Fast parsing + bezpečný fallback na `DEFAULT_QWERTY_MAPPING_CONFIG` s `logger.warn`).
- `AudioRuntime` načte uloženou konfiguraci při startu a v `setQwertyConfig(patch)` ji zvaliduje, uloží do `localStorage` a propíše do `usePracticeStore`.

#### C. Zjednodušený kontext bočního panelu (`src/components/SideDrawer/sideDrawerContext.ts`)

```typescript
export type DrawerTabId = 'library' | 'chords' | 'live-mix';

const GLOBAL_TOOL_TABS: ReadonlySet<DrawerTabId> = new Set(['live-mix']);

export function getRecommendedDrawerTab(mode: StageMode): DrawerTabId {
  switch (mode) {
    case 'free':
      return 'chords';
    case 'practice':
      return 'library';
    case 'score':
      return 'live-mix';
  }
}
```

#### D. Rozšíření `DropdownSelect` (`src/components/common/DropdownSelect/DropdownSelect.tsx`)

```typescript
export interface DropdownFooterAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface DropdownSelectProps {
  // ... stávající props
  footerAction?: DropdownFooterAction;
  inModal?: boolean;
}
```

- Portálový wrapper nese `data-menu-open="true"` a třídu `z-[60]` (pokud `inModal === true` nebo trigger sedí uvnitř `[role="dialog"]`), jinak `z-30`.
- `<div role="listbox" ...>` obsahuje **výhradně** `role="option"` / `role="group"`. Volitelná `footerAction` se vykreslí jako sourozenec pod listboxem uvnitř téhož portálového wrapperu (`<div className="mt-1 border-t border-h-border pt-1"><button type="button" ...>`).
- Při `inModal` vrací `closeMenu` fokus na `'trigger'` (příp. `'none'` při kliku na jiný vstup), nikdy nevolá `returnFocusToStage()`.

#### E. Extrakce `DiagnosticsPanel` a bezscrollový `SampleManager`

- **`src/components/DiagnosticsModal/DiagnosticsPanel.tsx`:** Čistý obsah diagnostiky bez vnějšího `fixed inset-0 z-40` modálu a **bez vlastního `overflow-y-auto`**. Starý modální obal `DiagnosticsModal.tsx` bude odstraněn (žádný mrtvý kód).
- **`src/components/SampleManager/SampleManager.tsx`:** Ověření/úprava tak, aby neměl vlastní `overflow-y-auto` kontejner při vložení do pravého sloupce `SettingsModal`.

#### F. Sdílený helper `resetAllApplicationSettings()` (`src/services/settings/resetAllSettings.ts`)

Čistá funkce resetující:
1. `useVisualStore.getState().resetThemePreferences()` a `updateVisualConfig(DEFAULT_VISUAL_CONFIG)`
2. `useNotationStore.getState().setStandard('jazz')` a `setAccidentalPreference('auto')`
3. `useAppSettingsStore.getState().resetAppPreferences()`
4. `audioRuntime.setQwertyConfig(DEFAULT_QWERTY_MAPPING_CONFIG)` a `audioRuntime.syncKeyboardRange(DEFAULT_VISUAL_CONFIG.keyboardRange)`

### 2.2 Zvolené knihovny a závislosti

**0 nových závislostí.** Využívá se výhradně stávající stack (ověřený v `package.json`, `2026-12-31`):
- `react` `^19.3.1`, `react-dom` `^19.3.1`
- `zustand` `^5.1.1`
- `zod` `^4.6.7`
- `lucide-react` `^1.96.0`
- `tailwindcss` `^4.3.5`
- `vitest` `^4.1.12`, `@playwright/test` `^1.66.1`, `@axe-core/playwright` `^4.14.1`

### 2.3 Architektonický dopad & Komponenty

| Stav | Soubor | Role |
|---|---|---|
| **Nový** | `src/stores/useAppSettingsStore.ts` (+ `.test.ts`) | Stav `SettingsModal` + perzistentní `AppPreferences` (`defaultStartMode`) |
| **Nový** | `src/services/settings/resetAllSettings.ts` | Čistý reset všech uživatelských nastavení |
| **Nový** | `src/components/SettingsModal/SettingsModal.tsx` | 2sloupcový lazy-loaded dialog, navigace, `Escape` hierarchie |
| **Nový** | `src/components/SettingsModal/PlannedFeatureCard.tsx` | WCAG AA safe karta pro neaktivní plánované funkce |
| **Nový** | `src/components/SettingsModal/sections/{General,Appearance,Notation,Audio,MidiInput,AiConnections,Diagnostics}Section.tsx` | 7 přehledných sekcí nastavení (vč. sbalitelného editoru palet v `AppearanceSection`) |
| **Nový** | `src/components/SideDrawer/LiveMixTab.tsx` | Čistě live panel (DSP FX Mixer + `Reset FX`, rychlost not, QWERTY oktáva, odkaz do Nastavení) |
| **Nový** | `src/components/DiagnosticsModal/DiagnosticsPanel.tsx` | Vložitelný panel diagnostiky bez modálního obalu a vnořeného scrollu |
| **Upravený** | `src/services/input/qwertyMapper.ts` | Perzistence `QwertyMappingConfig` v `localStorage` |
| **Upravený** | `src/services/audio/AudioRuntime.ts` | Inicializace a ukládání `QwertyMappingConfig` |
| **Upravený** | `src/stores/usePracticeStore.ts` | Počáteční `mode` z `loadStoredAppPreferences().defaultStartMode` |
| **Upravený** | `src/components/common/DropdownSelect/DropdownSelect.tsx` (+ `.test.tsx`) | `footerAction` mimo `listbox`, `inModal` / `z-[60]` a návrat fokusu na `trigger` |
| **Upravený** | `src/components/SideDrawer/{SideDrawer.tsx,sideDrawerContext.ts,sideDrawerContext.test.ts}` | 3 hudební záložky (`library`, `chords`, `live-mix`) |
| **Upravený** | `src/components/TopHudBar/TopHudBar.tsx` | Varianta A: tlačítko `Nastavení`, odstranění ikon `FolderOpen` a `Activity` |
| **Upravený** | `src/components/InstrumentSelector/InstrumentSelector.tsx` | `footerAction` → `openSettings('audio')` |
| **Upravený** | `src/components/MIDIConnector/MIDIConnector.tsx` | `footerAction` → `openSettings('midi-input')` |
| **Upravený** | `src/components/SampleManager/SampleManager.tsx` | Zajištění vykreslení bez vnořeného `overflow-y-auto` |
| **Upravený** | `src/App.tsx` | `React.lazy` `SettingsModal`, `Ctrl+,` / `Cmd+,`, klikatelný `QWERTY` badge |
| **Upravený** | `tests/e2e/ui-layout.spec.ts` | E2E & WCAG 2.1 AA matice pro 3 záložky, `SettingsModal` a deep-linky |
| **Odebraný** | `src/components/SideDrawer/{DspStageTab.tsx,PaletteEditorTab.tsx}`, `src/components/DiagnosticsModal/DiagnosticsModal.tsx` | Nahrazeny `LiveMixTab.tsx`, `AppearanceSection.tsx` a `DiagnosticsPanel.tsx` |

### 2.4 Klíčové technické pitfalls & jak je řešíme

1. **`axe-core` kontrast u `PlannedFeatureCard`:** **Nepoužívat `opacity-60`** na čitelné nadpisy/popisky (shodilo by `color-contrast < 4.5:1` v Dark i Light režimu!). Místo toho použít pevnou kombinaci sémantických tokenů (`border-dashed border-h-border bg-h-bg text-h-text`, popisky `text-h-muted`, odznak `Plánováno · #<id>` v `border-h-border bg-h-elevated text-h-muted`) a nativní atribut `disabled` na neaktivních prvcích.
2. **`unexpectedNestedScrollContainers` v E2E:** Jediným scrollovatelným prvkem pravého sloupce je obal sekcí (`min-h-0 overflow-y-auto`); vnořené `SampleManager`, `DiagnosticsPanel` ani `AppearanceSection` nesmí přidávat vlastní `overflow-y-auto`.
3. **`DropdownSelect` uvnitř `z-50` modálu + `Escape`:** Portál používá `z-[60]` a vrací fokus na `trigger`. `SettingsModal` před zavřením na `Escape` kontroluje `document.querySelector('[data-menu-open="true"]') === null`.
4. **`aria-required-children` u `footerAction`:** Tlačítko `footerAction` nesmí být potomkem `<div role="listbox">`, ale sourozencem uvnitř vnějšího portálového wrapperu.
5. **Bundle budget (`< 2 200 kB`):** `SettingsModal` (včetně vnořeného `SampleManager` a `DiagnosticsPanel`) se načítá výhradně přes `React.lazy` + `Suspense` v `App.tsx`, takže vstupní renderer chunk neroste.

---

## 3. Ochranné mantinely (Guardrails)

- [ ] **Fail-Fast:** `AppPreferencesSchema`, `SettingsSectionIdSchema` a `QwertyMappingConfigSchema` validují vstupy přes Zod v4; nulový počet nových `any`, `@ts-ignore`, `eslint-disable` nebo prázdných `catch` bloků.
- [ ] **Bezpečnost:** Žádné tajemství v rendereru, `localStorage` ani logech; AI sekce zůstává před `#11` čistě neaktivním náhledem bez nových IPC volání.
- [ ] **Žádné falešné implementace:** Všechny `Plánováno` karty jsou čistě neaktivní (`disabled`, `aria-disabled="true"`), bez mock handlerů a bez `throw new Error("Not implemented")`.
- [ ] **UI Layout & A11y:** Dodržen `h-screen w-screen overflow-hidden`, `min-w-0` u flex potomků, `min-h-0 overflow-y-auto` u posuvných oblastí, sémantická z-index stupnice `0–60`, `Ctrl+,` / `Escape`, DAW Focus Guard a WCAG 2.1 AA kontrast `≥ 4.5:1` v Dark i Light režimu.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [ ] **Task 1 (`S`, 3 soubory, agent: Antigravity):**
  - Vytvořit `src/stores/useAppSettingsStore.ts` (+ `src/stores/useAppSettingsStore.test.ts`), `src/services/settings/resetAllSettings.ts`, a doplnit perzistenci `QwertyMappingConfig` v `src/services/input/qwertyMapper.ts` a `src/services/audio/AudioRuntime.ts`.
  - Přepnout výchozí `mode` v `src/stores/usePracticeStore.ts` na `loadStoredAppPreferences().defaultStartMode`.
  - *Acceptance criteria:* Zod validace i fallback poškozeného `localStorage` pokryty unit testy; změna `QwertyMappingConfig` se uloží a načte.
  - *Verify:* `pnpm run typecheck && pnpm test src/stores/useAppSettingsStore.test.ts`

- [ ] **Task 2 (`S`, 2 soubory, agent: Antigravity):**
  - Rozšířit `src/components/common/DropdownSelect/DropdownSelect.tsx` o `footerAction` (mimo `role="listbox"`) a `inModal` / auto-detekci `[role="dialog"]` (`z-[60]` + návrat fokusu na `trigger`).
  - *Acceptance criteria:* `footerAction` je sourozencem listboxu; v modálu se portál vykreslí nad `z-50` a `Escape` zavře nejdřív menu s návratem fokusu na `trigger`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test`

- [ ] **Task 3 (`M`, 4 soubory, agent: Antigravity):**
  - Zjednodušit `src/components/SideDrawer/sideDrawerContext.ts` (`'library' | 'chords' | 'live-mix'`), vytvořit `LiveMixTab.tsx` (Live DSP FX Mixer + `Reset FX`, rychlost padajících not, `QWERTY oktáva −/+`, odkaz do Nastavení), aktualizovat `SideDrawer.tsx` a `sideDrawerContext.test.ts`, odstranit `DspStageTab.tsx` a `PaletteEditorTab.tsx`.
  - *Acceptance criteria:* V `SideDrawer` jsou přesně 3 hudební záložky; `live-mix` zůstává sticky při změně režimu scény.
  - *Verify:* `pnpm run typecheck && pnpm test src/components/SideDrawer/sideDrawerContext.test.ts`

- [ ] **Task 4 (`M`, 3 soubory, agent: Kilo / Antigravity):**
  - Extrahovat `src/components/DiagnosticsModal/DiagnosticsPanel.tsx` (bez modálního obalu a bez vlastního `overflow-y-auto`), odstranit `DiagnosticsModal.tsx`, ověřit `src/components/SampleManager/SampleManager.tsx` bez vnořeného scrollu a vytvořit `src/components/SettingsModal/PlannedFeatureCard.tsx` (WCAG AA safe, bez `opacity-60`).
  - *Acceptance criteria:* Žádný z vložených panelů nemá vlastní `overflow-y-auto` ani `fixed inset-0`.
  - *Verify:* `pnpm run typecheck && pnpm run lint`

- [ ] **Task 5 (`M`, 8 souborů v `src/components/SettingsModal/`, agent: Antigravity):**
  - Vytvořit `SettingsModal.tsx` (2sloupcový dialog, 3 navigační skupiny, `Escape` hierarchie respektující `[data-menu-open="true"]`, klávesová navigace) a 7 sekcí: `GeneralSection`, `AppearanceSection` (vč. sbalitelného editoru palet), `NotationSection`, `AudioSection`, `MidiInputSection`, `AiConnectionsSection`, `DiagnosticsSection`.
  - *Acceptance criteria:* Všechna stávající nastavení jsou plně funkční; budoucí položky (`#54`, `#32`, `#56`, `setSinkId`, `VelocityCurve`/MIDI monitor, `#34`, `#11`, `#30`) používají `PlannedFeatureCard`.
  - *Verify:* `pnpm run typecheck && pnpm run lint`

- [ ] **Task 6 (`S`, 4 soubory, agent: Antigravity):**
  - Upravit `TopHudBar.tsx` (Varianta A: výrazné tlačítko `Nastavení`, bez ikon `FolderOpen` a `Activity`), `InstrumentSelector.tsx` (`footerAction` → `audio`), `MIDIConnector.tsx` (`footerAction` → `midi-input`) a `App.tsx` (`React.lazy` `SettingsModal`, zkratka `Ctrl+,` / `Cmd+,`, klikatelný `QWERTY` badge → `midi-input`, odstranění starých stavů `showSampleManager`/`showDiagnosticsModal`).
  - *Acceptance criteria:* Všechny 4 deep-linky otevírají správnou sekci `SettingsModal`; vstupní bundle zůstává `< 2 200 kB`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm run build`

- [ ] **Task 7 (`M`, 3 soubory, agent: Antigravity):**
  - Aktualizovat a rozšířit `tests/e2e/ui-layout.spec.ts` (3 záložky `SideDrawer`, všech 7 sekcí `SettingsModal` v `Dark` i `Light`, deep-linky, `DropdownSelect` + `Escape` v modálu, DAW Focus Guard při otevřeném a zavřeném `SettingsModal`).
  - Aktualizovat `docs/ARCHITECTURE.md` a `docs/CHANGELOG.md` (`## [Unreleased]`).
  - *Acceptance criteria:* 0 `unexpectedNestedScrollContainers`, 0 `critical`/`serious` WCAG nálezů, 0 console/page chyb.
  - *Verify:* `pnpm run test:e2e`

- [ ] **Checkpoint (DoD):** Plná verifikace dle `docs/CONSTRAINTS.md`:
  `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build && pnpm run test:e2e`
