# ADR 0003 — Blockierendes Age-Gate, gespeichert wird nur das Ergebnis

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 4.1 (Guideline 1.1.7 / 5.1.1)

## Kontext

Der einzige Zweck der App ist das Protokollieren von Alkoholkonsum. Es gab keinerlei
Altersabfrage — die Suche nach `age gate`, `18+`, `birth`, `volljährig` lieferte null
Treffer, die App startete direkt ins Leaderboard. Apple erwartet für diese Kategorie
ein Age-Rating von 17+ und verlangt in der Praxis regelmässig zusätzlich ein
In-App-Age-Gate.

## Entscheidung

Ein Gate, das die gesamte App umschliesst (`AgeGate` in `_layout.tsx`, innerhalb der
Provider, ausserhalb der Tabs). Die App wird erst gerendert, wenn die Frage beantwortet
ist.

- **Zwei Antworten**, beide mit Konsequenz: „I am 18 or older" schaltet frei,
  „I am under 18" führt in einen Sperrbildschirm ohne Weg in die App. Ein Gate, das
  man wegtippen kann, ist keins.
- **Gespeichert wird ausschliesslich das Ergebnis** (`confirmed` / `declined`) im
  SecureStore, **kein Geburtsdatum**.
- Schlägt das Lesen fehl, gilt `unknown` und es wird erneut gefragt — lieber ein
  zusätzliches Gate als ein übersprungenes.
- Das Gate zeigt zusätzlich den Hinweis auf verantwortungsvollen Konsum und verlinkt
  die Datenschutzerklärung.

## Verworfene Alternativen

**Geburtsdatum abfragen und speichern.** Genauer, aber es erzeugt ein zusätzliches
personenbezogenes Datum, das deklariert, geschützt und gelöscht werden müsste — für
eine reine Ja/Nein-Schranke unverhältnismässig. Datensparsamkeit gewinnt.

**Nur das Age-Rating in App Store Connect setzen.** Verworfen: das Rating steuert die
Sichtbarkeit im Store, ersetzt aber die In-App-Schranke nicht, die Reviewer bei
Alkohol-Apps regelmässig erwarten.

**Gate erst vor dem ersten Bier-Log.** Verworfen: das Leaderboard mit Trinkmengen ist
schon vorher sichtbar.

**Ergebnis in der Datenbank speichern.** Verworfen: die Bestätigung gilt für das
Gerät, nicht für ein Profil — und vor der Bestätigung gibt es noch gar kein Profil.

## Konsequenzen

- Erststart hat einen zusätzlichen Schritt.
- Die Ablehnung ist auf dem Gerät endgültig, solange die App-Daten bestehen. Ein
  „Ich habe mich vertippt"-Weg existiert bewusst nicht; Abhilfe ist Neuinstallation.
- In App Store Connect müssen Age-Rating **17+** und „Alcohol, Tobacco, or Drug Use or
  References" = **Frequent/Intense** gesetzt werden, sonst widerspricht die Deklaration
  dem sichtbaren Verhalten.
- Tests müssen den Provider-Baum mitdenken: das Gate sitzt zwischen `AppProvider` und
  den Tabs.

## Fundstellen

- `app/src/components/AgeGate.tsx`, `app/src/services/ageGate.ts`
- `app/src/app/_layout.tsx`
- `app/src/__tests__/AgeGate.spec.tsx`
