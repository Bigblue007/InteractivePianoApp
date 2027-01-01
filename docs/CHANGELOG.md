# Changelog

Všechny významné změny v projektu budou zdokumentovány v tomto souboru.

## [Unreleased]

## [0.7.4] - 2027-01-01

### Přidáno
- **Issue `#71` — Podpora sustain pedálu (`CC64`) v MIDI nahrávce, přehrávání a Falling Notes:**
  - Rozšířeno Zod v4 schéma `NoteSequenceSchema` (`src/services/practice/schemas/noteSequence.schema.ts`) o zpětně kompatibilní pole `pedalEvents` (`SequencePedalEventSchema`).
  - `MidiSessionRecorder.toNoteSequence()` (`midiRecorder.ts`) i `parseMidiToNoteSequence()` (`midiSongParser.ts`) přenášejí `CC64` sustain události do `NoteSequence` (vč. automatického uvolnění na konci sekvence).
  - `PlaybackEngine` (`playbackEngine.ts`) a `AudioRuntime` přehrávají sustain pedál synchronně s notami (s bezpečným uvolněním při `pause`/`stop`/`seek`/smyčce/`Wait Mode`, obnovením stavu při `seek` a živým rozsvícením indikátoru `64` v `TopHudBar`).
  - `FallingNotesLayer` (`FallingNotesLayer.ts`) vykresluje padající sustain pruh (`extractSustainIntervals`) na levém okraji plátna a zvýraznění linie klaviatury při aktivním sustain pedálu.
- **Issue `#68` — Výchozí `MuseScore_General.sf3` (128+ GM), multi-preset SF2/SF3 parser, paralelní Rust SF3 dekodér & Instrument Browser (`docs/proposals/2027-01-01-instrument-browser-and-soundbanks.md`):**
  - Přidán deterministický skript `scripts/sync-default-soundbank.mjs` (`pnpm run sync:soundbanks`, SHA-256 verifikace, `.gitignore`, `release.yml` cache) pro přibalení čisté MIT banky `MuseScore_General.sf3` mimo Git a kompletně odstraněny 4 legacy `.SF2` soubory z `public/soundfonts/` při zachování interních `Synth` a `Layered` presetů.
  - Přidán zero-dependency RIFF/SF2/SF3 `phdr` parser `src/main/samples/soundFontPresetParser.ts` (přeskakuje `sdta` audio data přes offset seek, < 5 ms) a GM klasifikátor `src/services/sampleLibrary/gmPresetClassifier.ts`; `SampleStorageService` automaticky objevuje přibalenou `MuseScore_General.sf3` i všechny presety v katalogových a lokálně importovaných `.sf2`/`.sf3` bankách (vč. migrace `manifest.json`).
  - Zrychleno dekódování SF3 v `native/harmonia-audio/src/sf3_loader.rs` pomocí paralelních vláken `std::thread::scope`, přidána LRU `SoundFontCache` (4 banky), podpora GM bicích (`bank 128` na kanálu 9), `prewarm_soundfont` / `list_cached_soundfonts` / `evict_cached_soundfont` IPC + background pre-warm v `AudioRuntime.ts`.
  - Přidána perzistence `lastActivePresetId`, `favoritePresetIds` a `recentPresetIds` v `useAudioStore.ts` (`harmonia:instrument-preferences:v1`, reset v `resetAllSettings.ts`) a `auditionPreset()` pro živý náhled zvuku.
  - Přestavěn `InstrumentSelector.tsx` na sjednocené HUD tlačítko se Source Badgem, indikací `Načítám…` a Quick Favorites / Recent popoverem, přidán lazy-loaded `InstrumentBrowserModal.tsx` (`Ctrl+K`, fulltext, 11 kategorií, bicí řazené na konec v pohledu `Vše`, filtr banky/zdroje, `★` Oblíbené, `▶` Audition, `Načítám banku…`, `StageFocusGuard`) a zjednodušeny karty v `SampleManager.tsx` (počet nástrojů, badge `Výchozí banka` a `V paměti`, proklik do prohlížeče) vč. `cs`/`en` lokalizace a Dark/Light WCAG 2.1 AA E2E testů.

### Opraveno
- **Issue `#69` — Obnovení posledního zvoleného nástroje při startu aplikace:** `createSampleLibraryStore` sdílí in-flight `initializePromise` při souběžných voláních `initialize()` a `WelcomeDialog` čeká na načtení bank před voláním `audioRuntime.initializeAudio()`.
- **Issue `#70` — Časová základna nativního `midir` pro stoupající noty ve Volné hře:** `NativeMidiProvider` zarovnává příchozí `timestampMs` do časové základny rendereru (`performance.now()`), čímž eliminuje sloupce přes celou výšku obrazovky při hře přes nativní MIDI.
- **Linux AppImage `GLIBC` kompatibilita a automatický fallback na Web MIDI:**
  - Přepnut Linux packaging runner v `.github/workflows/release.yml` z `ubuntu-latest` na `ubuntu-24.04` (`GLIBC 2.39`), aby nativní Rust addon (`harmonia-audio.linux-x64-gnu.node`) fungoval na Ubuntu 24.04+ a dalších moderních distribucích bez chyby `GLIBC_2.43 not found`.
  - Doplněn automatický fallback z `NativeMidiProvider` na `WebMidiProvider` v `src/services/audio/AudioRuntime.ts` při selhání inicializace nativního MIDI backendu + unit testy v `src/services/audio/AudioRuntime.test.ts`.

## [0.7.3] - 2027-01-01

### Přidáno
- **Issue `#67` — Smart Auto-Connect MIDI při startu aplikace a Live Hotplug:**
  - Rozšířen `src/stores/useMIDIStore.ts` o Zod v4 `MidiPreferencesSchema` (`autoConnect: true`, `preferredDeviceName: string | null`) s `localStorage` perzistencí (`harmonia:midi-preferences:v1`), čistou volbou cíle `selectAutoConnectTarget()` a resetem v `src/services/settings/resetAllSettings.ts`.
  - Přidána tichá inicializace MIDI při startu aplikace v `src/App.tsx` (`audioRuntime.initializeMidi({ silent: true })`), opraven pořádek detekce dostupnosti v `MIDIConnector.tsx` (`isMidiSupported()`) a doplněn živý Hotplug auto-connect v `src/services/audio/AudioRuntime.ts` (respektuje ruční odpojení během relace, při přepnutí backendu mapuje port podle jména).
  - Aktivován přepínač automatického připojování MIDI (včetně zobrazení a zapomenutí preferovaného zařízení) v `src/components/SettingsModal/sections/MidiInputSection.tsx`, upraven indikátor stavu v `MIDIConnector.tsx`, doplněny `cs`/`en` překlady (`modals.json`, `hud.json`) a unit testy (`useMIDIStore.test.ts`, `AudioRuntime.test.ts`).
- **Issue `#62` — Nativní Low-Latency Audio & MIDI Backend (`docs/specs/native-audio-engine-spec.md`, aktivace `ADR-0001` Escape Hatch):**
  - Přidán pure-Rust N-API v3 crate `native/harmonia-audio/` (`wasapi 0.22` Exclusive/Shared + MMCSS Pro Audio na Windows, `cpal 0.18` na Linuxu, `midir 0.11` + lock-free `rtrb` fronta, `rustysynth 1.3.8` + `lewton 0.10.2` SF3 dekodér, 3pásmový EQ / Chorus / Freeverb / soft-knee `tanh` limiter, `CC64`/`CC66`/`CC67`, `imod`/`pmod` kompenzace low-pass filtru a jednotná `-20 dBFS` presetová RMS normalizace hlasitosti).
  - Empiricky ověřen pokles latence na Windows 11 z `73.02 ms` (Chromium WASAPI Shared) na **`3.0 ms`** (`WASAPI Exclusive`, `144` framů @ `48 kHz`, `0` underrunů) s fyzickou klaviaturou Yamaha P-225.
  - Přidán izolovaný Electron `UtilityProcess` (`src/main/audio/nativeAudioWorker.ts`, `NativeAudioService.ts` s `realpath` validací cest k soundfontům) a přímý `MessageChannelMain` / `MessagePort` v `src/preload/index.ts`.
  - Přidány renderer adaptéry `NativeAudioEngine.ts` a `NativeMidiProvider.ts` (s ochranou proti zdvojení MIDI not), Zod v4 schémata `nativeAudio.schema.ts`, automatický start nativního backendu s bezpečným fallbackem na WebAudio v `AudioRuntime.ts` a perzistence konfigurace v `useAudioStore.ts`.
  - Nahrazena `PlannedFeatureCard` v `SettingsModal → Audio & Zvukové banky` (`AudioSection.tsx`) živým výběrem backendu, výstupního zařízení, režimu WASAPI Exclusive/Shared, velikosti bufferu, sample ratu a testovacím tónem; rozšířen `DiagnosticsPanel.tsx` o nativní telemetrii + plná `cs`/`en` lokalizace.
  - Přidán build helper `scripts/build-native-audio.mjs` (`build:native`, `check:native`), packaging `.node` v `electron-builder.yml`, Rust CI job v `.github/workflows/ci.yml` a cross-platform build v `.github/workflows/release.yml`.
  - Rozšířen AIDD setup: OpenSpec šablona (`proposal.template.md` + `spec-driven-protocol`) nově obsahuje sekci *Dopad na AIDD & Quality Gates*; `scripts/check-constraints-floor.mjs`, `docs/CONSTRAINTS.md`, `AGENTS.md` a `harmonia-aidd-architect` rozšířeny o Rust quality gates a real-time audio guardrails.
