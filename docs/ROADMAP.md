# Harmonia Desktop — Roadmapa otevřených GitHub Issues & Analýza závislostí

> **Datum zpracování:** 2026-12-31 | **Výchozí stav:** `v0.7.1` (po Quality Auditu `#46`, Fázi 0, Fázi 1 a Fázi 2 vč. `#54`) | **Otevřená issues:** `5`
> **Související dokumenty:** [CONSTRAINTS.md](./CONSTRAINTS.md) · [ARCHITECTURE.md](./ARCHITECTURE.md) · [Quality Audit v0.7](./audit/2026-12-27-quality-audit-v0.7.md) · [Audit Nastavení UI (`#58`)](./audit/2026-12-31-settings-ux-ia-audit.md) · [OpenSpec `#60`](./proposals/2026-12-31-app-settings-ui.md) · [OpenSpec `#54`](./specs/i18n-localization-spec.md) · [Batch Runner Protocol](../.agents/skills/batch-runner-protocol/SKILL.md)

Tento dokument shrnuje postupný **6fázový plán odpracování** všech `18` sledovaných položek (`13` dokončeno včetně `#58`, `#60` a `#54`, `5` otevřených). Pořadí není řízeno slepě podle štítků priority, ale podle **logické návaznosti, technických závislostí, kolizí sdílených souborů a engineering best practices**.

Z položek vychází přirozená struktura rozdělená do tří vrstev:
- **13 dokončených issues:** `#50`, `#52`, `#49`, `#48`, `#44`, `#47`, `#33`, `#51`, `#31`, `#55`, `#58`, `#60` (Settings UI), `#54` (Lokalizace `cs`/`en`)
- **1 architektonicko-produktová příprava nad knihovnou:** `#56` (Obousměrná Harmonie & Chord Trail)
- **4 velké produktové celky / OpenSpec Epicy:** `#30`, `#32`, `#34`, `#11`

---

## 1. Mapa závislostí a logických souvislostí

```mermaid
flowchart TD
    subgraph P0["Fáze 0: Tooling, Hygiena a Stabilní E2E"]
        I50["#50 Deps a Vitest 4 + pnpm audit"]
        I52["#52 Mrtvý kód a doc drift"]
        I49["#49 Light WCAG 2.1 AA + E2E fix"]
    end

    subgraph P1["Fáze 1: Bezpečnost a Jádrový UX/Lifecycle"]
        I48["#48 IPC soundfonts + will-navigate + CSP"]
        I44["#44 PixiJS reload crash a BindGroup"]
        I47["#47 DAW Focus Guard + ARIA DropdownSelect"]
        I33["#33 QWERTY 4-note test a HW closure"]
    end

    subgraph P2["Fáze 2: Build optimalizace, Doména, UI Shell a Lokalizace"]
        I51["#51 Minifikace + React.lazy bundlu"]
        I31["#31 Obraty akordů a slash notace"]
        I55["#55 UI redesign (3 režimy + notace)"]
        I58UI["#60 Settings UI (Nastavení + 3-tab Panel)"]
        I54["#54 Lokalizace (i18next + cs/en)"]
    end

    subgraph P3["Fáze 3–5: OpenSpec Epicy & Harmonie"]
        I30["#30 [Epic] Unified Music Library"]
        I56["#56 Obousměrná Harmonie a Chord Trail"]
        I32["#32 [Epic] MIDI Rec UX a Piano Roll Editor"]
        I34["#34 88-key ghosting-safe PC mapování"]
        I11["#11 [Epic] AI Piano Coach a Sound Designer"]
    end

    I50 --> I52
    I52 --> I48
    I52 --> I51
    I49 --> I47
    I49 --> I51
    I49 --> I31
    I44 --> I47
    I47 --> I33
    I47 --> I51
    I47 --> I31
    I47 --> I55
    I48 --> I51
    I51 --> I55
    I31 --> I55
    I55 --> I58UI
    I58UI --> I54

    I58UI --> I30
    I58UI --> I32
    I58UI --> I34
    I58UI --> I11
    I48 --> I30
    I48 --> I11
    I31 --> I30
    I31 --> I56
    I31 -.-> I11
    I55 --> I30
    I55 --> I56
    I55 --> I32
    I55 --> I11
    I54 --> I30
    I54 --> I56
    I54 --> I32
    I54 --> I11
    I30 --> I56
    I30 --> I32
    I30 --> I11
    I56 -.-> I11
    I47 --> I32
    I32 --> I34
    I32 -.->|"čisté Takes pro AI Coach"| I11
```

