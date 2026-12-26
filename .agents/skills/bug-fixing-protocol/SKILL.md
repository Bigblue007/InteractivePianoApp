---
name: bug-fixing-protocol
description: "Chirurgický bug-fixing protokol a ochranná brzda. Triggery: bug, chyba, fix, oprava, regresní chyba, neočekávané chování."
---

# Chirurgický protokol pro odstraňování chyb (Bug-Fixing Protocol)

> **Základní axiom:** Non-negotiables v [AGENTS.md](../../../AGENTS.md) a [docs/CONSTRAINTS.md](../../../docs/CONSTRAINTS.md) jsou závazné vždy. Tento protokol chrání repozitář před destruktivními nebo povrchními opravami.

---

## 1. Zákaz slepého přepisování (No Blind Replace)
- Před úpravou kódu si VŽDY přečti širší kontext souboru (minimálně 50–100 řádků okolo defektu).
- Nikdy neodmazávej vedlejší stavy, typy nebo obslužné handlery jen proto, že nejsou středobodem opravovaného issue.
- Prováděj výhradně **chirurgické řezy** (minimální nezbytný diff).

## 2. Laser Focus — Zákaz nevyžádaného refaktoringu
- Opravuj VÝHRADNĚ nahlášený defekt a jeho bezprostřední kořenovou příčinu.
- Okolní starý kód nepřepisuj, pokud to není nezbytné k nápravě chyby.

## 3. Odmaskování příčiny namísto tichých polyfillů (Fail-Fast)
- **ZÁKAZ** opravovat chybu lepením operátorů `||` nebo `?? ""` na chybějící doménová data.
- Pokud je hodnota `undefined` nebo `null`, najdi místo, kde data vznikají nebo se načítají.
- Pokud vstup porušuje kontrakt, nech validaci selhat s přesnou chybovou hláškou.

## 4. TDD / Reprodukční test před opravou (Test-First)
Kdykoliv je v projektu aktivní test runner (Vitest / Cargo test):
1. Napiš nebo identifikuj test, který chybu spolehlivě reprodukuje (červený test).
2. Implementuj chirurgickou opravu v kódu.
3. Ověř, že test prochází (zelený test) a žádný jiný test nebyl rozbit.

## 5. Přísná typová disciplína (Zero "any")
- Zákaz obcházení typů přes `any`, `as unknown as Type`, `@ts-ignore` nebo `eslint-disable`.
- Pokud chyba plyne z nepřesného typu, nejprve zpřísni rozhraní či Zod schéma v `src/types/`.

## 6. Závazná verifikace (Definition of Done)
Před ohlášením opravy VŽDY spusť aktivní validační sadu dle `docs/CONSTRAINTS.md`:
```bash
# Aktuální baseline (npm):
npm run typecheck && npm run build

# Po migraci po ADR-0001 (pnpm / Rust dle zvoleného stacku):
# pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build
```
Žádný commit nesmí být vytvořen bez exit code `0` u všech aktivních kontrol.