- **Issue `#61` — Ovládání Master Volume a Ztlumení (Mute) v UI:**
  - Rozšířen `src/stores/useAudioStore.ts` o Zod v4 `MasterVolumeSchema` / `AudioOutputPreferencesSchema` (`0..1.5`, výchozí `1.0`, `muted`) s `localStorage` perzistencí (`harmonia:audio-output:v1`) a resetem v `src/services/settings/resetAllSettings.ts`.
  - Napojeny metody `setMasterVolume()`, `setMuted()`, `toggleMute()` a `resetAudioOutputPreferences()` v `src/services/audio/AudioRuntime.ts` na `AudioEngine.setMasterVolume()` včetně aplikace ihned při `initializeAudio()`.
  - Přidáno kompaktní tlačítko **Ztlumit / Zapnout zvuk (Mute)** do `src/components/TopHudBar/TopHudBar.tsx` (vedle výběru nástroje) a sekce **Hlasitost výstupu (0–150 % + Mute)** do `src/components/SideDrawer/LiveMixTab.tsx` s lokalizací `cs`/`en` a unit testy (`useAudioStore.test.ts`, `AudioRuntime.test.ts`).

### Změněno
- **Issue `#63` — Synchronizace AIDD governance, skills, Floor Guardu, CI a `logger.ts` na standard AIDD v1.3:**
  - Přidán runbook `.agents/skills/i18n-localization-protocol/SKILL.md` a aktualizovány `AGENTS.md` (AIDD v1.3, Non-negotiable č. 10, `src/locales/`, `DoD`), `docs/CONSTRAINTS.md` (`Floor Guard`, `i18n parita`, `pnpm audit`, `<html lang>` / `aria-label` v UI baseline), `docs/proposals/proposal.template.md` a runbooky `bug-fixing-protocol`, `ui-layout-guard-protocol` a `spec-driven-protocol`.
  - Přidán zero-dependency `scripts/check-constraints-floor.mjs` + skript `pnpm run constraints:check`, kroky `constraints:check` a `pnpm audit --audit-level=high` do `.github/workflows/ci.yml` a odstraněny 2 výskyty `as unknown as` z `stageFocusGuard.test.ts` a `PianoStageApp.test.ts`.
  - Posílena redakce v `src/utils/logger.ts` (allowlist LLM `*_tokens` metrik, redakce JWT, `sanitizeLogData` s `WeakSet` ochranou kruhových referencí) + unit testy v `src/utils/logger.test.ts`.

## [0.7.2] - 2026-12-31

### Přidáno
- **Issue `#54` — Lokalizační systém aplikace (`i18next` + `cs`/`en` JSON balíčky, `docs/specs/i18n-localization-spec.md`):**
  - Přidány závislosti `i18next@27.2.17` a `react-i18next@18.0.5` (`pnpm audit`: `0` zranitelností) s offline balíčky `src/locales/{cs,en}/{common,hud,drawer,modals,music}.json`, Zod v4 `LocalePackSchema` a striktními TypeScript klíči (`src/locales/i18next.d.ts`).
  - Přidán `src/stores/useLocaleStore.ts` s autodetekcí (`cs*`/`sk*` → `cs`, ostatní → `en`), perzistencí `harmonia:locale-preference:v1`, synchronizací `<html lang="...">`, integrací do `resetAllApplicationSettings()` a přepínačem `#locale-select` v `SettingsModal → Obecné & Jazyk`.
  - Přeloženy všechny UI komponenty, `ErrorBoundary`, `WelcomeDialog`, `sideDrawerContext.ts` i popisky presetů/palet/katalogu; ruční `getNotesText()` v `ChordSelector.tsx` nahrazeno nativní CLDR pluralizací (`Intl.PluralRules`).
  - Electron Main používá lehký slovník `src/main/i18n/mainStrings.ts` a Zod-validovaný IPC kanál `app:set-locale` (Varianta B) pro lokalizaci nativního dialogu `dialog.showOpenDialog`.
  - Doplněny unit testy (`localeParity.test.ts`, `useLocaleStore.test.ts`, `mainStrings.test.ts`), Playwright E2E/WCAG testy (`cs → en` s perzistencí i `en-US` autodetekce) a vývojářský návod `docs/i18n.md`.
- **Roadmapa otevřených GitHub Issues (`docs/ROADMAP.md`):**
  - Vytvořen postupný 6fázový plán odpracování všech 13 otevřených issues (`#11`, `#30`–`#34`, `#44`, `#47`–`#52`) s Mermaid diagramem závislostí, maticí kolizních souborů (Impact Matrix), doporučeným agent routingem a pravidly paralelizace.
  - Propojeno z `README.md` a `docs/ARCHITECTURE.md`.
- **Issue `#46` — Průběžný Quality Audit `v0.7.1` & V8 test coverage:**
  - Přidána dev závislost `@vitest/coverage-v8@3.2.7`, konfigurace V8 coverage v `vitest.config.ts` a skript `pnpm run test:coverage` (výstup `coverage/` ignorován v `.gitignore` i `eslint.config.mjs`).
  - Zapsán kompletní auditní report `docs/audit/2026-12-27-quality-audit-v0.7.md` (Playwright 40stavová layout/WCAG matice, `pnpm audit`, forenzní revize Electron Main/IPC, V8 pokrytí testů, rozklad renderer bundlu `6.81 MB`, mrtvý kód, prioritizace `#44` a backlog před Epicy `#30`, `#32`, `#11`).
  - Založena navazující atomická GitHub Issues `#48` (IPC/CSP hardening), `#49` (18 Light-mode WCAG kontrastních chyb + rozšíření E2E), `#50` (`pnpm audit` a `electron-updater`), `#51` (minifikace + lazy-loading bundlu) a `#52` (`agent:kilo` cleanup & docs sync); priorita `#44` zvýšena na `priority:high`.

### Změněno
- **Issue `#60` (navazuje na `#58`) — Dedikované okno Nastavení aplikace (`SettingsModal`) & zjednodušení `SideDrawer` a `TopHudBar` (`docs/proposals/2026-12-31-app-settings-ui.md`):**
  - Přidán `src/stores/useAppSettingsStore.ts` (Zod v4 `SettingsSectionIdSchema`, `AppPreferencesSchema` s perzistencí `defaultStartMode`), perzistence `QwertyMappingConfig` v `qwertyMapper.ts` / `AudioRuntime.ts` a helper `resetAllApplicationSettings()`.
  - Rozšířen `DropdownSelect.tsx` o `footerAction` (vykreslený mimo `role="listbox"` pro WCAG validitu) a modální kontext (`z-[60]` portál, návrat fokusu na `trigger`, bezpečná hierarchie `Escape`).
  - Zjednodušen `SideDrawer` ze 4 na 3 čistě hudební záložky (`Knihovna` | `Akordy` | `Live Mix` s `Reset FX`, rychlostí not, QWERTY oktávou a odkazem do Nastavení); odstraněny `DspStageTab.tsx`, `PaletteEditorTab.tsx` a modální obal `DiagnosticsModal.tsx` (nahrazen vložitelným `DiagnosticsPanel.tsx`).
  - Vyčištěn `TopHudBar` dle schválené Variant A (výrazné tlačítko `Nastavení` se zkratkou `Ctrl+,`, odebrány samostatné ikony `Zvukové knihovny` a `Diagnostika`, přidány deep-linky z `InstrumentSelector`, `MIDIConnector` a klikatelného `QWERTY` badge).
  - Přidán lazy-loaded 2sloupcový `SettingsModal` se 7 kategoriemi (`Obecné & Jazyk`, `Vzhled & Klaviatura` vč. sbalitelného editoru palet, `Notace & Teorie`, `Audio & Zvukové banky`, `MIDI & Vstupy`, `AI & Externí služby`, `Diagnostika & Úložiště`) a WCAG AA safe kartami `PlannedFeatureCard` pro plánované funkce (`#54`, `#32`, `#56`, `#34`, `#11`, `#30`).
