# ADR 0013 — Jede Runde ist eine eigene Gruppe

**Status:** Vorgeschlagen (2026-12-24)
**Datum:** 2026-12-24
**Auslöser:** Prüfung vor dem Launch (Guidelines 2.1, 3.1.1 und 5.1.1)

## Kontext

Die App war für eine einzelne Freundesgruppe gebaut: Alle Profile, Biere und Runden waren
für alle Nutzenden lesbar, aktiv war die neueste Runde überhaupt, und nur Admin-Profile
durften eine Runde starten. Im App Store laden aber voneinander unabhängige Gruppen die
App. Neue Profile bekommen aus gutem Grund keine Admin-Rechte (ADR 0001) und konnten
deshalb keine eigene Runde starten, auch nicht mit gekauftem Pass.

## Entscheidung

1. Die Runde (Event) ist die Gruppe. Jedes Profil darf mit einem Pass eine Runde starten und
   organisiert sie.
2. Lesbar sind nur Runden, die man gestartet hat oder denen man beigetreten ist, samt
   Teilnehmenden. Die Regel liegt in den RLS-Policies, nicht in der App.
3. Beitreten heisst: den QR-Code mit der Event-UUID scannen oder von der Organisation
   hinzugefügt werden. Wer in einer Runde ein Bier hat, ist Mitglied.
4. Aktiv ist die Runde, der das aktuelle Profil zuletzt beigetreten ist. Eine Runde,
   deren Zeit abgelaufen ist, zählt nur, wenn es keine laufende gibt.
5. `users.is_admin` ist nur noch die Moderationsrolle des Betreibers.
6. Gewicht, Geschlecht und Einstellungen sind für andere nicht abrufbar.
7. Profilnamen sind nicht mehr weltweit eindeutig.
8. Runden entstehen nur über `start_round` (ADR 0011).

## Alternativen

**Eigenes Gruppen-Modell mit Einladungen.** Sauberer für Stammtische mit vielen Runden,
aber ein grösserer Umbau mit neuer Oberfläche. Bleibt später möglich.

**Bei einer Gruppe bleiben und die App nicht gelistet vertreiben.** Kein Umbau, aber kein
öffentlicher Launch, und die In-App-Käufe hätten kaum einen Zweck.

**Nur in der App filtern.** Die Daten blieben über die API für alle lesbar.

## Konsequenzen

- Migrationen und App-Build gehören zusammen. Ältere Builds zeigen nach der Migration nur
  noch eigene Runden und lehnen den Rundenstart ohne Admin-Rechte weiterhin selbst ab.
- Das vorbereitete Admin-Profil für die App-Prüfung entfällt.
- Wer den QR-Code weitergibt, gibt Zugang zur Runde. Entfernte Mitglieder verlieren ihn.

## Fundstellen

`app/supabase/migrations/20261224000500_independent_groups.sql`,
`app/supabase/tests/database/17_independent_groups.test.sql`,
`app/src/hooks/useEventsQuery.ts`
