# Architecture Decision Records

Jede Datei hält **eine** Entscheidung fest: warum sie so und nicht anders getroffen
wurde, und was daraus folgt. ADRs werden nicht überschrieben — wird eine Entscheidung
revidiert, entsteht ein neuer ADR, der den alten als `Abgelöst durch` markiert.

Format je Datei: Status · Kontext · Entscheidung · Verworfene Alternativen ·
Konsequenzen · Fundstellen.

| # | Entscheidung | Status | Datum |
| --- | --- | --- | --- |
| [0001](0001-keine-supabase-auth-rls-ueber-rpcs.md) | Keine Supabase-Auth in 1.0.0 — RLS über SECURITY-DEFINER-RPCs | Ersetzt durch [ADR 0001 (Architektur)](../architecture/adr-0001-anonymous-auth-profile-ownership.md) | 2026-08-21 |
| [0002](0002-account-loeschung-serverseitig.md) | Account-Löschung serverseitig als einzelne RPC | Akzeptiert | 2026-08-21 |
| [0003](0003-blockierendes-age-gate.md) | Blockierendes Age-Gate, nur das Ergebnis wird gespeichert | Akzeptiert | 2026-08-21 |
| [0004](0004-safe-ride-ohne-fahrtauglichkeit.md) | Keine Fahrtauglichkeits-Aussage in der App | Akzeptiert | 2026-08-21 |
| [0005](0005-achievements-ohne-tempo.md) | Achievements belohnen kein Trinktempo | Akzeptiert | 2026-08-21 |
| [0006](0006-kein-crash-ohne-supabase-konfiguration.md) | Fehlende Supabase-Konfiguration darf die App nicht abstürzen lassen | Akzeptiert | 2026-08-21 |
| [0007](0007-rechtstexte-extern-basis-url-aus-env.md) | Rechtstexte extern gehostet, Basis-URL aus der Umgebung | Akzeptiert | 2026-08-21 |
| [0008](0008-englisch-als-primaersprache.md) | Englisch als Primärsprache im App Store | Akzeptiert | 2026-08-21 |
| [0009](0009-datenbank-tests-ausfuehren-bekannte-fehler-markieren.md) | Datenbanklogik wird ausgeführt getestet, bekannte Fehler werden markiert | Akzeptiert | 2026-12-21 |
| [0010](0010-punkte-ohne-tempo-bonus.md) | Punkte belohnen kein Trinktempo | Akzeptiert | 2026-12-21 |
| [0011](0011-rundenstart-atomar-serverseitig.md) | Rundenstart als eine Server-Transaktion | Akzeptiert | 2026-12-21 |
| [0012](0012-promille-pro-bier-neutrale-texte.md) | Promille-Schätzung pro Bier, neutrale Texte | Akzeptiert | 2026-12-21 |
| [0013](0013-unabhaengige-runden.md) | Jede Runde ist eine eigene Gruppe | Vorgeschlagen | 2026-12-24 |
| [0014](0014-rangliste-nach-bieren.md) | Die Rangliste zählt Biere, nicht Punkte | Vorgeschlagen | 2026-12-26 |

Auslöser für 0001–0008 war durchgehend `docs/deployment/pre-submission-audit.md`
(Audit vom 2026-08-16). Der Umsetzungsstand steht in
`docs/deployment/app-store-submission.md`.
