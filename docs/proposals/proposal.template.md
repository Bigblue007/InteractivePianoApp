# Spec Proposal: [Název Funkce / Modulu]

- **ID:** `PROP-[YYYYMMDD]-[nazev]`
- **Autor / Iniciátor:** [Uživatel / Antigravity / Kilo Code]
- **Datum návrhu:** [YYYY-MM-DD]
- **Status:** `DRAFT` (Čeká na schválení) | `APPROVED` | `IMPLEMENTED`
- **Dotčené moduly:** [např. `src/types/`, `src/stores/`, `src/services/audio/`]

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext
*Popiš stručně, jaký problém řešíme a jakou hodnotu nová funkce přináší solo pianistovi.*

### 1.2 Klíčové požadavky (Must-Have)
- [ ] Požadavek 1: ...
- [ ] Požadavek 2: ...
- [ ] Požadavek 3: ...

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)
- *Výslovně uveď, co se v této fázi NEBUDE implementovat (např. žádný multiplayer, žádný web deploy).*

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod / TypeScript)
```typescript
// Přesná definice datového kontraktu před psaním kódu:
export interface FeatureConfig {
  id: string;
  enabled: boolean;
}
```

### 2.2 Zvolené knihovny a závislosti (ověřeno přes Context7)
- Knihovna X (verze Y, licence Z, ověřeno YYYY-MM-DD) — Důvod volby: ...

### 2.3 Architektonický dopad & Komponenty
- **Types / Schemas:** `src/types/...`
- **Services / Engine:** `src/services/...`
- **State Store:** `src/stores/...`
- **UI / Canvas:** `src/components/...`

### 2.4 Dopad na AIDD & Quality Gates
*Vyplň, zda změna zavádí nový jazyk, runtime, bezpečnostní hranici nebo kvalitu vyžadující úpravu AIDD setupu (jinak napiš „Bez dopadu na AIDD — stávající guardrails plně pokrývají změnu“):*
- **CONSTRAINTS & Floor Guard:** [např. rozšíření `scripts/check-constraints-floor.mjs`, nové CI / `CONSTRAINTS.md` checky]
- **Skills & `AGENTS.md`:** [např. doplnění doménových pravidel do existujícího skillu, změna Baseline Stacku nebo Dual-Agent Routingu]
- **Architektura & Repo hygiena:** [např. aktualizace `docs/ARCHITECTURE.md`, `docs/specs/README.md`, `.gitignore`]

### 2.5 Open Questions / Nejasnosti
- [ ] Otázka: ... — Jak byla ověřena: ...

---

## 3. Ochranné mantinely (Guardrails)

- [ ] **Fail-Fast:** Vstupní data validována schématem, žádné tiché polyfilly `||` / `??`.
- [ ] **Bezpečnost:** Žádné API klíče v rendereru/kódu; validace IPC cest.
- [ ] **UI Layout:** Dodržen `min-w-0` u flex prvků, `h-screen overflow-hidden` a z-index stupnice 0–60.
- [ ] **i18n & Texty:** Kód/klíče/logy anglicky; žádné hardcoded UI texty; nové klíče a CLDR plurály doplněny v `cs` i `en` vč. `localeParity` testu.
- [ ] **AIDD & Quality Gates:** Zohledněn dopad na `CONSTRAINTS.md`, `scripts/check-constraints-floor.mjs`, `.agents/skills/` a `AGENTS.md` (žádný drift mezi kódem a pravidly pro agenty).

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [ ] **Task 1 (`S`, 1–2 soubory, agent: Antigravity/Kilo):** Typy + Zod schéma + unit test (`verify: ...`).
- [ ] **Task 2 (`M`, 2–4 soubory, agent: Antigravity/Kilo):** Core logika / engine + testy (`verify: ...`).
- [ ] **Task 3 (`S`, 1–2 soubory, agent: Kilo):** Propojení se storem + UI (`verify: ...`).
- [ ] **Checkpoint:** Plná verifikace dle `docs/CONSTRAINTS.md` (`constraints:check`, `typecheck`, `lint`, `test`, `build`).
