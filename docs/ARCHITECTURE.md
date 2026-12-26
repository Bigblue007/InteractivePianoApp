# Harmonia Desktop — Architecture Map (Pre-Refactor Baseline v0.5.1)

> **Poznámka:** Tento dokument zachycuje **skutečnou** adresářovou strukturu baseline v0.5.1 k 2026-12-26 (před rozhodnutím `ADR-0001` o cílové desktop architektuře). Detailní audit současných slabin a návrh modernizace viz [docs/audit/2026-12-26-audit-report.md](./audit/2026-12-26-audit-report.md).

```text
InteractivePianoApp/
├── .agents/
│   └── skills/                # Modulární AIDD v1.1 runbooky (Progressive Disclosure)
├── .github/
│   ├── copilot-instructions.md
│   └── workflows/
│       ├── ci.yml             # CI pipeline (typecheck + build; lint/test po ADR-0001)
│       └── release.yml        # Legacy release workflow (k revizi po ADR-0001)
├── docs/
│   ├── adr/                   # Architecture Decision Records
│   ├── archive/               # Archivované historické dokumenty a staré plány
│   ├── audit/                 # Read-only audity a QA backlog matice
│   ├── proposals/             # OpenSpec RFC návrhy před implementací
│   ├── specs/                 # Živé specifikace implementovaných modulů
│   ├── CHANGELOG.md           # Historie změn + [Unreleased]
│   ├── CONSTRAINTS.md         # Zapsaná kvalitní laťka (Floor + Exceptions)
│   ├── PROGRESS.md            # Přechodový checkpoint log (aktivní fronta -> GitHub Issues)
│   └── ...
├── public/
│   ├── samples/               # Legacy TKI MP3 samply (piano-acoustic)
│   ├── soundfonts/            # Lokální .SF2 banky (Organ_B3, Piano, Rock Organ, SC88)
│   └── spessasynth_processor.min.js
├── resources/
│   └── icon.png               # Aplikační ikona (Win/Linux)
├── scripts/                   # Pomocné PowerShell skripty (release, trim-samples)
├── song-editor/               # Samostatná legacy React mini-aplikace pro editaci písní
├── src/
│   ├── main/                  # Electron Main proces (BrowserWindow, IPC fs handlery)
│   ├── preload/               # Electron Preload bridge (contextBridge -> window.electronAPI)
│   ├── components/            # React 18 UI komponenty (13 složek + vanilla CSS)
│   ├── config/                # Instrument presets, verze
│   ├── data/                  # Statická data písní
│   ├── services/
│   │   ├── audio/             # SoundFontEngine, SimpleSampler, SampleLoader, NativeSampleLoader, AudioContextManager
│   │   ├── chord/             # ChordDetector (@tonaljs/tonal)
│   │   ├── midi/              # MIDIManager (Web MIDI API)
│   │   ├── sampleLibrary/     # SampleLibraryManager (legacy MVP mock)
│   │   └── score/             # ScoreRenderer (VexFlow 4)
│   ├── stores/                # Zustand 4 stores (Piano, Audio, MIDI, Notation, SongLibrary)
│   ├── types/                 # Sdílené TypeScript typy
│   ├── utils/                 # Pomocné utility (akordy, noty, detekce zařízení)
│   └── App.tsx                # Kořenová React komponenta
├── AGENTS.md                  # Ústava projektu (Single Source of Truth)
├── CLAUDE.md                  # Tenký ukazatel -> AGENTS.md
├── .kilorules                 # Tenký ukazatel pro VS Code / Kilo Code -> AGENTS.md
├── .cursorrules               # Tenký ukazatel -> AGENTS.md
├── .gitattributes             # Cross-platform eol=lf + binární pravidla
├── electron.vite.config.ts    # electron-vite 5 konfigurace
├── electron-builder.yml       # NSIS (Win) + AppImage (Linux) packaging
└── package.json               # Skripty a závislosti baseline v0.5.1
```

## Datové toky (Současný stav v0.5.1)

```mermaid
flowchart LR
    MIDI["MIDI / Pointer vstup"] --> STORE["usePianoStore (Zustand)"]
    STORE --> ENGINE["SimpleSoundFontEngine"]
    ENGINE --> SPESSA["SpessaSynth AudioWorklet (SF2)"]
    ENGINE --> SAMPLER["SimpleSampler (Legacy MP3)"]
    ENGINE --> SYNTH["WebAudio Synth (Legacy)"]
    STORE --> UI["PianoKeyboard (SVG) + ChordPanel + ScoreView (VexFlow)"]
    IPC["Electron IPC (read-sample-file)"] --> ENGINE
```
