# AGENTS.md — Ústava projektu Harmonia Desktop (AIDD v1.3)

> **Autoritativní ústava projektu pro AI agenty (Google Antigravity IDE, VS Code / Kilo Code, Cursor, Claude Code, GitHub Copilot).**
> Každý AI vývojář pracující v tomto repozitáři je povinen bezpodmínečně dodržovat tato pravidla a před psaním kódu si přečíst [docs/CONSTRAINTS.md](./docs/CONSTRAINTS.md).

---

## 1. Záměr & Kontext projektu

- **Produkt:** **Harmonia Desktop** — moderní desktop-first (Windows / Linux) interaktivní piano a hudební tréninková aplikace pro **solo hráče** (MIDI, QWERTY, kvalitní audio syntéza/sampling, vizuální klaviatura, notace, AI asistence přes OpenRouter).
- **Aktuální stav:** `v0.7.3` (Electron 42 + React 19 + TypeScript + Zustand + nativní Rust audio/MIDI addon + SpessaSynth fallback + PixiJS v8 + VexFlow 5 + OSMD 3 + `i18next` `cs`/`en`; viz [docs/adr/0001-desktop-runtime-and-audio-architecture.md](./docs/adr/0001-desktop-runtime-and-audio-architecture.md) a [docs/ROADMAP.md](./docs/ROADMAP.md)).
- **Primární vývojová prostředí:**
  - **Google Antigravity IDE** (Gemini frontier modely) — architektura, ADR, OpenSpec návrhy, komplexní audio/MIDI/grafika, bezpečnost, code review.
  - **VS Code / Kilo Code** (levnější modely přes OpenRouter) — chirurgické bugfixy, atomické GitHub Issues (1–3 soubory), unit testy a jasně vymezený refaktoring podle hotové specifikace.

---

## 2. Non-negotiables (Neměnné principy & Fail-Fast Guardrails)

1. **Fail-Fast Schémata namísto tichých polyfillů:**
   - Zákaz lepení chybějících doménových dat operátory `||` nebo `?? ""`. Pokud vstup, MIDI/audio konfigurace nebo AI model vrátí neplatná data, validace (Zod / striktní parser) musí okamžitě selhat s jasnou chybou.
2. **Striktní typová bezpečnost (Zero "any"):**
   - Zákaz nových `any`, `@ts-ignore`, `@ts-expect-error` bez zdůvodnění, `as unknown as` i `eslint-disable`.
3. **Řízený a neměnný stav (Immutability & State Stores):**
   - Zákaz přímé mutace objektů/polí ve stavových strukturách (`.push()`, `.splice()`). Změny probíhají přes čisté akce v Zustand storech.
4. **Zákaz placeholderů, falešných mocků a nekompletního kódu:**
   - Žádné `// ... existing code ...`, `// TODO implement later`, prázdné `catch` bloky ani `setInterval` simulace místo skutečné implementace.
5. **Soukromí a bezpečnost API klíčů & souborového systému:**
   - API klíče (OpenRouter apod.) se **NIKDY** neukládají do repozitáře ani do plaintext logů — vždy používej OS keychain (`safeStorage` / `keyring`) nebo `.env.local` (v `.gitignore`).
   - Veškeré operace se soubory přes IPC musí validovat povolený root adresář (ochrana proti Path Traversal).
6. **Výhradně relativní cesty v dokumentaci a konfiguracích:**
   - Žádné absolutní cesty (`C:\...`, `D:\...`, `/home/...`, `file:///...`) v žádném souboru v repozitáři.
7. **Laser Focus při opravách chyb:**
   - Při bugfixu neměň nesouvisející kód. Prováděj minimální chirurgický řez.
8. **AIDD Floor a `docs/CONSTRAINTS.md`:**
   - Před psaním kódu si přečti [docs/CONSTRAINTS.md](./docs/CONSTRAINTS.md); **nikdy** jej neoslabuj, aby změna prošla.
9. **Ověřování knihoven a API (Context7 MCP):**
   - Před generováním kódu využívajícího API jakékoli knihovny ze stacku **povinně** ověř aktuální dokumentaci přes **Context7 MCP** (nebo oficiální dokumentaci), nikoli z paměti modelu ani z lokálního `node_modules`.
   - K architektonickým rozhodnutím v `docs/adr/` vždy uveď zdroj, verzi a datum ověření. Co nelze ověřit, označ `neověřeno`.
