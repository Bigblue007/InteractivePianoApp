# 🔍 Kompletní Read-Only Audit — Harmonia Desktop (`InteractivePianoApp`)

> **Datum auditu:** 2026-12-26 | **Analyzovaná verze:** `0.5.1` (větev `desktop/electron-migration`, commit `6847007`)
> **Režim provedení:** 100% **READ-ONLY** (v době sběru dat nebyl upraven žádný zdrojový soubor).
> **Zaměření:** **Desktop-first (Windows / Linux)**, **Solo režim** (bez multiplayeru), vývoj v **Antigravity IDE (Gemini)** + **VS Code / Kilo Code (levnější modely přes OpenRouter)**.

---

## 📊 Executive Summary — 7 nejdůležitějších zjištění

1. **Z `docs/QA_ULTIMATE_REPORT.md` nebylo opraveno NIC (0 ze 17 nálezů).** Soubor [2026-06-04-qa-ultimate-report.md](./2026-06-04-qa-ultimate-report.md) (ze dne 2026-06-04) zůstal *untracked* v Gitu, na GitHubu je **0 issues a 0 pull requestů** a větev `desktop/electron-migration` nebyla nikdy sloučena do `main`.
2. **Audit odhalil 7 dalších závažných problémů**, které původní QA report přehlédl:
   - **Kritická bezpečnostní díra (Path Traversal):** `ipcMain.handle('read-sample-file')` v [src/main/index.ts](../../src/main/index.ts#L45-L53) čte libovolný soubor na disku bez ověření povolené cesty (v kombinaci se `sandbox: false`).
   - **Nefunkční linter (`LINT_EXIT=2`):** `npm run lint` spadne ihned po spuštění, protože v repozitáři **chybí konfigurační soubor ESLint** (`.eslintrc.*` / `eslint.config.*`).
   - **0 automatizovaných testů** v celém repozitáři a **žádná CI pipeline** (existuje jen [release.yml](../../.github/workflows/release.yml) z webové éry s Node 18 a `dist/**`).
   - **Falešný `SampleLibraryManager`:** [SampleLibraryManager.ts](../../src/services/sampleLibrary/SampleLibraryManager.ts#L99-L125) ve skutečnosti nic nestahuje ani nemaže — je to čistá `setInterval` simulace v RAM.
   - **Neaktuální dokumentace:** [AGENTS.md](../../AGENTS.md) i [ARCHITECTURE.md](../../ARCHITECTURE.md) uvádějí neexistující adresář `src/renderer/` a staré verze Electronu/Vite.
3. **Sample-based piano zní špatně ze 7 konkrétních DSP/architektonických důvodů** (nejen kvůli latenci): samply jsou ořezány na **2,5 sekundy bez loopu** (tón náhle zmlkne uprostřed držení), `noteOff` stahuje gain na `0` za **0 ms** (slyšitelné digitální lupance), `trimStartSilence` používá práh `-40 dB` (uřezává tichý attack), jen 2 velocity vrstvy s ostrým skokem a nulovým crossfadem, žádný konvoluční reverb a agresivní kompresor 4:1.
4. **Proč aplikace působí zastarale:** 18 ručních CSS souborů s křehkými hacky (např. `margin-bottom: calc(-5rem - 2cm)` v [src/App.css](../../src/App.css#L155)), žádný design systém, plochá SVG klaviatura bez velocity/glow efektů a bez podpory QWERTY klávesnice.
5. **Solo funkce na úrovni PianoGlow jsou 100% proveditelné na volně licencovaném stacku** (MIT / Apache-2.0 / BSD-2 / CC0 / CC-BY). Existují hotové open-source referenční implementace falling notes + WebCodecs video exportu (`notefall`, PixiJS v8 WebGPU, `sfizz`, SpessaSynth v4, `smplr`, `@tonejs/midi`, `AnalogSense` WebHID).
6. **Desktop-first otevírá v prosinci 2026 zásadně lepší audio architekturu:** Buď **Tauri 2.x + Rust (`cpal` + `midir` + `sfizz`/`rustysynth`/`fundsp`)** pro profesionální ultra-nízkou latenci bez V8 Garbage Collectoru, nebo **čistý Electron + SpessaSynth v4.4 (SF3/SF2) / `sfizz` native addon** se zachováním 100% TypeScript ekosystému.
7. **Pro duální AI vývoj (Antigravity Gemini + Kilo Code / OpenRouter)** je klíčový refaktoring na **AIDD v1.1** (`AGENTS.md` + `.kilorules` + modulární skills + `docs/CONSTRAINTS.md` + OpenSpec + GitHub Issues), který levnějším modelům v Kilo Code dá přesné mantinely a zabrání regresím.

---

## 🏛️ Pilíř 1: Audit AIDD Governance (porovnání proti `/aidd-project-architect` v1.1)

### 1.1 Gap analýza proti 8 pilířům AIDD v1.1

| Pilíř AIDD v1.1 | Současný stav v projektu | Hodnocení |
|---|---|---|
| **1. `AGENTS.md` jako Single Source of Truth + tenké ukazatele** | [AGENTS.md](../../AGENTS.md) existuje, ale má zastaralé verze (uvádí Electron 33, electron-vite 2, builder 25; v [package.json](../../package.json) jsou `42.2.0` / `5.0.0` / `26.8.1`). [CLAUDE.md](../../CLAUDE.md) není čistý tenký ukazatel; **chybí `.kilorules`**, `.cursorrules` a `.github/copilot-instructions.md`. | ❌ Nevyhovující |
| **2. Modulární Skills (Progressive Disclosure)** | Neexistuje `.agents/skills/` ani `.github/skills/`. Všechna pravidla jsou buď v monolitickém `AGENTS.md`, nebo v obecné [Strategicka_prirucka_AI_developmentu.md](../../Strategicka_prirucka_AI_developmentu.md). | ❌ Chybí |
| **3. Fail-Fast & Anti-Rationalization Guardrails** | Chybí `docs/CONSTRAINTS.md`. V kódu jsou `as any`, `@ts-ignore`, tiché fallbacky v `ScoreRenderer` a `SampleLibraryManager` fake stub. Linter je nefunkční (`LINT_EXIT=2`). | ❌ Chybí |
| **4. Dvouúrovňová autonomie (`guided` vs. `batch_run`)** | Nedefinováno. Chybí `batch-runner-protocol` a Dynamic Re-evaluation Gate. | ❌ Chybí |
| **5. Cross-platform & CI/CD od Day 1** | Chybí `.gitattributes` (`eol=lf`). Chybí `.github/workflows/ci.yml`. Existující [release.yml](../../.github/workflows/release.yml) má Node 18 a publikuje webové `dist/**` místo Electron výstupů. | ❌ Kritický deficit |
| **6. UI Layout Guard** | Chybí `ui-layout-guard-protocol`. Layout používá `calc(-5rem - 2cm)`, duplicitní selektory a nemá z-index stupnici ani automatizované kontroly. | ❌ Chybí |
| **7. In-App Diagnostika & Logger** | Chybí `src/utils/logger.ts` (ring buffer + cenzura API klíčů + Markdown export). V `src/` je **68 neřízených `console.*` volání**. | ❌ Chybí |
| **8. Spec-Driven (OpenSpec) & ADR + GitHub Issues** | **0 GitHub Issues**, **0 ADR** (`docs/adr/`), žádné `docs/specs/` ani `docs/proposals/`. Plány leží náhodně v `.cursor/plans/` a v neaktuálním `docs/TODO.md` / `docs/PROGRESS.md`. | ❌ Chybí |

### 1.2 Optimalizace AIDD pro duální workflow (Antigravity Gemini + VS Code / Kilo Code s levnějšími modely)

Levnější open-weights / čínské modely přes OpenRouter (např. DeepSeek, Qwen, GLM v Kilo Code) jsou výrazně citlivější na velikost kontextu a vágní zadání než frontier Gemini modely v Antigravity.

Doporučené rozdělení rolí a pojistek po zavedení AIDD v1.1:
- **Tenký ukazatel `.kilorules`:** Odkáže Kilo Code přímo na `./AGENTS.md` + `./docs/CONSTRAINTS.md` a vynutí čtení jen 1 relevantního skillu podle typu úkolu (Progressive Disclosure → šetří tokeny a brání zmatení modelu).
- **Antigravity (Gemini) = Architekt & Specifikátor:** Píše OpenSpec návrhy (`docs/proposals/` s pevnými Zod/TypeScript schématy), ADR, řeší složitou audio/DSP/grafickou architekturu a dělá závěrečné code review.
- **VS Code / Kilo Code (levnější OpenRouter modely) = Chirurgický exekutor:** Dostává atomické **GitHub Issues** s jasným vstupem/výstupem, seznamem 1–3 souborů a povinnou validační bránou (`typecheck` + `lint` + `test`).
- **Povinné automatické brzdy:** Funkční ESLint (`--max-warnings 0`), striktní `tsconfig`, Vitest testy a `docs/CONSTRAINTS.md` chrání repozitář před tichým obcházením typů (`as any`) nebo placeholder komentáři.

---

## 🔎 Pilíř 2: Forenzní verifikace `QA_ULTIMATE_REPORT.md` & GitHub stav

Kompletní řádek-po-řádku tabulka všech **17 položek** (`C1–C5`, `M1–M6`, `L1–L6`) a **7 nově objevených nálezů (`N1–N7`)** je uložena v souboru [2026-12-26-qa-issues-backlog.md](./2026-12-26-qa-issues-backlog.md).

**Souhrnné skóre verifikace:**
- **Z 17 nálezů v `docs/QA_ULTIMATE_REPORT.md`:** **17/17 stále existuje v kódu** (0 opraveno).
- **Nově objevené nálezy (`N1–N7`):**
  - `N1 (CRITICAL / Security)`: Path Traversal v `read-sample-file` & `list-sample-files` ([src/main/index.ts](../../src/main/index.ts#L45-L64)) — bez omezení adresáře lze přečíst jakýkoli soubor na PC.
  - `N2 (HIGH / DX)`: Chybějící ESLint konfigurace — `npm run lint` končí chybou `exit code 2`.
  - `N3 (HIGH / Functionality)`: [SampleLibraryManager.ts](../../src/services/sampleLibrary/SampleLibraryManager.ts#L99-L148) je 100% simulace (`setInterval`) bez reálného stahování a mazání.
  - `N4 (HIGH / Testing & CI)`: 0 testů v projektu, chybí CI workflow, [release.yml](../../.github/workflows/release.yml) používá Node 18 a balí `dist/**` místo Electronu.
  - `N5 (MEDIUM / Types)`: Další 2× `catch (err: any)` v [SampleManager.tsx](../../src/components/SampleManager/SampleManager.tsx#L38-L55) mimo seznam v QA reportu.
  - `N6 (MEDIUM / Git Hygiene)`: Větev `desktop/electron-migration` je 10 commitů před `main`, nikdy nebyl vytvořen PR, `vercel.json` má uncommitted diff a `docs/QA_ULTIMATE_REPORT.md` je untracked.
  - `N7 (LOW / Docs Drift)`: [ARCHITECTURE.md](../../ARCHITECTURE.md) popisuje strukturu `src/renderer/src/...`, která neexistuje.

---

## 🎹 Pilíř 3: Hloubková pitva současného kódu (Audio, MIDI, UI)

### 3.1 Proč sample-based piano v současném projektu nefunguje dobře (7 kořenových příčin)

Analýza [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts), [NativeSampleLoader.ts](../../src/services/audio/NativeSampleLoader.ts), [instrumentPresets.ts](../../src/config/instrumentPresets.ts) a [AudioContextManager.ts](../../src/services/audio/AudioContextManager.ts) odhalila, že problém není jen v latenci, ale v celém řetězci:

| # | Kořenová příčina | Kde v kódu | Slyšitelný dopad na hráče |
|---|---|---|---|
| **1** | **Samply jsou ořezané na 2,5 s bez loopu a bez fade-outu** | [instrumentPresets.ts](../../src/config/instrumentPresets.ts#L105-L108), [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts#L219) | Držená nota (nebo sustain pedál) se po 2,5 sekundách **náhle utne do ticha** místo přirozeného 8–20s doznívání klavírní struny. |
| **2** | **Okamžité stažení gainu na `0` při `noteOff` a re-triggeru** | [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts#L280-L286), [L377-L384](../../src/services/audio/SimpleSampler.ts#L377-L384) | **Digitální lupance (clicks/pops)** při každém uvolnění klávesy a nepřirozeně uťatý zvuk (chybí exponenciální damper release 80–250 ms). |
| **3** | **MP3 priming ticho + agresivní `trimStartSilence(0.01)`** | [NativeSampleLoader.ts](../../src/services/audio/NativeSampleLoader.ts#L59), [L183-L226](../../src/services/audio/NativeSampleLoader.ts#L183-L226) | MP3 formát přidává ~20–50 ms ticha na začátek. Práh `0.01` (`-40 dB`) buď **uřízne tichý nástup kladívka** u `Level1`, nebo při >50% ořezu tiše selže a nechá latenci netknutou. |
| **4** | **210 paralelních IPC čtení + dekódování MP3 při načtení** | [NativeSampleLoader.ts](../../src/services/audio/NativeSampleLoader.ts#L81-L162) | Přepnutí na Acoustic Piano spustí ~210 souběžných IPC volání + `decodeAudioData` v hlavním procesu/rendereru → zátěž paměti a trhání UI. |
| **5** | **Pouze 2 velocity vrstvy s ostrým skokem** | [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts#L84-L86), [usePianoStore.ts](../../src/stores/usePianoStore.ts#L18-L22) | Překročení hranice `velocity = 85` náhle přepne barvu tónu bez crossfadu; nelineární křivka `x^0.55` navíc posouvá normální hru rovnou k hranici. |
| **6** | **Řídké samplování (24 not) + naivní `playbackRate` pitch-shift** | [instrumentPresets.ts](../../src/config/instrumentPresets.ts#L121-L155) | Pitch-shift přes 3–5 půltónů posouvá formanty těla a zvuk kladívka („chipmunk / bláto“ efekt). A5 nemá Level1, A#5 nemá Level2. |
| **7** | **Žádný reverb / rezonance + přebuzený kompresor** | [SimpleSampler.ts](../../src/services/audio/SimpleSampler.ts#L39), [AudioContextManager.ts](../../src/services/audio/AudioContextManager.ts#L28-L33) | `masterGain = 1.8` tlačí suché samply do kompresoru `-12 dB / 4:1`, což při akordech způsobuje pumpování hlasitosti a ztrátu dynamiky. |

> **Závěr k audiu:** Opravovat ručně `SimpleSampler.ts` nad ořezanými MP3 soubory je slepá ulička. V prosinci 2026 existují nesrovnatelně lepší open-source enginy (**`sfizz` pro SFZ** a **SpessaSynth v4.4 pro SF2/SF3/DLS**), které řeší velocity crossfady, release křivky, disk-streaming, pedálovou rezonanci i DSP efekty nativně a bez clicks/pops.

### 3.2 MIDI subsystém & vstupy
- [MIDIManager.ts](../../src/services/midi/MIDIManager.ts) je postaven výhradně na Web MIDI API (s množstvím mrtvého Firefox/Safari kódu, který je v desktop-first aplikaci zbytečný).
- Chybí hotplug propojení na store (`M3`), podpora CC66 (sostenuto) a CC67 (una corda / soft pedal), podpora nahrávání/přehrávání `.mid` souborů, podpora QWERTY klávesnice a adaptace pro menší klaviatury (25/49/61 kláves).

### 3.3 UI, interaktivní klaviatura a notace — proč aplikace působí zastarale
- **Styling:** 18 samostatných `.css` souborů bez design tokenů, bez Tailwind CSS, s rozbitou mřížkou a hacky (`margin-bottom: calc(-5rem - 2cm)` v [src/App.css](../../src/App.css#L155), duplicitní definice `.top-section-wrapper`).
- **Klaviatura:** [PianoKeyboard.tsx](../../src/components/PianoKeyboard/PianoKeyboard.tsx) renderuje 88 plochých SVG `<rect>` prvků při každé změně `activeNotes` v Reactu — nevhodné pro 60–120 FPS efekty (falling notes, glow, částice, zobrazení velocity, prstokladu).
- **Notace:** [ScoreRenderer.ts](../../src/services/score/ScoreRenderer.ts) používá VexFlow `4.0.3`, zobrazuje pouze jeden statický takt (`whole note`) aktuálně držených not, pokaždé zahazuje celý SVG strom, a basový klíč má dokonce obrácené pozicování (basový nahoře, houslový dole v `L54-L55`).
- **Fragmentace:** `song-editor/` je úplně oddělená React aplikace se samostatným `package.json`, která data ukládá do `localStorage` odděleně od hlavní aplikace.

---

## 🚀 Pilíř 4: Technologický radar — Konec roku 2026 (Desktop-First)

Všechny níže uvedené technologie, verze a licence byly ověřeny v prosinci 2026 přes **Context7 MCP** a oficiální zdroje.

### 4.1 Desktop Runtime: Electron vs. Tauri 2 (pro Desktop-First Audio/MIDI)

| Kritérium | Electron (v42–v45, ověřeno Context7 `/electron/electron`) | Tauri 2.x (`v2.12.x`, ověřeno Context7 `/tauri-apps/tauri`) |
|---|---|---|
| **Paměť (idle)** | ~150–400 MB (Chromium + Node) | ~30–60 MB (systémový WebView2 / WebKitGTK) |
| **Velikost instalátoru** | ~90–150 MB (+ samply) | ~8–18 MB (+ samply) |
| **Audio & MIDI latence** | Web Audio API / AudioWorklet (~10–25 ms, vliv V8 GC) nebo C++/Rust N-API addon | **Nativní Rust real-time vlákno** (`cpal` WASAPI/ASIO/PipeWire + `midir` → **< 5–10 ms**, nulový GC) |
| **SFZ / gigabajtové knihovny** | Složitý `node-gyp`/`napi-rs` bridge pro `sfizz` | Přímý Rust backend + `sfizz` (real-time **disk-streaming** WAV/FLAC z SSD) |
| **Konzistence WebGPU / WebCodecs** | **Výhoda Electronu:** Garantovaná totožná verze Chromium na Windows i Linuxu (WebGPU, WebCodecs, WebHID fungují stejně). | Windows (WebView2/Chromium) je skvělý; **Linux používá WebKitGTK**, kde WebGPU/WebCodecs/WebMIDI mají omezení oproti Chromium. |
| **Náročnost pro AI agenty (Antigravity + Kilo Code)** | 100% TypeScript → velmi rychlý vývoj i s levnějšími modely v Kilo Code. | Vyžaduje **Rust + TypeScript** → Gemini v Antigravity zvládá Rust skvěle, ale levnější modely v Kilo Code mívají s Rust borrow-checkerem a FFI vyšší chybovost (vyžaduje oddělení: Rust backend = Gemini, TS frontend = Kilo Code). |

### 4.2 Audio Enginy & Architektura definice zvuků (2026, volné licence)

Pro profesionální a rozšiřitelný zvuk piana i dalších nástrojů v roce 2026 dávají smysl **3 vzájemně kombinovatelné vrstvy** za jednotným rozhraním `AudioEngine`:

1. **SFZ Engine pro realistická akustická piana (`sfizz`, licence BSD-2-Clause):**
   - Zlatý open-source standard pro multi-velocity, round-robin, release triggers, pedálovou rezonanci a **disk-streaming**.
   - **Volně licencované špičkové piano knihovny:**
     - **Salamander Grand Piano V3** (Yamaha C5, až 16 velocity vrstev, CC-BY 3.0)
     - **Splendid Grand Piano** (Steinway, FLAC SFZ, Public Domain)
     - **Piano in 162** (Steinway Model B, 5 dynamických vrstev + 2 RR + pedály, zdarma pro SFZ — *licenci nutno ověřit pro redistribuci; doporučeno stahovat on-demand v Sample Manageru*)
2. **SF2 / SF3 / DLS Engine pro desítky dalších nástrojů (E-Piano, varhany, smyčce, syntezátory):**
   - **V TypeScript/WebAudio:** **SpessaSynth (`spessasynth_lib` v4.4.x + `spessasynth_core`, Apache-2.0)** — ověřeno přes Context7 `/spessasus/spessasynth_lib`. Podporuje komprimované **SF3** (Ogg Vorbis — 10× menší než SF2), AudioWorklet, modulátory i XG/GS efekty.
   - **V Rustu (Tauri / N-API):** **`rustysynth` (MIT)** nebo **`oxisynth` (LGPL-2.1)** — pure Rust SF2 syntetizéry bez C závislostí.
   - **Rychlý plug-and-play WebAudio doplněk:** **`smplr` (MIT)** s vestavěným `SplendidGrandPiano` (Public Domain samply).
3. **Vlastní definice různých typů zvuků (Sound Preset & DSP Architecture):**
   - Místo hardcoded `if (type === 'dx7')` navrhnout **deklarativní JSON/Zod definici presetu** (`SoundPresetSchema`):
     - **Zdrojové vrstvy (Multi-Layering):** až 2–3 vrstvy současně (např. *Layer A: Salamander Grand SFZ* + *Layer B: Warm Pad SF3/Synth* se samostatným volume, transpose, velocity rozsahem a pan).
     - **Syntéza (DSP):** V WebAudio přes vlastní `AudioWorklet` nebo **Faust → WASM**; v Rustu přes **`fundsp` (MIT/Apache-2.0)**.
     - **FX řetězec per preset:** *Convolution Reverb* (CC0 impulse responses), *3-band EQ*, *Stereo Chorus/Phaser*, *Soft Limiter*, *Nastavitelná MIDI velocity křivka*.

### 4.3 Frontend, Grafika (60–120 FPS) a Notace (2026)

| Vrstva | Doporučení (konec 2026) | Ověřená verze & Licence | Proč |
|---|---|---|---|
| **UI & Styling** | **React 19 + TypeScript 5.x + Tailwind CSS v4 + Radix/Shadcn UI** | Context7: Tailwind v4 (`@tailwindcss/vite`), Zustand `v5.0.x` (MIT), Zod (MIT) | Okamžitý skok do moderního „audio studio / DAW“ vzhledu (tmavý motiv, design tokeny, čistý layout bez CSS hacků). |
| **Falling Notes & Klaviatura (60–120 FPS)** | **PixiJS v8 (WebGPU + WebGL fallback)** nebo **Three.js / React Three Fiber** | MIT (Context7 `/pixijs/pixi-react` v8.0.5) | Tisíce plynulých padajících not, real-time bloom/glow shadery na stisknutých klávesách, částicové efekty bez zatížení React DOMu. |
| **Hudební notace** | **VexFlow 5.x** (live noty/akordy) + **OpenSheetMusicDisplay (OSMD) 3.x** (celé MusicXML skladby s kurzorem) | Context7: VexFlow `5.12.0` (MIT), OSMD `3.0.0` (BSD-3) | OSMD umí načíst celé `.musicxml` soubory, zobrazit standardní klavírní dvoj-osnovu a posouvat kurzor synchronně s hraním. |
| **MIDI soubory & Teorie** | **`@tonejs/midi`** (MIT) + **`@tonaljs/tonal`** (MIT) | MIT | Čtení, úprava a zápis `.mid` nahrávek + harmonická analýza. |
| **Testy & Kvalita** | **Vitest** + **Playwright** + **ESLint 9 (flat config)** / **Biome** | MIT | Rychlá verifikace pro `batch_run` i Kilo Code. |

### 4.4 AI funkce přes OpenRouter (Architektura & Use-Cases 2026)

**Bezpečná Desktop-First architektura pro OpenRouter:**
- **SDK:** Standardní `openai` TypeScript SDK s `baseURL: 'https://openrouter.ai/api/v1'` (nebo přímý fetch v Rust/Main procesu). **Nikdy** neposílat API klíč v rendereru — volání směrovat přes IPC z Main/Rust procesu.
- **Uložení API klíče:** V Electronu nativní **`safeStorage`** (šifrování přes Windows DPAPI / Linux libsecret — ověřeno Context7); v Tauri 2 crate **`keyring`** (OS Credential Manager).
- **Spolehlivé strukturované výstupy:** `response_format: { type: 'json_schema', strict: true }` validované přes **Zod** + OpenRouter **Response Healing** plugin pro levnější modely.
- **Chytré modelové profily:** Rychlé/levné modely pro okamžité hudební tipy, frontier reasoning modely pro hloubkovou analýzu MIDI výkonu, plus volitelný lokální fallback (**Ollama / LM Studio**).

**5 konkrétních AI funkcí s reálnou hodnotou pro solo pianistu:**
1. **AI Piano Coach (Analýza MIDI nahrávky):** Deterministické metriky (tempo, velocity L/R, přesnost akordů) → kompaktní JSON do OpenRouter → konkrétní zpětná vazba a 2 cílená cvičení.
2. **AI Generátor cvičení a akordových progresí:** Přirozený jazyk → Structured Output JSON not → okamžité přehrání, Falling Notes i notová osnova.
3. **AI Prstoklad & Adaptace skladeb (Hybrid):** Algoritmické DP jádro (`pianoplayer` přístup) + LLM vysvětlení obtížných pasáží a podkládání palce.
4. **AI Sound Designer:** Přirozený jazyk → validovaný JSON preset (výběr vrstvy, EQ, reverb, velocity křivka).
5. **Kontextový učitel hudební teorie:** Reaguje na právě zahrané akordy — vysvětlí harmonickou funkci, voice-leading a podsvítí stupnice pro improvizaci.

---

## 🎮 Pilíř 5: Studie proveditelnosti vs. PianoGlow (Solo Only, 100% Open-Source)

**Verdikt:** **ANO — prakticky 100 % solo funkcí aplikace PianoGlow lze postavit z volně licencovaných (MIT / Apache-2.0 / BSD / CC0) knihoven.**

| Funkce PianoGlow (Solo) | Současná Harmonia | Proveditelnost v OSS | Konkrétní volně licencované knihovny & přístup | Orientační náročnost |
|---|---|---|---|---|
| **Falling Notes (Synthesia styl) + Wait Mode** | ❌ Neexistuje | 🟢 **Vysoká** | **PixiJS v8** (MIT, WebGPU/WebGL) + **`@tonejs/midi`** (MIT). Reference: `ekkx/notefall`. | Střední (2–3 týdny) |
| **Glow / Flare osvětlení, částice, vizuální témata & 10 presetů** | ❌ Ploché SVG | 🟢 **Vysoká** | **PixiJS v8** + `pixi-filters` (MIT) + vlastní GLSL/WGSL particle emitter + Zustand presety. | Střední (1–2 týdny) |
| **Špičkový zvuk piana + různé nástroje a efekty** | 🟡 Rozbitý sampler + SpessaSynth | 🟢 **Vysoká** | **`sfizz`** (BSD-2) + **Salamander / Splendid Grand** (CC-BY/PD) + **SpessaSynth v4.4** (Apache-2.0) + JSON preset/FX engine. | Střední–Vyšší (2–4 týdny) |
| **MIDI (USB / Bluetooth) + Hotplug + všechny 3 pedály** | 🟡 Základní WebMIDI bez hotplugu | 🟢 **Vysoká** | Nativní **`midir`** (MIT) nebo Web MIDI API v Electronu + auto-reconnect + CC64/66/67. | Nízká (3–5 dní) |
| **QWERTY piano + Analogové klávesnice (Wooting)** | ❌ Neexistuje | 🟢 **Vysoká** | Vlastní `keyboardMapping` + **`AnalogSense/JavaScript-SDK`** / **`analogkeys`** (MIT, WebHID). | Nízká–Střední (1 týden) |
| **Adaptace skladeb na menší klaviatury (25/49/61 kláves)** | ❌ Neexistuje | 🟢 **Vysoká** | Algoritmický MIDI oktávový folding / voice-range mapper + volitelné zjednodušení přes OpenRouter. | Nízká–Střední (1 týden) |
| **Tréninkové režimy (intervaly, sluch, rytmus, čtení not)** | 🟡 Jen zobrazení akordu a 1 taktu | 🟢 **Vysoká** | **`@tonaljs/tonal`** (MIT) + **VexFlow 5** (MIT) / **OSMD 3** (BSD-3) + herní stavový automat. | Střední (2–3 týdny) |
| **AI Prstoklad (Fingering)** | ❌ Neexistuje | 🟡 **Střední** | Optimalizační DP algoritmus inspirovaný **`pianoplayer`** (MIT) + AI vysvětlení přes OpenRouter. | Střední (1–2 týdny) |
| **Nahrávání MIDI & Export videa z hraní** | ❌ Neexistuje | 🟢 **Vysoká** | **`@tonejs/midi`** (MIT) + offline render přes **WebCodecs (`VideoEncoder`) + `OffscreenCanvas`**. | Střední (1–2 týdny) |
| **Volitelný overlay webkamery** | ❌ Neexistuje | 🟢 **Vysoká** | Nativní WebRTC `getUserMedia({ video: true })` jako overlay vrstva. | Nízká (2–3 dny) |
| **3D Mazlíčci / dekorace** | ❌ Neexistuje | 🟡 **Střední** | **Three.js / React Three Fiber** (MIT) + CC0 `.glb` modely *(nízká priorita)*. | Nízká priorita |

---

## 🧭 Pilíř 6: Strategické varianty & Rozhodovací matice

| Dimenze | Varianta A: Evoluční refaktoring (Electron) | Varianta B: Tauri 2 + Rust Audio/MIDI | Varianta C: Čistý Electron Modern Rewrite |
|---|---|---|---|
| **Základní myšlenka** | Postupně opravit `C1–C5`, rozbít `SoundFontEngine`, přepsat CSS na Tailwind v4 a přidat PixiJS. | Nová čistá architektura: **Tauri 2 (Rust)** pro `cpal` + `midir` + `sfizz`/`rustysynth`/`fundsp` + **React 19 + Tailwind v4 + PixiJS v8**. | Zachovat **Electron (Chromium)** s `sandbox: true` + `safeStorage`, kompletně nahradit audio (SpessaSynth v4.4 SF3 + volitelně native `sfizz`) a přepsat UI na **React 19 + Tailwind v4 + PixiJS v8**. |
| **Kvalita piana & latence** | ⭐⭐⭐ Dobrá (WebAudio ~15–20 ms) | ⭐⭐⭐⭐⭐ **Špičková** (WASAPI/ASIO/PipeWire < 8 ms, SFZ disk-streaming) | ⭐⭐⭐⭐ Velmi dobrá (SpessaSynth SF3 + AudioWorklet, možnost N-API `sfizz`) |
| **Vizuály & Video Export (Win + Linux)** | ⭐⭐⭐⭐ Konzistentní Chromium | ⭐⭐⭐ Windows skvělé; Linux WebKitGTK má limity pro WebGPU/WebCodecs | ⭐⭐⭐⭐⭐ **Plně konzistentní** Chromium na Windows i Linuxu |
| **Vhodnost pro Antigravity + Kilo Code** | ⭐⭐⭐⭐⭐ 100% TypeScript | ⭐⭐⭐ Rust backend vyžaduje Gemini; TS frontend zvládne Kilo Code | ⭐⭐⭐⭐⭐ **Ideální** — 100% TypeScript, snadná delegace do Kilo Code |
| **Technický dluh** | 🟡 Část starých kompromisů zůstane | 🟢 Nulový — čistý start dle AIDD v1.1 | 🟢 Velmi nízký |

### Doporučené pořadí kroků
1. **Nejprve Pilíř 1 (AIDD v1.1 Governance)** — sjednocení pravidel, `.kilorules`, modulárních skills, `docs/CONSTRAINTS.md`, CI a přechod na GitHub Issues + OpenSpec.
2. **Rozhodnutí o cílové architektuře (`ADR-0001`)** — výběr mezi Variantou B (Tauri 2 + Rust) a Variantou C (Čistý Electron Modern Rewrite).
3. **Realizace samotné aplikace** řízená přes OpenSpec návrhy (Antigravity) a atomické GitHub Issues (Antigravity + Kilo Code).

---

## 📎 Související dokumenty

- [2026-12-26-qa-issues-backlog.md](./2026-12-26-qa-issues-backlog.md) — Forenzní matice 17 QA nálezů + 7 nových nálezů.
- [2026-06-04-qa-ultimate-report.md](./2026-06-04-qa-ultimate-report.md) — Původní QA report z 2026-06-04.