- **Issue `#55` — Redesign horních režimů (3 pracovní režimy), globální notace a kontextový boční panel (`docs/specs/ui-workspace-modes-spec.md`):**
  - Sloučeny duplicitní horní režimy `Falling Notes` a `Cvičení` v `TopHudBar.tsx` do 3 čistých pracovních režimů validovaných přes `StageModeSchema` (`Volná hra` | `Skladba / Cvičení` | `Noty`); `Wait Mode` má explicitní přepínač s `aria-pressed` a přepnutí režimu jej již nevynucuje.
  - Přesunut globální `NotationSelector` ze záložky `Akordy` do `SideDrawer → DSP & Scéna`, přidán 1-click přepínač `Jazz` / `Klas.` do horního `ChordPanel` HUD a doplněna Fail-Fast Zod validace + `localStorage` perzistence do `useNotationStore`.
  - Přidán volitelný plovoucí `LiveScoreDock` (`React.lazy` VexFlow 5) ve `Volné hře` ovládaný tlačítkem `Osnova` v `TopHudBar` i v `DSP & Scéna` (`showLiveScoreInFreePlay` ve `VisualConfigSchema`), nezávislý na záložce `Akordy` i na otevření bočního panelu a bez duplicitního VexFlow renderingu.
  - Doplněna deterministická kontextová logika `SideDrawer` (`sideDrawerContext.ts`): indikátor doporučené záložky podle režimu, sticky nástrojové záložky (`DSP & Scéna`, `Moje palety`) a WCAG informační pruh vlastnictví klaviatury (`score-cursor` / `wait-mode` / `playback`); rozšířeny unit i Playwright E2E + WCAG 2.1 AA testy.
- **Issue `#33` — QWERTY 4notový diagnostický test a dokumentace HW ghostingu:**
  - Doplněn reprodukční unit test v `src/services/input/qwertyMapper.test.ts` pro akordy `KeyZ+KeyC+KeyB+KeyE` (`C4-E4-G4-E5`) a `KeyZ+KeyV+KeyN+KeyQ` (`C4-F4-A4-C5`) ověřující 4 `noteOn` a 4 `noteOff` eventy bez omezení polyfonie.
  - Zdokumentováno omezení hardwarového ghostingu/rolloveru v `README.md` včetně workaroundů (MIDI, obrazovková klaviatura, NKRO) a odkazu na ghosting-safe mapování v issue `#34`.
- **Issue `#52` — Úklid mrtvého legacy kódu a dokumentační drift:**
  - Odstraněny nepoužívané soubory `AudioInitButton.tsx`, `AudioManager.tsx` (včetně `<AudioManager />` v `src/App.tsx`), `useChordLibraryStore.ts`, `src/utils/midi.ts` a `scripts/trim-samples.ps1` (včetně skriptu `trim-samples` v `package.json`) a mrtvé typy `ActiveNote` a `SoundFontInfo` ze `src/types/index.ts`.
  - Sjednoceno označení aplikace na `Harmonia Desktop` a verze na `v${APP_VERSION}` (`index.html`, `src/config/version.ts`, `WelcomeDialog`, `TopHudBar`); odstraněny mobilní viewport parametry z `index.html`.
  - Aktualizován `AGENTS.md` §6–7 na skutečný `pnpm` stack `v0.7.x` a poznámka k `release.yml` v `docs/ARCHITECTURE.md`.
- **Issue `#50` — Bezpečnost závislostí & Vitest 4:**
  - Odstraněn nepoužívaný `electron-updater` z `dependencies`, upgradovány `vitest` a `@vitest/coverage-v8` (`3.2.7` → `4.1.12`) a přidány scoped `overrides` v `pnpm-workspace.yaml` (`tar@<8.2.3`, `minimatch@>=7.0.0 <11.0.25`, `semver@>=7.0.0 <7.8.6`).
  - `pnpm audit` snížen na **`0` zranitelností celkem** (`0` critical, `0` high, `0` moderate, `0` low); aktualizovány metriky v `docs/CONSTRAINTS.md` (`2026-12-30`).
- Aktualizována sekce `Measured, not yet enforced` v `docs/CONSTRAINTS.md` o reálně naměřené hodnoty (`2026-12-29`) bez oslabení `Floor` ani vymáhaných kontrol.

### Opraveno
- **Issue `#59` — Sjednocení enharmonického zápisu (`#/♭`) s výchozím režimem `Chytré` (`auto`):**
  - Přidáno globální nastavení `accidentalPreference: 'auto' | 'sharp' | 'flat'` (výchozí **`'auto'`**: `C#, Eb, F#, Ab, Bb`) s Zod validací a perzistencí do `src/stores/useNotationStore.ts`.
  - Do `src/utils/notes.ts` doplněny sdílené helpery (`getPitchClassesForPreference`, `midiToPitchClass`, `midiToNoteName(..., preference)`, `respellPitchClass`, `respellChordName`).
  - `ChordDetector`, `ChordSelector`, `ChordPanel`, `ScoreView` a volba `Posuvky` v `NotationSelector` (`DSP & Scéna`) nyní sdílejí stejnou preferenci posuvek, takže vybraný `C#dim` se po zahrání zobrazí jako `C#dim` (nikoli `Dbdim`).
- **Issue `#57` — Zachování podbarvení vybraného akordu při hraní a vazba na záložku `Akordy`:**
  - Přidán Zustand store `src/stores/useChordSelectionStore.ts` (+ unit test), který uchovává poslední vybraný akord (`selectedRoot`, `selectedType`, `octaveOffset`, `inversion`, `showOnKeyboard`) napříč přepínáním záložek a skrýváním `SideDrawer`.
  - V `src/App.tsx` odstraněno destruktivní mazání výběru při stisku kláves (`activeNotes.size > 0`) i při přepnutí do `Noty` / přehrávání / `Wait Mode`; viditelnost zvýraznění řídí čistý helper `resolveEffectiveChordHighlightNotes` v `src/components/SideDrawer/sideDrawerContext.ts` (viditelné pouze při otevřeném panelu na záložce `Akordy`, bez potlačení).
  - V `src/components/SideDrawer/SideDrawer.tsx` předán řízený stav `activeTab` z `App.tsx`, a v `src/components/ScoreView/ScoreView.tsx` otočena priorita tak, aby živě držené tóny (`activeNotes`) měly při hraní přednost před referenčním akordem (`displayNotes`); přidán Playwright regresní test v `tests/e2e/ui-layout.spec.ts`.
- **Issue `#47` — 3vrstvý DAW Focus Guard, ARIA `DropdownSelect` a stavový odznak QWERTY:**
  - Přidána služba `src/services/input/stageFocusGuard.ts` (`pointer` vs. `keyboard` modalita, automatický návrat focusu na `PianoStage`, `Escape` návrat na klaviaturu, uvolnění držených not při otevření menu/modálu/textového vstupu) a zpřesněn `src/services/input/qwertyMapper.ts`.
  - Vytvořena portálovaná WAI-ARIA komponenta `src/components/common/DropdownSelect/DropdownSelect.tsx` (`z-30`, klávesová navigace, `data-menu-open="true"`) a nahrazeno všech 5 nativních `<select>` prvků (`InstrumentSelector`, `MIDIConnector`, `ChordSelector`, `NotationSelector`, `DspStageTab`).
  - V `src/App.tsx` přidán živý odznak `data-testid="qwerty-status-badge"` (`active`/`paused`/`disabled`) umístěný v levém HUD shluku mimo dosah dropdownu `InstrumentSelector`; přidány testy `src/services/input/stageFocusGuard.test.ts` a E2E regresní test v `tests/e2e/ui-layout.spec.ts`.