10. **Jazyková disciplína & Lokalizace (i18n):**
   - **Kód, identifikátory, i18n klíče, IPC kódy a technické logy (`logger`) vždy anglicky.** Dokumentace (`docs/`, `README.md`) česky.
   - Projekt běží v režimu **`multi-locale`** (`cs` + `en`) — **zákaz hardcoded uživatelských textů** v komponentách, helperech i nativních dialozích (vše přes typované i18n klíče, doménové namespaces v `src/locales/` a CLDR plurály dle `.agents/skills/i18n-localization-protocol/SKILL.md`). Hudební notace zůstává nezávislá na jazyku UI (`useNotationStore`).

### Boundaries (Always / Ask first / Never)

| Úroveň | Pravidla |
|---|---|
| **Always** | Validovat vstupy na hranicích (IPC, soubory, AI JSON), spouštět `typecheck` + `lint` + `test` + `build` před commitem, držet tajemství mimo repo, používat relativní odkazy |
| **Ask first** | Přidání nové závislosti, změna datového schématu nebo IPC kontraktu, změna CI pipeline, změna bezpečnostního modelu, `git commit`, `git push`, bump verze |
| **Never** | Commit tajemství, `git push` bez výslovného souhlasu, automatický bump verze/tagu, mazání nebo skipování testů bez schválení, oslabování `docs/CONSTRAINTS.md` |

---

## 3. Dual-Agent Routing (Antigravity vs. Kilo Code)

| Kategorie práce | Doporučený nástroj / model | Proč |
|---|---|---|
| Architektura, `docs/adr/`, `spec_propose` (OpenSpec), bezpečnost IPC/keychain, audio/DSP/grafický návrh, code review | **Antigravity IDE (Gemini)** | Vyžaduje hluboký kontext, syntézu napříč moduly a ověřování přes MCP |
| Atomické GitHub Issues (`1–3 soubory`), chirurgické bugfixy, unit testy, refaktoring podle hotového specu | **VS Code / Kilo Code (OpenRouter)** | Levné, rychlé a spolehlivé, pokud má přesné zadání, jasné Zod/TS kontrakty a tvrdé CLI checky |

> **Pravidlo pro Kilo Code / menší kontext:** Načti vždy pouze `AGENTS.md`, `docs/CONSTRAINTS.md`, **jeden** relevantní skill ze Skill Routing Table a konkrétní soubory zmíněné v issue.

---

## 4. Režimy autonomie agenta

1. **`guided` (výchozí):** Interaktivní postup po krocích s potvrzováním klíčových rozhodnutí (Stop-Turn Gates).
2. **`batch_run [issues...]`:** Autonomní odbavení fronty GitHub Issues podle `.agents/skills/batch-runner-protocol/SKILL.md` s povinnou **Dependency & Impact Matrix** a **Dynamic Re-evaluation Gate** po každém commitu.
3. **OpenSpec (`spec_propose` → `spec_apply` → `spec_archive`):** Povinné pro každou změnu nad 3 soubory, nový modul, novou závislost, změnu schématu nebo CI — viz `.agents/skills/spec-driven-protocol/SKILL.md`.

---

## 5. Skill Routing Table (Progressive Disclosure)

Než začneš analyzovat nebo upravovat kód, zkontroluj, který runbook v `.agents/skills/` se na úkol vztahuje, a přečti jeho `SKILL.md`:

| Typ úkolu | Primární Skill | Soubor |
|---|---|---|
| **Architektura & doména Harmonia** | `harmonia-aidd-architect` | [.agents/skills/harmonia-aidd-architect/SKILL.md](./.agents/skills/harmonia-aidd-architect/SKILL.md) |
| **Specifikace & velké celky (OpenSpec)** | `spec-driven-protocol` | [.agents/skills/spec-driven-protocol/SKILL.md](./.agents/skills/spec-driven-protocol/SKILL.md) |
| **Oprava chyb & bugfix** | `bug-fixing-protocol` | [.agents/skills/bug-fixing-protocol/SKILL.md](./.agents/skills/bug-fixing-protocol/SKILL.md) |
| **Dávkové řešení issues (`batch_run`)** | `batch-runner-protocol` | [.agents/skills/batch-runner-protocol/SKILL.md](./.agents/skills/batch-runner-protocol/SKILL.md) |
| **Layout, CSS & vizuální audit** | `ui-layout-guard-protocol` | [.agents/skills/ui-layout-guard-protocol/SKILL.md](./.agents/skills/ui-layout-guard-protocol/SKILL.md) |
| **Lokalizace & Práce s textem** | `i18n-localization-protocol` | [.agents/skills/i18n-localization-protocol/SKILL.md](./.agents/skills/i18n-localization-protocol/SKILL.md) |
| **Správa GitHub Issues (`gh` CLI)** | `github-issues-protocol` | [.agents/skills/github-issues-protocol/SKILL.md](./.agents/skills/github-issues-protocol/SKILL.md) |

