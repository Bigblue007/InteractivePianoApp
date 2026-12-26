# CONSTRAINTS.md — Zapsaná kvalitní laťka projektu (Harmonia Desktop)

> Závazný doplněk [AGENTS.md](../AGENTS.md). Před psaním kódu si tento soubor přečti a **neoslabuj jej**, aby změna prošla.
> Každý řádek s číslem musí mít spustitelný příkaz; bez příkazu je to aspirace, ne constraint.

---

## Floor (platí vždy, bez výjimek)

- Žádné nové `@ts-ignore`, `@ts-expect-error` bez zdůvodnění, `eslint-disable`, `as any` ani `as unknown as`.
- Žádné stuby (`throw new Error("Not implemented")`, fake `setInterval` downloadery), prázdné `catch` ani `TODO` místo implementace.
- Žádné skipnuté nebo smazané testy bez důvodu v commitu.
- Žádná tajemství ve zdroji (OpenRouter klíče, tokeny, hesla).
- Žádné absolutní cesty (`C:\...`, `D:\...`, `/home/...`, `file:///...`) v dokumentaci ani v konfiguraci.
- Tento soubor se nesmí oslabit, aby změna prošla.

---

## Enforced with numbers (červená = fail)

> **Stav (Governance-only baseline, 2026-12-26):** `typecheck` a `build` jsou aktivní okamžitě. `lint` a `test` budou povýšeny do této tabulky ihned po rozhodnutí `ADR-0001` (Tauri 2 vs. Electron Modern Rewrite) a instalaci cílového toolchainu.

| Dimenze | Pravidlo | Kontrola | Kdy běží |
|---|---|---|---|
| Typy (TypeScript) | 0 chyb | `npm run typecheck` | před commitem & v CI |
| Build | úspěšný build (exit code 0) | `npm run build` | před commitem & v CI |
| Relativní odkazy v docs | 0 absolutních cest | kontrola před commitem | před commitem |

---

## Measured, not yet enforced (report / plánováno po ADR-0001)

| Dimenze | Dnešní hodnota (2026-12-26) | Cíl po ADR-0001 | Plánovaná kontrola |
|---|---|---|---|
| Lint | `nefunkční` (chybí config — nález `N2`) | 0 chyb, 0 varování | `pnpm run lint` (ESLint 9 / Biome) |
| Unit & integrační testy | `0 testů` (nález `N4`) | ≥ 80 % changed-lines | `pnpm test` (Vitest) |
| Audio latence (desktop MIDI → zvuk) | `neověřeno` | ≤ 15 ms (Tauri ≤ 8 ms) | manuální / benchmark test |
| UI snímková frekvence (klaviatura / falling notes) | `neověřeno` | ≥ 60 FPS | DevTools Performance |
| Bezpečnost závislostí | `neověřeno` | 0 high/critical | `npm audit` / `pnpm audit` |

---

## UI baseline (Desktop-First aplikace)

- Striktní uzavření viewportu (`h-screen w-screen overflow-hidden`) bez nechtěného horizontálního scrollu.
- Flex prvky s proměnným obsahem musí mít `min-w-0`, posuvné panely `min-h-0 overflow-y-auto`.
- Sémantická Z-Index stupnice `0–60` (viz `.agents/skills/ui-layout-guard-protocol/SKILL.md`).
- Klávesová dostupnost ovládacích prvků, viditelný focus, labely formulářů a kontrast ≥ 4.5:1.
- LCP ≤ 2500 ms a CLS ≤ 0.1 jako `warn` (ne fail).

---

## Exceptions (bez ownera a expirace výjimka neexistuje)

Legacy technický dluh zděděný z baseline v0.5.1 (viz [docs/audit/2026-12-26-qa-issues-backlog.md](./audit/2026-12-26-qa-issues-backlog.md)). **Jakýkoli nový výskyt mimo tuto tabulku je okamžitý fail.**

| ID | Pravidlo | Cesta | Důvod | Owner | Expiry |
|---|---|---|---|---|---|
| EX-001 | Zero `@ts-ignore` / `as unknown as` | `src/services/audio/SoundFontEngine.ts` | Legacy audio engine v0.5.1; určen k náhradě po `ADR-0001` | `@Bigblue007` | 2027-02-28 |
| EX-002 | Zero `as any` | `src/components/MobileNotSupported/MobileNotSupported.tsx` | Legacy mobilní komponenta z webové éry; určena k odstranění u desktop-first | `@Bigblue007` | 2027-02-28 |
| EX-003 | Zero `any` | `src/components/SampleManager/SampleManager.tsx` | Legacy catch bloky (`err: any`); nahradí nový Sample Manager po `ADR-0001` | `@Bigblue007` | 2027-02-28 |
| EX-004 | Zákaz stubů | `src/services/sampleLibrary/SampleLibraryManager.ts` | Legacy MVP simulace stahování; nahradí reálný downloader po `ADR-0001` | `@Bigblue007` | 2027-02-28 |