- **Issue `#48` — Utažení IPC hranic, autoritativní `packId`, `will-navigate` a CSP:**
  - `read-sample-file` v `src/main/index.ts` omezen na `userData/soundfonts` a `<resourceRoot>/soundfonts`, povolené přípony `.sf2/.sf3/.sfogg/.dls` (`assertAllowedSoundFontExtension`) a limit `512 MB`; odstraněny nepoužívané handlery `list-sample-files` a `get-resources-path` z `main` i `preload`.
  - `samples:download-pack` (`DownloadPackRequestSchema`) přijímá pouze `packId` a autoritativně dohledává záznam v `OFFICIAL_SAMPLE_CATALOG` v Main procesu.
  - Přidána ochrana `will-navigate` (`isAllowedNavigationUrl`) a blokace `will-attach-webview` v `src/main/index.ts` a produkční `Content-Security-Policy` do `index.html`; rozšířen `tests/e2e/electron-smoke.spec.ts`.
- **Issue `#44` — Stabilizace životního cyklu PixiJS v8 a eliminace `[BindGroup]` varování:**
  - V `src/services/visual/PianoStageApp.ts` přidána serializace `init`/`destroy` na stejném kontejneru (`WeakMap`), automatický fallback z `webgpu` na `webgl`, bezpečný `safeDestroyApplication()` volaný před uvolněním textury částic (`destroyTexture()`) bez `textureSource: true` a ochrana `resize()` proti redundantnímu rebuildu.
  - V `src/services/visual/layers/KeyboardLayer.ts` zaveden pool znovupoužitelných `Text` štítků místo jejich destrukce za běhu WebGPU rendereru; přidán `src/services/visual/PianoStageApp.test.ts`.
- **Issue `#49` — Light WCAG 2.1 AA kontrast & stabilizace Playwright E2E:**
  - Ztmaveny Light sémantické tokeny (`brand`, `wait`, `success`, `danger`) ve všech 3 předvolbách v `src/services/visual/schemas/visualConfig.schema.ts` i výchozím `[data-theme="light"]` v `src/index.css`; přidán unit test kontrastu v `visualConfig.schema.test.ts`.
  - V `playwright.config.ts` odebrán `gracefulShutdown` z `webServer` (oprava visení na Windows bez `CI=1`) a přidáno `reducedMotion: 'reduce'`.
  - V `tests/e2e/ui-layout.spec.ts` přidán helper `waitForSettledAnimations()` (oprava CI race na `transition-colors`) a rozšířena E2E matice o všechny 4 záložky `SideDrawer`, 4 režimy scény, OSMD 3 ukázku a oba modály v Dark i Light režimu (`34` pohledů, `0` WCAG porušení).

## [0.7.1] - 2026-12-29

### Přidáno
- **Issue `#45` — Playwright E2E, vizuální layout & WCAG 2.1 AA Test Suite (`docs/specs/e2e-layout-wcag-spec.md`):**
  - Přidány devDependencies `@playwright/test` (`1.66.1`) a `@axe-core/playwright` (`4.14.1`) a skripty `test:e2e` / `test:e2e:electron` v `package.json`.
  - Nová konfigurace `playwright.config.ts` se dvěma projekty: `chromium-renderer` (headless Chromium se SwiftShader WebGL2 flags nad `out/renderer`) a `electron-smoke` (`_electron.launch` nad `out/main/index.js`).
  - `tests/e2e/ui-layout.spec.ts`: matice `1920×1080` a `1280×720` v Dark/Light režimu (`0` `console.error`/`pageerror`, kontrola přetečení `document`, `TopHudBar`, `SideDrawer` a vnořených scrollbarů), funkční smoke všech 4 režimů scény (`Volná hra | Falling Notes | Cvičení | Noty`), OSMD 3 `demo-prelude-c.musicxml` + krokování kurzoru + přepnutí `Noty` → `Volná hra` → `Noty`, `DiagnosticsModal` a `SampleManager`, WCAG 2.1 AA audit (`wcag2a`, `wcag2aa`) s JSON reportem `test-results/wcag-audit-report.json`.
  - `tests/e2e/electron-smoke.spec.ts`: ověření `window.electronAPI`, IPC round-tripu (`getAppDataPath`, `secrets.isAvailable`), `sandbox: true` izolace a `0` `pageerror`.
  - Zapojen CI job `e2e` v `.github/workflows/ci.yml` (Varianta A: Chromium E2E + WCAG v CI, Electron smoke lokálně) a doplněn řádek `pnpm run test:e2e` do `docs/CONSTRAINTS.md`.
  - Archivována živá specifikace `docs/specs/e2e-layout-wcag-spec.md`, aktualizovány `docs/specs/README.md`, `docs/ARCHITECTURE.md` a `.gitignore`.

### Opraveno
- **Reálné UI a WCAG 2.1 AA chyby zachycené novými E2E testy:**
  - `src/components/TopHudBar/TopHudBar.tsx`: opraveno přetečení prostředního transport bloku přes záložku `Cvičení` na `1280×720` v režimu `Falling Notes` (`min-w-[240px]` → `min-w-0 flex-wrap`) a přidán `aria-label="Průběh skladby"` na progressbar (`aria-progressbar-name`).
  - `src/components/PianoStage/PianoStage.tsx`: přidán `role="region"` (`aria-prohibited-attr`).
  - `src/components/MusicXmlViewer/MusicXmlViewer.tsx`: přidáno `role="region" aria-label="Plocha partitury" tabIndex={0}` (`scrollable-region-focusable`).
  - `src/components/DiagnosticsModal/DiagnosticsModal.tsx`: zvýšen kontrast odznaku ADR-0001 triggeru na `border border-h-danger/40 bg-h-bg` / `border border-h-success/40 bg-h-bg` (`color-contrast`).

## [0.7.0] - 2026-12-27

### Přidáno
- **Epic `#10` — Reálný SF3 Sample Downloader (SHA-256) & Notace (VexFlow 5 / OSMD 3) (`#35`–`#43`, `docs/specs/sample-manager-notation-spec.md`):**
  - `#35` Upgrade **`vexflow`** na `^5.12.0` (offline `vexflow/bravura`, MIT) a přidání **`opensheetmusicdisplay`** `^3.0.0` (BSD-3-Clause).
  - `#36` Zod v4 kontrakty `samplePack.schema.ts`, validátor hlaviček `soundFontHeaderValidator.ts` (`RIFF/sfbk/DLS `) a `officialSampleCatalog.ts` s ověřeným `MuseScore_General.sf3` (`MIT`, zapinovaný SHA-256, `0` placeholder URL).
  - `#37` Electron Main služby `SampleStorageService` a `SampleDownloadService` (HTTPS whitelist vč. redirectů, `.part` streaming, `AbortController`, limit `512 MB`, SHA-256, `manifest.json`, bezpečný `uninstall`, nativní `dialog.showOpenDialog` lokální import) + IPC `SamplesAPI`.
  - `#38` `SampleLibraryClient`, `useSampleLibraryStore`, `samplePresetMapper` (dynamické `userData` presety) a `evictCacheEntry()` v `CachedSoundBankLoader` + `AudioRuntime.handleSamplePackUninstalled()`.
  - `#39` Přepsaný `SampleManager.tsx` (Tailwind v4, `0× any`, licenční štítky a atribuce, progress + Zrušit, lokální import, Aktivovat/Odstranit).
  - `#40` `notation.schema.ts` a čistý `midiToStaffMapper.ts` (houslový/basový klíč, tóniny `#`/`b`, `8va`/`8vb`, split point, dirty-check fingerprint).
  - `#41` `LiveGrandStaffRenderer` (VexFlow 5 `vexflow/bravura`, houslový klíč nahoře / basový dole, `StaveConnector`, `TextBracket`, `rAF` + dirty-check + `ResizeObserver` + témata + `dispose()`) v `ScoreView.tsx`.
  - `#42` `OsmdScoreService` (OSMD 3.0.0: `.musicxml`/`.xml`/`.mxl` max `15 MB`, `osmd.destroy()`, `autoResize`, zoom, kurzor, `ScoreCursorSnapshot`), `useScoreViewerStore` a Follow / Step-through propojení s `AudioRuntime` / `PianoSceneBridge`.
  - `#43` `MusicXmlViewer.tsx`, 4. režim scény **`Noty`** (`TopHudBar`, split layout v `App.tsx`, keyboard-only `PianoStage`), vestavěná CC0 ukázka `public/scores/demo-prelude-c.musicxml` (`8 908 B`), automatická obnova partitury a kurzoru při přepnutí režimů, počet zvukových bank v `DiagnosticsModal` (vč. Markdown exportu) a aktualizace `docs/ARCHITECTURE.md`.

