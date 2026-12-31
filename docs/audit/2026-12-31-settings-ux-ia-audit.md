# Audit a návrh informační architektury: Nastavení aplikace Harmonia Desktop

> **Datum:** 2026-12-31 | **Issue:** `#58` | **Status:** `APPROVED — Gate G2 schváleno (2026-12-31)`
> **Související dokumenty:** [ROADMAP.md](../ROADMAP.md) · [CONSTRAINTS.md](../CONSTRAINTS.md) · [SPEC-ui-workspace-modes](../specs/ui-workspace-modes-spec.md) · [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md)
> **Vazby na otevřená issues:** `#54` (Lokalizace) · `#30` (Unified Music Library) · `#56` (Obousměrná Harmonie) · `#32` (MIDI Rec UX & Piano Roll Editor) · `#34` (88-key ghosting-safe QWERTY) · `#11` (AI Piano Coach & OpenRouter)

---

## 1. Diagnóza současného stavu (Proč je dnešní UI matoucí)

Současné rozhraní po dokončení `#55` (3 pracovní režimy) vyčistilo horní režimy scény, ale **konfigurace aplikace zůstala promíchaná s hudebními nástroji** a nemá jednotné místo pro správu připojení (MIDI, audio výstup, externí AI služby).

1. **Smíšení hudebních nástrojů a systémového nastavení v `SideDrawer` (`w-80` / 320 px):**
   - [SideDrawer.tsx](../../src/components/SideDrawer/SideDrawer.tsx) staví na stejnou úroveň aktivní hudební záložky (`Knihovna`, `Akordy`) a systémovou konfiguraci (`DSP & Scéna`, `Moje palety`).
   - [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) je hybridní slepenec **14 ovládacích prvků** ze 4 různých domén: Live DSP FX Mixer (EQ Basy/Středy/Výšky, Chorus, Reverb, Dozvuk, Soft Limiter), globální `NotationSelector`, duplicitní přepínač `showLiveScoreInFreePlay`, rozsah klaviatury (`88/61/49/25`), `outOfRangeStrategy`, popisky kláves, nápověda QWERTY, zapnutí QWERTY + posun oktávy, rychlost padajících not a `fxStyle`.
   - [PaletteEditorTab.tsx](../../src/components/SideDrawer/PaletteEditorTab.tsx) zabírá celou záložku pro vzácně měněnou správu motivů (presety, 10 color pickerů, WCAG AA metr, reset a raw `<pre>` blok s exportem CSS).

2. **Roztříštěné ovládání připojení a systémových dialogů v `TopHudBar`:**
   - [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) rozptyluje systémové akce do samostatných ikon (`FolderOpen` → `SampleManager`, `Activity` → `DiagnosticsModal`, `Světlý/Tmavý`) bez centrálního vstupního bodu `Nastavení`.
   - [MIDIConnector.tsx](../../src/components/MIDIConnector/MIDIConnector.tsx) nabízí pouze tlačítko `MIDI` nebo úzký `max-w-[140px]` dropdown bez informací o výrobci, stavu připojení, živého monitoru MIDI zpráv, výběru MIDI kanálu či velocity křivky.

3. **Skryté schopnosti již existujícího backendu bez UI:**
   - `QwertyMappingConfigSchema` ([qwertyMapper.ts](../../src/services/input/qwertyMapper.ts)) již validuje `baseOctave` (`1–6`), `defaultVelocity` (`1–127`) a `shiftVelocityBoost` (`0–40`), ale v UI není žádný formulář pro jejich úpravu.
   - `VelocityCurveSchema` ([soundPreset.schema.ts](../../src/services/audio/schemas/soundPreset.schema.ts)) podporuje křivky dynamiky `linear | soft | hard | gamma`, chybí však globální nastavení křivky pro MIDI klaviaturu.
   - `SecretStore` ([secretStore.ts](../../src/main/security/secretStore.ts)) a Preload bridge ([preload/index.ts](../../src/preload/index.ts)) již vystavují `window.electronAPI.secrets` (`isAvailable`, `has`, `set`, `delete` pro `openrouter-api-key`), ale nemají bezpečné uživatelské rozhraní.
   - [AudioContextManager.ts](../../src/services/audio/AudioContextManager.ts) fixuje `48 kHz` a `interactive`, ale chybí výběr výstupního audio zařízení (`setSinkId`) a jednoduchý testovací tón pro ověření zvuku.