---

## 6. Aktuální Baseline Stack & Struktura (v0.7.3)

- **Runtime:** Electron `42.2.0` + `electron-vite` `5.0.0` + `electron-builder` `26.8.1` (`pnpm`)
- **Frontend:** React `19.3.1` + TypeScript `5.2.2` + Tailwind CSS `4.3.5` + Zustand `5.1.1` + `i18next` `27.2.x` + `react-i18next` `18.0.x`
- **Lokalizace:** `src/locales/{cs,en}/` (5 doménových namespaces) + `src/main/i18n/mainStrings.ts` + `localeParity.test.ts` (viz [docs/i18n.md](./docs/i18n.md))
- **Audio & Hudba:** Nativní low-latency Rust addon (`native/harmonia-audio/`: `napi-rs v3`, `wasapi` Exclusive/Shared Low-Latency, `cpal`, `midir`, `rustysynth` + `lewton` SF3, `rtrb`) v Electron `UtilityProcess` + Web Audio fallback (`spessasynth_lib` `4.4.13` / `spessasynth_core` `4.4.16`) + `@tonaljs/tonal` `4.10.0` + `vexflow` `5.12.0` + `opensheetmusicdisplay` `3.0.0`
- **Vizualizace & Validace:** PixiJS `8.24.0` + Zod `4.6.7`
- **Testování & Kvalita:** Vitest `4.1.12` + Playwright `1.66.x` + `@axe-core/playwright` `4.14.x`
- **Správce balíčků:** `pnpm` (`pnpm-lock.yaml`)
- **Detailní mapa adresářů:** [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## 7. Workflow zkratky & Release Approval Gate

- `done` → Spustí validační příkazy, aktualizuje `docs/CHANGELOG.md` (`## [Unreleased]`), navrhne Conventional Commit a čeká na schválení.
- `checkpoint` → Zaznamená mezistav do `docs/PROGRESS.md` bez commitu.
- `test_project` → Spustí kompletní validační sadu (`pnpm run constraints:check`, `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build`, `pnpm run test:e2e` — dle dostupných skriptů).
- `batch_run` → Spustí dávkové řešení GitHub Issues dle `batch-runner-protocol`.
- `spec_propose [název]` → Vytvoří návrh v `docs/proposals/YYYY-MM-DD-[název].md` a **zastaví se (Gate G2)**.
- `spec_apply [název]` → Implementuje schválený návrh krok za krokem s testy.
- `spec_archive [název]` → Začlení dokončenou specifikaci do `docs/specs/`.

### Release Approval Gate (Sémantické verzování)
1. Průběžné změny patří do sekce `## [Unreleased]` v [docs/CHANGELOG.md](./docs/CHANGELOG.md).
2. Agent **NIKDY** nesmí bez výslovného souhlasu uživatele zvýšit verzi v `package.json`, vytvořit git tag ani spustit `git push`.
3. Formát commitů: **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`, `perf:`, `style:`), u issues vždy s odkazem (`fix(#12): ...`).

---

## 8. Definition of Done (DoD)

Úloha je hotová teprve tehdy, když:
1. Všechny aktivní kontroly v [docs/CONSTRAINTS.md](./docs/CONSTRAINTS.md) vrátí exit code `0` („hotovo“ bez důkazu není hotovo).
2. `docs/CONSTRAINTS.md` floor nebyl porušen ani oslaben.
3. Nové datové struktury mají typový kontrakt / validační schéma.
4. V upravené dokumentaci nejsou žádné absolutní cesty (ověřeno přes `pnpm run constraints:check`).
5. V UI kódu nejsou žádné hardcoded uživatelské texty a prochází `pnpm test -- localeParity`.
6. Commit zpráva odpovídá Conventional Commits a uživatel změnu schválil.