### Odstraněno
- Smazány legacy soubory `SampleLibraryManager.ts`, `SamplePackRegistry.ts` a `ScoreRenderer.ts`.
- Odstraněny poslední legacy výjimky **`EX-003`** a **`EX-004`** z `docs/CONSTRAINTS.md` a z `eslint.config.mjs` (**`0` výjimek** v celém projektu).

## [0.6.1] - 2026-12-26

### Opraveno
- **Sandboxed Electron preload (Windows/Linux instalátor):** Preload skript se nově staví jako CommonJS (`out/preload/index.cjs` v `electron.vite.config.ts` a `src/main/index.ts`), čímž je opravena chyba `SyntaxError: Cannot use import statement outside a module` a obnoveno `window.electronAPI` i načítání `.SF2` soundbanků v nainstalované desktopové aplikaci.
- **Ikona pro Windows NSIS instalátor:** Soubor `resources/icon.png` převeden z JPEG na validní `1024×1024` PNG.

## [0.6.0] - 2026-12-26

### Přidáno
- **ADR-0001 přijato (`Varianta C+`):** Čistý Electron Modern Rewrite (100% TypeScript v Fázi 1) s přísným `AudioEngine` / `MidiProvider` portem připraveným na volitelný Rust `napi-rs` modul (`docs/adr/0001-desktop-runtime-and-audio-architecture.md`).
- **Milník 1 — Základy, bezpečnost & diagnostika (`#1`–`#7`):**
  - `#1` Migrace na `pnpm 11.5.2` (`.npmrc`, `pnpm-workspace.yaml`), funkční **ESLint 9** flat config (`--max-warnings 0`), **Vitest** unit testy a plná CI pipeline (`.github/workflows/ci.yml`).
  - `#2` Electron `app.enableSandbox()` + `sandbox: true`, oprava Path Traversal v IPC (`pathValidator.ts` + `realpath` validace), validace `shell.openExternal` URL a šifrovaný `SecretStore` nad async `safeStorage` API.
  - `#3` In-App diagnostický logger (`src/utils/logger.ts`) s ring bufferem, automatickou redakcí tajemství a Markdown exportem + náhrada `console.*` volání.
  - `#4` Globální React `ErrorBoundary` v `src/main.tsx`.
  - `#5` Sjednocená akordová logika v `src/services/chord/ChordDetector.ts` (`chordToMidiNotes` + `ChordDetector.test.ts`).
  - `#6` Automatický MIDI hotplug (`onStateChange` + čištění odpojeného vstupu v `MIDIConnector.tsx`) a `beforeunload` úklid `AudioContextManager.close()`.
  - `#7` Diagnostický modal (`src/components/DiagnosticsModal/`) pro zobrazení In-App logů, filtrování podle úrovně, kopírování Markdown reportu a smazání bufferu + dev zrcadlení `warn`/`error` v `logger.ts`.
- **Epic `#8` — Core Audio Engine & MidiProvider (`#12`–`#19`, `docs/specs/core-audio-engine-spec.md`):**
  - `#12` Upgrade `spessasynth_lib ^4.4.13`, přidání `spessasynth_core ^4.4.16` + `zod ^4.6.7` a auto-sync `spessasynth_processor.min.js`.
  - `#13` `SoundPresetSchema` (Zod v4) + `velocityCurve.ts` (`linear | soft | hard | gamma`).
  - `#14` Čisté doménové porty `AudioEngine` a `MidiProvider`.
  - `#15` `AudioDspChain` (3-pásmový EQ, stereo chorus, konvoluční reverb s deterministickým IR, soft limiter `-1.5 dB`) a `48000 Hz` `AudioContextManager`.
  - `#16` `WebAudioSynthLayer` (damper release `≥ 20 ms` bez lupanců) a `LatencyMonitor` (`AudioPlaybackStats` + `ADR-0001` trigger).
  - `#17` `SpessaSynthAudioEngine` (SF3/SF2/SFOGG/DLS + multi-layering až 3 vrstev), `CachedSoundBankLoader` a `defaultSoundPresets.ts` (výchozí `Grand Piano (SF2)`).
  - `#18` `midiParser.ts` (3 pedály `CC64/66/67` vč. half-pedalingu) a desktop-first `WebMidiProvider`.
  - `#19` Real-time `AudioRuntime` a telemetrie audio latence v `DiagnosticsModal`.
- **Epic `#9` — Moderní UI & 60–120 FPS PixiJS v8 Scéna (`#20`–`#28`, `docs/specs/modern-ui-pixijs-spec.md`):**
  - `#20` Upgrade stacku na **React `19.3.1` + Zustand `5.1.1` + Tailwind CSS `4.3.5` (`@tailwindcss/vite`) + PixiJS `8.24.0` + `lucide-react`**.
  - `#21` `VisualConfigSchema`, `ThemePaletteSchema` & `ThemePreferencesSchema` (3 originální páry Dark/Light palet + WCAG kontrast helper) a `keyboardGeometry.ts`.
  - `#22` `QwertyMapper` (`KeyboardEvent.code`, 2 oktávy, posun oktáv, `Space` sustain `CC64`, `blur` cleanup) a `KeyboardRangeAdapter` (`25/49/61/88` kláves + `octave-fold` / `highlight-edge`).
  - `#23` `NoteSequenceSchema`, `MidiSongParser` (`.mid` nad `BasicMIDI` + konverze akordových progresí) a `PlaybackEngine` (tempo `0.25–2.0×`, A-B smyčka, filtr rukou, **Wait Mode**).
  - `#24` `MidiSessionRecorder` pro Volnou hru (volitelný auto-record, `CC64` sustain, převod na `NoteSequence` a čistý TS `.mid` SMF Format 0 encoder).
  - `#25` Budoucí porty `VideoExportPort` (WebCodecs) a `AnalogInputProvider` (WebHID / `AnalogSense`).
  - `#26` Zero-React-render `PianoSceneBridge`, `useVisualStore` (perzistence Dark/Light palet), `usePracticeStore` a integrace do `AudioRuntime`.
  - `#27` 60–120 FPS **PixiJS v8 `PianoStage`** (WebGPU + WebGL2 fallback, glissando, **Falling Notes**, **Free Play Rising Notes**, částice v `ParticleContainer`, FPS/renderer telemetrie).
  - `#28` Moderní Desktop Shell (`TopHudBar`, `SideDrawer` se 4 taby: Knihovna + `.mid` import, Akordy, DSP & Scéna s **Live DSP FX Mixerem**, **`Moje palety`** s color pickery + WCAG + CSS exportem; grafická telemetrie v `DiagnosticsModal`).
- **Kompletní read-only audit projektu (`2026-12-26`):** Uložen v `docs/audit/2026-12-26-audit-report.md` a `docs/audit/2026-12-26-qa-issues-backlog.md`.
- **AIDD v1.1 Governance (Pilíř 1):**
  - Nová ústava projektu `AGENTS.md` (Single Source of Truth) s pravidly pro duální vývoj v Antigravity IDE (Gemini) a VS Code / Kilo Code (OpenRouter).
  - Tenké ukazatele `.kilorules`, `.cursorrules`, `.github/copilot-instructions.md` a zjednodušený `CLAUDE.md`.
  - 6 modulárních runbooků v `.agents/skills/` (`harmonia-aidd-architect`, `bug-fixing-protocol`, `batch-runner-protocol`, `ui-layout-guard-protocol`, `github-issues-protocol`, `spec-driven-protocol`).
  - Kvalitní laťka `docs/CONSTRAINTS.md`, šablony `docs/adr/0000-template.md` a `docs/proposals/proposal.template.md`, struktura `docs/specs/`.
  - Cross-platform `.gitattributes` (`eol=lf` + binární audio/soundfont pravidla), rozšířený `.gitignore`, `typecheck` skript a základní GitHub Actions `.github/workflows/ci.yml`.

