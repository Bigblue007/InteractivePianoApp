# Harmonia Desktop

**Harmonia Desktop** (`v0.7.4`) je moderní **desktop-first** (Windows / Linux) interaktivní piano a hudební tréninková aplikace pro solo hráče. Kombinuje nativní nízkolatenční Rust audio/MIDI engine (`WASAPI Exclusive` ~`3 ms`, `CPAL`, `midir`, `SF2`/`SF3`) s Web Audio fallbackem (**SpessaSynth**), **60–120 FPS PixiJS v8** vizualizaci, živou i partiturovou notaci (**VexFlow 5** / **OpenSheetMusicDisplay 3**), lokalizaci **`cs`/`en`** (**`i18next`**) a automatizovanou kvalitu ověřovanou přes **Vitest**, **Playwright** a **axe-core**.

## Klíčové funkce

- **60–120 FPS PixiJS v8 scéna (`PianoStage`)** — hardwarově akcelerovaná klaviatura (WebGPU s WebGL2 fallbackem), rozsah `25 / 49 / 61 / 88` kláves, glissando a částicové efekty mimo React render cyklus.
- **3 pracovní režimy:**
  - **Volná hra** — volné hraní s automatickým i manuálním nahráváním relace, exportem do `.mid` a volitelnou živou notovou osnovou (`LiveScoreDock` / VexFlow 5).
  - **Skladba / Cvičení** — padající noty s barevným rozlišením rukou, importem vlastních `.mid` souborů, knihovnou skladeb, změnou tempa (`50–150 %`), filtrem rukou (`Obě / L / P`) a explicitním **Wait Mode**.
  - **Noty** — vestavěný prohlížeč partitur **OpenSheetMusicDisplay 3** (`.musicxml` / `.xml` / `.mxl` do `15 MB`, zoom `50–160 %`, krokování kurzoru, Follow mode a vestavěná CC0 ukázka *Preludium v C dur*).
- **Živá notace (VexFlow 5)** — dvoj-osnova (`vexflow/bravura`, houslový i basový klíč, tóniny, `8va`/`8vb`) v bočním panelu `Akordy` + detekce akordů přes `@tonaljs/tonal`.
- **Audio & DSP core** — nativní low-latency Rust addon (`native/harmonia-audio/`: `WASAPI Exclusive/Shared`, `CPAL`, `rustysynth` + `lewton` SF3, jednotná `-20 dBFS` normalizace) v Electron `UtilityProcess` + Web Audio fallback (`48 kHz` **SpessaSynth v4.4**), **Live DSP FX Mixer** (3pásmový EQ, stereo chorus, reverb, soft limiter), ovládání **Master Volume & Mute** a 3 pedály (`CC64` / `CC66` / `CC67`).
- **Správce zvukových bank (`SampleManager`)** — bezpečné stahování z HTTPS bílé listiny se streamingem a **SHA-256** verifikací (`MuseScore_General.sf3`, MIT) + lokální import SoundFontů přes nativní dialog.
- **Vstupy** — nativní `midir` / Web MIDI API se **Smart Auto-Connect při startu a Live Hotplugem** + **QWERTY** klaviatura (`KeyboardEvent.code`, 2 oktávy, posun oktáv, `Space` sustain `CC64`).
- **Desktop UI, Nastavení & Lokalizace (`cs`/`en`)** — dedikované okno **Nastavení aplikace (`SettingsModal`, `Ctrl+,`, 7 sekcí)** obsahující správce zvukových bank (`SampleManager`) i diagnostiku (`DiagnosticsPanel`), 3záložkový kontextový boční panel (`Knihovna` | `Akordy` | `Live Mix`), **lokalizace `cs` / `en` (`i18next` + `react-i18next`, autodetekce `cs*`/`sk*` → `cs`)**, tmavý i světlý režim s editorem palet a WCAG kontrast metrem a 3vrstvý **DAW Focus Guard** s ARIA `DropdownSelect`.

## Technologický stack

| Vrstva | Technologie |
|---|---|
| Desktop runtime | **Electron** `42.2`, `electron-vite` `5.0`, `electron-builder` `26.8` |
| UI & Stav | **React** `19.3`, **TypeScript** `5.2`, **Tailwind CSS** `4.3`, **Zustand** `5.1`, `lucide-react`, **`i18next`** `27.2`, **`react-i18next`** `18.0` |
| Vizualizace | **PixiJS** `8.24` (WebGPU / WebGL2) |
| Audio & Hudba | **SpessaSynth** `4.4` (`spessasynth_lib` / `spessasynth_core`), Web Audio API, Web MIDI API, `@tonaljs/tonal` `4.10` |
| Notace | **VexFlow** `5.12` (`vexflow/bravura`), **OpenSheetMusicDisplay** `3.0` |
| Validace | **Zod** `4.6` (Fail-Fast na hranicích IPC, souborů i presetů) |
| Testy & Kvalita | **ESLint** `9` (`--max-warnings 0`), **Vitest** `4.1`, **Playwright** `1.66`, **`@axe-core/playwright`** `4.14` |
| Správce balíčků | **`pnpm`** `11.5` |

