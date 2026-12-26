# Harmonia Desktop — Architecture Map

> **Stav:** Aktuální mapa adresářové struktury a datových toků po dokončení **`ADR-0001`** a **Epic `#8`** (Core Audio Engine & `MidiProvider`, `2026-12-26`). Živá specifikace audio/MIDI vrstvy viz [docs/specs/core-audio-engine-spec.md](./specs/core-audio-engine-spec.md).

```text
InteractivePianoApp/
├── .agents/
│   └── skills/                # Modulární AIDD v1.1 runbooky (Progressive Disclosure)
├── .github/
│   ├── copilot-instructions.md
│   └── workflows/
│       ├── ci.yml             # CI pipeline (typecheck + lint + test + build)
│       └── release.yml        # Legacy release workflow (k revizi po ADR-0001)
├── docs/
│   ├── adr/                   # Architecture Decision Records (0000-template, 0001)
│   ├── audit/                 # Read-only audity a QA backlog matice (2026-12-26)
│   ├── proposals/             # OpenSpec RFC návrhy (template + historie)
│   ├── specs/                 # Živé specifikace implementovaných modulů
│   ├── ARCHITECTURE.md        # Tato mapa architektury
│   ├── CHANGELOG.md           # Historie změn + [Unreleased]
│   ├── CONSTRAINTS.md         # Zapsaná kvalitní laťka (Floor + Exceptions)
│   ├── PROGRESS.md            # Přechodový checkpoint log (aktivní fronta -> GitHub Issues)
│   └── VERSIONING.md          # Sémantické verzování a release proces
├── public/
│   ├── soundfonts/            # Lokální .SF2 banky (Organ_B3, Piano, Rock Organ, SC88)
│   └── spessasynth_processor.min.js  # Synchronizovaný AudioWorklet (spessasynth_lib v4.4)
├── resources/
│   └── icon.png               # Aplikační ikona (Win/Linux)
├── scripts/
│   ├── sync-spessasynth-worklet.mjs  # Idempotentní sync AudioWorkletu
│   ├── release.ps1            # Pomocný release skript
│   └── trim-samples.ps1       # Legacy skript pro MP3 samply
├── song-editor/               # Samostatná legacy React mini-aplikace pro editaci písní
├── src/
│   ├── main/                  # Electron Main proces (BrowserWindow, IPC handlery)
│   │   └── security/          # pathValidator.ts, secretStore.ts (safeStorage)
│   ├── preload/               # Electron Preload bridge (contextBridge -> window.electronAPI)
│   ├── components/            # React 18 UI komponenty + vanilla CSS
│   │   ├── DiagnosticsModal/  # Logy + Audio Latence & Zdraví (ADR-0001 trigger)
│   │   ├── InstrumentSelector/# Výběr validovaných presetů dle kategorií
│   │   └── MIDIConnector/     # Desktop-first připojení MIDI vstupu
│   ├── config/                # defaultSoundPresets.ts (Zod-validované), version.ts
│   ├── data/                  # Statická data písní
│   ├── services/
│   │   ├── audio/
│   │   │   ├── AudioRuntime.ts          # Real-time koordinátor (AudioEngine + MidiProvider)
│   │   │   ├── SpessaSynthAudioEngine.ts# WorkletSynthesizer v4.4 + multi-layering
│   │   │   ├── AudioContextManager.ts   # Singleton AudioContext (48 kHz, interactive)
│   │   │   ├── WebAudioSynthLayer.ts    # Polyfonní synth vrstva (release >= 20 ms)
│   │   │   ├── soundBankLoader.ts       # RAM cache (slice(0)) + IPC / validace cest
│   │   │   ├── latencyMonitor.ts        # AudioPlaybackStats + fallback měření
│   │   │   ├── velocityCurve.ts         # linear | soft | hard | gamma
│   │   │   ├── dsp/                     # AudioDspChain.ts, impulseResponse.ts
│   │   │   ├── ports/                   # AudioEngine.ts (čistý port, napi-rs ready)
│   │   │   └── schemas/                 # soundPreset.schema.ts (Zod v4)
│   │   ├── chord/             # ChordDetector (@tonaljs/tonal)
│   │   ├── midi/
│   │   │   ├── WebMidiProvider.ts       # Hotplug + auto-reconnect
│   │   │   ├── midiParser.ts            # NoteOn/Off, CC64/66/67, PitchBend
│   │   │   └── ports/                   # MidiProvider.ts (čistý port, napi-rs ready)
│   │   ├── sampleLibrary/     # SampleLibraryManager (legacy MVP mock — Epic #10)
│   │   └── score/             # ScoreRenderer (VexFlow 4)
│   ├── stores/                # Zustand 4 stores (Piano, Audio, MIDI, Notation, SongLibrary)
│   ├── types/                 # Sdílené TypeScript typy
│   ├── utils/                 # Pomocné utility (akordy, noty, logger)
│   ├── App.tsx                # Kořenová React komponenta
│   └── main.tsx               # Entrypoint (beforeunload -> audioRuntime.dispose())
├── AGENTS.md                  # Ústava projektu (Single Source of Truth)
├── CLAUDE.md                  # Tenký ukazatel -> AGENTS.md
├── .kilorules                 # Tenký ukazatel pro VS Code / Kilo Code -> AGENTS.md
├── .cursorrules               # Tenký ukazatel -> AGENTS.md
├── .gitattributes             # Cross-platform eol=lf + binární pravidla
├── electron.vite.config.ts    # electron-vite 5 konfigurace (assetsInclude .sf2/.sf3/.sfogg/.dls)
├── electron-builder.yml       # NSIS (Win) + AppImage (Linux) packaging
└── package.json               # Skripty a závislosti (pnpm)
```

## Datové toky (po Epic `#8`)

```mermaid
flowchart LR
    MIDI["WebMidiProvider (MidiProvider port)"] --> RT["AudioRuntime"]
    UI["PianoKeyboard / ChordSelector"] --> RT
    RT -->|"Real-time path (mimo React cyklus)"| ENGINE["SpessaSynthAudioEngine (AudioEngine port)"]
    RT --> PSTORE["usePianoStore (vizuální stav)"]
    ENGINE --> SPESSA["WorkletSynthesizer v4.4 (SF2/SF3/DLS, ch 0..2)"]
    ENGINE --> SYNTH["WebAudioSynthLayer"]
    SPESSA --> DSP["AudioDspChain (EQ -> Chorus -> Conv. Reverb -> Limiter)"]
    SYNTH --> DSP
    DSP --> OUT["AudioContext 48 kHz"]
    ENGINE -.-> LAT["LatencyMonitor (AudioPlaybackStats)"]
    LAT --> ASTORE["useAudioStore"]
    ASTORE --> DIAG["DiagnosticsModal"]
    IPC["Electron IPC (read-sample-file)"] --> LOADER["CachedSoundBankLoader"]
    LOADER --> ENGINE
```