### Změněno
- **Úklid repozitáře (desktop-first):** Větev `desktop/electron-migration` sloučena (fast-forward) do `main`, dev server port přesunut na `5178`, ignorování `*.tsbuildinfo`, aktualizace `docs/ARCHITECTURE.md` a `README.md`.

### Opraveno
- `#8` Utlumení Dopplerova posunu výšky tónu v chorusu a čistá náhrada soundbank na kanálech při přepínání presetů.
- `#29` Uvolnění držených not a zvýraznění akordu při přehrávání z knihovny skladeb (`App.tsx` / `ChordProgression.tsx`).

### Odstraněno
- Legacy audio/MIDI moduly (`SoundFontEngine.ts`, `SimpleSampler.ts`, `SampleLoader.ts`, `NativeSampleLoader.ts`, `AudioEngineInstance.ts`, `MIDIManager.ts`, `instrumentPresets.ts`, `sampleNameParser.ts`), ~210 ořezaných MP3 samplů (`public/samples/piano-acoustic/`) a výjimka **`EX-001`** z `docs/CONSTRAINTS.md`.
- `17` ručních `.css` souborů (nahrazeno jediným `src/index.css` v Tailwind v4), legacy SVG `PianoKeyboard/`, `MobileNotSupported`, `src/utils/deviceDetection.ts`, zastaralý `docs/archive/` a web-deploy konfigurace (`vercel.json`, `netlify.toml`).

## [0.5.1] - 2026-05-26

### Přidáno
- **Nelineární MIDI Velocity Curve**: Zavedení logaritmické křivky pro citlivost kláves. Běžné údery na MIDI klávesách jsou nyní pocitově hlasitější a jasnější bez nutnosti bušit do kláves, přičemž dynamika úhozů zůstala zachována.
- **Fyzické vyrovnání hlasitosti (DynamicsCompressorNode)**: Zavedení centrálního kompresoru/limiteru v `AudioContextManager` na master výstupu, který normalizuje hlasitost napříč všemi nástroji a zabraňuje digitálnímu clippingu při drženém sustain pedálu.
- **Diagnostika chyb v UI**: Zobrazení chybové zprávy pod selektorem nástrojů, pokud selže načítání sampleru nebo SF2 soundfontu.

### Opraveno
- **Nefunkční SF2 zvuky**: Oprava chybného volání `setMasterParameter` (změněno na `setSystemParameter` kompatibilní se SpessaSynth v4) a oprava cesty pro vyhledávání public zdrojů v dev režimu Electronu (`process.cwd()` místo `app.getAppPath()`).

## [0.5.0] - 2026-05-24

### Přidáno
- **Integrace lokálních SF2 Soundfontů**: Plnohodnotná podpora načítání a syntézy vlastních `.sf2` souborů (jako `Organ B3`, `SC88 E.Piano`, `Piano (sf2)`, `Roland Rock Organ`) ze složky `public/soundfonts/`.
- **Integrace SpessaSynth (WASM)**: Nahrazení chybové knihovny `read-wasm-sf2` za robustní knihovnu `spessasynth_lib` běžící v AudioWorklet vlákně (`spessasynth_processor.min.js`). To vyřešilo veškeré problémy s laděním (pitch-shifting chyby v nižších oktávách) a vynecháváním vzorků.
- **Kategorizace v UI selektoru**: Přehledné rozdělení nástrojů v dropdownu pomocí HTML `<optgroup>` do tří skupin: *Syntetické (Synth)*, *Soundfonty (SF2)* a *Akustické (Samples)*.

### Změněno
- **SoundFontEngine**: Kompletní refaktoring přehrávání soundfontů. Alokace hlasů, syntéza i zpracování sustain pedálu (jako standardní MIDI CC 64) jsou nyní delegovány přímo na SpessaSynth procesor.

---

## [0.4.0] - 2026-05-24

### Přidáno
- **Migrace na Electron desktop (Harmonia Desktop)**: Přetvoření webové aplikace na desktopovou aplikaci s přímým přístupem k souborovému systému a optimalizovaným zvukem.
- **Nativní Sample Loader**: Implementace `NativeSampleLoader` pro přímé asynchronní načítání a dekódování vzorků (MP3 a SF2) z disku přes bezpečný IPC bridge.
- **Správce zvukových knihoven**: Vytvořena vizuálně atraktivní komponenta `SampleManager` v dark/glassmorphic stylu pro správu, stahování a instalaci doplňujících sample setů (např. Salamander Grand Piano) do `%APPDATA%`.
- **Automatická inicializace audia**: V desktopové verzi se zvukový engine inicializuje okamžitě při startu bez nutnosti interakce uživatele.
- **DevOps a Build systém**: Integrace `electron-vite` pro kompilaci hlavního, preload a renderer procesu a `electron-builder` pro sestavování instalátorů (NSIS pro Windows, AppImage pro Linux). Přidán prémiový aplikační ikonový asset.

### Změněno
- **SoundFontEngine & SimpleSampler**: Upraveny pro detekci prostředí a automatické přepínání mezi webovým (HTTP fetch) a nativním desktopovým (disk fs IPC) načítáním.
- **Struktura projektu**: Rozšíření o main a preload skripty, oddělené tsconfig soubory a globální typové deklarace pro Electron IPC rozhraní.

---

## [0.3.7] - 2024-12-XX

### Opraveno
- **Basový klíč - zobrazování not**: Opraveno zobrazování not na basové osnově. Noty se nyní zobrazují na správných pozicích pomocí přímého mapování MIDI not na VexFlow notace pro basový klíč. C3 se nyní zobrazuje mezi druhou a třetí linkou, F3 na čtvrté lince.
- **MIDI kontroler**: Opraveno připojení a zpracování MIDI zpráv z externích kontrolerů. MIDI zprávy se nyní správně zpracovávají a zobrazují v aplikaci.

---

## [0.3.6] - 2025-12-15

### Opraveno
- **Sjednocení přehrávání akordů** - Opravena délka přehrávání akordů v knihovně písniček
  - Velocity sjednocena na 127 (maximální) pro konzistenci s výběrem akordu
  - Odstraněno zbytečné volání `noteOff` před `noteOn`, které způsobovalo krátké přerušení
  - Přehrávání akordů je nyní stejně dlouhé ve výběru akordu i v knihovně písniček

---

## [0.3.5] - 2025-12-15

### Přidáno
- **Optimalizace pro tablety** - Kompletní optimalizace zobrazení pro tablety v landscape i portrait módu
  - Kompaktní zobrazení pro landscape mód (všechny funkce na jedné obrazovce bez scrollování)
  - Normální velikosti pro portrait mód (využití celé výšky obrazovky)
  - Přesné rozdělení top-section na třetiny šířky v portrait módu

### Změněno
- **Layout pro tablety v portrait módu**:
  - Top-section rozdělena přesně na třetiny šířky obrazovky (nastavení, detekovaný akord, výběr akordu)
  - Ovládací prvky v levé sekci zmenšeny a upraveny pro užší sekci
  - MIDI connector má vertikální layout v portrait módu pro lepší využití prostoru
  - Zmenšené fonty a paddingy pro kompaktnější zobrazení
  - Zarovnání prvků doleva pro lepší čitelnost
- **Scrollování na tabletech** - Povoleno scrollování v portrait módu pro přístup ke všem komponentám
- **Klaviatura na tabletech** - Upravena výška a pozice klaviatury pro lepší využití prostoru
  - Landscape: kompaktní zobrazení (poměr 1:4, scale 0.75)
  - Portrait: normální zobrazení (poměr 1:6, scale 1.0)

### Opraveno
- **Překrývání sekcí** - Opraveno překrývání sekcí v portrait módu na tabletu
  - Sekce nyní správně lícují v normálním flex flow
  - Noty a knihovna písniček jsou správně umístěny pod klaviaturou
- **Vyjíždění ovládacích prvků** - Opraveno vyjíždění ovládacích prvků mimo sekci v portrait módu

---

## [0.3.4] - 2025-12-15

### Přidáno
- **Tlačítko "Pokračovat"** - V zobrazení pro mobilní telefony přidáno tlačítko pro pokračování
  - Umožňuje uživatelům přeskočit varování a zobrazit aplikaci i na mobilních telefonech
  - Automatický pokus o přepnutí na landscape orientaci pomocí Screen Orientation API

