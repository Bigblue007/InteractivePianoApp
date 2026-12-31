# Specifikace: 3 pracovní režimy, globální notace a kontextový boční panel

- **ID:** `SPEC-ui-workspace-modes`
- **Status:** `IMPLEMENTED`
- **Datum archivace:** `2026-12-31`
- **Zdrojový návrh:** [2026-12-31-ui-workspace-modes-redesign.md](../proposals/2026-12-31-ui-workspace-modes-redesign.md)
- **Vazby:** GitHub Issue `#55` | [ROADMAP.md](../ROADMAP.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [SPEC-modern-ui-pixijs](./modern-ui-pixijs-spec.md) | [SPEC-sample-manager-notation](./sample-manager-notation-spec.md) | [SPEC-e2e-layout-wcag](./e2e-layout-wcag-spec.md)

---

## 1. Tři čisté pracovní režimy (`StageMode`)

Horní lišta `TopHudBar` (`src/components/TopHudBar/TopHudBar.tsx`) a `usePracticeStore` (`src/stores/usePracticeStore.ts`) sjednocují scénu do 3 jednoznačných režimů validovaných přes `StageModeSchema = z.enum(['free', 'practice', 'score'])`:

| Režim (`StageMode`) | Popisek v `TopHudBar` | Účel & hlavní ovládací prvky |
|---|---|---|
| `'free'` | **`Volná hra`** | Improvizace, živá detekce akordů, Auto-Rec / Rec / Přehrát / `.mid` a přepínač **`Osnova`** (`LiveScoreDock`). |
| `'practice'` | **`Skladba / Cvičení`** | Falling Notes + transport (Restart, Hrát/Pauza, Stop, timeline, Tempo) + explicitní přepínač **`Wait Mode`** (`aria-pressed`) + filtr rukou (`Obě \| L \| P`). Přepnutí režimu nenutí zapínání `Wait Mode`. |
| `'score'` | **`Noty`** | OSMD 3 MusicXML prohlížeč + Follow kurzor + spodní živá PixiJS klaviatura. |

Redundantní legacy hodnota `'falling'` byla odstraněna; import `.mid`, spuštění skladby z `LibraryTab` i `AudioRuntime.loadRecordingIntoPractice()` přepínají přímo na `'practice'`.

---

## 2. Globální nastavení notace (`useNotationStore` & `NotationSelector`)

- **`src/stores/useNotationStore.ts`:**
  - Fail-Fast validace `NotationStandardSchema = z.enum(['jazz', 'classical'])` (`parseNotationStandard`) a akce `toggleStandard()`.
  - Perzistence do `localStorage` pod klíčem `harmonia:notation-preferences:v1` (`NotationPreferencesSchema`) s bezpečným fallbackem na `'jazz'` při poškozených datech.
- **Dostupnost v UI:**
  - Plný `NotationSelector` (`DropdownSelect`: `Jazz (C, Am)` / `Klasická (CM, Am)`) je umístěn globálně v `SideDrawer → DSP & Scéna` (`src/components/SideDrawer/DspStageTab.tsx`) a odebrán z `ChordsTab`.
  - Kompaktní 1-click přepínač **`Jazz` / `Klas.`** (`data-testid="hud-notation-toggle"`) v horním `ChordPanel` HUD (`src/components/ChordPanel/ChordPanel.tsx`) se synchronizuje obousměrně s globálním storem a vrací fokus na `PianoStage`.

---

## 3. Volitelný živý VexFlow 5 `LiveScoreDock` ve `Volné hře`

- **`VisualConfigSchema` (`src/services/visual/schemas/visualConfig.schema.ts`):**
  - Přidáno pole `showLiveScoreInFreePlay: z.boolean().default(false)` (zpětně kompatibilní s uloženým `harmonia:visual-config:v1`, výchozí `false`).
- **`src/components/ScoreView/LiveScoreDock.tsx`:**
  - Plovoucí karta vpravo nahoře nad PixiJS scénou (`top-16 right-3 z-10 w-[336px]`, s tlačítkem zavření `×`) ve `Volné hře`, nezávislá na otevřené záložce v `SideDrawer` i na viditelnosti bočního panelu.
  - Zachovává `React.lazy` + `Suspense` pro `ScoreView`, takže `vendor-vexflow` zůstává mimo vstupní renderer chunk (`1 316 kB < 2 200 kB`).
  - V `ChordsTab` se při aktivním `LiveScoreDock` ve `Volné hře` nevykresluje duplicitní druhá instance VexFlow — místo ní zobrazí ovládání „Skrýt ze scény“ / „Připnout na scénu“.

---

## 4. Kontextový `SideDrawer` & vlastnictví klaviatury

- **`src/components/SideDrawer/sideDrawerContext.ts`:**
  - `getRecommendedDrawerTab(mode)`: `free → chords`, `practice → library`, `score → dsp` (připraveno pro přepnutí `score → library` po dokončení Unified Music Library `#30`).
  - `resolveDrawerTabForModeChange(currentTab, nextMode)`: při změně horního režimu automaticky přepíná obsahové záložky (`library` / `chords`), ale ponechává otevřené globální nástrojové záložky (`dsp`, `palettes`).
  - `resolveKeyboardHighlightOwner(...)`: deterministické určení vlastníka zvýraznění klaviatury s prioritou `score-cursor > wait-mode > playback > chord-hint > free-play`.
- **Vizuální indikace v `SideDrawer.tsx` & `ChordSelector.tsx`:**
  - Doporučená záložka pro aktuální režim je označena jemným `bg-h-brand` indikátorem (`data-recommended="true"`).
  - Při potlačení statické nápovědy akordů (`score-cursor`, `wait-mode`, `playback`) zobrazuje `SideDrawer` stavový pruh `data-testid="keyboard-owner-banner"` a tlačítko `Klaviatura` v `ChordSelector` indikuje stav `Klaviatura (obsaz.)`, zatímco `▶ Držet pro přehrání` zůstává vždy aktivní.
