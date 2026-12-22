# ADR 0009 — Datenbanklogik wird ausgeführt getestet, bekannte Fehler werden markiert

**Status:** Akzeptiert
**Datum:** 2026-12-21
**Auslöser:** Funktions-Review vor der Einreichung

## Kontext

Migration `20261221000200` machte jedes Eintragen eines Biers in einem Event unmöglich
(`column reference "current_leader" is ambiguous`). Jest war grün, weil es Supabase
mockt; die pgTAP-Tests hätten den Fehler gezeigt, laufen aber in keiner CI-Pipeline.
Zusätzlich fand das Review Fehler, die nicht sofort behoben werden.

## Entscheidung

1. **Jede SQL-Funktion, jeder Trigger und jede Policy, die der Client braucht, hat einen
   pgTAP-Test** unter `app/supabase/tests/database/`. Vor jedem `db push` läuft
   `app/scripts/db-test-local.sh` (Wegwerf-Container ohne Netzwerk).
2. **Bekannte Fehler stehen als erwarteter Fehlschlag im Test:** `it.failing` in Jest,
   `todo_start`/`todo_end` in pgTAP. Der Test beschreibt das richtige Verhalten. Ist der
   Fehler behoben, wird `it.failing` rot und zu `it`; bei pgTAP wird der TODO-Block entfernt.
3. **Bereits geschriebene Migrationen bleiben unverändert.** Korrekturen kommen als neue
   Migration, hier `20261221000700_fix_ambiguous_current_leader.sql`.

## Verworfene Alternativen

**Nur Jest mit Mocks.** Prüft Aufrufe, nicht SQL; genau diese Lücke hat den Fehler
durchgelassen.

**Fehlerhaftes Verhalten als korrekt festschreiben.** Macht aus einem Fehler eine
Anforderung.

## Konsequenzen

- Offen: pgTAP in die CI aufnehmen. Bis dahin hängt es an Disziplin.
- Der Container ersetzt `storage.*` durch einfache Tabellen. Storage-Policies sind damit
  nur auf Syntax geprüft, nicht auf Verhalten.
- Kamera, StoreKit und Animationen sind in Jest gemockt und brauchen weiterhin einen
  Test auf einem echten Gerät.

## Fundstellen

- `app/scripts/db-test-local.sh`
- `app/supabase/tests/database/12_event_ugc_rpcs.test.sql`, `13_beer_stats_and_ownership.test.sql`
