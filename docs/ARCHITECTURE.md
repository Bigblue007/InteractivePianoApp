# Harmonia Desktop — Architecture Map

> **Stav:** Aktuální mapa adresářové struktury a datových toků po dokončení **`ADR-0001`**, **Epic `#8`** (Core Audio Engine & `MidiProvider`), **Epic `#9`** (Modern UI / PixiJS v8) a **Epic `#10`** (Reálný SF3 Sample Downloader & Notace VexFlow 5 / OSMD 3, `2026-12-27`).
> Živé specifikace viz [docs/specs/core-audio-engine-spec.md](./specs/core-audio-engine-spec.md), [docs/specs/native-audio-engine-spec.md](./specs/native-audio-engine-spec.md), [docs/specs/modern-ui-pixijs-spec.md](./specs/modern-ui-pixijs-spec.md), [docs/specs/sample-manager-notation-spec.md](./specs/sample-manager-notation-spec.md), [docs/specs/e2e-layout-wcag-spec.md](./specs/e2e-layout-wcag-spec.md), [docs/specs/ui-workspace-modes-spec.md](./specs/ui-workspace-modes-spec.md) a [docs/specs/i18n-localization-spec.md](./specs/i18n-localization-spec.md).

## Stack

- **Runtime:** Electron `42.2.0` + `electron-vite` `5.0.0` + `electron-builder` `26.8.1` (`pnpm`)
- **UI & Stav:** React `19.3.1` + TypeScript `5.2.2` + Tailwind CSS `4.3.5` + Zustand `5.1.1` + `lucide-react` + `i18next` `27.x` / `react-i18next` `18.x` (`cs`/`en`)
- **Vizualizace scény:** PixiJS `8.24.0` (WebGPU/WebGL fallback, 60–120 FPS mimo React cyklus)
- **Audio & MIDI:** Nativní Rust N-API v3 addon (`native/harmonia-audio/`: `wasapi` Exclusive/Shared, `cpal`, `midir`, `rustysynth` + `lewton` SF3, `rtrb`) v Electron `UtilityProcess` + Web Audio fallback (`spessasynth_lib` / `spessasynth_core` `4.4.x` + Web MIDI API)
- **Notace:** `vexflow` `5.12.0` (offline `vexflow/bravura` pro živou dvoj-osnovu) + `opensheetmusicdisplay` `3.0.0` (`.musicxml` / `.xml` / `.mxl`)
- **Validace:** Zod `4.6.7` (Fail-Fast na hranicích IPC, souborů i presetů)
- **Testování & Kvalita:** Vitest `4.1.x` (unit & integrační) + Playwright `1.66.x` & `@axe-core/playwright` `4.14.x` (E2E layout, WCAG 2.1 AA, Electron IPC smoke)