---

## 2. Matice kolizních souborů (Impact Matrix)

Následující soubory a oblasti modifikuje více issues — právě ony určují optimální pořadí, aby nevznikaly merge konflikty a dvojí práce:

| Sdílený soubor / oblast | Dotčená issues | Doporučené pořadí & zdůvodnění |
|---|---|---|
| [`package.json`](../package.json), `pnpm-lock.yaml` | `#50`, `#52` | **`#50` → `#52`**: nejdřív upgradovat Vitest 3→4 a vyřešit `pnpm audit` / overrides, až pak mazat mrtvý skript `trim-samples`. |
| [`index.html`](../index.html) | `#52`, `#48` | **`#52` → `#48`**: nejprve vyčistit titulek a viewport, poté vložit `Content-Security-Policy`. |
| [`tests/e2e/ui-layout.spec.ts`](../tests/e2e/ui-layout.spec.ts), [`playwright.config.ts`](../playwright.config.ts) | `#49`, `#47`, `#51`, `#55`, `#60`, `#54`, `#56` | **`#49` první**: odstraní visící E2E běh na Windows i flaky CI race na `transition-colors` a rozšíří WCAG matici, která pak automaticky hlídá `#47`, `#51`, redesign `#55`, nový `SettingsModal` (`#60`), přepnutí `cs → en` v `#54` i novou `Harmonii` (`#56`). |
| [`src/components/PianoStage/PianoStage.tsx`](../src/components/PianoStage/PianoStage.tsx) | `#44`, `#47` | **`#44` → `#47`**: stabilizovat PixiJS init/destroy pod StrictMode dřív, než se z `PianoStage` stane fokusová kotva pro DAW Focus Guard. |
| [`src/components/common/DropdownSelect/DropdownSelect.tsx`](../src/components/common/DropdownSelect/DropdownSelect.tsx) | `#47`, `#60` | **`#47` → `#60`**: rozšířit portál na `z-60` a návrat fokusu na `trigger` uvnitř `z-50` modálu + správná hierarchie `Escape`. |
| [`src/components/TopHudBar/TopHudBar.tsx`](../src/components/TopHudBar/TopHudBar.tsx), [`src/components/SideDrawer/SideDrawer.tsx`](../src/components/SideDrawer/SideDrawer.tsx) | `#47`, `#55`, `#60`, `#54`, `#30`, `#56` | **`#47` → `#55` → `#60` → `#54` → `#30` → `#56`**: nejdřív sjednotit 3 režimy (`#55`), pak vyčlenit Nastavení a zjednodušit panel na 3 záložky (`#60`), pak lokalizovat finální popisky (`#54`), až poté napojit `LibraryItem` (`#30`) a `Harmonii` (`#56`). |
| [`src/components/ChordSelector/ChordSelector.tsx`](../src/components/ChordSelector/ChordSelector.tsx) | `#49`, `#47`, `#31`, `#55`, `#56` | **`#49` → `#47` → `#31` → `#55` → `#56`**: opravené Light tokeny → `DropdownSelect` → obraty + náhled ve všech režimech (`#31`) → globální `NotationSelector` a `ScoreView` (`#55`) → přestavba na obousměrnou `Harmonii` (`#56`). |
| [`src/App.tsx`](../src/App.tsx) | `#52`, `#47`, `#51`, `#31`, `#55`, `#60`, `#54` | **`#52` → `#47` → `#51` → `#31` → `#55` → `#60` → `#54`**: odebrat mrtvý `<AudioManager />` → přidat Focus Guard a QWERTY badge → `React.lazy` + `Suspense` → cross-mode chord preview → redesign 3 režimů (`#55`) → `SettingsModal` (`#60`) → `useTranslation()` a jazykový přepínač (`#54`). |
| [`src/services/input/qwertyMapper.ts`](../src/services/input/qwertyMapper.ts) (+ testy) | `#47`, `#33`, `#34` | **`#47` → `#33` … později `#34`**: při úpravě mapperu v `#47` hned uzavřít diagnostický test z `#33`; velké 88klávesové přepracování (`#34`) má smysl až u editoru (`#32`). |
| Main IPC & `userData` vrstva ([`src/main/index.ts`](../src/main/index.ts)) | `#48`, `#30`, `#11` | **`#48` před `#30` a `#11`**: zavede vzor utažených podadresářů (`userData/soundfonts/`), `will-navigate` a CSP dřív, než přibude `userData/library/` (`#30`) a OpenRouter síťové IPC (`#11`). |

