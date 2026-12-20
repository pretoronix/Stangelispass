# ADR 0001 — Keine Supabase-Auth in 1.0.0, RLS über SECURITY-DEFINER-RPCs

**Status:** Ersetzt (2026-12-19) durch [Anonymous sign-ins and profile ownership](../architecture/adr-0001-anonymous-auth-profile-ownership.md) — die RPCs vertrauten einer vom Client gelieferten `p_user_id`; mit Anonymous Sign-Ins prüfen sie jetzt `auth.uid()`.
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 2.1, 2.2, 2.3, 1.2

## Kontext

Stängelispass hat nie eine Supabase-Auth-Session aufgebaut. `signUp`, `signInWith*`
und `auth.uid()` kommen im Client nirgends vor; Profile sind reine Datenbankzeilen,
die per Namenseingabe angelegt und per Tap übernommen werden. Das ist bewusst so
gebaut — die App ist eine gemeinsame Runde am Tisch, kein persönliches Konto.

Die Folge war allerdings, dass jede Tabelle eine `FOR ALL USING (true) WITH CHECK
(true)`-Policy trug. Da der Anon-Key im App-Bundle liegt und öffentlich ist, war die
gesamte Datenbank damit les- und schreibbar:

- Push-Token aller Nutzenden abziehbar → beliebige Push-Nachrichten an alle möglich
- `users.is_admin` auf beliebigen Zeilen setzbar
- Lifetime- und Promo-Codes vollständig auslesbar → Freischalt-Modell trivial umgehbar

`auth.uid()` ist ohne Session immer `NULL` und taugt deshalb nicht als
Policy-Grundlage. Die `comments`-Policies bewiesen das: sie prüfen gegen `auth.uid()`
und evaluieren dadurch immer zu `false`.

## Entscheidung

Für 1.0.0 wird **keine** Auth eingeführt. Stattdessen:

1. **Geteilte Inhalte bleiben offen.** Leaderboards, Biere, Events, Kommentare sind
   für `anon` zugänglich — das ist das Produktverhalten und wird in der
   Datenschutzerklärung ausdrücklich offengelegt.
2. **Geheimnisse und Identitäts-Artefakte werden gesperrt.** `device_tokens`,
   `promo_codes` und `lifetime_pass_codes` sind für `anon` vollständig revoked.
   Zugriff nur noch über `SECURITY DEFINER`-Funktionen, die je genau eine Operation
   erlauben und den Bestand nie an den Client geben (Auflistung nur der selbst
   ausgegebenen Codes, und nur für Admins).
3. **Privilegien- und Bezahl-Spalten werden per Trigger geschützt.**
   `guard_user_privilege_columns` setzt `is_admin`, `lifetime_pass*` und
   `paid_event_credits_*` bei Schreibzugriffen der Rollen `anon`/`authenticated`
   zurück auf den alten Wert. SECURITY-DEFINER-Funktionen laufen als Owner und dürfen
   sie weiterhin setzen. Ausnahme: das allererste Profil eines leeren Projekts darf
   Admin werden.
4. **`api.*`-Views** bekommen `security_invoker = on`, sonst bleibt über das
   `api`-Schema ein vollständiger RLS-Bypass offen.

## Verworfene Alternativen

**Echtes Supabase Auth (Apple Sign-In / Magic Link).** Sauberste Lösung: Profile an
`auth.uid()` gebunden, ownership-basierte Policies, die vorhandenen
`comments`-Policies würden funktionieren. Verworfen für 1.0.0, weil es Login-Flow,
Migration aller bestehenden Profile und einen Durchgriff durch sämtliche Services
bedeutet — und weil das Produkt ohne Login gedacht ist: am Tisch tippt man auf einen
Namen, man meldet sich nicht an.

**Anonymous Auth (`signInAnonymously`).** Jeder Client bekäme eine echte `auth.uid()`
ohne Login-UI. Verworfen, weil Geräteverlust dann Profilverlust bedeutet und das
Kernverhalten — dasselbe Profil von mehreren Geräten bedienen — bricht.

**Spaltenweise Leserechte auf `users`** (Gewicht/Geschlecht für `anon` sperren).
Verworfen, weil `getUsers` und praktisch alle Aufrufer `select("*")` verwenden und die
Werte für die eigene Promille-Schätzung ohnehin im Client landen müssen. Der
Schutzgewinn wäre gering, der Umbau gross. Stattdessen: Offenlegung in der
Datenschutzerklärung und beide Felder optional.

## Konsequenzen

- Profile, Trinkdaten und Leaderboards bleiben für alle Nutzenden sichtbar und ein
  Profil ist von jedem Gerät übernehmbar. Das ist ein bewusst akzeptiertes Risiko und
  in der Datenschutzerklärung im Abschnitt „Sichtbarkeit für andere Nutzende"
  benannt.
- `is_admin` ist nicht mehr client-setzbar. Admin-Rechte müssen ab dem zweiten Profil
  direkt in der Datenbank vergeben werden.
- Der Kauf-Pfad (IAP, ab v1.1) kann `lifetime_pass` nicht mehr aus dem Client setzen.
  Er braucht eine eigene RPC, die den Apple-Receipt serverseitig prüft. Vermerkt an
  `applyPromoReward` in `useEventPasses.ts`.
- Die Compare-and-Swap-Schleife für Guthaben im Client entfällt: die Buchung ist jetzt
  in einer SQL-Anweisung unter Zeilensperre atomar.
- Wird später doch Auth eingeführt, sind die RPCs die richtige Nahtstelle: die Prüfung
  wandert in die Funktionen, die Client-Signaturen bleiben.

## Fundstellen

- `app/supabase/migrations/20261219000100_rls_hardening.sql`
- `app/src/services/notifications.ts` — `register_device_token`, `unregister_device_token`
- `app/src/services/promoCodes.ts`, `app/src/services/lifetimePass.ts`
- `app/src/services/eventPasses.ts` — `consume_event_credit`, `grant_event_credits`
- `docs/legal/privacy-policy.md` — Abschnitt „Sichtbarkeit für andere Nutzende"
