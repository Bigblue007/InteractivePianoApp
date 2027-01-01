# CONSTRAINTS.md — Zapsaná kvalitní laťka projektu (Harmonia Desktop)

> Závazný doplněk [AGENTS.md](../AGENTS.md). Před psaním kódu si tento soubor přečti a **neoslabuj jej**, aby změna prošla.
> Každý řádek s číslem musí mít spustitelný příkaz; bez příkazu je to aspirace, ne constraint.

---

## Floor (platí vždy, bez výjimek)

- Žádné nové `@ts-ignore`, `@ts-expect-error` bez zdůvodnění, `eslint-disable`, `as any`, `as unknown as` ani `#[allow(clippy::...)]`.
- Žádné stuby (`throw new Error("Not implemented")`, `todo!()`, `unimplemented!()`, fake `setInterval` downloadery), prázdné `catch` ani `TODO` místo implementace.
- Žádné skipnuté nebo smazané testy bez důvodu v commitu.
- Žádná tajemství ve zdroji (OpenRouter klíče, tokeny, hesla).
- Žádné absolutní cesty (`C:\...`, `D:\...`, `/home/...`, `file:///...`) v dokumentaci ani v konfiguraci.
- Tento soubor se nesmí oslabit, aby změna prošla.

---

## Enforced with numbers (červená = fail)

> **Stav (AIDD v1.3, 2027-01-01):** `constraints:check`, `typecheck`, `lint`, `test` (vč. `localeParity`), `build`, `audit` i `test:e2e` jsou aktivní přes `pnpm` a vynucují se v CI.

| Dimenze | Pravidlo | Kontrola | Kdy běží |
|---|---|---|---|
| Floor Guard | 0 nálezů (zakázané direktivy, `as unknown as`, stuby, prázdné `catch`, `TODO`, podezřelé klíče, absolutní cesty v docs) | `pnpm run constraints:check` | před commitem & v CI |
| Typy (TypeScript) | 0 chyb | `pnpm run typecheck` | před commitem & v CI |
| Lint (ESLint 9) | 0 chyb, 0 varování | `pnpm run lint` | před commitem & v CI |
| Unit & integrační testy (Vitest) | exit code 0 | `pnpm test` | před commitem & v CI |
| i18n parita (`cs`/`en`) | 100 % klíčů, CLDR plurálů a placeholderů | `pnpm test -- localeParity` | před commitem & v CI |
| Build | úspěšný build (exit code 0) | `pnpm run build` | před commitem & v CI |
| Native Audio Rust crate | 0 fmt/clippy varování, 100 % Rust unit testů | `pnpm run check:native` | před commitem & v CI |
| Bezpečnost závislostí | 0 high/critical zranitelností | `pnpm audit --audit-level=high` | před commitem & v CI |
| E2E layout & WCAG 2.1 AA (Playwright + axe-core) | 0 console/page chyb, 0 critical/serious WCAG nálezů | `pnpm run test:e2e` | před commitem & v CI |

---

## Measured, not yet enforced (report / postupné zvyšování pokrytí)

| Dimenze | Dnešní hodnota (2026-12-31) | Cíl | Plánovaná kontrola |
|---|---|---|---|
| Pokrytí testů | `55.52 %` lines (`3 093 / 5 570`), `54.56 %` stmts, `47.58 %` funcs, `49.17 %` branches (Vitest 4 AST-V8 z `2026-12-30`; aktuálně `50` souborů / `332` testů) | ≥ 80 % changed-lines | `pnpm run test:coverage` |
| Audio latence (desktop MIDI → zvuk) | **`3.0 ms`** Realtek (`144` f @ `48 kHz`) / **`10.0 ms`** Yamaha `Line (P-Series)` (`441` f @ `44.1 kHz`, `I24Packed` auto-cadence) ve WASAPI Exclusive (`0` underrunů; WebAudio fallback `~70 ms`) | ≤ 15 ms (případně ≤ 8 ms s `napi-rs`) | manuální / benchmark test |
| UI snímková frekvence (klaviatura / falling notes) | `neověřeno` (60–120 FPS PixiJS v8 scéna mimo React render) | ≥ 60 FPS | DevTools Performance |
| Bezpečnost závislostí | `0` zranitelností celkem (`0` critical, `0` high, `0` moderate, `0` low — vyřešeno v `#50` odstraněním `electron-updater`, upgradem Vitest `4.1.12` a scoped `overrides` v `pnpm-workspace.yaml`) | 0 high/critical | `pnpm audit` |
| Velikost vstupního renderer bundlu | `1 415 kB` (minifikovaný entry chunk po `#54` vč. `i18next` + `cs`/`en`, `React.lazy` + `manualChunks` pro `vendor-osmd` `1 502 kB` a `vendor-vexflow` `1 032 kB` — vyřešeno v `#51`, původně `6 806 kB`) | < 2 200 kB | `pnpm run build` |

---

## UI baseline (Desktop-First aplikace)

- Striktní uzavření viewportu (`h-screen w-screen overflow-hidden`) bez nechtěného horizontálního scrollu.
- Flex prvky s proměnným obsahem musí mít `min-w-0`, posuvné panely `min-h-0 overflow-y-auto`.
- Sémantická Z-Index stupnice `0–60` (viz `.agents/skills/ui-layout-guard-protocol/SKILL.md`).
- Klávesová dostupnost ovládacích prvků, viditelný focus, labely formulářů a kontrast ≥ 4.5:1.
- Synchronizovaný atribut `<html lang>`, přeložené `aria-label`/`title` a žádné hardcoded UI texty (`multi-locale`, viz `.agents/skills/i18n-localization-protocol/SKILL.md`).
- LCP ≤ 2500 ms a CLS ≤ 0.1 jako `warn` (ne fail).

---

## Exceptions (bez ownera a expirace výjimka neexistuje)

Aktuálně **0** legacy výjimek. Jakýkoli nový výskyt pravidla z Floor je okamžitý fail.

| ID | Pravidlo | Cesta | Důvod | Owner | Expiry |
|---|---|---|---|---|---|
