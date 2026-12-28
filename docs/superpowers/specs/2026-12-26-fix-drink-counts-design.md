# Fix Drink Counts: Design and Steps

**Why:** drinks logged by mistake can only be removed one at a time in History. For organizers that fails for the
drinks of others: the app offers it, the database ignores it, and the drink comes back without a message.

## Design (approved)

- Settings gets a section "Fix Drink Counts" while a round is active: one line per person with their number of
  drinks and a minus button.
- Minus asks "Remove Jonas's last beer, 23:14?" and removes that one drink. Ranking and bill follow as usual.
- Organizers can correct everybody in their round, everybody else only themselves.
- If nothing was removed, the app says so, in Settings and in History.
- The database lets organizers of a round delete the drinks of that round.

**Non-goals:** "Undo" right after logging, removing several drinks at once, ended rounds, points for taking the lead.

## Approaches

- *Section in Settings (chosen):* suits clearing up several extra drinks, stays out of the way otherwise.
- *Undo after logging:* quicker for a slip, but does not help later. Can still be added.
- *Only repair History:* smallest change, but finding one person's drinks in a long list stays tedious.

## Decisions

- The database rule is an additional policy next to `beers_delete_own`, using `can_manage_event()`. That is the same
  group the app calls `canManageLogs`.
- **Compatibility:** the migration can go live before or after the app build. Installed versions keep working, and
  their trash icon starts to work for organizers. Without the migration, the new build shows an error instead of
  pretending.
- `removeBeer` checks what was deleted. A drink that is already gone counts as removed, so a repeated request is safe.
- A refused removal loads the drinks again, so the next tap cannot hit an outdated "last" one.
- The section is hidden while the server cannot be reached: the app then shows a placeholder instead of the round.
- People are listed by name, so lines do not jump while counts change. People without a drink are left out.

## Steps

- [x] Database: failing pgTAP suite `21_organizers_remove_drinks`, then migration `20261226000300`
- [x] `removeBeer`: failing tests in `supabase.spec.ts`, then the check
- [x] `DrinkCountsSection`: failing tests, then the component, then add it to Settings
- [x] Full test suite, types, lint, database tests, independent review
