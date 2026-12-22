# ADR 0012 — Promille-Schätzung pro Bier, ohne beruhigende Texte

**Status:** Akzeptiert (2026-12-21)
**Datum:** 2026-12-21
**Auslöser:** Funktions-Review; ergänzt [ADR 0004](0004-safe-ride-ohne-fahrtauglichkeit.md)

## Kontext

`calculateBAC` rechnet den Abbau ab dem ersten Bier gegen die gesamte Menge. Ein Bier am
Mittag und fünf gerade eben ergeben 0, und das Profil zeigt „Sober". Die Karte auf dem
Startscreen rechnet ab Rundenbeginn und verschwindet bei 0 ganz. Die App unterschätzt also
gerade dann, wenn jemand viel getrunken hat (Guideline 1.4).

## Vorschlag

1. Eine gemeinsame Berechnung für beide Karten, `estimateBacFromTimestamps(...)`: Abbau
   Bier für Bier entlang der eigenen Zeitstempel, nie unter 0 zwischen zwei Bieren.
2. „Sober", „Feeling buzzed" und „Blackout territory" werden durch neutrale Texte
   ersetzt. Bei 0 steht dort „No estimate", nicht „Sober".
3. „Get Home Safely" bleibt sichtbar, sobald in der Runde ein Bier erfasst wurde.
4. Ein gemeinsames Standardgewicht statt heute 75 kg und 80 kg.

## Alternativen

**Schätzung ganz entfernen.** Kleinstes Risiko; bleibt die Rückfalloption aus ADR 0004.

## Konsequenzen

- Angezeigte Werte steigen für viele Nutzende. Das ist beabsichtigt.
- Es bleibt eine grobe Schätzung; der Disclaimer aus ADR 0004 gilt unverändert.
