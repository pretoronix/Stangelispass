# ADR 0002 — Account-Löschung serverseitig als einzelne RPC

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 1.1 (App Store Guideline 5.1.1(v))

## Kontext

Apple verlangt für jede App, die Account-*Erstellung* unterstützt, eine
Löschmöglichkeit **innerhalb** der App — kein Weblink, keine Support-Mail. Im Code
existierte kein Löschpfad: die Suche nach `deleteAccount`, `delete_user`, `Konto
löschen` lieferte null Treffer. Die einzigen löschungsnahen Aktionen waren
`handleLogout` (setzt nur den lokalen State auf `null`) und „Clear Cache" (löscht nur
lokal).

Ein Reviewer, der in den Settings ein Profil anlegt, erzeugt einen dauerhaften
serverseitigen Datensatz mit Name, Gewicht, Geschlecht, Trinkhistorie und Push-Token —
und findet keinen Weg, ihn wieder zu entfernen. Das ist ein sicherer
Ablehnungsgrund.

## Entscheidung

Die Löschung liegt in **einer** `SECURITY DEFINER`-Funktion
`public.delete_user_account(p_user_id uuid)`, nicht in einer Kette von Client-Queries.

Die Funktion räumt in dieser Reihenfolge auf:

1. Push-Token zuerst — danach erreicht den Account keine Benachrichtigung mehr, selbst
   wenn ein späterer Schritt scheitert.
2. Ausstehende Benachrichtigungen an den Account.
3. `ON DELETE SET NULL`-Referenzen explizit bereinigen (`beers.added_by`,
   `events.created_by`, `events.current_leader`, `beer_stamps.issued_by`/`consumed_by`,
   `event_memberships.invited_by`, Code-Tabellen).
4. `event_leader_state`/`event_leader_snapshots` löschen.
5. Profilzeile löschen — alles mit `ON DELETE CASCADE` geht mit: `beers`,
   `achievements`, `wall_of_fame`, `toasts`, `beer_stamps`, `comments`,
   `event_game_stats`, `event_memberships`.

Der Aufruf ist idempotent: ein bereits gelöschter Account gilt als erfolgreich
gelöscht.

Im Client: eigene Sektion „Account" in den Settings mit destruktiv gestyltem Eintrag,
erreichbar in zwei Taps, nicht hinter Admin-Rechten und nicht im
Nutzer-Verwaltungs-Modal versteckt. Bestätigung zweistufig — erst eine Aufzählung
dessen, was gelöscht wird, dann eine zweite, endgültige Bestätigung. Danach
`setCurrentUser(null)`, was auch den SecureStore-Eintrag räumt.

## Verworfene Alternativen

**Löschung als Client-Query-Kette.** Verworfen: nicht transaktional (ein Abbruch in
der Mitte lässt Fragmente zurück) und abhängig davon, welche Tabellen der Anon-Key
gerade schreiben darf — was sich mit ADR 0001 gerade geändert hat.

**Nur die Profilzeile löschen** und auf `ON DELETE CASCADE` vertrauen. Verworfen: die
`SET NULL`-Referenzen blieben als anonyme Leichen zurück, und `event_leader_state`
hätte verwaiste Einträge behalten.

**Events des Accounts mitlöschen.** Verworfen: an einem Event hängen die Daten aller
anderen Teilnehmenden. Stattdessen wird nur der Personenbezug entfernt
(`events.created_by = NULL`). Das ist in der Datenschutzerklärung und im
Bestätigungsdialog ausgewiesen.

**Löschung per Edge Function mit `service_role`.** Für 1.0.0 nicht nötig, weil kein
`auth.users`-Eintrag existiert, der zusätzlich zu löschen wäre. Sobald ADR 0001
revidiert wird und echte Auth kommt, muss `auth.admin.deleteUser()` ergänzt werden —
dann ist eine Edge Function der richtige Ort.

## Konsequenzen

- Der Löschweg ist unabhängig von den RLS-Rechten des Anon-Keys und bleibt auch nach
  weiterer Härtung funktionsfähig.
- Events überleben die Löschung ihres Erstellers. Das muss dokumentiert bleiben, sonst
  wirkt es wie unvollständige Löschung.
- Bei Einführung echter Auth ist ein Zusatzschritt fällig (`auth.admin.deleteUser`).
- Die Support-Seite beschreibt nicht mehr den E-Mail-Weg, sondern den In-App-Pfad.

## Fundstellen

- `app/supabase/migrations/20261219000200_delete_user_account.sql`
- `app/src/services/account.ts`, `app/src/services/__tests__/account.spec.ts`
- `app/src/components/settings/AccountSection.tsx`
- `app/src/hooks/settings/useUserManagement.ts` — `handleDeleteAccount`
- `docs/legal/privacy-policy.md`, `web/legal/public/support.html`