## Instalace a spuštění

```bash
pnpm install
```

### Vývoj

```bash
# Desktopová aplikace (Electron + hot reload)
pnpm run dev

# Pouze renderer ve webovém prohlížeči (port 5178)
pnpm run dev:web
```

### Produkční build a balíčkování

```bash
# Produkční build (main + preload + renderer)
pnpm run build

# Desktopové balíčky (Windows NSIS / Linux AppImage)
pnpm run package:win
pnpm run package:linux
```

## Testování a kvalita

```bash
# Striktní TypeScript kontrola všech projektů
pnpm run typecheck

# ESLint (0 chyb, 0 varování)
pnpm run lint

# Unit a integrační testy (Vitest)
pnpm test

# Playwright E2E, strukturální layout a WCAG 2.1 AA audit (headless Chromium)
pnpm run test:e2e

# Lokální Electron IPC a sandbox: true smoke test
pnpm run test:e2e:electron
```

CI pipeline [`.github/workflows/ci.yml`](.github/workflows/ci.yml) automaticky spouští job `validate` (`typecheck`, `lint`, `test`, `build`) a navazující job `e2e` (`pnpm run test:e2e` s archivací `test-results/`).

## Použití

1. **Inicializace audia** — po spuštění ve web preview klikněte na **„Spustit audio“** (v Electronu se inicializuje automaticky).
2. **Výběr nástroje / banky** — v horní liště vyberte preset; další `SF3`/`SF2` banky lze stáhnout nebo importovat přes **Nastavení → Audio & Zvukové banky** (nebo odkazem *Spravovat zvukové banky…* v seznamu nástrojů).
3. **Vstup** — připojte MIDI kontrolér (hotplug), hrajte na **QWERTY** klávesnici nebo přímo myší na PixiJS klaviatuře.
4. **Režimy & noty** — přepínejte mezi 3 pracovními režimy `Volná hra` (vč. volitelné živé osnovy), `Skladba / Cvičení` a `Noty` (vestavěná ukázka *Preludium v C dur* nebo vlastní `.musicxml` / `.xml` / `.mxl`).

### Omezení QWERTY vstupu (hardwarový ghosting)

Některé membránové klávesnice neumí současně zpracovat 4 a více držených kláves (tzv. **ghosting / rollover limit**), takže operační systém čtvrtý `keydown` vůbec neodešle do aplikace. Typicky nelze přidat `KeyE` (`E5`) k drženým `Z+C+B` (`C4-E4-G4`) nebo `KeyQ` (`C5`) k `Z+V+N` (`C4-F4-A4`).

- Softwareová cesta (`QwertyMapper`) žádný limit polyfonie nemá — čtyřnotové akordy jsou ověřené v `src/services/input/qwertyMapper.test.ts`.
- **Workaround:** použijte MIDI kontrolér, myš/obrazovkovou klávesnici nebo klávesnici s **N-key rollover (NKRO)**, případně zvolte jiné rozložení akordu (posun oktáv).
- **Plánované řešení:** plně ghosting-safe 88klávesové mapování a upozornění v UI řeší issue **`#34`**.

## Struktura projektu

```text
InteractivePianoApp/
├── src/
│   ├── main/                # Electron Main proces (security, samples downloader/storage, IPC)
│   ├── preload/             # Sandboxed contextBridge -> window.electronAPI
│   ├── locales/             # Offline i18n JSON balíčky (cs/en × 5 namespace), Zod schéma & parity test
│   ├── components/          # React 19 UI (TopHudBar, SideDrawer, SettingsModal, PianoStage,
│   │                        #   MusicXmlViewer, SampleManager, ScoreView, DiagnosticsPanel, WelcomeDialog...)
│   ├── services/            # Audio, DSP, MIDI, input, practice, sampleLibrary, score, visual
│   ├── stores/              # Zustand 5 stores
│   ├── config/              # Zod-validované výchozí presety a verze
│   ├── data/                # Statická data knihovny písní
│   └── utils/               # Pomocné utility (akordy, noty, In-App logger)
├── tests/
│   └── e2e/                 # Playwright E2E, layout, WCAG 2.1 AA a Electron smoke testy
├── public/
│   ├── scores/              # Vestavěná CC0 partitura (demo-prelude-c.musicxml)
│   └── soundfonts/          # Výchozí lokální .SF2 banky
├── docs/                    # ARCHITECTURE, i18n, CONSTRAINTS, ADR, specs, proposals, CHANGELOG
├── scripts/                 # Sync AudioWorkletu a pomocné release skripty
├── song-editor/             # Samostatný legacy editor písní (port 3001)
└── playwright.config.ts     # Konfigurace Playwright (chromium-renderer + electron-smoke)
```