### Změněno
- **Scrollování na mobilu** - Povoleno scrollování na mobilních zařízeních v landscape módu
  - Uživatelé nyní mohou scrollovat prstem a vidět všechny komponenty (klaviatura, sekce pod klaviaturou)
  - Plynulé scrollování díky `-webkit-overflow-scrolling: touch`
- **Viewport nastavení** - Upraven viewport meta tag pro lepší podporu scrollování a zoomování

---

## [0.3.3] - 2025-12-15

### Přidáno
- **Detekce mobilních telefonů** - Aplikace nyní detekuje mobilní telefony (ne tablety) a zobrazuje informační zprávu
  - Komponenta `MobileNotSupported` s animovanou grafikou (klaviatura a hudební noty)
  - Utilita `deviceDetection.ts` pro rozlišení mobilních telefonů od tabletů
  - Zpráva doporučuje použít aplikaci na desktopu nebo tabletu

### Změněno
- **UX pro mobilní zařízení** - Na mobilních telefonech se místo aplikace zobrazí informační zpráva o nepodpořeném zařízení

---

## [0.3.2] - 2025-12-14

### Přidáno
- **Editor písní** - Samostatná aplikace pro vývojáře k úpravě song library
  - Načítání písní z TypeScript souboru (`popularSongs.ts`)
  - Editace písní s drag & drop sekcemi
  - Inline editace akordů s validací
  - Export do TypeScript formátu pro kopírování do `popularSongs.ts`
  - Export/Import JSON souborů
  - Validace akordů pomocí @tonaljs/tonal
  - Lokální ukládání do localStorage

### Změněno
- **Dokumentace** - Aktualizována dokumentace s informací o Cursor a novém editoru písní
  - Přidána informace o Cursor do README.md, LICENSE, CHANGELOG.md a IMPLEMENTATION_PLAN.md
  - Přidána sekce o editoru písní do README.md

---

## [0.3.1] - 2025-12-13

### Změněno
- **Detekovaný akord** - Přidán placeholder "-" pro zobrazení, když není detekován žádný akord
- **Velikost písma detekovaného akordu** - Sjednocena velikost písma s výběrem akordu (použití stejné třídy `chord-name`)
- **Pořadí nástrojů** - Piano (synth) je nyní první a výchozí nástroj, DX7 Modern (synth) je druhé, Piano (Acoustic) je poslední

### Opraveno
- **CSS selektory** - Opravena nekonzistence mezi TSX třídou `chord-name` a CSS selektorem `chord-name-display`
- **Styling placeholderu** - Placeholder "-" má nyní správně ztlumený vzhled (opacity 0.5, normal font-weight)

---

## [0.3.0] - 2025-12-13

### Přidáno
- **Knihovna písniček** - Kompletní systém pro správu a prohlížení písní
  - Vyhledávání písní podle názvu a interpreta (case-insensitive)
  - Zobrazení seznamu písní s výběrem
  - Detail písně s chord progression
  - Podpora sekcí (verse, chorus, bridge, intro, outro) pro strukturované zobrazení akordů
  - 20 předpřipravených populárních písní
  - Klikatelné akordy s přehráváním při držení tlačítka myši
  - Zobrazení akordů na klaviatuře a v notové osnově při kliknutí
  - Horizontální layout akordů jako tlačítka
  - Tlačítko "Zpět" pro návrat do seznamu písní
- **SongLibrary komponenta** - Hlavní komponenta pro knihovnu písniček
- **ChordProgression komponenta** - Zobrazení akordů s podporou sekcí
- **Utility funkce** - `chordToMidiNotes` pro konverzi názvu akordu na MIDI noty

### Změněno
- **UI layout knihovny písniček** - Kompaktnější design pro lepší využití prostoru
  - Zmenšené paddingy a mezery
  - Název písně a interpret na jednom řádku (název tučně)
  - Odstraněn text "Chord Progression:" pro čistší vzhled
  - Scrollování pouze v části s akordy (pokud je potřeba)
- **ChordProgression** - Horizontální layout místo vertikálního
  - Akordy zobrazeny jako tlačítka vedle sebe
  - Podpora sekcí s hlavičkami (Sloka, Refrén, Bridge, Intro, Outro)
  - Automatické číslování sekcí (Verse 1, Verse 2, atd.)
- **Přehrávání akordů** - Hold mouse button místo jednoho kliknutí
  - Akord se přehrává při držení tlačítka myši
  - Přehrávání se zastaví při uvolnění tlačítka
  - Podpora touch zařízení

### Opraveno
- **Zobrazení detailu písně** - Opraveno prázdné okno při výběru písně (chybějící props)
- **Zvýraznění akordů** - Opraveno zvýraznění správného akordu při duplikátech (použití indexu místo findIndex)

---

## [0.2.1] - 2025-12-13

### Přidáno
- **Loading indikátor pro načítání samplů** - Vizuální feedback při načítání akustického piana
  - Animovaný spinner s textem "Načítání samplů..."
  - Gradient pozadí s modrým odstínem
  - Fade-in animace při zobrazení
  - Dropdown je disabled během načítání pro lepší UX

### Změněno
- **Pořadí nástrojů v dropdownu** - Syntetické nástroje nahoře, akustické piano dole
  - DX7 Modern (synth) - první
  - Piano (synth) - druhý
  - Piano (Acoustic) - poslední
- **Označení syntetických nástrojů** - Přidáno "(synth)" k syntetickým nástrojům pro lepší rozlišení
  - `DX7 Modern` → `DX7 Modern (synth)`
  - `Piano` → `Piano (synth)`
- **InstrumentSelector** - Vylepšené UX s loading indikátorem a explicitním řazením nástrojů
- **UI layout** - Přepracování layoutu horních panelů:
  - Prohození levého a prostředního panelu (dropdowny vlevo, detekovaný akord uprostřed)
  - Prostřední sekce s detekovaným akordem má poloviční výšku
  - Název aplikace přesunut nad prostřední sekci s větší velikostí (2x)
  - Tlačítka transpozice akordů změněna z šipek na text ("+ oct." / "- oct.")
  - MIDI tlačítko zarovnáno s dropdowny
- **Zvýraznění kláves** - Sjednocení barvy zvýraznění pro bílé i černé klávesy (zlatá barva)
- **Padding a mezery** - Snížení paddingů a mezer pro kompaktnější layout

### Opraveno
- **Transpozice akordů** - Opraven limit pro transpozici dolů na -3 oktávy (bylo -2)
- **Zobrazení offsetu oktávy** - Odstraněno zobrazení offsetu, tlačítka mají text "+ oct." / "- oct."
- **Zvýraznění černých kláves** - Opraveno prosvítání černé čáry z bílé klávesy při zvýraznění
- **Velikost MIDI připojení** - Fixní výška pro konzistentní velikost před i po připojení
- **Propisování stínu** - Opraveno propisování stínu a backdrop-filter z horních panelů do spodního okna
- **Velikost okna detekovaného akordu** - Snížena na polovinu s zarovnáním na spodní okraj

---

## [0.2.0] - 2025-12-13

### Přidáno
- **Sample-based akustické piano** - Nový sampler engine s podporou skutečných audio samplů
  - Podpora TKI samplů s Round Robin (RR1, RR2, RR3) pro variaci
  - Velocity layers (Level1 pro soft, Level2 pro hard údery)
  - Release Trigger samply pro přirozený konec tónů
  - Pedal samply (PD/PU) pro sustain pedál
  - Automatické ořezání pauzy na začátku samplů pro eliminaci latence
  - Podpora všech existujících samplů (24 not, ~214 samplů celkem)
- **SampleLoader** - Singleton třída pro načítání a cachování audio samplů
- **SimpleSampler** - Sampler engine s podporou pitch shifting, Round Robin a Release Trigger
- **Automatické ořezání pauzy** - Eliminuje ticho na začátku samplů pro okamžitý start
- **Script pro ořezání samplů** - `npm run trim-samples` pro optimalizaci délky samplů

### Změněno
- **SoundFontEngine** - Refaktorován na dispatcher pro syntetické nástroje a sampler
- **InstrumentPreset** - Nová struktura pro sampler-based nástroje s konfigurací samplů
- **Vite middleware** - Vylepšené servování MP3 souborů s '#' v názvech
- **URL encoding** - Explicitní kódování '#' jako '%23' pro správné načítání samplů
- **MIDI mapping** - Opraven offset pro správné mapování samplů (samply jsou označené o oktávu níž)

