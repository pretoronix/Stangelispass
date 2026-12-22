# ADR 0010 — Punkte belohnen kein Trinktempo

**Status:** Akzeptiert (2026-12-21)
**Datum:** 2026-12-21
**Auslöser:** Funktions-Review; erweitert [ADR 0005](0005-achievements-ohne-tempo.md)

## Kontext

ADR 0005 verbietet Zeitfenster als Belohnungskriterium, wurde aber nur auf Badges
angewendet. `update_event_game_stats()` und `recompute_event_game_stats_for_user()`
vergeben weiterhin Bonuspunkte (+1/+2/+3) für das 3., 5. und 7. Bier, wenn jeweils
höchstens 30 Minuten dazwischen liegen. Drei Biere in zehn Minuten ergeben 4 Punkte, drei
langsame 3. Die Punkte bestimmen, wer führt. Das ist ein Ablehnungsrisiko (Guideline 1.4.3).

## Vorschlag

1. Der Serienbonus entfällt in beiden Funktionen; bestehende Stände werden neu berechnet.
2. Die Regel aus ADR 0005 gilt für jede Belohnung: Badges, Punkte, Ranglisten, Pushes.
3. `streak_count` und `longest_streak` bleiben als Spalten, werden aber nicht angezeigt.

## Alternativen

**Bonus behalten, nur die Anzeige entfernen.** Die Mechanik würde weiter Tempo belohnen,
nur verdeckt; ADR 0005 hat das bereits verworfen.

**Bonus für Pausen oder Wasser.** Passt zum Produkt, ist aber ein neues Feature.

## Konsequenzen

- Führungen in laufenden Events können sich bei der Neuberechnung ändern.
- Der TODO-Block in `13_beer_stats_and_ownership.test.sql` wird zum normalen Test.