```text
InteractivePianoApp/
├── .agents/
│   └── skills/                # Modulární AIDD v1.1 runbooky (Progressive Disclosure)
├── .github/
│   ├── copilot-instructions.md
│   └── workflows/
│       ├── ci.yml             # CI pipeline (typecheck + lint + test + build + Playwright E2E/WCAG)
│       └── release.yml        # Release workflow (tag v*, Node 22 + pnpm + electron-builder)
├── docs/
│   ├── adr/                   # Architecture Decision Records (0000-template, 0001)
│   ├── audit/                 # Read-only audity a QA backlog matice (2026-12-26)
│   ├── proposals/             # OpenSpec RFC návrhy (template + historie)
│   ├── specs/                 # Živé specifikace implementovaných modulů
│   ├── ARCHITECTURE.md        # Tato mapa architektury
│   ├── i18n.md                # Průvodce lokalizací a přidáním nového jazyka
│   ├── CHANGELOG.md           # Historie změn + [Unreleased]
│   ├── CONSTRAINTS.md         # Zapsaná kvalitní laťka (Floor + 0 výjimek)
│   ├── PROGRESS.md            # Přechodový checkpoint log (aktivní fronta -> GitHub Issues)
│   ├── ROADMAP.md             # Postupný plán odpracování otevřených GitHub Issues a matice závislostí
│   └── VERSIONING.md          # Sémantické verzování a release proces
├── native/
│   └── harmonia-audio/        # Pure-Rust N-API v3 low-latency audio/MIDI crate (wasapi, cpal, midir, rustysynth, lewton, rtrb)
├── public/
│   ├── scores/
│   │   └── demo-prelude-c.musicxml   # Vestavěná 8taktová CC0 klavírní miniatura
│   ├── soundfonts/            # Lokální .SF2 banky (Organ_B3, Piano, Rock Organ, SC88)
│   └── spessasynth_processor.min.js  # Synchronizovaný AudioWorklet (spessasynth_lib v4.4)
├── resources/
│   └── icon.png               # Aplikační ikona (Win/Linux)
├── scripts/
│   ├── build-native-audio.mjs # Build & check Rust N-API .node binárky (auto MSVC vcvarsall na Windows)
│   ├── check-constraints-floor.mjs # Zero-dep Floor Guard (TS + Rust + docs)
│   ├── sync-spessasynth-worklet.mjs  # Idempotentní sync AudioWorkletu
│   └── release.ps1            # Pomocný release skript
├── song-editor/               # Samostatná legacy React mini-aplikace pro editaci písní
├── src/
│   ├── main/                  # Electron Main proces (BrowserWindow, IPC handlery)
│   │   ├── audio/             # NativeAudioService.ts, nativeAudioWorker.ts (UtilityProcess + MessageChannelMain)
│   │   ├── i18n/              # mainStrings.ts (lokalizované nativní dialogy, app:set-locale)
│   │   ├── samples/           # SampleDownloadService.ts, SampleStorageService.ts (HTTPS whitelist, .part, SHA-256, RIFF)
│   │   └── security/          # pathValidator.ts, secretStore.ts (safeStorage)
│   ├── preload/               # Electron Preload bridge (contextBridge -> window.electronAPI)
│   ├── locales/               # Offline i18n JSON balíčky (cs/en × 5 namespace), Zod schéma & parity test
│   ├── components/            # React 19 UI komponenty (Tailwind CSS v4)
│   │   ├── DiagnosticsModal/  # DiagnosticsPanel (vložený v SettingsModal -> Diagnostika & Úložiště)
│   │   ├── InstrumentSelector/# Výběr validovaných presetů dle kategorií (+ deep-link na Zvukové banky)
│   │   ├── MIDIConnector/     # Desktop-first připojení MIDI vstupu (+ deep-link na MIDI & Vstupy)
│   │   ├── MusicXmlViewer/    # OSMD 3 prohlížeč partitur (režim scény: Noty)
│   │   ├── PianoStage/        # React mount point pro PixiJS v8 scénu
│   │   ├── SampleManager/     # Správce SF3/SF2 bank (vložený v SettingsModal -> Audio & Zvukové banky)
│   │   ├── ScoreView/         # Živá VexFlow 5 dvoj-osnova + LiveScoreDock (Volná hra / Akordy)
│   │   ├── SettingsModal/     # Dedikovaný 2sloupcový dialog Nastavení (Ctrl+,, 7 sekcí, PlannedFeatureCard)
│   │   ├── SideDrawer/        # Kontextový hudební panel (Knihovna, Akordy, Live Mix) + banner vlastnictví klaviatury
│   │   ├── TopHudBar/         # Horní lišta (Varianta A): 3 režimy, transport, MIDI, Tmavý/Světlý, Nastavení, Panel
│   │   └── WelcomeDialog/     # Inicializace audia po spuštění
│   ├── config/                # defaultSoundPresets.ts (Zod-validované), version.ts
│   ├── data/                  # Statická data písní
│   ├── services/
│   │   ├── audio/
│   │   │   ├── AudioRuntime.ts          # Real-time koordinátor (AudioEngine + MidiProvider + PixiJS + OSMD Follow)
│   │   │   ├── SpessaSynthAudioEngine.ts# WorkletSynthesizer v4.4 + multi-layering
│   │   │   ├── AudioContextManager.ts   # Singleton AudioContext (48 kHz, interactive)
│   │   │   ├── WebAudioSynthLayer.ts    # Polyfonní synth vrstva (release >= 20 ms)
│   │   │   ├── soundBankLoader.ts       # RAM cache (slice(0), evictCacheEntry) + IPC / validace cest
│   │   │   ├── latencyMonitor.ts        # AudioPlaybackStats + fallback měření
│   │   │   ├── velocityCurve.ts         # linear | soft | hard | gamma
│   │   │   ├── dsp/                     # AudioDspChain.ts, impulseResponse.ts
│   │   │   ├── ports/                   # AudioEngine.ts (čistý port, napi-rs ready)
│   │   │   └── schemas/                 # soundPreset.schema.ts (Zod v4)
│   │   ├── chord/             # ChordDetector (@tonaljs/tonal)
│   │   ├── input/             # qwertyMapper.ts, keyboardRangeAdapter.ts, ports/
│   │   ├── midi/
│   │   │   ├── WebMidiProvider.ts       # Hotplug + auto-reconnect
│   │   │   ├── midiParser.ts            # NoteOn/Off, CC64/66/67, PitchBend
│   │   │   └── ports/                   # MidiProvider.ts (čistý port, napi-rs ready)
│   │   ├── practice/          # playbackEngine.ts, midiRecorder.ts, midiSongParser.ts, schemas/
│   │   ├── sampleLibrary/
│   │   │   ├── officialSampleCatalog.ts # Ověřený MIT katalog (MuseScore_General.sf3 + SHA-256)
│   │   │   ├── SampleLibraryClient.ts   # Renderer IPC klient (Zod validace)
│   │   │   ├── samplePresetMapper.ts    # Převod InstalledSamplePack -> SoundPreset (userData)
│   │   │   ├── soundFontHeaderValidator.ts # Validace RIFF/sfbk/DLS hlaviček
│   │   │   └── schemas/                 # samplePack.schema.ts (Zod v4)
│   │   ├── score/
│   │   │   ├── LiveGrandStaffRenderer.ts # VexFlow 5 (vexflow/bravura, rAF + dirty-check + ResizeObserver)
│   │   │   ├── midiToStaffMapper.ts      # Čisté diatonické mapování MIDI -> houslový/basový klíč + 8va/8vb
│   │   │   ├── OsmdScoreService.ts       # OSMD 3.0.0 (.musicxml/.xml/.mxl <= 15 MB, kurzor, Follow)
│   │   │   └── schemas/                  # notation.schema.ts (Zod v4)
│   │   ├── video/             # VideoExportPort kontrakty
│   │   └── visual/
│   │       ├── PianoStageApp.ts          # PixiJS v8 aplikace (WebGPU/WebGL, ResizeObserver)
│   │       ├── pianoSceneBridge.ts       # Lock-free most mezi AudioRuntime a PixiJS
│   │       ├── stageLayout.ts            # Geometrie klaviatury vč. keyboard-only režimu (Noty)
│   │       ├── keyboardGeometry.ts       # Přesné rozměry bílých/černých kláves
│   │       ├── layers/                   # FallingNotesLayer, KeyboardLayer, ParticleEffectsLayer
│   │       └── schemas/                  # visualConfig.schema.ts (Zod v4)
│   ├── stores/                # Zustand 5 stores (AppSettings, Audio, ChordSelection, Locale, MIDI, Notation, Piano, Practice, SampleLibrary, ScoreViewer, SongLibrary, Visual)
│   ├── types/                 # Sdílené TypeScript typy
│   ├── utils/                 # Pomocné utility (akordy, noty, logger)
│   ├── App.tsx                # Kořenová React komponenta (3 pracovní režimy + LiveScoreDock)
│   └── main.tsx               # Entrypoint (beforeunload -> audioRuntime.dispose())
├── tests/
│   └── e2e/
│       ├── ui-layout.spec.ts      # Playwright layout, 3 pracovní režimy, LiveScoreDock, OSMD 3 & WCAG 2.1 AA
│       └── electron-smoke.spec.ts # Electron _electron.launch IPC & sandbox smoke
├── AGENTS.md                  # Ústava projektu (Single Source of Truth)
├── CLAUDE.md                  # Tenký ukazatel -> AGENTS.md
├── .kilorules                 # Tenký ukazatel pro VS Code / Kilo Code -> AGENTS.md
├── .cursorrules               # Tenký ukazatel -> AGENTS.md
├── .gitattributes             # Cross-platform eol=lf + binární pravidla
├── electron.vite.config.ts    # electron-vite 5 konfigurace (assetsInclude .sf2/.sf3/.sfogg/.dls)
├── electron-builder.yml       # NSIS (Win) + AppImage (Linux) packaging
├── playwright.config.ts       # Playwright projekty (chromium-renderer + electron-smoke)
└── package.json               # Skripty a závislosti (pnpm)
```

