# ADR 0005 — Achievements belohnen kein Trinktempo

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 4.3 und 4.4

## Kontext

Das Achievement „Hat Trick" wurde für **drei Biere in unter einer Stunde** vergeben —
Beschreibung wörtlich: „Drank 3 beers in under 1 hour." Das ist definitionsgemäss
Binge-Drinking, und der Text spricht die Belohnung dafür aus.

Der Wettbewerbsaspekt ist der Kern der App (Leaderboard auf dem Startscreen, „Hot
Streak"-Anzeige, Legends Gallery). Apple lehnt Trink-Wettbewerbs-Apps nicht
automatisch ab, reagiert aber empfindlich auf Mechaniken, die *Geschwindigkeit*
prämieren. „Hat Trick" war der riskanteste Einzelposten. Gleichzeitig fehlte in der
gesamten App ein Hinweis auf verantwortungsvollen Konsum — ausser einem Satz im
Profil-Screen.

## Entscheidung

1. **„Hat Trick" verliert das Zeitfenster.** Die Badge zählt jetzt drei Biere
   desselben Nutzers **im selben Event**, unabhängig vom Zeitraum. Beschreibung:
   „Logged 3 beers at the same event." Damit belohnt sie Teilnahme statt Tempo.
2. **Die Badge-ID `hat_trick` bleibt.** Bereits vergebene Achievements sollen nicht
   verschwinden; nur Text und Bedingung ändern sich.
3. **Client und Trigger sind deckungsgleich.** Die Bedingung steht an zwei Stellen
   (`checkAchievements` im Client, `award_achievements()` als DB-Trigger) und muss
   gleich bleiben — sonst vergibt die Datenbank Badges, die der Client nicht erklärt.
   Beide zählen jetzt pro Nutzer und pro Event.
4. **Dauerhafter Hinweis auf verantwortungsvollen Konsum** als eigene Komponente in
   Home-Screen, Add-Flow, Settings und im Age-Gate — unaufdringlich, aber immer
   sichtbar.

„Night Owl" (Bier nach 02:00) und „Century Club" (100 Biere) bleiben unverändert: sie
belohnen Zeitpunkt bzw. Gesamtzahl über die Lebensdauer, nicht Geschwindigkeit.

## Verworfene Alternativen

**„Hat Trick" ersatzlos streichen.** Verworfen, weil bestehende Achievements dann aus
den Profilen verschwänden und die Badge-Liste eine Lücke bekäme. Die Umdeutung
erreicht dasselbe Ziel ohne Datenverlust.

**Nur den Beschreibungstext ändern, Bedingung lassen.** Verworfen: die Mechanik würde
weiterhin Tempo belohnen, nur verdeckt. Das ist schlechter als der offene Zustand
vorher.

**Leaderboards entschärfen** (Gesamtmengen ausblenden, Serien entfernen). Verworfen:
das ist das Produkt. Der ausgleichende Hinweis auf verantwortungsvollen Konsum ist die
verhältnismässige Antwort.

## Konsequenzen

- Bestehende `hat_trick`-Einträge behalten ihre Bedeutung nicht mehr exakt. Akzeptiert
  — es ist eine Spassbadge, kein Vertrag.
- „Hat Trick" wird häufiger vergeben als vorher (jeder, der an einem Event drei Biere
  erfasst).
- Migration `019` ersetzt `award_achievements()` vollständig; sie ist die neue Quelle
  gegenüber `005` und `006`.
- Wer künftig ein Achievement ergänzt, muss beide Stellen anfassen und darf kein
  Zeitfenster als Belohnungskriterium einführen.

## Fundstellen

- `app/src/services/achievements.ts`
- `app/supabase/migrations/20261219000300_hat_trick_no_speed.sql`
- `app/src/components/features/ResponsibleDrinkingNotice.tsx`
- `app/src/__tests__/integration/leaderboardAchievements.spec.ts`
