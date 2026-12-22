# Round History Filter and Round Bill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Filter past rounds by name and year, and share a per-person bill of the active round.

**Architecture:** Each feature is one pure function in `src/utils` plus thin UI. Filtering runs on the list `useWallOfFame` already loads; the bill is built from `beerCounts` and `beer_price`, which the home screen already has.

**Tech Stack:** Expo 54, React Native, TypeScript, Jest, React Native Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-22-round-history-filter-and-bill-design.md`

## Global Constraints

- No database change, no new package, no new native module.
- Neither feature shows beer counts, winners or an order by consumption.
- UI text is English.
- Amounts use `formatCost` from `src/utils/costCalculator.ts` ("10.00 CHF").

## Review Focus

- Unparseable `created_at`: the round stays visible under "All" and adds no year chip.
- Year boundary: the chip uses the same local date the card shows.
- Selected year vanishes after a refresh: falls back to "All" (Task 1).
- `beer_price` missing: 5.00 CHF, as everywhere else (Task 2).
- Share sheet dismissed or failing: no crash; a failure shows an alert (Task 2).

---

### Task 1: Round history filter

**Files:**
- Create: `app/src/utils/roundHistoryFilter.ts`, `app/src/components/features/RoundHistoryFilter.tsx`
- Modify: `app/src/app/legends.tsx`
- Test: `app/src/utils/__tests__/roundHistoryFilter.spec.ts`, `app/src/__tests__/legendsScreen.spec.tsx`

**Interfaces:**
- `getRoundYears(rounds: Round[]): number[]`, newest first, unique
- `filterRounds<T extends Round>(rounds: T[], filter: { query: string; year: number | null }): T[]`
- `RoundHistoryFilter({ query, onQueryChange, years, year, onYearChange })`

- [ ] **Step 1:** Write failing tests: years are unique, newest first, without invalid dates; the query ignores case, accents and outer spaces; query and year combine; an invalid date only shows under "All".
- [ ] **Step 2:** Run `npx jest roundHistoryFilter`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement both functions. Normalize names with `normalize("NFD")` and strip `\u0300-\u036f`.
- [ ] **Step 4:** Write failing screen tests: hidden with 1 round; typing filters; a year chip filters; "Clear filters" restores the list; a vanished year falls back to all.
- [ ] **Step 5:** Add the component and wire it into `legends.tsx`.
- [ ] **Step 6:** Run `npx jest roundHistoryFilter legendsScreen WallOfFame`. Expected: PASS.
- [ ] **Step 7:** Commit `feat: filter round history by name and year`.

### Task 2: Shareable round bill

**Files:**
- Create: `app/src/utils/roundBill.ts`
- Modify: `app/src/hooks/home/useHomeActions.ts`, `app/src/components/home/HomeHeader.tsx`, `app/src/app/index.tsx`, `app/src/ui/labels.ts`
- Test: `app/src/utils/__tests__/roundBill.spec.ts`, `app/src/hooks/home/__tests__/homeHooks.spec.tsx`, `app/src/__tests__/HomeHeader.spec.tsx`

**Interfaces:**
- `buildRoundBillText(input: { eventName: string; pricePerBeer?: number | null; counts: { name: string; count: number }[] }): string | null`, null when nothing was logged
- `useHomeActions(...)` also returns `handleShareBill(): Promise<void>`
- `HomeHeader` takes `onShareBill?: () => void`; label key `labels.home.shareBill`, testID `home.share_bill`

- [ ] **Step 1:** Write failing tests: exact text from the spec; alphabetical although Bob has more beers; no count in the text; people with 0 left out; same names stay separate; missing price is 5.00; null when nothing was logged.
- [ ] **Step 2:** Run `npx jest roundBill`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `buildRoundBillText`.
- [ ] **Step 4:** Write failing tests for `handleShareBill`: shares the text; no active round; nothing logged alerts "No Bill Yet"; failing share alerts; web copies to the clipboard and falls back to an alert.
- [ ] **Step 5:** Implement the handler and the button.
- [ ] **Step 6:** Run `npx jest roundBill homeHooks HomeHeader homeScreen labels guiIntegrity`. Expected: PASS.
- [ ] **Step 7:** Commit `feat: share a bill of the active round`.