---

## 3. Postupný plán odpracování

### Fáze 0 — Naostřit pilu (Tooling, hygiena a spolehlivá E2E síť)

*Cíl: Čistý a rychlý testovací a bezpečnostní základ, ze kterého budou těžit všechna další issues.*

- [x] **1. `#50` — `chore(deps,security)`: `pnpm audit` (`40 → 0 high/critical`), Vitest 3→4, odebrat `electron-updater`**
  - **Agent:** `Antigravity` (vyžaduje ověření kompatibility Vitest 4 + `electron-builder` overrides).
  - **Proč první:** Mění test runner (`vitest`) i lockfile. Je best practice provést upgrade testovacího harnessu jako první krok, aby veškerá další práce běžela už na cílové verzi.
- [x] **2. `#52` — `chore(cleanup,docs)`: Smazat mrtvý legacy kód a srovnat drift (`AGENTS.md`, `index.html`, `version.ts`)**
  - **Agent:** `Kilo Code` (`agent:kilo`) — čistě mechanický úklid.
  - **Proč hned druhý:** Vyčistí [`src/App.tsx`](../src/App.tsx), [`index.html`](../index.html) a [`package.json`](../package.json) ještě před funkčními zásahy, a zmenší plochu pro pozdější analýzu bundlu v `#51`.
- [x] **3. `#49` — `fix(ui,a11y)`: 18 WCAG kontrastních chyb v Light režimu + oprava Playwright Windows hang a CI timing race**
  - **Agent:** `Antigravity`.
  - **Proč před `#47` a `#51`:**
    - Okamžitě odstraní dvě největší brzdy vývoje (lokální visení `pnpm run test:e2e` na Windows bez `CI=1` a flaky CI pád na `.bg-h-wait > span`).
    - Opraví sémantické tokeny Světlého režimu ve [`src/services/visual/schemas/visualConfig.schema.ts`](../src/services/visual/schemas/visualConfig.schema.ts) **dříve**, než vzniknou nové UI prvky v `#47` (`DropdownSelect`) a `#31` (obraty akordů).
    - Rozšířená 40stavová Dark+Light WCAG matice pak automaticky ohlídá každou další UI změnu.

---

### Fáze 1 — Bezpečnostní hranice & Jádrová stabilita scény a vstupu

*Cíl: Uzavřít bezpečnostní mezery v Electronu, opravit renderovací pád PixiJS a vyřešit nejcitelnější UX bug aplikace.*

- [x] **4. `#48` — `security(main,ipc)`: Utažení IPC (`userData/soundfonts`), autoritativní `packId`, `will-navigate`, CSP**
  - **Agent:** `Antigravity`.
  - **Proč tady:** Navazuje na vyčištěný [`index.html`](../index.html) z `#52`. Musí být hotové **před `#51`** (aby se lazy-loaded chunky rovnou ověřily proti produkčnímu CSP) a **před `#30`/`#11`** (nastaví bezpečnostní šablonu pro nové IPC vrstvy).
  - **Paralelizace:** Souborově téměř nekoliduje s `#44` — lze řešit paralelně.
- [x] **5. `#44` — `fix(ui)`: Oprava PixiJS v8 `clear` pádu při tvrdém reloadu a `[BindGroup]` varování**
  - **Agent:** `Antigravity`.
  - **Proč před `#47`:** Stabilizuje [`src/services/visual/PianoStageApp.ts`](../src/services/visual/PianoStageApp.ts) a [`src/components/PianoStage/PianoStage.tsx`](../src/components/PianoStage/PianoStage.tsx) (StrictMode mount/unmount, WebGPU `textureSource`), na kterých pak `#47` staví fokusovou kotvu a E2E interakce.
