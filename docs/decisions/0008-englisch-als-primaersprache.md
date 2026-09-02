# ADR 0008 — Englisch als Primärsprache im App Store

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 6.4

## Kontext

Die App war sprachlich uneinheitlich: sämtliche Nutzertexte im Code sind englisch
(„Who's drinking?", „Legends Gallery", „Safe Ride Monitor"), die Info.plist-Strings in
`app.json` und die Rechtstexte dagegen deutsch.

Das ist kein Ablehnungsgrund, aber ein Reviewer, der eine deutsche Einreichung mit
deutschen Screenshots öffnet und eine englische Oberfläche sieht, stolpert darüber.

## Entscheidung

**Englisch ist die Primärsprache** in App Store Connect. Die UI bleibt englisch,
Screenshots und Store-Texte sind englisch.

Die Info.plist-Purpose-Strings (`NSCameraUsageDescription`,
`NSPhotoLibraryAddUsageDescription`, `NSPhotoLibraryUsageDescription`) werden vor dem
Build auf Englisch angeglichen — sie erscheinen im System-Dialog und sind der einzige
verbleibende deutsche Text in der App.

**Die Rechtstexte bleiben deutsch.** Sie richten sich an den Schweizer Betrieb und
adressieren DSGVO/DSG. Ein Reviewer erwartet dort keine Übereinstimmung mit der
UI-Sprache.

## Verworfene Alternativen

**UI auf Deutsch lokalisieren.** Passend zum CH/DE-Markt und zu den Rechtstexten.
Verworfen für 1.0.0: sämtliche Nutzertexte liegen als Literale im Code, es gibt keinen
i18n-Layer, und jede Änderung träfe die bestehenden Label-Tests. Zu grosser Eingriff
kurz vor der Einreichung.

**Zweisprachig (i18n DE+EN).** Beste Marktpassung, grösster Aufwand — braucht einen
i18n-Layer, Übersetzung aller Strings und lokalisierte Store-Assets. Kandidat für eine
spätere Version, nicht für 1.0.0.

## Konsequenzen

- Store-Auftritt und App sind konsistent englisch; der Sprachbruch beschränkt sich auf
  die Rechtstexte, wo er erklärbar ist.
- Der Zielmarkt (Schweiz/Deutschland) bekommt eine englische Oberfläche. Für die
  Zielgruppe vertretbar, aber der wahrscheinlichste Grund, diesen ADR später zu
  revidieren.
- Die Support-Seite gibt aktuell „Sprachen: Deutsch" an — vor der Einreichung
  entscheiden, ob dort Deutsch und Englisch stehen soll.
- Sobald i18n eingeführt wird, löst der neue ADR diesen hier ab.

## Fundstellen

- `app/app.json` — `ios.infoPlist`
- `docs/deployment/app-store-submission.md` — Abschnitte 2.3 und 4
- `web/legal/public/support.html`
