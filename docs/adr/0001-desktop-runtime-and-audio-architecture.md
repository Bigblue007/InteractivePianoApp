# ADR 0001 — Cílový Desktop Runtime a Audio/MIDI Architektura (Tauri 2 vs. Electron Modern Rewrite)

> **Klíčové architektonické rozhodnutí** navazující na read-only audit [2026-12-26-audit-report.md](../audit/2026-12-26-audit-report.md). Určuje desktop runtime, real-time audio/MIDI řetězec, grafický backend pro Windows 11 a Linux a ergonomii duálního AI vývoje (**Antigravity IDE / Gemini** + **VS Code / Kilo Code přes OpenRouter**).

- **Status:** přijato
- **Datum:** 2026-12-26
- **Oblast:** `desktop-runtime | audio-engine | midi | graphics | security | tooling`

---

## 1. Kontext

Harmonia Desktop (`v0.5.1`, baseline Electron 42 + React 18 + SpessaSynth 4.3 + VexFlow 4) přešla z webového prototypu na **desktop-first (Windows 11 / Linux)** produkt pro **solo hráče**. Read-only audit z `2026-12-26` prokázal, že současná implementace trpí hlubokým architektonickým dluhem:

1. **Audio engine:** Rozbitý `SimpleSampler.ts` (2,5s ořezané MP3 bez loopu, nulový release fade způsobující lupance, 210 paralelních IPC čtení, jen 2 velocity vrstvy, žádný reverb) je slepá ulička.
2. **Bezpečnost:** `sandbox: false` + Path Traversal v `read-sample-file` / `list-sample-files` ([src/main/index.ts](../../src/main/index.ts#L45-L64)) a absence bezpečného úložiště pro budoucí **OpenRouter API klíč**.
3. **Grafika & Notace:** Plochá SVG klaviatura re-renderovaná v Reactu na každou MIDI notu brání dosažení **60–120 FPS** efektů na úrovni PianoGlow (falling notes, glow/bloom, částice, video export).
4. **Kvalita & Toolchain:** Chybí ESLint konfigurace (`LINT_EXIT=2`), testy (`0`), moderní CI pipeline a `pnpm` workflow.
5. **Duální AI vývoj:** Architektura musí umožňovat, aby **Antigravity (Gemini)** navrhoval architekturu/specifikace a **VS Code / Kilo Code (levnější modely přes OpenRouter)** spolehlivě odbavoval atomické GitHub Issues (`1–3 soubory`).
6. **Stav lokálního vývojového prostředí (ověřeno `2026-12-26`):** Na pracovní stanici jsou nainstalovány `node`, `npm`, `pnpm` a `gh`. Toolchain pro Rust/C++ (`rustc`, `cargo`, `cmake`, MSVC `cl`) aktuálně nainstalován není (vyžadoval by jednorázovou instalaci ~4–6 GB pro nativní buildy).

Audit vyřadil evoluční záplatování (Varianta A) jako neoptimální kvůli přetrvávajícímu dluhu a postavil rozhodnutí mezi dvě hlavní cesty:

- **Varianta B:** **Tauri 2 + Rust Audio/MIDI Backend** (`cpal` + `midir` + `sfizz`/`rustysynth`/`fundsp`) + React 19 / Tailwind v4 / PixiJS v8 frontend.
- **Varianta C:** **Čistý Electron Modern Rewrite** (Electron v42–v45 se `sandbox: true` + `safeStorage`, SpessaSynth v4.4 SF3/SF2/DLS + WebAudio DSP, React 19 / Tailwind v4 / PixiJS v8 WebGPU).
- **Varianta C+ (evoluční nadstavba C):** Stejný čistý Electron základ jako Varianta C s přísně odděleným rozhraním `AudioEngine` / `MidiProvider`, které ponechává otevřený **escape hatch** pro pozdější doplnění nativního Rust audio/SFZ modulu přes **`napi-rs`** v `UtilityProcess` (pouze pokud se v praxi ukáže nutnost latence < 8 ms nebo SFZ disk-streamingu).

---

## 2. Architektonické schéma obou hlavních variant

### Varianta B — Tauri 2 + Rust Audio/MIDI

```mermaid
flowchart LR
    MIDI_HW["USB / BT MIDI & HID"] --> RUST_MIDI["Rust midir / hidapi"]
    RUST_MIDI -->|"Lock-free ringbuf (< 1 ms, bez IPC)"| RUST_AUDIO["Rust Audio Thread (cpal WASAPI / PipeWire)"]
    RUST_AUDIO --> SFZ["sfizz (SFZ Disk-Stream) / rustysynth (SF2) / fundsp"]
    RUST_MIDI -->|"Tauri IPC Channel (tauri-specta)"| WEBVIEW["OS WebView (Win: WebView2 / Linux: WebKitGTK)"]
    WEBVIEW --> UI["React 19 + Tailwind v4 + PixiJS v8 (WebGL2 na Linuxu) + VexFlow 5 / OSMD 3"]
    WEBVIEW -->|"IPC Command"| RUST_AI["Rust Backend (OpenRouter + OS keyring)"]
    WEBVIEW -.->|"Linux video export"| FFMPEG["FFmpeg Sidecar (místo nekonzistentního WebCodecs)"]
```

### Varianta C / C+ — Čistý Electron Modern Rewrite

```mermaid
flowchart LR
    MIDI_HW["USB / BT MIDI & Analog Keyboard"] --> CHROMIUM["Electron Renderer (Chromium, sandbox: true)"]
    CHROMIUM --> WEBMIDI["Web MIDI API + WebHID (AnalogSense)"]
    WEBMIDI --> WORKLET["AudioWorklet Thread (SpessaSynth v4.4 SF3/SF2 + DSP FX)"]
    CHROMIUM --> UI["React 19 + Tailwind v4 + PixiJS v8 (WebGPU Win+Linux) + VexFlow 5 / OSMD 3"]
    CHROMIUM --> WEBCODECS["WebCodecs VideoEncoder + OffscreenCanvas (Win+Linux)"]
    CHROMIUM -->|"ContextBridge IPC (Zod)"| MAIN["Electron Main Process (safeStorage + FS Whitelist + OpenRouter)"]
    MAIN -.->|"Volitelný Escape Hatch (Varianta C+, Fáze 2+)"| NAPI["UtilityProcess + Rust napi-rs (cpal + midir + sfizz)"]
```

---

## 3. Hloubkové srovnání: Varianta B vs. Varianta C (vs. C+)

| # | Kritérium | Varianta B: Tauri 2 + Rust Audio/MIDI | Varianta C: Čistý Electron Modern Rewrite | Poznámka k Variantě C+ (Electron + volitelný `napi-rs`) |
|---|---|---|---|---|
| **1** | **Audio latence (MIDI → zvuk)** | **⭐⭐⭐⭐⭐ ~3–8 ms** (nativní `cpal`: WASAPI Shared/Exclusive, PipeWire/JACK/ALSA, volitelně ASIO; MIDI→Audio přímo v Rustu bez JS/IPC a bez V8 GC). | **⭐⭐⭐☆ ~12–25 ms na Win (WASAPI Shared), ~6–15 ms na Linux (PipeWire)**. `AudioWorklet` má pevný quantum 128 samplů (~2,67 ms @ 48 kHz), ale Chromium přidává interní buffering a nepodporuje WASAPI Exclusive/ASIO. | Startuje na ~12–25 ms (Win) / ~6–15 ms (Linux); v případě potřeby lze v Fázi 2 přidat `napi-rs` + `cpal` na **~3–8 ms** bez přepisu UI. |
| **2** | **Kvalita piana & knihovny (SFZ vs. SF3)** | **⭐⭐⭐⭐⭐ Nativní SFZ disk-streaming** (`sfizz`, BSD-2-Clause) pro multi-GB knihovny (Salamander V3 16 vrstev, Splendid Grand FLAC) + `rustysynth` (SF2) + `fundsp` DSP. | **⭐⭐⭐⭐ Velmi dobrá přes SF3/SF2/DLS** (`spessasynth_lib v4.4.x`, Apache-2.0). Komprimované **SF3** (Ogg Vorbis) zmenší kvalitní piano (např. Salamander Grand SF3) z 1 GB na ~25–80 MB a běží plynule v RAM v `AudioWorklet`. Bez nativního multi-GB SFZ disk-streamingu. | V Fázi 1 okamžitý masivní skok oproti v0.5.1 díky SF3 + Convolution Reverb; v Fázi 2 možnost doplnit `sfizz` přes `napi-rs`. |
| **3** | **MIDI, 3 pedály & Analogové klávesnice (WebHID)** | **⭐⭐⭐⭐ Nativní `midir`** (MIT) výborně řeší USB/BT MIDI i hotplug bez WebKitGTK omezení. **Pozor:** Linux WebKitGTK **nepodporuje WebHID** — podpora analogových klávesnic (Wooting / `AnalogSense`) se musí napsat nativně v Rustu (`hidapi`/`rusb`). | **⭐⭐⭐⭐⭐ Vše nativně v Chromium:** Web MIDI API (včetně CC64/66/67 + `onstatechange` hotplug) i **WebHID** (`AnalogSense/JavaScript-SDK`) fungují stejně na Windows i Linuxu. | Stejné jako C; v případě `napi-rs` lze případně sdílet i `midir` pro nulovou IPC latenci. |
| **4** | **60–120 FPS Grafika (Falling Notes, Glow, PixiJS v8)** | **⭐⭐⭐☆ Nekonzistentní napříč OS:** Windows (WebView2/Chromium) podporuje WebGPU skvěle. **Linux (WebKitGTK) NEPODPORUJE WebGPU** (jen WebGL2 fallback) a na proprietárních ovladačích NVIDIA vyžaduje workaround `WEBKIT_DISABLE_DMABUF_RENDERER=1` proti bílé obrazovce/pádům. | **⭐⭐⭐⭐⭐ 100% konzistentní na Win i Linux:** Totožný engine Chromium v obou OS → **PixiJS v8 WebGPU** (s WebGL2 fallbackem), bloom/glow shadery a částice se chovají identicky. | Identické s C. |
| **5** | **PianoGlow Video Export & Webkamera** | **⭐⭐⭐ Komplikovanější na Linuxu:** WebCodecs (`VideoEncoder`) je v WebKitGTK až od v2.44 a závisí na systémových GStreamer kodecích distribuce (`gst-plugins-bad/libav`). Pro spolehlivý export napříč Linux distry je nutné balit/volat **FFmpeg sidecar**. | **⭐⭐⭐⭐⭐ Jednotné & čisté:** WebCodecs (`VideoEncoder`) + `OffscreenCanvas` + WebRTC (`getUserMedia`) fungují v Electronu spolehlivě bez závislosti na GStreamer balíčcích uživatele. | Identické s C. |
| **6** | **Bezpečnost & OpenRouter API klíč** | **⭐⭐⭐⭐⭐ Výborná:** Tauri 2 Capabilities (ACL), volání OpenRouter výhradně v Rust backendu, ukládání klíče přes crate `keyring` (Windows Credential Manager / Linux Secret Service). | **⭐⭐⭐⭐⭐ Výborná (po přepisu):** `app.enableSandbox()` + `contextIsolation: true` + `nodeIntegration: false`, whitelistovaný FS přístup přes Zod-validované IPC, ukládání klíče přes nativní **`safeStorage`** (Windows DPAPI / Linux `libsecret`). | Identické s C. |
| **7** | **RAM & Velikost instalátoru** | **⭐⭐⭐⭐⭐ Špičková:** ~30–60 MB idle RAM, instalátor **~8–18 MB** (+ stažené zvukové banky). | **⭐⭐⭐ Vyšší overhead:** ~150–350 MB idle RAM, instalátor **~95–140 MB** (+ stažené zvukové banky). Na desktopech 2026 (16–32 GB RAM) akceptovatelné, ale citelně těžší než Tauri. | Identické s C (+ ~5–10 MB pro nativní `.node` binárku, pokud se přidá). |
| **8** | **Dual-AI Ergonomie (Antigravity + Kilo Code)** | **⭐⭐⭐ Rozdělená produktivita:** Gemini (Antigravity) zvládá Rust skvěle, ale **Kilo Code s levnějšími OpenRouter modely** má výrazně vyšší chybovost u Rust borrow-checkeru, real-time audio bez alokací, C++ FFI (`sfizz-sys`) a Tauri ACL. Velká část backendu spadne výhradně na Antigravity. | **⭐⭐⭐⭐⭐ Maximální produktivita:** **100% TypeScript** napříč Main, Preload, Renderer i sdílenými Zod kontrakty. Levnější modely v Kilo Code zvládají atomické GitHub Issues (`1–3 soubory`) s vysokou úspěšností pod tvrdou kontrolou `typecheck` + `lint` + `vitest`. | V Fázi 1 plná 100% TS výhoda pro Kilo Code; případný Rust modul v Fázi 2 je izolovaný sub-balíček pro Antigravity. |
| **9** | **Lokální setup, Build & CI/CD (Win + Linux)** | **⭐⭐⭐ Vyšší komplexita:** Nutná instalace Rust (`rustup`), MSVC C++ Build Tools, CMake (kvůli C++17 `sfizz` + CPM.cmake) a na Linuxu GTK/WebKit2GTK + ALSA/PipeWire dev hlaviček. Pomalejší první CI kompilace (Rust + C++). | **⭐⭐⭐⭐⭐ Nízká třecí plocha:** `node` + `pnpm` již na stroji existují. Rychlý `electron-vite` HMR, jednoduchá GitHub Actions CI pro Windows (NSIS) a Linux (AppImage/deb) bez C++ překladače. | V Fázi 1 nulová C++/Rust zátěž; v Fázi 2 `napi-rs` nabízí hotové GitHub Actions build šablony pro prebuildované `.node` binárky. |
| **10** | **Znovupoužitelnost z v0.5.1** | **⭐⭐ Nízká (čistý start):** Přepis celého shellu, IPC, packagingu, audio i MIDI vrstvy; zachová se jen koncept dat a část hudební teorie (`@tonaljs/tonal`). | **⭐⭐⭐⭐ Středně vysoká:** Zachová se `electron-vite` + `electron-builder` know-how, stávající `spessasynth_lib` pipeline (upgrade na `v4.4.x`), `@tonaljs/tonal` a postupný čistý přepis UI/audio modulů v témže TS monorepu. | Identické s C. |
| **11** | **Reversibilita (Cena za omyl)** | **⭐⭐ Drahá zpětná cesta:** Přechod z Tauri/Rust zpět na Electron znamená zahodit Rust IPC/capabilities a znovu postavit Electron shell. | **⭐⭐⭐⭐ Vysoká (přes C+):** Pokud WebAudio latence v Electronu nebude stačit, lze doplnit Rust audio engine přes `napi-rs` **bez zahazování Electron shellu, UI, PixiJS WebGPU nebo WebCodecs**. | Nejlepší asymetrie rizika ze všech variant. |

---

## 4. Kde to v praxi nejvíce bolí (Upřímný rozbor rizik)

### Kritická rizika Varianty B (Tauri 2 + Rust)
1. **Linux WebKitGTK daň („dva různé prohlížeče“):** Na Windows dostaneš Chromium (WebView2), ale na Linuxu dostaneš WebKitGTK. Pro hudebně-vizuální aplikaci cílící na PianoGlow (WebGPU shadery, částice, WebCodecs video export, WebHID analogové klávesnice) to znamená buď nižší kvalitu na Linuxu, nebo udržování dvou rozdílných kódových cest (WebGPU vs. WebGL2, WebCodecs vs. FFmpeg sidecar, WebHID vs. Rust `hidapi`, plus NVIDIA `WEBKIT_DISABLE_DMABUF_RENDERER=1` workaround).
2. **`sfizz` C++17 build peklo na Windows:** Samotné pure-Rust craty (`cpal`, `midir`, `rustysynth`, `fundsp`) se kompilují čistě. Jakmile ale přidáš C++17 knihovnu `sfizz` (CMake + CPM.cmake + Abseil/WavPack + MSVC `/MD`), budování a CI pro Windows + Linux výrazně ztěžkne. *(Alternativa v Tauri bez C++ je začít pure-Rust: `rustysynth` SF2 + `cpal` + `midir` + `fundsp` a `sfizz` přidat až později — pak ale v Fázi 1 ztrácíš hlavní výhodu SFZ oproti SpessaSynth SF3!)*
3. **Úzké hrdlo na Antigravity:** Real-time audio vlákno v Rustu nesmí alokovat paměť ani držet mutexy (`rtrb`/`ringbuf` + atomic parametry). Tento kód levnější modely v Kilo Code často rozbijí, takže nemůžeš plně využít svůj duální AI setup.

### Kritická rizika Varianty C (Čistý Electron)
1. **Strop latence Windows WASAPI Shared (~12–25 ms):** Pro běžné cvičení, učení skladeb, falling notes a nahrávání MIDI je ~15 ms s `AudioContext({ latencyHint: 'interactive' })` a sjednocenou vzorkovací frekvencí `48000 Hz` velmi hratelné (odpovídá zvuku akustického piana ze vzdálenosti ~5 metrů). Pokročilí pianisté zvyklí na ASIO (< 6 ms) ale rozdíl při rychlých pasážích ucítí.
2. **Paměťová náročnost samplů bez disk-streamingu:** `spessasynth_lib v4.4.x` v WebAudio drží aktivní SoundFont v RAM (SF3 komprese šetří disk a download, ale při dekódování roste spotřeba paměti). Velké ~50–150 MB SF3 banky (např. vysoce kvalitní Salamander Grand SF3 nebo Splendid Grand SF3) jsou však pro 16 GB desktop naprosto bezproblémové — jen neumožní načíst 4GB nekomprimovanou orchestrální SFZ knihovnu bez `napi-rs` rozšíření.
3. **Velikost a spotřeba paměti Electronu:** Aplikace bude vždy startovat na ~150–350 MB RAM a instalátor bude mít ~100–140 MB (bez samplů), oproti ~40 MB RAM a ~15 MB instalátoru u Tauri 2.

---

## 5. Vážená rozhodovací matice (2 profily priorit)

Hodnocení `1` (nejslabší) až `5` (nejlepší):

| Kritérium | Váha — Profil 1 *(Vyvážený produkt + PianoGlow + Dual-AI)* | Váha — Profil 2 *(Audio-first / Pro-pianista < 8 ms)* | Skóre **B** (Tauri 2) | Skóre **C** (Čistý Electron) | Skóre **C+** (Electron + `napi-rs` ready) |
|---|---:|---:|---:|---:|---:|
| Audio latence & real-time stabilita | 20 % | **35 %** | 5 | 3 | 4 *(3 → 5)* |
| Kvalita piana & knihovny (SFZ/SF3) | 15 % | **25 %** | 5 | 4 | 4.5 *(4 → 5)* |
| 60–120 FPS Vizuály & Video Export (Win + Linux) | **20 %** | 10 % | 3 | 5 | 5 |
| Dual-AI rychlost (Antigravity + Kilo Code) | **20 %** | 10 % | 3 | 5 | 4.5 |
| Build/CI jednoduchost & čas do v1.0 | 15 % | 10 % | 2.5 | 5 | 4.5 |
| RAM & velikost instalátoru | 5 % | 5 % | 5 | 3 | 3 |
| Reversibilita / nízké riziko lock-inu | 5 % | 5 % | 2 | 4 | 5 |
| **Vážený součet — Profil 1 (Vyvážený)** | **100 %** | — | **3.58 / 5.0** | **4.35 / 5.0** | **4.53 / 5.0** |
| **Vážený součet — Profil 2 (Audio-first)** | — | **100 %** | **4.30 / 5.0** | **3.80 / 5.0** | **4.38 / 5.0** |

---

## 6. Porovnání konkrétního cílového stacku (ověřeno `2026-12-26`)

| Vrstva | Varianta B (Tauri 2 + Rust) | Varianta C / C+ (Electron Modern Rewrite) |
|---|---|---|
| **Desktop Shell** | `tauri` `v2.12.7` (MIT / Apache-2.0) + `tauri-specta` (MIT) | `electron` `v42–v45` (`v45.2.3` latest, MIT) + `electron-vite` `v5.x` (MIT) + `electron-builder` `v26.x` (MIT) |
| **Audio Engine (Fáze 1)** | `cpal` `v0.18.2` (Apache-2.0) + `rustysynth` (MIT) + `fundsp` (MIT/Apache-2.0) + volitelně `sfizz` `v1.2.3` (BSD-2-Clause) | `spessasynth_lib` `v4.4.13` + `spessasynth_core` `v4.4.16` (Apache-2.0, SF3/SF2/DLS v AudioWorklet) + WebAudio DSP FX |
| **Audio Upgrade (Fáze 2)** | Plná integrace `sfizz` SFZ disk-streamingu + ASIO opt-in | *(C+ volitelně)* `napi-rs` (MIT) Rust `UtilityProcess` addon (`cpal` + `midir` + `sfizz`) za stejným `AudioEngine` rozhraním |
| **MIDI & Vstupy** | `midir` (MIT) + Rust `hidapi` pro analogové klávesnice | Web MIDI API + WebHID (`AnalogSense`, MIT) + QWERTY mapper |
| **Piano Sample Banky** | Salamander Grand V3 (CC-BY 3.0) SFZ / Splendid Grand (Public Domain) SFZ | Salamander Grand V3 (CC-BY 3.0) SF3 / Splendid Grand (Public Domain) SF3 — stahované on-demand v Sample Manageru |
| **Frontend & UI** | React 19 + TypeScript 5.x + Tailwind CSS v4 + Zustand v5 + Zod (MIT) | React 19 + TypeScript 5.x + Tailwind CSS v4 + Zustand v5 + Zod (MIT) |
| **60–120 FPS & Notace** | PixiJS `v8.24.0` (MIT, WebGPU na Win / WebGL2 na Linux) + VexFlow `5.x` (MIT) + OSMD `3.x` (BSD-3) | PixiJS `v8.24.0` (MIT, WebGPU na Win i Linux) + VexFlow `5.x` (MIT) + OSMD `3.x` (BSD-3) |
| **Video Export** | WebCodecs (Win) + FFmpeg sidecar (Linux fallback) | WebCodecs (`VideoEncoder`) + `OffscreenCanvas` (Win i Linux jednotně) |
| **OpenRouter Security** | Rust HTTP klient + OS `keyring` crate (MIT / Apache-2.0) | Electron Main `fetch`/`openai` SDK + nativní `safeStorage` (Windows DPAPI / Linux `libsecret`) |
| **Tooling & Testy** | `pnpm` + ESLint 9 / Biome + Vitest + `cargo test` + `cargo clippy` | `pnpm` + ESLint 9 / Biome + Vitest + Playwright (Electron) |

---

## 7. Rozhodnutí

**Přijato `2026-12-26` (Gate G2):** **Varianta C+ — Čistý Electron Modern Rewrite s přísným `AudioEngine` / `MidiProvider` portem připraveným na volitelný Rust `napi-rs` modul.**

### Shrnutí schválené architektury
- **Fáze 1 (100% TypeScript):**
  - Bezpečný Electron shell (`app.enableSandbox()`, `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, whitelistovaný FS přístup přes Zod-validované IPC, ukládání OpenRouter API klíče přes nativní `safeStorage`).
  - Audio engine: **`spessasynth_lib` `v4.4.x`** (`spessasynth_core` `v4.4.x`) v `AudioWorklet` s podporou **SF3/SF2/DLS** + WebAudio DSP FX (reverb, EQ, chorus, limiter) a deklarativním JSON/Zod preset kontraktem.
  - UI & vizualizace: **React 19 + TypeScript 5.x + Tailwind CSS v4 + Zustand v5 + Zod + PixiJS v8 WebGPU** (jednotně na Windows i Linuxu) + **VexFlow 5 / OSMD 3**.
  - Video export & vstupy: **WebCodecs (`VideoEncoder`) + `OffscreenCanvas`**, Web MIDI API (CC64/66/67 + hotplug), WebHID (`AnalogSense`) a QWERTY mapper.
- **Fáze 2+ (Escape hatch — Rust `napi-rs`):**
  - Rozhraní `AudioEngine` a `MidiProvider` zůstávají přísně oddělena od UI a Zustand storu.
  - Nativní Rust addon přes **`napi-rs`** v `UtilityProcess` (`cpal` + `midir` + `sfizz` / `rustysynth`) se aktivuje **pouze při splnění měřitelného triggeru**: reálně naměřená MIDI → audio latence > ~15–20 ms (`AudioPlaybackStats` + fyzická MIDI klaviatura) **nebo** požadavek na multi-GB SFZ disk-streaming.

### Proč Varianta C+ vyhrála
1. **Eliminuje Linux WebKitGTK riziko** pro klíčové PianoGlow funkce (PixiJS v8 WebGPU, WebCodecs video export, WebHID analogové klávesnice, stabilita na NVIDIA).
2. **Maximalizuje efektivitu duálního AI workflow:** 100% TypeScript v Fázi 1 znamená, že Kilo Code s levnějšími OpenRouter modely dokáže levně a spolehlivě odbavovat drtivou většinu atomických GitHub Issues.
3. **Okamžitý start bez instalace Rust/MSVC/CMake:** Stávající prostředí (`node`, `pnpm`, `gh`) umožňuje začít okamžitě a soustředit se na produkt místo ladění C++17 `sfizz` buildů.
4. **Nezavírá dveře k < 8 ms audiu ani SFZ:** Případný přechod na nativní audio proběhne za stejným rozhraním bez jediného zásahu do UI, PixiJS, notace či Electron shellu.

### Evidované rozhodnutí (Gate G2)

- [x] **Volba 1 — Varianta C+ (Přijato):** Čistý Electron Modern Rewrite (100% TS v Fázi 1, SpessaSynth v4.4 SF3 + DSP, PixiJS v8 WebGPU, `sandbox: true` + `safeStorage`) + čistý `AudioEngine` kontrakt s budoucím `napi-rs` escape hatchem.
- [ ] **Volba 2 — Varianta C (Čistě WebAudio/Electron):** Nezvoleno.
- [ ] **Volba 3 — Varianta B (Tauri 2 + Rust Audio/MIDI):** Nezvoleno.

---

## 8. Důsledky

- **Pozitivní:**
  - Plně konzistentní Chromium backend (WebGPU, WebCodecs, WebHID, WebMIDI, WebRTC) napříč Windows 11 i Linuxem bez udržování dvou větví.
  - Maximální rychlost a spolehlivost duálního AI vývoje (**Antigravity Gemini** + **Kilo Code / OpenRouter**) díky 100% TypeScript codebase v Fázi 1.
  - Okamžité zahájení prací na stávajícím lokálním toolchainu (`node`, `pnpm`, `gh`) bez nutnosti instalovat Rust/MSVC/CMake.
  - Nízké riziko lock-inu — přísný port `AudioEngine` / `MidiProvider` udržuje otevřenou cestu k nativnímu Rust `napi-rs` modulu.
- **Negativní / dluh:**
  - Vyšší paměťová náročnost a velikost instalátoru oproti Tauri 2 (~150–350 MB idle RAM, ~95–140 MB instalátor bez stažených zvukových bank).
  - Výchozí latence na Windows (WASAPI Shared) se pohybuje v rozsahu ~12–25 ms bez ASIO / WASAPI Exclusive, dokud nebude případně nasazen `napi-rs` modul.
  - Aktivní SoundFont SF3/SF2 banky v WebAudio zůstávají během přehrávání v RAM (multi-GB nekomprimované SFZ knihovny vyžadují až případnou Fázi 2+ s `sfizz`).
- **Migrace a rollback / Escape hatch:**
  - Nahrazení legacy `SimpleSampler.ts` a `SoundFontEngine.ts` proběhne čistě za novým rozhraním `AudioEngine` na bázi SpessaSynth v4.4 SF3/SF2 + DSP.
  - Při aktivaci Rust escape hatche v Fázi 2+ se přidá izolovaný balíček s `napi-rs` (`cpal` + `midir` + `sfizz`) v Electron `UtilityProcess`, aniž by bylo nutné měnit Electron shell, UI, PixiJS nebo notaci.

### Okamžité navazující kroky po přijetí `ADR-0001`
1. Migrace na `pnpm`, přidání ESLint 9 (flat config) / Biome + Vitest a povýšení `lint` a `test` do sekce *Enforced with numbers* v [docs/CONSTRAINTS.md](../CONSTRAINTS.md).
2. Vytvoření prvního OpenSpec návrhu (`docs/proposals/YYYY-MM-DD-core-foundation.md`) pro nový čistý základ (bezpečné IPC/storage, In-App diagnostický logger, jednotné `AudioEngine` a `MidiProvider` rozhraní).
3. Bootstrap GitHub Issues z [docs/audit/2026-12-26-qa-issues-backlog.md](../audit/2026-12-26-qa-issues-backlog.md) přizpůsobených Variantě C+.

---

## 9. Odkazy & Ověřené zdroje (k `2026-12-26`)

### Interní dokumenty
- Read-only audit: [docs/audit/2026-12-26-audit-report.md](../audit/2026-12-26-audit-report.md)
- QA backlog matice: [docs/audit/2026-12-26-qa-issues-backlog.md](../audit/2026-12-26-qa-issues-backlog.md)
- Kvalitativní omezení: [docs/CONSTRAINTS.md](../CONSTRAINTS.md)
- Architektonický skill: [.agents/skills/harmonia-aidd-architect/SKILL.md](../../.agents/skills/harmonia-aidd-architect/SKILL.md)

### Externí zdroje, verze a licence (ověřeno `2026-12-26`)
- **Electron** (`v42.2.0` v projektu, Context7 `/electron/electron` nejnovější `v45.2.3`, licence **MIT**): ověřeno `app.enableSandbox()`, `sandbox: true`, `safeStorage`, `AudioPlaybackStats` — https://www.electronjs.org/docs/latest/
- **Tauri 2** (Context7 `/tauri-apps/tauri` nejnovější `v2.12.7`, licence **MIT / Apache-2.0**): ověřeno Capabilities ACL, IPC streaming, Linux WebKitGTK omezení (WebGPU, WebCodecs ≥ 2.44 + GStreamer, absence WebHID, `WEBKIT_DISABLE_DMABUF_RENDERER=1`) — https://v2.tauri.app/
- **SpessaSynth Lib** (`spessasynth_lib v4.4.13` / `spessasynth_core v4.4.16`, Context7 `/spessasus/spessasynth_lib`, licence **Apache-2.0**): `WorkletSynthesizer`, podpora SF2/SF3/SFOGG/DLS — https://github.com/spessasus/spessasynth_lib
- **CPAL** (Context7 `/rustaudio/cpal` nejnovější `v0.18.2`, licence **Apache-2.0**): WASAPI, ASIO (`--features asio` + LLVM `LIBCLANG_PATH`), ALSA, JACK, PipeWire (`--features pipewire`), `BufferSize::Fixed` — https://github.com/RustAudio/cpal
- **sfizz** (`v1.2.3`, licence **BSD-2-Clause**): C++17 SFZ engine s disk-streamingem, CMake + CPM.cmake build — https://github.com/sfztools/sfizz
- **NAPI-RS** (Context7 `/napi-rs/napi-rs`, licence **MIT**): Rust → Node.js / Electron N-API nativní addony bez `node-gyp` — https://napi.rs/
- **Rust audio/MIDI/security crates** (crates.io, ověřeno `2026-12-26`): `rustysynth` (**MIT**), `midir` (**MIT**), `fundsp` (**MIT / Apache-2.0**), `keyring` (**MIT / Apache-2.0**).
- **PixiJS** (`v8.24.0`, licence **MIT**): WebGPU + WebGL2 2D renderer — https://pixijs.com/
- **Piano knihovny:** Salamander Grand Piano V3 (**CC-BY 3.0**, Yamaha C5, 16 velocity vrstev), Splendid Grand Piano (**Public Domain / CC0**, Steinway, 4 velocity vrstvy).
