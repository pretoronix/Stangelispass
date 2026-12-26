# ADR 0014 — Die Rangliste zählt Biere, nicht Punkte

**Status:** Vorgeschlagen (2026-12-26)
**Datum:** 2026-12-26
**Auslöser:** Simulator-Test vom 2026-12-26; ändert die Rangfolge aus
[ADR 0010](0010-punkte-ohne-tempo-bonus.md)

## Kontext

Wer die Führung übernimmt, bekommt 3 Extrapunkte. Server und App ordneten nach Punkten,
die Rangliste zeigt aber nur Biere. So stand «Lena, 2 Biere» als Führende über «Jonas,
4 Biere». Das sieht wie ein Fehler aus, und die Zeitachse in derselben Ansicht zählte
schon immer Biere und nannte Jonas als Führenden.

## Entscheidung

1. Die Rangfolge ist: mehr Biere, dann das frühere letzte Bier, dann die Profil-ID.
2. Server und App verwenden dieselbe Regel für Liste, Führung und Führungswechsel. Auf dem
   Server wählt nur `refresh_event_leader()` die führende Person.
3. Punkte und `lead_changes` bleiben und werden vergeben wie bisher (1 pro Bier, 3 für eine
   Übernahme). Sie entscheiden nichts mehr.
4. Ein Punktevorsprung wird nur angezeigt, wenn die führende Person mehr Punkte hat als alle
   anderen.

## Alternativen

**Punkte in der Rangliste anzeigen.** Die Reihenfolge wäre erklärbar, aber wer mehr
getrunken hat, stünde weiterhin tiefer, und die Zeitachse widerspräche der Liste.

**Punkte abschaffen.** Einfacher, aber installierte Versionen lesen die Spalten, und die
Startseite zeigt den Vorsprung in Punkten. Bleibt später möglich.

## Konsequenzen

- Die Führung bestehender Runden wird einmal neu bestimmt. Punkte, `lead_changes`, die
  Siege in der Wall of Fame und gespeicherte Snapshots bleiben unverändert.
- Wird in einer älteren Runde ein Bier gelöscht, berechnet der Server deren Punkte und
  Führungswechsel nach der neuen Regel.
- Ältere App-Versionen sortieren die Liste bis zum Update weiter nach Punkten.
- Bei Gleichstand führt, wer die Anzahl zuerst erreicht hat. Das ist wie bisher nur ein
  Entscheid bei gleicher Menge und keine Belohnung für Tempo (ADR 0005).

## Fundstellen

`app/supabase/migrations/20261226000100_rank_by_beers.sql`,
`app/supabase/tests/database/19_rank_by_beers.test.sql`,
`app/src/utils/home/homeEventData.ts`