- [x] **6. `#47` — `fix(ui,midi)`: 3vrstvý DAW Focus Guard + vlastní ARIA `DropdownSelect` + QWERTY stavový odznak**
  - **Agent:** `Antigravity` (rozsah > 5 souborů — vhodné rozdělit nebo provést jako jeden čistý architektonický průchod).
  - **Proč tady:** Využívá opravené Light tokeny + stabilní E2E WCAG audit z `#49` i stabilní `PianoStage` z `#44`. Vytváří znovupoužitelný `DropdownSelect`, který ušetří práci všem dalším formulářům v `#30`, `#32` a `#11`.
- [x] **7. `#33` — `bug(midi)`: Doplnit 4notový unit test do `qwertyMapper.test.ts`, zdokumentovat HW ghosting a uzavřít**
  - **Agent:** `Kilo Code` (nebo rychlý follow-up po `#47`).
  - **Proč hned za `#47`:** Diagnostika v komentáři `#33` už potvrdila HW ghosting klávesnice. Soubor `qwertyMapper.test.ts` je po `#47` čerstvý v kontextu — rychlé a čisté uzavření bez dalšího přepínání.

---

### Fáze 2 — Optimalizace buildu & Most k produktovým Epicům

*Cíl: Zrychlit start aplikace pod 2,2 MB a doplnit chybějící hudebně-teoretický základ před návrhem knihovny.*

- [x] **8. `#51` — `refactor(build,notation)`: `build.minify: true` + `React.lazy` pro OSMD 3, VexFlow 5 a modály (`6.81 MB → < 2.2 MB`)**
  - **Agent:** `Antigravity`.
  - **Proč až na závěr stabilizace:**
    - [`src/App.tsx`](../src/App.tsx) už prošel změnami z `#52` a `#47` (žádné konflikty).
    - Ověří dynamické chunky proti reálnému **CSP z `#48`** a přes kompletní **40stavovou E2E matici z `#49`** (vč. režimu `Noty`, záložky `Akordy`, `SampleManager` a `DiagnosticsModal`).
    - Během ladění `#44`, `#47` a `#49` zůstanou stack tracy a načítání jednodušší bez `Suspense` hranic.
- [x] **9. `#31` — `feat(chords)`: Obraty akordů (`invertMidiChord`, slash notace `C/E`, volitelný voice leading)**
  - **Agent:** `Antigravity` (nebo `Kilo Code` pro čistou logiku + testy v [`src/services/chord/ChordDetector.ts`](../src/services/chord/ChordDetector.ts)).
  - **Proč před `#30`:** [`src/components/ChordSelector/ChordSelector.tsx`](../src/components/ChordSelector/ChordSelector.tsx) už má hotový Light kontrast (`#49`) i `DropdownSelect` (`#47`). Zavedení obratů a slash akordů **před** OpenSpecem `#30` zajistí, že schéma `LibraryItem` (`chord-progression` / `lead-sheet`) bude podporovat obraty nativně od prvního dne bez dodatečné migrace.
- [x] **10. `#55` — `refactor(ui,ux)`: [OpenSpec] redesign horních režimů (3 pracovní režimy), globální notace a kontextový boční panel (`spec_propose ui-workspace-modes-redesign`)**
  - **Agent:** `Antigravity` (OpenSpec návrh + Gate G2).
  - **Proč před `#54` i před Epicy (`#30`, `#32`, `#11`):**
    - Sjednotí duplicitní horní taby (`Falling Notes` + `Cvičení` → `Skladba / Cvičení`), vytáhne `NotationSelector` ze záložky `Akordy` do globálního nastavení a zpřístupní živý VexFlow `ScoreView` ve `Volné hře`.
    - Díky tomu se v `#54` nepřekládají staré/duplicitní popisky a všechny další Epicy (`#30`, `#56`, `#32`, `#11`) staví rovnou do finální kostry aplikace.
- [x] **10a. `#58` — `docs(ui,ux)`: Audit a návrh dedikovaného UI pro nastavení aplikace**
  - **Agent:** `Antigravity` — schváleno (Gate G2) v [2026-12-31-settings-ux-ia-audit.md](./audit/2026-12-31-settings-ux-ia-audit.md): **Varianta A** (`SampleManager` a `DiagnosticsModal` uvnitř `SettingsModal`, vyčištěný `TopHudBar`), 3záložkový hudební `SideDrawer` (`Knihovna | Akordy | Live Mix`) a neaktivní zešedlé náhledy plánovaných funkcí (`#54`, `#11`, `#32`, `#34`, `#30`).
