---
name: batch-runner-protocol
description: "Protokol pro autonomní dávkové odbavování více issues/úkolů najednou. Triggery: batch, batch_run, dávka, odbav issues, vyřeš úkoly, autonomní běh."
---

# Protokol pro autonomní dávkové odbavování (Batch Runner Protocol)

> **Účel:** Řídí chování AI agenta (v Antigravity i v Kilo Code), pokud obdrží požadavek `batch_run [issues...]`. Brání kaskádovému rozpadu architektury, kdy pozdější issue rozbije dříve dokončené issue.

---

## Fáze 1: Analýza závislostí & Impact Matrix (Pre-Flight)

Před napsáním jediného řádku kódu:
1. **Čtení zadání:** Přečti plné znění všech dotčených issues (`gh issue view <id>`).
2. **Identifikace dotčených souborů:** Pro každé issue urči modifikované soubory a moduly.
3. **Detekce kolizí a závislostí:** Urči sdílené soubory, schémata, stores a prerekvizity.
4. **Sestavení exekuční fronty:** Seřaď issues od základních (typy, schémata, core služby) po závislé (stores, UI).
5. **Sizing gate:** Pokud jedno issue zasahuje > 5 souborů, rozděl ho na menší tasky nebo eskaluj jako OpenSpec (`spec_propose`).

---

## Fáze 2: Dynamic Re-evaluation Gate

> **KRITICKÉ PRAVIDLO:** Nikdy slepě neaplikuj původní plán pro Issue N+1 po dokončení Issue N!

Po každém dokončeném issue:
1. Zkontroluj `git diff` a `git status`.
2. Pokud Issue N+1 sdílí jakýkoli soubor nebo kontrakt změněný v Issue N, **znovu jej přečti z disku** a adaptuj plán.
3. Po implementaci Issue N+1 spusť kompletní validační sadu projektu z `docs/CONSTRAINTS.md`.
4. Ověř, že nedošlo k regresi Issue N.

---

## Fáze 3: Atomické commity & Životní cyklus Issue

1. **Jedno issue = jeden ucelený commit:** `fix(#12): <popis>` nebo `feat(#15): <popis>` (vždy až po schválení uživatelem, pokud nebyl `batch_run` výslovně povolen s auto-commitem; `git push` je zakázán vždy bez samostatného potvrzení).
2. **Checkpoint po každém issue:** Všechny aktivní kontroly z `docs/CONSTRAINTS.md` vrací `0`.
3. **GitHub aktualizace:** Po schválení přidej komentář a uzavři issue přes `gh issue close <id> --comment "Vyřešeno v commitu <hash>"`.

---

## Fáze 4: Havarijní stopka (Circuit Breaker)

Okamžitě zastav dávku, pokud:
- stejná chyba v testech/buildu přetrvává po 2 pokusech,
- objeví se architektonický konflikt nebo nutnost nové závislosti,
- hrozí oslabení `docs/CONSTRAINTS.md` nebo tiché zmenšení rozsahu.

Zaznamenej stav do `docs/PROGRESS.md` a eskaluj uživateli s konkrétním důkazem.