Kompletní mapa a datové toky jsou v [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Dokumentace

- **[AGENTS.md](AGENTS.md)** — Autoritativní ústava projektu pro vývoj a AI agenty (AIDD v1.1)
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Mapa adresářů a datových toků
- **[docs/i18n.md](docs/i18n.md)** — Lokalizační systém (`cs`/`en`) a návod pro přidání dalšího jazyka
- **[docs/ROADMAP.md](docs/ROADMAP.md)** — Postupný plán odpracování otevřených GitHub Issues a analýza závislostí
- **[docs/CONSTRAINTS.md](docs/CONSTRAINTS.md)** — Zapsaná laťka kvality (`Floor` + vymáhané kontroly)
- **[docs/adr/0001-desktop-runtime-and-audio-architecture.md](docs/adr/0001-desktop-runtime-and-audio-architecture.md)** — Architektonické rozhodnutí runtime a audia
- **[docs/specs/README.md](docs/specs/README.md)** — Živé specifikace implementovaných modulů (OpenSpec)
- **[docs/CHANGELOG.md](docs/CHANGELOG.md)** — Historie verzí a `[Unreleased]`
- **[docs/VERSIONING.md](docs/VERSIONING.md)** — Sémantické verzování a release proces

## Podporované platformy

- **Windows 10 / 11** (`x64`, instalátor NSIS)
- **Linux** (`x64`, AppImage)

Renderer běží s aktivním `sandbox: true` a `contextIsolation: true`; veškeré souborové a keychain operace (`safeStorage`) procházejí validovanými IPC handlery v Electron Main procesu.

## Editor písní (`song-editor/`)

Repozitář obsahuje samostatný legacy editor písní pro úpravu `src/data/popularSongs.ts`:

```bash
cd song-editor
npm install
npm run dev
```

Editor běží na `http://localhost:3001`.

## Roadmapa (GitHub Issues)

Aktivní vývoj a backlog se řídí výhradně přes GitHub Issues. Kompletní plán včetně mapy závislostí, matice kolizních souborů a agent routingu najdeš v **[`docs/ROADMAP.md`](docs/ROADMAP.md)** (aktuálně **`v0.7.4`**):

- **Dokončeno — Fáze 0–2.6 (`v0.7.2` → `v0.7.4`):** `#50`, `#52`, `#49`, `#48`, `#44`, `#47`, `#33`, `#51`, `#31`, `#55`, `#58`, `#60`, `#54`, `#61`, `#63`, `#62`, `#67`, `#68`, `#69`, `#70`, `#71`
- **Otevřeno — Fáze 3–5 & backlog:** `#68` (Rozšíření zvukových bank & redesign výběru nástrojů), `#30` (Unified Music Library), `#56` (Obousměrná Harmonie & Chord Trail), `#32` (MIDI Rec & Piano Roll Editor), `#34` (88-key PC mapování), `#11` (OpenRouter AI Coach), `#64`/`#65`/`#66` (SFZ / ASIO / Sound Designer)

## Licence

Projekt je licencován pod [MIT License](LICENSE).

### Třetí strany

Projekt využívá mimo jiné tyto open-source knihovny:
- **Electron** — MIT License
- **React**, **Zustand**, **`i18next`** & **`react-i18next`** — MIT License
- **PixiJS** — MIT License
- **SpessaSynth** (`spessasynth_lib` / `spessasynth_core`) — Apache License 2.0
- **VexFlow** — MIT License
- **OpenSheetMusicDisplay** — BSD-3-Clause License
- **@tonaljs/tonal** — MIT License
- **Tailwind CSS**, **Vite**, **Vitest**, **Zod** — MIT License
- **TypeScript**, **Playwright** — Apache License 2.0
- **axe-core** (`@axe-core/playwright`) — MPL-2.0 License

Zvukové banky (`SF3`/`SF2`/`SFOGG`/`DLS`) a partitury se řídí svými vlastními licencemi (např. `MuseScore_General.sf3` — MIT, `demo-prelude-c.musicxml` — CC0 1.0).