- [x] **11. `#60` (navazuje na `#58`) — `feat(ui,ux)`: [OpenSpec] Dedikované okno Nastavení aplikace (`SettingsModal`, `Ctrl+,`) + zjednodušení `SideDrawer` a `TopHudBar` ([proposal](./proposals/2026-12-31-app-settings-ui.md))**
  - **Agent:** `Antigravity` (OpenSpec návrh + Gate G2, `React.lazy` `SettingsModal`, rozšíření `DropdownSelect` pro `z-60` / `Escape` v modálu, zjednodušení `SideDrawer` na `Knihovna | Akordy | Live Mix`, vyčištění `TopHudBar` dle Varianty A, neaktivní zešedlé náhledy plánovaných funkcí).
  - **Proč před `#54`:** Lokalizace pak rovnou vloží přepínač jazyka do `Nastavení → Obecné & Jazyk` a přeloží finálně zjednodušený `SideDrawer` i `SettingsModal` najednou bez dvojí práce.
- [x] **12. `#54` — `feat(i18n,ui)`: Lokalizační systém (`i18next` + vestavěné `cs`/`en` JSON balíčky, [spec](./specs/i18n-localization-spec.md))**
  - **Agent:** `Antigravity` (OpenSpec návrh + Gate G2, nové závislosti `i18next` / `react-i18next`, Zod `LocalePackSchema`, přepínač jazyka přes `DropdownSelect` z `#47` rovnou v `Nastavení → Obecné & Jazyk`, test parity klíčů a E2E `cs → en`).
  - **Proč na konci Fáze 2 (po `#55` a `Settings UI`, před Epicy `#30`, `#56`, `#32`, `#11`):** Přidává se až po dokončení `#51` (lazy-loading bundlu), `#31` (obraty akordů), `#55` (finální 3 režimy a navigace) a `Settings UI` (finální struktura nastavení), ale **před** velkými Epicy, aby se Knihovna (`#30`), Harmonie (`#56`), Piano Roll Editor (`#32`) i AI Coach (`#11`) psaly rovnou lokalizovaně přes `useTranslation()` bez zpětného přepisování.

> **Doporučený milník (`v0.7.2` / `v0.8.0`):** Po Fázi 2 je celý technický dluh z auditu `#46` na nule, shell aplikace má finální 3 režimy, dedikované Nastavení i překlady `cs`/`en` — vhodný checkpoint / menší release před zahájením velkých OpenSpec Epiců.

---

### Fáze 3 — Centrální datová páteř & Obousměrná Harmonie

- [ ] **13. `#30` — `[Epic]` Jednotný systém hudební knihovny (`spec_propose unified-music-library`)**
  - **Agent:** `Antigravity` (OpenSpec návrh + Gate G2 + IPC/Zod jádro), rozpad dílčích úkolů i na `Kilo Code`.
  - **Proč první z Epiců (tvrdá prerekvizita):** Definuje jednotný Zod v4 model `LibraryItem` (`chord-progression`, `midi`, `sheet-music`, `lead-sheet`, `recording`), časovou mapu `barMap`, `provenance` (`user-recording`, `ai-generated`, …) a perzistentní `userData/library/` přes whitelistované IPC (podle vzoru `#48`).
  - Všechny následující moduly (`#56`, `#32` i `#11`) na tomto modelu přímo staví — bez `#30` by musely zavádět dočasné datové formáty, které by se vzápětí přepisovaly.
- [ ] **14. `#56` — `feat(chords,ui)`: Obousměrný modul `Harmonie` — živý `Chord Trail`, stavitel progresí s Voice Leadingem a napojení na Knihovnu**
  - **Agent:** `Antigravity` (návrh + store/UI), sub-úkoly na `Kilo Code`.
  - **Proč hned za `#30`:** Využívá finální layout (`#55`), lokalizaci (`#54`), hlasové vedení (`#31`) i perzistentní `LibraryItem` (`#30`), aby uživatel mohl ze zahraných nebo naklikaných akordů sestavovat progrese s Auto Voice Leadingem a spouštět je přímo v `Skladba / Cvičení`.