4. **Šířkový limit 320 px (`SideDrawer`) a růst funkcí:**
   - Blížící se `#54` (jazyk `cs`/`en`), `#11` (OpenRouter API klíč, modely, lokální Ollama/LM Studio endpoint), `#30` (úložiště knihovny), `#32` (chování auto-nahrávání) a `#34` (88klávesové PC mapování) se do úzkého bočního panelu nedají přehledně ani bezpečně vtěsnat.

---

## 2. Kompletní inventář současných, skrytých i plánovaných nastavení

### A. Hudební & Live výkon (zůstává v `TopHudBar`, `ChordPanel` nebo `SideDrawer`)

| Položka | Zdroj / Issue | Frekvence změny | Současné umístění | Navrhované cílové umístění |
|---|---|---|---|---|
| Režim scény (`Volná hra` \| `Skladba / Cvičení` \| `Noty`) | [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) / `#55` | Velmi častá | `TopHudBar` | `TopHudBar` (beze změny) |
| Transport (Rec, Auto-Rec, Přehrát, `.mid`, Osnova / Play, Pauza, Stop, Timeline, Tempo, Wait Mode, Filtr rukou) | [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) | Velmi častá | `TopHudBar` | `TopHudBar` (beze změny) |
| Výběr nástroje / presetu | `InstrumentSelector` | Častá | `TopHudBar` | `TopHudBar` *(volitelně patička „Spravovat zvukové banky…“)* |
| Rychlý indikátor Sustain pedálu (`CC64`) | [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) | Live | `TopHudBar` | `TopHudBar` (beze změny) |
| Rychlý přepínač notace (`Jazz` / `Klas.`) | [ChordPanel.tsx](../../src/components/ChordPanel/ChordPanel.tsx) / `#55` | Střední | `ChordPanel` HUD | `ChordPanel` HUD *(1-click zrcadlo globálního nastavení)* |
| Rychlý `MIDIConnector` | [MIDIConnector.tsx](../../src/components/MIDIConnector/MIDIConnector.tsx) | Střední | `TopHudBar` | `TopHudBar` + odkaz **„Nastavit MIDI…“** → `Nastavení → MIDI & Vstupy` |
| Live DSP FX Mixer (EQ Basy/Středy/Výšky, Chorus, Reverb, Dozvuk, Soft Limiter) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Častá (při hře) | `SideDrawer → DSP & Scéna` | `SideDrawer → Live Mix` *(+ tlačítko Reset FX)* |
| Rychlost padajících not (`fallingNotesSpeedPxPerSec`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Střední | `SideDrawer → DSP & Scéna` | `SideDrawer → Live Mix` *(zrcadleno v `Nastavení → Vzhled & Klaviatura`)* |
| Rychlý posun QWERTY oktávy (`−` / `+`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Častá (bez MIDI) | `SideDrawer → DSP & Scéna` | `SideDrawer → Live Mix` *(kompaktní řádek, pokud je QWERTY zapnuté)* |

### B. Globální nastavení, Připojení & Systém (přesun do `SettingsModal`)

| Položka | Zdroj / Issue | Frekvence změny | Současné umístění | Navrhované cílové umístění |
|---|---|---|---|---|
| Jazyk rozhraní (`cs` / `en`) | `#54` (plánováno) | Nízká | Neexistuje | `Nastavení → Obecné & Jazyk` |
| Výchozí režim po spuštění (`Volná hra` / `Skladba / Cvičení` / `Noty`) | Návrh `#58` | Nízká | Pevně `'free'` | `Nastavení → Obecné & Jazyk` |
| Chování Auto-Rec / nahrávání | `#32` (plánováno) | Nízká | Jen checkbox v `TopHudBar` | `Nastavení → Obecné & Jazyk` *(základní výchozí chování; rychlý toggle zůstává v `TopHudBar`)* |
| Obnovení výchozího nastavení aplikace | Návrh `#58` | Velmi nízká | Neexistuje | `Nastavení → Obecné & Jazyk` |
| Režim motivu (`Tmavý` / `Světlý`) | [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx), [PaletteEditorTab.tsx](../../src/components/SideDrawer/PaletteEditorTab.tsx) | Střední | `TopHudBar` + `SideDrawer → Moje palety` | `Nastavení → Vzhled & Klaviatura` *(+ rychlý toggle v `TopHudBar`)* |
| Výběr barevných presetů (`THEME_PRESETS`) | [PaletteEditorTab.tsx](../../src/components/SideDrawer/PaletteEditorTab.tsx) | Nízká | `SideDrawer → Moje palety` | `Nastavení → Vzhled & Klaviatura` |
| Pokročilý editor palet (10 color pickerů, WCAG AA metr, Reset, Kopírovat CSS) | [PaletteEditorTab.tsx](../../src/components/SideDrawer/PaletteEditorTab.tsx) | Velmi nízká | `SideDrawer → Moje palety` | `Nastavení → Vzhled & Klaviatura` *(sbalitelná sekce „Pokročilé úpravy barev“)* |
| Rozsah klaviatury (`88` / `61` / `49` / `25`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Vzhled & Klaviatura` |
| Strategie tónů mimo rozsah (`outOfRangeStrategy`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Velmi nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Vzhled & Klaviatura` |
| Popisky kláves (`showNoteLabels`) & QWERTY nápověda (`showQwertyHints`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Vzhled & Klaviatura` |
| Rychlost padajících not (`80–480 px/s`) & styl efektů (`fxStyle`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Vzhled & Klaviatura` *(rychlost zrcadlena i v `Live Mix`)* |
| Živá osnova ve Volné hře (`showLiveScoreInFreePlay`) | [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx), [TopHudBar.tsx](../../src/components/TopHudBar/TopHudBar.tsx) | Nízká (výchozí) / Častá (toggle) | `TopHudBar` + `SideDrawer → DSP & Scéna` | `Nastavení → Vzhled & Klaviatura` *(rychlý toggle zůstává v `TopHudBar`)* |
| Standard zápisu akordů (`NotationStandard`: `jazz` / `classical`) | [NotationSelector.tsx](../../src/components/NotationSelector/NotationSelector.tsx) | Nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Notace & Hudební teorie` |
| Preference posuvek (`AccidentalPreference`: `auto` / `sharp` / `flat`) | [NotationSelector.tsx](../../src/components/NotationSelector/NotationSelector.tsx) | Nízká | `SideDrawer → DSP & Scéna` | `Nastavení → Notace & Hudební teorie` |
| Předvolby harmonie / Auto Voice Leading | `#56` (plánováno) | Nízká | Neexistuje | `Nastavení → Notace & Hudební teorie` |
| Výstupní audio zařízení (`setSinkId`) & Testovací tón | Skryté / nové (`AudioContextManager`) | Nízká | Neexistuje | `Nastavení → Audio & Zvukové banky` |
| Stav AudioContextu (`48 kHz`, latence) & Výchozí preset | [DiagnosticsModal.tsx](../../src/components/DiagnosticsModal/DiagnosticsModal.tsx) | Nízká | `DiagnosticsModal` | `Nastavení → Audio & Zvukové banky` |
| Správce zvukových bank SF3/SF2 (`SampleManager`) | [SampleManager.tsx](../../src/components/SampleManager/SampleManager.tsx) | Nízká | `TopHudBar` ikona → samostatný modál | `Nastavení → Audio & Zvukové banky` |
| Volba audio backendu (Web Audio vs. `napi-rs`) | ADR-0001 (budoucí) | Velmi nízká | Neexistuje | `Nastavení → Audio & Zvukové banky` *(až bude `napi-rs` dostupný)* |
| Vyhledání MIDI, přehled portů + výrobce + stav + Auto-reconnect | [MIDIConnector.tsx](../../src/components/MIDIConnector/MIDIConnector.tsx), [WebMidiProvider.ts](../../src/services/midi/WebMidiProvider.ts) | Střední | Minimální dropdown v `TopHudBar` | `Nastavení → MIDI & Vstupy` |
| Živý mini MIDI monitor (poslední nota, velocity, CC64) | Nové | Při diagnostice / nastavení | Neexistuje | `Nastavení → MIDI & Vstupy` |
| Globální `VelocityCurve` (`linear` / `soft` / `hard` / `gamma`) & MIDI kanál | Skryté (`soundPreset.schema.ts`) | Nízká | Neexistuje | `Nastavení → MIDI & Vstupy` |
| QWERTY vstup (`enabled`, `baseOctave`, `defaultVelocity`, `shiftVelocityBoost`) + vizuální tahák | Skryté (`qwertyMapper.ts`) + [DspStageTab.tsx](../../src/components/SideDrawer/DspStageTab.tsx) | Nízká | Jen `enabled` a `octaveOffset` v `DSP & Scéna` | `Nastavení → MIDI & Vstupy` |
| 88klávesové ghosting-safe mapování PC klávesnice | `#34` (plánováno) | Nízká | Neexistuje | `Nastavení → MIDI & Vstupy` |
| AI poskytovatel (`Vypnuto / Offline`, `OpenRouter`, `Ollama / LM Studio`) | `#11` (plánováno) | Nízká | Neexistuje | `Nastavení → AI & Externí služby` |
| OpenRouter API klíč přes OS Keychain (`window.electronAPI.secrets`) | [secretStore.ts](../../src/main/security/secretStore.ts) (hotovo v Main/Preload) | Velmi nízká | Bez UI | `Nastavení → AI & Externí služby` |
| Lokální Base URL (strict loopback), výběr modelů & Test spojení | `#11` (plánováno) | Nízká | Neexistuje | `Nastavení → AI & Externí služby` |
| Verze, platforma, stav sandboxu / OS Keychainu, cesta `userData` (`getAppDataPath`), úložiště bank / knihovny (`#30`) | [preload/index.ts](../../src/preload/index.ts), `#30` | Velmi nízká | Roztroušeno / bez UI | `Nastavení → Diagnostika & Úložiště` |
| Živá diagnostika výkonu (FPS, renderer, latence, logy, Markdown export) | [DiagnosticsModal.tsx](../../src/components/DiagnosticsModal/DiagnosticsModal.tsx) | Při problému | `TopHudBar` ikona → samostatný modál | `Nastavení → Diagnostika & Úložiště` |

---

## 3. Cílová informační architektura & Návrh UI

### 3.1 Zjednodušení `SideDrawer` (ze 4 na 3 čistě hudební záložky)

| Záložka | Účel | Obsah |
|---|---|---|
| **`Knihovna`** | Hudební repertoár | Skladby, import `.mid`, budoucí `LibraryItem` (`#30`). |
| **`Akordy`** | Hudební teorie & nápověda | `ChordSelector`, obraty, živá VexFlow osnova (budoucí `Harmonie` `#56`). |
| **`Live Mix`** | Rychlé ovládání při hraní | Pouze Live DSP FX Mixer (+ rychlý **Reset FX**), Rychlost padajících not, kompaktní `QWERTY oktáva −/+` (pokud je QWERTY aktivní) a dole odkaz **„Nastavení aplikace (Ctrl+,)“**. |

- Záložka **`Moje palety`** se ze `SideDrawer` zcela přesouvá do `Nastavení → Vzhled & Klaviatura`.
- Panel tak získá přirozený prostor pro budoucí 4. hudební záložku **`AI Coach`** z `#11` bez přeplnění hlavičky.

### 3.2 Ergonomie `TopHudBar` & Deep-Linking

- V `TopHudBar` přibude jasné tlačítko **`Nastavení`** (ikona ozubeného kola + zkratka `Ctrl+,` / `Cmd+,`).
- Přímé vstupní body (`openSettings(sectionId)`) otevírají rovnou relevantní sekci:
  - `MIDIConnector` položka **„Nastavit MIDI…“** → `midi-input`
  - Klikatelný `QWERTY` status badge nad scénou → `midi-input`
  - Tlačítko v patičce `Live Mix` → `appearance` (příp. `general`)
  - Budoucí banner při nenastaveném AI klíči (`#11`) → `ai-connections`

### 3.3 Architektura `SettingsModal` (2sloupcový desktopový dialog)

**Proč modál (`max-w-4xl`, `max-h-[86vh]`, `z-40`/`z-50`, `React.lazy`) a ne samostatná obrazovka?**
- PixiJS WebGPU/WebGL scéna a AudioEngine zůstávají za dialogem živé → nehrozí re-inicializační pád (`#44`) a uživatel má **okamžitý živý náhled** změny palety, rozsahu klaviatury i testu zvuku/MIDI.
- Stávající **DAW Focus Guard** (`#47`) při otevřeném `role="dialog" aria-modal="true"` automaticky pozastaví QWERTY hraní (bezpečné zadávání API klíče nebo URL), zatímco **fyzická MIDI klaviatura zůstává aktivní** pro přímý test v sekci `MIDI & Vstupy`.

```mermaid
flowchart LR
    HUD["TopHudBar"] -->|"Klik / Ctrl+,"| SM["SettingsModal (z-50, React.lazy)"]
    HUD -->|"MIDIConnector: Nastavit MIDI"| MIDI["MIDI & Vstupy"]
    STAGE["QWERTY Badge nad scénou"] -->|"Deep-link"| MIDI
    DRAWER["SideDrawer (Knihovna | Akordy | Live Mix)"] -->|"Odkaz: Nastavení aplikace"| SM
    SM --> GEN["Aplikace: Obecné & Jazyk"]
    SM --> APP["Aplikace: Vzhled & Klaviatura"]
    SM --> NOT["Aplikace: Notace & Hudební teorie"]
    SM --> AUD["Připojení: Audio & Zvukové banky"]
    SM --> MIDI
    SM --> AI["Připojení: AI & Externí služby"]
    SM --> SYS["Systém: Diagnostika & Úložiště"]
```

```text
+-----------------------------------------------------------------------------+
|  Nastavení Harmonia Desktop                                  Ctrl+,   [ × ] |
+------------------------+----------------------------------------------------+
|  APLIKACE              |  MIDI & Vstupy                                     |
|   • Obecné & Jazyk     |  Stav připojení hardwaru a mapování vstupů.        |
|   • Vzhled & Klaviatura|                                                    |
|   • Notace & Teorie    |  [Karta: Připojená MIDI zařízení]     [● Připojeno]|
|                        |    Port: Roland FP-30X  |  Výrobce: Roland         |
|  PŘIPOJENÍ & HARDWARE  |    [ Obnovit zařízení ]  [×] Auto-reconnect        |
|   • Audio & Banky      |    Mini monitor: poslední nota C4 · vel 88 · CC64  |
|  >  MIDI & Vstupy      |                                                    |
|   • AI & Služby        |  [Karta: Dynamika & Křivka odezvy]                 |
|                        |    Velocity křivka: [ linear | soft | hard | gamma]|
|  SYSTÉM                |                                                    |
|   • Diagnostika        |  [Karta: PC klávesnice (QWERTY)]                   |
|     & Úložiště         |    [✓] Povolit QWERTY  |  Oktáva: [C4 v]           |
|                        |    Výchozí velocity: [100]  |  Shift boost: [+20]  |
+------------------------+----------------------------------------------------+
```

### 3.4 Přehled všech 7 sekcí `SettingsModal`

1. **`Obecné & Jazyk`** — Jazyk UI (`#54`), výchozí režim po spuštění, výchozí chování Auto-Rec (`#32`), akce pro obnovení výchozího nastavení.
2. **`Vzhled & Klaviatura`** — Tmavý/Světlý režim, vizuální karty `THEME_PRESETS`, rozsah klaviatury (`88/61/49/25`), `outOfRangeStrategy`, popisky kláves, QWERTY nápověda, `fxStyle`, `fallingNotesSpeedPxPerSec`, `showLiveScoreInFreePlay`, a **sbalitelná sekce „Pokročilý editor palet“** (10 color pickerů, WCAG AA metr, Reset, Kopírovat CSS).
3. **`Notace & Hudební teorie`** — `NotationStandard` (`jazz`/`classical`), `AccidentalPreference` (`auto`/`sharp`/`flat`), budoucí předvolby harmonie a voice leadingu (`#56`).
4. **`Audio & Zvukové banky`** — Výběr výstupního zařízení (`setSinkId`), stavové informace (`48 kHz`, aktuální odhad latence), tlačítko **„Otestovat zvuk“**, výchozí preset a vložený **`SampleManager`** (katalog SF3/SF2, průběh stahování, lokální import).
5. **`MIDI & Vstupy`** — Přehled připojených MIDI portů včetně výrobce a stavového odznaku (`Připojeno` / `Odpojeno` / `Nedostupné`), přepínač auto-reconnect posledního portu, **živý mini MIDI monitor**, globální `VelocityCurve`, MIDI kanál a kompletní konfigurace QWERTY (`enabled`, `baseOctave`, `defaultVelocity`, `shiftVelocityBoost`) + vizuální tahák kláves (připraveno pro `#34`).
6. **`AI & Externí služby`** — Karta stavu připojení (`Offline` / `Uloženo v Keychainu` / `Připojeno`), bezpečné zadání/smazání `openrouter-api-key` přes `window.electronAPI.secrets` (`safeStorage`) a s `#11` přibude výběr poskytovatele (`Vypnuto`, `OpenRouter`, `Ollama / LM Studio`), validovaná lokální URL, výběr modelů a tlačítko **„Otestovat spojení“**.
7. **`Diagnostika & Úložiště`** — Verze aplikace, platforma, stav sandboxu a dostupnosti OS Keychainu, cesta `userData` (`getAppDataPath`), přehled velikosti/počtu zvukových bank (a budoucí knihovny `#30`) a vložený obsah **`DiagnosticsModal`** (FPS, renderer, latence, filtr logů, Kopírovat jako Markdown).

---

## 4. Technické mantinely, bezpečnost & pitfalls odhalené v kódu

1. **`DropdownSelect` uvnitř `z-50` modálu ([DropdownSelect.tsx](../../src/components/common/DropdownSelect/DropdownSelect.tsx)):**
   - Portál menu používá pevné `z-30`, což by jej uvnitř `SettingsModal` (`z-50` nad `z-40` backdropem) skrylo **za pozadí modálu**.
   - `closeMenu('stage')` vrací fokus na `PianoStage` mimo modál. Pro použití uvnitř modálů je nutné rozšířit `DropdownSelect` o podporu vrstvy `z-60` (nebo prop `inModal` / `menuZIndexClassName`) a návrat fokusu na `trigger`.

2. **Hierarchie klávesy `Escape`:**
   - Pokud je uvnitř `SettingsModal` otevřený `DropdownSelect` (`[data-menu-open="true"]`), stisk `Escape` musí zavřít **nejprve dropdown**, nikoli celý dialog Nastavení.

3. **Dodržení [CONSTRAINTS.md](../CONSTRAINTS.md) Floor (žádné stuby ani falešná logika):**
   - Zavádět pouze **100 % funkční** ovládací prvky pro stávající schopnosti aplikace.
   - Zatím neimplementované funkce (`#54`, `#11`, `#32`, `#34`, `setSinkId`, globální `VelocityCurve`, MIDI monitor, `#30` cesta knihovny) budou v 1. vlně zobrazeny výhradně jako **neaktivní zešedlé informační náhledy** (`disabled`, `aria-disabled="true"`) s jasným odznakem **`Plánováno · #<id>`** — bez falešných handlerů, `setInterval` simulací či `throw new Error("Not implemented")`.

4. **Bezpečnost připojení a tajemství:**
   - API klíč OpenRouteru se spravuje výhradně přes Electron `safeStorage` ([secretStore.ts](../../src/main/security/secretStore.ts)); metoda `getSecret` nesmí být nikdy vystavena přes IPC a klíč se nikdy neukládá do `localStorage` ani do logů.
   - Budoucí lokální AI endpointy (`Ollama` / `LM Studio` v `#11`) musí být striktně validovány na loopback (`127.0.0.1`, `localhost`, `[::1]`) jako ochrana proti SSRF.

5. **Výkon bundlu, layout & WCAG 2.1 AA ([CONSTRAINTS.md](../CONSTRAINTS.md)):**
   - `SettingsModal` načítat přes `React.lazy` + `Suspense`, aby vstupní renderer chunk zůstal bezpečně pod limitem `< 2 200 kB`.
   - Dodržet `min-w-0` u flex potomků, `min-h-0 overflow-y-auto` u scrollovatelného obsahu a sémantickou z-index stupnici `0–60`.
   - Ověřit klávesovou navigaci (`Tab`, `Enter`, `Escape`, `Ctrl+,`) a **0 critical/serious WCAG 2.1 AA nálezů** v Dark i Light režimu na `1280×720` i `1920×1080`.

---

## 5. Doporučené zařazení do `docs/ROADMAP.md`

| Varianta | Pořadí | Výhody / Nevýhody |
|---|---|---|
| **Doporučená** | `#55` → **Settings UI (nové issue po `#58`)** → `#54` (Lokalizace) → `#30` → `#56` → `#32` → `#34` → `#11` | `#54` rovnou vloží přepínač jazyka do `Nastavení → Obecné & Jazyk` a přeloží finálně zjednodušený `SideDrawer` i `SettingsModal` najednou bez dvojí práce. Následující Epicy mají hotové sloty pro nastavení i připojení. |
| Alternativa | `#55` → `#54` → **Settings UI** → `#30` → … | Nevýhoda: nutné vymyslet dočasné umístění pro přepínač jazyka v `TopHudBar`/`SideDrawer` a později přepisovat a přesouvat překlady. |

*(Změna byla na základě schválení Gate G2 zaplánována do [ROADMAP.md](../ROADMAP.md) před `#54`.)*

---

## 6. Schválená rozhodnutí (Gate G2 — `2026-12-31`)

1. **Struktura UI:** **Schváleno** — Velký 2sloupcový `SettingsModal` (`Ctrl+,`) + zjednodušení `SideDrawer` ze 4 na 3 čistě hudební záložky (`Knihovna | Akordy | Live Mix`).
2. **Osud stávajících modálů (`SampleManager`, `DiagnosticsModal`) & ikon v `TopHudBar`:** **Schválena Varianta A** — zpřístupnit obojí přímo uvnitř Nastavení (`Audio & Zvukové banky`, `Diagnostika & Úložiště`) a vyčistit `TopHudBar` (ponechat `InstrumentSelector` vč. odkazu v patičce na zvukové banky, `MIDIConnector` vč. „Nastavit MIDI…“, `64`, rychlý přepínač `Tmavý/Světlý`, výrazné tlačítko `Nastavení` a `Panel`).
3. **Pořadí v [ROADMAP.md](../ROADMAP.md):** **Schváleno před `#54` (Lokalizace)** — konec Fáze 2 (`#55 → #58 → Settings UI → #54 → ...`).
4. **Rozsah 1. vlny implementace:** **Schváleno** — 1. vlna přesune a zpřehlední všechna existující nastavení; dosud neimplementované funkce budou zobrazeny výhradně jako neaktivní zešedlé (`disabled`, `aria-disabled="true"`) informační náhledy s popiskem `Plánováno · #<id>` (bez falešné logiky, plně v souladu s [CONSTRAINTS.md](../CONSTRAINTS.md)).