### Opraveno
- **Latence samplů** - Vypnuto lookahead scheduling pro okamžité přehrávání
- **Loopování samplů** - Vypnuto pro přirozené přehrávání dlouhých samplů
- **Ořezání pauzy** - Automatické ořezání ticha na začátku samplů
- **UI bug** - Opraveno zobrazení "loaded" checkmarku při výběru nástrojů
- **MP3 dekódování** - Vylepšené error handling a retry mechanismus
- **MIME types** - Správné servování MP3 souborů s Content-Type: audio/mpeg
- **Pitch mapping** - Opraven offset +12 pro správné mapování samplů na MIDI noty

### Technické detaily
- **Sample format**: TKI_{Note}{Octave}_{Type}_{RR}.mp3
- **Round Robin**: Cyklické střídání RR1, RR2, RR3 pro každou notu
- **Pitch shifting**: Max ±2.5 oktávy pomocí playbackRate
- **Automatic silence trimming**: Detekce a ořezání ticha na začátku samplů
- **Sample caching**: Všechny samply jsou cachované v paměti pro rychlý přístup

---

## [0.1.1] - 2025-12-11

### Přidáno
- **DX7 Modern elektrické piano** - Nový syntetický nástroj s FM synthesis charakterem
  - Bright, metallic zvuk s rychlým attackem a vysokým sustainem
  - Simulace FM synthesis pomocí více oscilátorů (carrier, modulator, harmonické)
  - High-pass filtr a resonance boost pro charakteristický DX7 sound
- **Výběr nástrojů** - Možnost přepínání mezi Piano a DX7 Modern v dropdownu

### Změněno
- **Vylepšený piano zvuk** - Výrazně vylepšená kvalita zvuku akustického piana:
  - 6 harmonických místo 4 pro bohatší spektrum
  - Inharmonicity (neharmoničnost strun) pro realističtější zvuk
  - Velocity-sensitive parametry (attack, decay, sustain, gain)
  - Exponenciální decay aproximace pro přirozenější pokles
  - Dynamické low-pass a high-shelf filtry podle velocity a MIDI noty
  - Delší doba přehrávání pro nižší noty (2-5 sekund)
- **InstrumentSelector** - Automaticky načítá nástroj při změně výběru
- **SoundFontEngine** - Podpora syntetických nástrojů (`synthetic:piano`, `synthetic:dx7`)

### Technické detaily
- **Piano synthesis**: Additive synthesis s 6 harmonickými, inharmonicity factor 0.01%
- **DX7 synthesis**: FM synthesis simulace s carrier (square), modulator (2.5x freq), harmonické
- **Filtry**: Dynamické low-pass (3000-8000 Hz) a high-shelf (-3dB) pro piano
- **Envelope**: Exponenciální decay aproximace pomocí 10 lineárních segmentů (piano), 8 segmentů (DX7)

---

## [0.1.0] - 2025-12-11

### Přidáno
- **Základní architektura** - React + TypeScript, Vite, Zustand, modulární struktura
- **Zvukový engine** - SimpleSoundFontEngine s Web Audio API, polyfonie, sustain pedál
- **MIDI podpora** - Web MIDI API, MIDI Manager, automatická detekce zařízení
- **Interaktivní klaviatura** - SVG renderování, 88 kláves (A0-C8), pointer events, responzivní design
- **Detekce akordů** - @tonaljs/tonal, slash akordy, real-time detekce
- **Notový zápis** - VexFlow, houslový a basový klíč, křížky, oktávové značky (8va/8vb)
- **UI komponenty**:
  - AudioInitButton s automatickou inicializací
  - InstrumentSelector pro výběr soundfontu
  - MIDIConnector pro připojení MIDI zařízení
  - ChordPanel pro zobrazení detekovaného akordu
  - ScoreView pro zobrazení notové osnovy
  - ChordSelector s transpozicí oktáv a přehráváním
  - NotationSelector pro přepínání mezi jazz a klasickou notací
  - WelcomeDialog pro uvítání při startu
  - AudioManager pro správu audio playback
- **Notační standardy** - Jazz (C místo CM) a klasická notace (CM), normalizace názvů akordů
- **Grafické vylepšení** - Gradient pozadí, animované logo, vylepšené panely
- **HTTPS dev server** - Script `npm run dev:https` pro vývoj s HTTPS

### Změněno
- **Přejmenování aplikace** - Z "Interactive Piano App" na "Harmonia"
- **UI layout** - Rozdělení na 3 části nad klaviaturou (detekovaný akord, ovládací prvky, výběr akordu)
- **Zvětšení klaviatury** - O 30% (KEY_WIDTH: 20 → 26, KEY_HEIGHT: 120 → 156)
- **Fonty** - Všechny fonty zvětšeny o 30%
- **Sjednocení dropdownů** - Stejný layout, velikost a zarovnání pro všechny dropdowny

### Opraveno
- Duplicitní deklarace `setInitialized` v AudioInitButton
- Nekonečný tón při kliknutí na klávesu (oprava `noteOff()`)
- Prázdná notová osnova (oprava délky noty z 'q' na 'w')
- Duplicitní klíče v React (kontrola existence soundfontu)
- Nesprávné umístění kláves (přepracování logiky výpočtu pozic)
- Klaviatura uříznutá zprava (dynamické přizpůsobení šířky)
- Černé klávesy nešly klikat (oprava `getMidiFromPosition`)
- Chybějící křížky v notovém zápisu (explicitní přidání `Accidental('#')`)
- MIDI připojení - ReferenceError require is not defined
- Neviditelný výběr v selectech (tmavé pozadí se světlým textem)
- Nesprávná detekce akordů v obratech (skórovací systém, slash akordy)
- Nezobrazování not v basovém klíči (oprava pozic, zvýšení výšky rendereru)
- Zasekávání zvuku při rychlém klikání (`stopNoteImmediately()`)
- UI layout se rozbíjel při připojení MIDI (flex-direction: column)
- Duplicitní deklarace `normalizeChord` v ChordSelector
- HTTPS dev server script (`npm run dev -- --https` → `npm run dev:https`)

### Technické detaily

#### Struktura projektu
```
src/
├── components/       # React komponenty
│   ├── PianoKeyboard/
│   ├── ScoreView/
│   ├── ChordPanel/
│   ├── ChordSelector/
│   ├── InstrumentSelector/
│   ├── MIDIConnector/
│   ├── AudioInitButton/
│   ├── NotationSelector/
│   ├── WelcomeDialog/
│   └── AudioManager/
├── services/        # Business logika
│   ├── audio/       # Zvukový engine
│   ├── midi/        # MIDI handling
│   ├── chord/       # Detekce akordů
│   └── score/       # Notový zápis
├── stores/          # Zustand stores
│   ├── usePianoStore.ts
│   ├── useAudioStore.ts
│   ├── useMIDIStore.ts
│   ├── useNotationStore.ts
│   ├── useSongLibraryStore.ts (připraveno)
│   └── useChordLibraryStore.ts (připraveno)
├── utils/           # Pomocné funkce
└── types/           # TypeScript typy
```

#### Použité knihovny
- **react** ^18.2.0
- **@tonaljs/tonal** ^4.10.0 - Hudební teorie
- **vexflow** ^4.0.3 - Notový zápis
- **zustand** ^4.4.7 - State management
- **read-wasm-sf2** ^1.0.0 - Soundfont loader

#### Omezení a poznámky
- **Soundfont engine**: Aktuálně používá OscillatorNode jako placeholder. Pro plnou podporu sf2 je potřeba integrovat TinySoundFont WASM.
- **Web MIDI API**: Vyžaduje HTTPS v produkci (vývoj na localhost funguje)
- **Audio inicializace**: Vyžaduje uživatelské gesto (klik)
- **Browser support**: Chrome/Edge mají plnou podporu, Safari novější verze, Firefox omezená podpora

---

*Dokument vytvořen: 11. 12. 2025*  
*Poslední aktualizace: 14. 12. 2025*

> **Poznámka:** Tato aplikace byla vytvořena pomocí [Cursor](https://cursor.sh/) - AI-powered editoru pro vývojáře.