---

### Fáze 4 — Nahrávání, Piano Roll Editor & 88klávesový vstup

- [ ] **15. `#32` — `[Epic]` UX (auto)nahrávání MIDI, správa Takes & Piano Roll MIDI Editor (`spec_propose midi-recording-and-editor`)**
  - **Agent:** `Antigravity` (OpenSpec + HTML UI/UX prototyp před kódem + Piano Roll jádro), sub-issues na `Kilo Code`.
  - **Závislosti:** Ukládá oříznuté Takes přímo jako `LibraryItem` (`recording` / `midi`) do `#30` a navazuje na `StageFocusGuard` z `#47` (oddělení zkratek editoru od QWERTY hraní).
- [ ] **16. `#34` — `feat(midi,input)`: Přepracování PC klávesnice pro 88 kláves a editor (ghosting-safe)**
  - **Agent:** `Antigravity`.
  - **Proč až s/po `#32`:** Samo zadání `#34` zdůrazňuje, že 88klávesové mapování má prioritně sloužit pro **rychlé zadávání not v editoru**. Navrhovat ho dříve, než existuje Piano Roll editor (`#32`) a jeho sada klávesových zkratek (transport, délka not, nástroje, Undo/Redo), by vedlo k přepracovávání.

---

### Fáze 5 — AI vrstva přes OpenRouter (OpenSpec Epic)

- [ ] **17. `#11` — `[Epic]` AI Piano Coach & Sound Designer přes OpenRouter + Ollama/LM Studio (`spec_propose ai-piano-coach-openrouter`)**
  - **Agent:** `Antigravity` (bezpečnostní model, Main IPC přes existující `SecretStore`, strict JSON Schema + Zod), sub-issues na `Kilo Code`.
  - **Proč finální vrstva (maximální synergie):**
    - Bezpečnostně stojí na `SecretStore` (`#2`) + utaženém Main IPC/CSP (`#48`).
    - **AI Generátor cvičení a progresí** ukládá přímo `LibraryItem` (`provenance: 'ai-generated'`) do `#30` (včetně obratů z `#31`) a výsledek lze okamžitě upravovat v Piano Rollu (`#32`).
    - **AI Piano Coach** má díky `#32` a `#30` k dispozici čisté, oříznuté Takes s metadaty (BPM, tónina, L/P ruka), nikoli surový neuklizený MIDI proud.
    - **AI Sound Designer** už má hotové cílové schéma presetů (`soundPreset.schema.ts` z Epic `#8`).

---

## 4. Strategická rozhodnutí & pravidla exekuce

1. **Volitelný swap pořadí (`#32` vs. `#11`):**
   - `#30` je tvrdou prerekvizitou pro oba.
   - **`#32` → `#11`** (doporučeno) dává nejlepší produktovou provázanost (AI Coach analyzuje čisté Takes a generuje MIDI editovatelné v Piano Rollu).
   - **`#11` → `#32`** je schůdná varianta, pokud by bylo cílem doručit AI funkce co nejdříve — AI Coach by zprvu pracoval jen se surovým výstupem stávajícího `midiRecorder.ts`.
2. **Bezpečná paralelizace (`Antigravity` + `Kilo Code`):**
   - Po `#50` může `Kilo Code` převzít **`#52`**, zatímco `Antigravity` začne **`#49`** (nedotýkají se stejných souborů).
   - Ve Fázi 1 nemají **`#48`** a **`#44`** žádné společné zdrojové soubory — dají se řešit těsně za sebou nebo paralelně.
   - Po `#47` může `Kilo Code` rychle uzavřít **`#33`**.
3. **Dodržení [`docs/CONSTRAINTS.md`](./CONSTRAINTS.md) & `Dynamic Re-evaluation Gate`:**
   - Při každém kroku ve Fázích 0–2 dodržovat pravidlo *Dynamic Re-evaluation Gate* z [`batch-runner-protocol`](../.agents/skills/batch-runner-protocol/SKILL.md): po každém dokončeném issue znovu přečíst dotčené sdílené soubory z disku a spustit kompletní validační sadu (`typecheck`, `lint`, `test`, `build`, `test:e2e`).
