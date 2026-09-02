# ADR 0004 — Die App gibt keine Fahrtauglichkeits-Aussage ab

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 4.2 und 4.5 (Guideline 1.4.1, Physical Harm)

## Kontext

Die Karte „Safe Ride Monitor" zeigte unterhalb von 0,5 ‰ ein grünes `check-circle`.
Der Warnhinweis „You're over the limit. Please don't drive." erschien ausschliesslich
im Gegenzweig. Unterhalb der Schwelle signalisierte die Karte also aktiv grünes Licht
zum Fahren.

Die Grundlage dafür ist eine Widmark-Schätzung aus Anzahl Bier, Gewicht und Geschlecht
— mit Default-Gewicht 75 kg, wenn nichts gesetzt ist. Diese Rechnung ist nicht
geeignet, Fahrtauglichkeit zu beurteilen. Inkonsistent dazu trug die *andere*
BAC-Anzeige (`ProfileBACCard`) längst einen korrekten Disclaimer.

Zusätzlich wählte der Button „Call Taxi" eine Beispielnummer (`tel:0800800800`,
im Code als solche kommentiert) — ein sichtbarer Platzhalter ausgerechnet im
Sicherheitspfad.

## Entscheidung

Die Karte gibt keine Fahrtauglichkeit mehr aus:

- Neutrales Icon in neutraler Farbe statt grün/rot, Titel „Get Home Safely" statt
  „Safe Ride Monitor".
- Der Hinweis „Never drive after drinking." steht **immer** da, nicht nur im
  Warnfall.
- Darunter dauerhaft der Disclaimer: grobe Schätzung, keine Messung, keine
  Rechtsberatung, kein Hinweis auf Fahrtauglichkeit.
- `stats.canDrive` steuert keine Darstellung mehr.
- „Call Taxi" wird zu „Find a Taxi" und öffnet die Taxi-Suche in der Karten-App
  (`maps.apple.com` / `geo:` / Google-Maps-Fallback) statt einer hartkodierten Nummer.

## Verworfene Alternativen

**Fahrtauglichkeits-Logik ganz entfernen** (`canDrive`, `LEGAL_LIMIT_PER_MILLE`).
Die sicherste Variante. Verworfen, weil die Promille-Schätzung selbst ein sinnvolles
Feature ist und die Neutralisierung dasselbe Ziel erreicht, ohne es zu verlieren.
Bleibt die Rückfalloption, falls ein Reviewer die Karte trotzdem beanstandet.

**Die Karte komplett entfernen.** Null Risiko, aber auch der Uber-/Taxi-Nutzen — der
tatsächliche Sicherheitsgewinn der Karte — fiele weg.

**Eine echte regionale Taxinummer eintragen.** Verworfen: die App wird nicht auf eine
Region eingeschränkt, jede feste Nummer wäre für die meisten Nutzenden falsch. Die
Karten-Suche funktioniert überall.

## Konsequenzen

- Die App macht keine Aussage mehr darüber, ob jemand fahren darf. Das ist beabsichtigt
  und in der Karte selbst ausgeschrieben.
- `canDrive` bleibt in `safety.ts` erhalten (Datenfeld, Tests), hat aber keine
  UI-Wirkung mehr. Wer es künftig anzeigt, hebelt diesen ADR aus.
- Der Taxi-Button verlässt die App und braucht keine Pflege mehr.

## Fundstellen

- `app/src/components/features/SafeRideCard.tsx`
- `app/src/services/safety.ts`
- `app/src/components/features/ProfileBACCard.tsx` (Vorbild für den Disclaimer)