## Datové toky (po Epic `#8`, `#9` a `#10`)

```mermaid
flowchart LR
    subgraph INPUT["Vstupy & Řízení"]
        MIDI["WebMidiProvider"]
        QWERTY["QwertyMapper"]
        UI_KEYS["PianoStage (pointer)"]
    end

    subgraph CORE["Audio & DSP Core"]
        RT["AudioRuntime"]
        ENGINE["SpessaSynthAudioEngine"]
        SPESSA["WorkletSynthesizer v4.4 (SF3/SF2/DLS)"]
        SYNTH["WebAudioSynthLayer"]
        DSP["AudioDspChain (EQ -> Chorus -> Reverb -> Limiter)"]
        OUT["AudioContext 48 kHz"]
    end

    subgraph SAMPLES["Sample Library (IPC + userData)"]
        SMUI["SampleManager.tsx"]
        SSTORE["useSampleLibraryStore"]
        MAIN_DL["SampleDownloadService + SampleStorageService"]
        DISK["userData/soundfonts/ + manifest.json"]
        LOADER["CachedSoundBankLoader (evictCacheEntry)"]
    end

    subgraph VISUAL["PixiJS v8 & Notace (VexFlow 5 / OSMD 3)"]
        BRIDGE["PianoSceneBridge"]
        PIXI["PianoStageApp (60–120 FPS)"]
        VF5["LiveGrandStaffRenderer (VexFlow 5, SideDrawer)"]
        OSMD["OsmdScoreService (OSMD 3, MusicXmlViewer)"]
        VSTORE["useScoreViewerStore"]
    end

    MIDI --> RT
    QWERTY --> RT
    UI_KEYS --> RT
    RT --> ENGINE
    RT --> BRIDGE
    BRIDGE --> PIXI
    ENGINE --> SPESSA
    ENGINE --> SYNTH
    SPESSA --> DSP
    SYNTH --> DSP
    DSP --> OUT

    SMUI --> SSTORE
    SSTORE <-->|"ContextBridge IPC (Zod)"| MAIN_DL
    MAIN_DL -->|"HTTPS whitelist + .part + SHA-256 + RIFF"| DISK
    DISK --> LOADER
    LOADER --> ENGINE
    SSTORE -->|"userData SoundPreset"| ENGINE

    RT --> VF5
    OSMD --> VSTORE
    OSMD -->|"NotesUnderCursor()"| BRIDGE
    RT -.->|"Follow / Step-through"| OSMD
```
