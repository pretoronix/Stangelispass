# Stängelispass — App Store Connect Listing (v1.0.0)

> Copy-paste-fertige Metadaten für die Erstauslieferung.
> **Lokalisierungen (entschieden 2026-12-19):** Primärsprache **English (U.S.)**,
> zusätzlich Lokalisierung **German (de-DE)**. Beide Sets werden in App Store Connect
> hochgeladen: jeweils den englischen Block und die deutsche Variante darunter verwenden.
> Die App-UI ist englisch; die Screenshots sind für beide Lokalisierungen dieselben.
> Stand: v1.0.0, `app.json` → `version: 1.0.0`, `bundleIdentifier: com.stangelispass.app`.
>
> **In-App-Käufe (v1.0, Branch `feat/iap-event-passes`):** Event-Pass
> (`com.stangelispass.app.eventpass.1`, Consumable) und Lifetime-Pass
> (`com.stangelispass.app.lifetime`, Non-Consumable) über StoreKit 2. §3, §7, §8, §10
> und §12 beschreiben diesen Stand. Promo-Codes bleiben als Gratis-Giveaway erhalten.
> iPad wird nicht unterstützt (`supportsTablet: false`) — **keine iPad-Screenshots hochladen.**

---

## 1. App-Name & Subtitle

> **Sprache der Listing-Texte:** Primärsprache in ASC ist **Englisch**
> (`docs/deployment/app-store-submission.md` §4), passend zur englischen App-UI.
> Alle paste-fertigen Blöcke in §1–§5 sind darum englisch; eine optionale deutsche
> Lokalisierung steht jeweils darunter. Die finale Feld-für-Feld-Fassung steht
> gesammelt in **§6a**.
>
> **Regeln für alle Texte (geprüft, Stand dieses Commits):**
> - **Guideline 1.4.3** — kein Wording, das schnelles, viel oder kompetitives Trinken
>   bewirbt: keine „Rangliste/wer trinkt am meisten", kein „Challenge", kein Tempo,
>   keine Streaks, keine Mengenziele. Framing: gemeinsam festhalten, Deckel/Rechnung
>   führen, Erinnerungen, Verantwortung.
> - **Guideline 3.1.1** — Event-Pässe gibt es nur als In-App-Kauf. Listing-Texte dürfen
>   das nennen, aber **keine Preise** (variieren je Storefront) und kein „mit Code
>   freischalten" / „Code kaufen".
> - **Ehrlichkeit** — jede Feature-Aussage ist am Code belegt (Tabelle in §3).

### App Name (max. 30 Zeichen)

```
Stängelispass
```

**13 Zeichen** ✅ (14 Bytes UTF-8 wegen `ä`; Apple zählt Zeichen)

### Subtitle (max. 30 Zeichen)

```
Beer tally for your crew
```

**24 Zeichen** ✅

Alternativen:

| Variante | Zeichen | Hinweis |
| --- | --- | --- |
| `Beer tally for your crew` | 24 | **gewählt** |
| `Keep the tab with friends` | 25 | ohne „Beer" → `beer` dann in Keywords aufnehmen |
| `Your group's shared beer log` | 28 | |

Deutsche Lokalisierung (optional): `Bierdeckel für deine Crew` (25 Zeichen).

Verworfen (1.4.3): `Biertracker für deine Crew` war okay, aber die frühere Kombination mit
„Rangliste" in den Keywords und „Wer trinkt am schnellsten?" im Promo-Text ergab
ein kompetitives Gesamtbild.

---

## 2. Keywords (max. 100 Bytes)

```
counter,tracker,log,friends,group,round,tab,bill,pub,bar,party,event,qr,stammtisch,badges,history
```

**97 Bytes / 97 Zeichen** ✅ (reines ASCII)

Regeln, die hier eingehalten sind:
- Kommasepariert **ohne** Leerzeichen.
- Keine Wörter aus Name (`Stängelispass`) oder Subtitle (`Beer`, `tally`, `for`,
  `your`, `crew`) — Apple indexiert diese Felder bereits.
- Singular statt Plural, wo möglich (Apple matcht Wortstämme).
- Keine Markennamen Dritter, keine Wettbewerberbegriffe.
- **1.4.3:** keine Begriffe wie `drinking game`, `challenge`, `leaderboard`,
  `rangliste`, `saufen`, `chug`, `promillerechner`.

Deutsche Lokalisierung (optional, 87 Zeichen / 88 Bytes):

```
zähler,trinkrunde,freunde,gruppe,runde,deckel,rechnung,kneipe,party,event,qr,stammtisch
```

**Gestrichen gegenüber der Vorfassung (1.4.3):** `rangliste`, `trinken`, `promille`;
aus der Reserve-Liste `saufen`, `bestenliste`, `promillerechner`.

---

## 3. Description (max. 4000 Zeichen)

> Englische Primärfassung: **2264 Zeichen** ✅ (Limit 4000). Gezählt per Skript, siehe §6a.

```
Stängelispass is a shared beer log for your group of friends. Keep track of who had what during a night out, keep the tab straight, and look back on the evening together the next day.

ONE TAP TO LOG
Pick a name and tap "Add 1 Beer!". No sign-up and no password - a profile is just a display name.

QR CODES FOR THE TABLE
Every member has a personal QR code. The organizer scans it and the entry lands under the right name, even if only one phone is on the table. Friends can also join a round by scanning. The camera is only used for scanning; no photos are taken or stored.

ROUNDS
Start a round for the barbecue, the pub night or the regulars' table. Entries, totals and costs are kept separate for each round.

EVENT PASSES
Your first round is free. Each further round uses one event pass, available as an in-app purchase. A one-time Lifetime Pass covers all future rounds for your profile.

SHARED, LIVE TALLY
The round's tally updates in real time on every phone, so the whole group sees the same numbers and nobody has to keep count on a beer mat.

THE TAB
The organizer sets a price per beer when starting a round, and everyone sees their running total. You settle up among yourselves - the app does not handle payments between you. Export a round as a CSV file if you want to keep the numbers.

WHO PAYS?
Can't decide who gets the next one? One tap picks someone from the round at random. Just for fun - nothing is staked and nothing is won.

COMMENTS
Comment on any entry in the round history. The best lines of the night stay with the moment they belong to.

BADGES
Light-hearted badges such as Early Bird, Night Owl and Weekend Warrior. None of them reward drinking fast.

LEGENDS GALLERY
Finished rounds are kept in the Legends Gallery, so the stories of good nights stay with the group.

NOTIFICATIONS
Get a push notification when someone in your group starts a round.

GET HOME SAFELY
An optional, rough blood alcohol estimate (Widmark formula) with a clear reminder never to drive after drinking, plus buttons to open Uber or search for a taxi. It is not a measurement and never tells you that you are fit to drive.

--------------------------------

RESPONSIBILITY
Stängelispass is for adults aged 18 and over. It does not sell alcohol, take orders or link to any vendor, and it does not set drinking goals or reward drinking speed.

Drink responsibly. Know your limit, look after each other, and never drive after drinking.
```

> **Formatierungshinweis:** ASC zeigt reinen Text mit Zeilenumbrüchen. Keine Emojis.
> Grossbuchstaben-Zwischenüberschriften funktionieren gut als Trennung.

### Feature-Belege (jede Aussage der Description am Code geprüft)

| Aussage | Beleg |
| --- | --- |
| „Add 1 Beer!" mit einem Tipp, kein Login, Profil = Name | `app/src/components/add/SelectedUserCard.tsx:43-47`; `app/src/services/users.ts:60-62` |
| Persönlicher QR-Code, Organizer scannt und loggt | `app/src/components/features/QRGenerator.tsx` (Modi `log`/`participant_log`), `app/src/hooks/home/useScanHandler.ts:218-224` |
| Runde per Scan beitreten | `app/src/hooks/home/useScanHandler.ts:107` (`joinEvent`), `QRGenerator.tsx:38` (`JOIN_EVENT`) |
| Kamera nur zum Scannen | `app/src/components/features/QRScanner.tsx:94-96` |
| Runden, getrennte Zählung | `app/src/services/events/lifecycle.ts`, Filter `beers.event_id` |
| Live-Aktualisierung auf allen Geräten | `app/src/hooks/home/useHomeSubscriptions.ts:10-30` (Supabase Realtime), `app/src/config/featureFlags.ts:47` |
| Preis pro Bier beim Rundenstart, eigene Summe | `app/src/hooks/home/useEventActions.ts:60-66`; `app/src/components/features/CostSummaryCard.tsx:28-63` („Your Total"); Profil „Current Round Spending" `app/src/app/profile.tsx:83` |
| Keine Zahlungsabwicklung zwischen Nutzenden | `app/src/utils/home/homeHelpers.ts` (`calculateBill`, nur Anzeige) |
| Erste Runde gratis, danach 1 Event-Pass pro Runde (IAP), Lifetime-Pass | `free_event_credits` = 1 bei Insert (`20261219000400_profile_ownership.sql`), `consume_event_credit` (`20261219000500`), Day/Weekend gepoolt in `app/src/services/eventPasses.ts` (`consumeEventCredit`); Produkte `app/supabase/functions/_shared/iapProducts.ts`; Lifetime überspringt den Verbrauch (`hasLifetimeAccess`) |
| CSV-Export | `app/src/hooks/home/useExportData.ts:40-64`, Button `app/src/components/home/HomeHeader.tsx:110-115` |
| „Who Pays?" Zufallsauswahl | `app/src/utils/home/homeHelpers.ts:18-30`, `HomeHeader.tsx:99-107` |
| Kommentare an Einträgen in der History | `app/src/app/history.tsx:87`, `app/src/components/features/BeerLogItemWithComments.tsx` |
| Badges Early Bird / Night Owl / Weekend Warrior, keins auf Tempo | `app/src/services/achievements.ts:13-58` (Hat Trick = „Logged 3 beers at the same event.") |
| Legends Gallery mit abgeschlossenen Runden | `app/src/app/legends.tsx:52`, `app/src/components/features/WallOfFame.tsx`, Insert `app/src/services/events/lifecycle.ts:89` |
| Push bei Rundenstart | `app/src/services/notifications.ts:311` (`enqueueNewRoundNotifications`), aufgerufen `app/src/hooks/useEventsQuery.ts:216` |
| „Get Home Safely": Widmark-Schätzung, Nicht-fahren-Hinweis, Uber/Taxi | `app/src/components/features/SafeRideCard.tsx:19-58`, `:78-127`; `app/src/app/profile.tsx:94` |
| 18+-Gate | `app/src/components/AgeGate.tsx:63-113` |
| Verantwortungs-Satz (wörtlich wie in der App) | `app/src/components/features/ResponsibleDrinkingNotice.tsx:34` |

**Gestrichen gegenüber der Vorfassung:**
- „macht aus dem Feierabendbier ein Spiel: Wer hat heute die Nase vorn" → kompetitiv (1.4.3).
- „LIVE-RANGLISTE … Tempo, Gesamtzahl und Platzierung" → Tempo/Ranking (1.4.3); jetzt „Shared, live tally".
- „Statistik ernster nehmen als nötig", „Hall of Fame … MVP gekürt … Rekorde" → Mengen-Wettbewerb (der MVP ist im Code schlicht die Person mit den meisten Bieren, `lifecycle.ts:81-91`); jetzt neutral „Legends Gallery".
- „Sorte und Preis" pro Bier → **falsch**: es gibt keine Biersorte; der Preis wird pro Runde vom Organizer gesetzt (`useEventActions.ts:60-66`).
- „SHARECARDS – Ergebnisse als Bild teilen" → **falsch**: als Bild teilbar ist nur der QR-Code (`useQrSharing.ts`); das MVP-Teilen ist Text (`MVPModal.tsx:36-37`). Entfernt.
- „PUSH … wenn dich jemand überholt, ein Kommentar reinkommt oder eine Runde endet" → Kommentar- und Rundenende-Push gibt es nicht; Überhol-Push existiert (`009_notifications_queue.sql`), wird aber aus 1.4.3-Gründen nicht beworben. Jetzt nur „Rundenstart".
- „DEIN PROFIL … Promille-Schätzung … ob Fahren tabu ist" → umformuliert: die App sagt nie, dass man fahren darf.

### Deutsche Lokalisierung (optional, 2403 Zeichen)

```
Stängelispass ist das gemeinsame Bier-Logbuch für deine Freunde. Haltet fest, wer was hatte, führt den Deckel sauber und schaut am nächsten Tag gemeinsam auf den Abend zurück.

EIN TIPP ZUM EINTRAGEN
Namen wählen, „Add 1 Beer!" tippen, fertig. Keine Registrierung, kein Passwort - ein Profil ist nur ein Anzeigename.

QR-CODES FÜR DEN TISCH
Jede Person hat einen eigenen QR-Code. Die Organisatorin scannt ihn und der Eintrag landet beim richtigen Namen, auch wenn nur ein Handy am Tisch liegt. Per Scan kann man auch einer Runde beitreten. Die Kamera wird nur zum Scannen genutzt, es werden keine Fotos aufgenommen oder gespeichert.

RUNDEN
Startet eine Runde für den Grillabend, die Kneipe oder den Stammtisch. Einträge, Summen und Kosten bleiben pro Runde getrennt.

EVENT-PÄSSE
Die erste Runde ist gratis. Jede weitere Runde braucht einen Event-Pass, erhältlich als In-App-Kauf. Ein einmaliger Lifetime-Pass deckt alle künftigen Runden deines Profils ab.

GEMEINSAM UND LIVE
Die Strichliste der Runde aktualisiert sich in Echtzeit auf allen Handys. Alle sehen dieselben Zahlen, niemand muss auf dem Bierdeckel mitzählen.

DER DECKEL
Beim Start der Runde wird ein Preis pro Bier festgelegt, und alle sehen ihre laufende Summe. Abgerechnet wird unter euch - die App wickelt keine Zahlungen zwischen euch ab. Wer will, exportiert die Runde als CSV-Datei.

WER ZAHLT?
Ihr könnt euch nicht einigen, wer die nächste übernimmt? Ein Tipp wählt zufällig jemanden aus der Runde. Rein zum Spass - es wird nichts eingesetzt und nichts gewonnen.

KOMMENTARE
Jeder Eintrag in der Verlaufsansicht lässt sich kommentieren. Die besten Sprüche des Abends bleiben da, wo sie hingehören.

ABZEICHEN
Augenzwinkernde Abzeichen wie Early Bird, Night Owl und Weekend Warrior. Keines davon belohnt schnelles Trinken.

LEGENDS GALLERY
Abgeschlossene Runden landen in der Legends Gallery - so bleiben die Geschichten guter Abende in der Gruppe.

BENACHRICHTIGUNGEN
Push-Nachricht, wenn jemand aus deiner Gruppe eine Runde startet.

SICHER NACH HAUSE
Eine optionale, grobe Promille-Schätzung (Widmark-Formel) mit dem klaren Hinweis, nach dem Trinken nie zu fahren, dazu Buttons für Uber oder die Taxi-Suche. Sie ist keine Messung und sagt nie, dass du fahrtüchtig bist.

--------------------------------

VERANTWORTUNG
Stängelispass ist für Erwachsene ab 18 Jahren. Die App verkauft keinen Alkohol, nimmt keine Bestellungen an, verlinkt auf keine Händler, gibt keine Trinkziele vor und belohnt kein schnelles Trinken.

Trink verantwortungsvoll. Kenne dein Limit, achtet aufeinander und fahr nach dem Trinken nie selbst.
```

---

## 4. Promotional Text (max. 170 Zeichen)

```
Log every round with one tap, keep a shared tab and look back on good nights with friends. For adults 18+. Drink responsibly and never drive after drinking.
```

**156 Zeichen** ✅

Deutsche Lokalisierung (optional, 156 Zeichen):

```
Runden mit einem Tipp festhalten, den Deckel gemeinsam führen, auf gute Abende zurückblicken. Ab 18. Trink verantwortungsvoll und fahr nach dem Trinken nie.
```

**Ersetzt (1.4.3):** „Wer trinkt heute am schnellsten? … Live-Rangliste checken, MVP küren."

> Der Promotional Text lässt sich **ohne neues Review** jederzeit ändern. Auch bei
> Saison-Aktionen gilt 1.4.3: kein Tempo, keine Mengen, keine Wettbewerbe.

---

## 5. What's New in This Version (v1.0.0)

```
Welcome to Stängelispass - the first version is here.

- Log a beer with one tap, no sign-up needed
- Personal QR codes, so one phone on the table is enough
- Rounds with separate tallies, synced live to every phone
- A shared tab with a price per beer and CSV export
- Comments on every entry in the round history
- Light-hearted badges and the Legends Gallery
- Push notification when a round starts
- "Get Home Safely" card with a rough blood alcohol estimate and taxi shortcuts

For adults 18+. Drink responsibly. Feedback is welcome via the support page.
```

**559 Zeichen** ✅

Deutsche Lokalisierung (optional, 555 Zeichen):

```
Willkommen bei Stängelispass - die erste Version ist da.

- Bier mit einem Tipp eintragen, ohne Registrierung
- Persönliche QR-Codes, ein Handy am Tisch reicht
- Runden mit getrennter Zählung, live auf allen Handys
- Gemeinsamer Deckel mit Preis pro Bier und CSV-Export
- Kommentare zu jedem Eintrag im Verlauf
- Augenzwinkernde Abzeichen und die Legends Gallery
- Push-Nachricht, wenn eine Runde startet
- Karte „Sicher nach Hause" mit grober Promille-Schätzung und Taxi-Abkürzungen

Ab 18. Trink verantwortungsvoll. Feedback gern über die Support-Seite.
```

---

## 6. URLs — ⛔ TODO: Domain noch nicht deployt

> ⛔ **TODO (Mensch, vor Submit):** `<TODO-DOMAIN>` überall ersetzen, sobald
> `web/legal` auf Vercel deployt ist (Schritt 5 in `app-store-todo.md`).
> Der App-Default ist `https://stangelispass.app` (`app/src/config/legal.ts`); weicht
> die echte Domain ab, muss sie auch dort bzw. per EAS-Env gesetzt werden.
> **Bis dahin nichts davon in ASC eintragen.**

| Feld in ASC | Wert | Pflicht | Status |
| --- | --- | --- | --- |
| Support URL | `https://<TODO-DOMAIN>/support` | ✅ Pflicht | ⛔ TODO: Domain fehlt |
| Marketing URL | `https://<TODO-DOMAIN>` | optional | ⛔ TODO: Domain fehlt |
| Privacy Policy URL | `https://<TODO-DOMAIN>/privacy` | ✅ Pflicht | ⛔ TODO: Domain fehlt |
| Terms (in Description/EULA verlinkbar) | `https://<TODO-DOMAIN>/terms` | optional | ⛔ TODO: Domain fehlt |
| Impressum (DACH, von Support-Seite verlinkt) | `https://<TODO-DOMAIN>/imprint` | rechtlich empfohlen | ⛔ TODO: Domain fehlt |

**Checkliste vor Submit:**
1. ⛔ TODO: Domain registrieren und in Vercel als Production-Domain verbinden.
2. ⛔ TODO: Alle vier Routen im Browser öffnen und auf HTTP 200 prüfen (`/privacy`, `/terms`, `/imprint`, `/support`).
3. Routen müssen **ohne Login** und **ohne Redirect auf einen App-Store-Link** erreichbar sein — Apple lehnt sonst ab.
4. ⛔ TODO: `<TODO-DOMAIN>` in diesem Dokument (§6 und §6a) ersetzen; In-App-Links kommen aus `app/src/config/legal.ts`.

---

## 6a. Final — paste-ready pro ASC-Feld (English, Primärsprache)

> Zeichenzahlen per Python-Skript gezählt (`len()` = Zeichen, `len(s.encode("utf-8"))` = Bytes).
> Blöcke 1:1 in die gleichnamigen ASC-Felder kopieren.

| Feld | Limit | Zeichen | Bytes | Status |
| --- | --- | --- | --- | --- |
| Name | 30 | 13 | 14 | ✅ |
| Subtitle | 30 | 24 | 24 | ✅ |
| Keywords | 100 Bytes | 97 | 97 | ✅ |
| Promotional Text | 170 | 156 | 156 | ✅ |
| Description | 4000 | 2264 | 2266 | ✅ |
| What's New | 4000 | 559 | 560 | ✅ |

**Name**

```
Stängelispass
```

**Subtitle**

```
Beer tally for your crew
```

**Keywords**

```
counter,tracker,log,friends,group,round,tab,bill,pub,bar,party,event,qr,stammtisch,badges,history
```

**Promotional Text**

```
Log every round with one tap, keep a shared tab and look back on good nights with friends. For adults 18+. Drink responsibly and never drive after drinking.
```

**Description** — identisch mit dem englischen Block in §3 (dort kopieren; hier nicht
dupliziert, damit die beiden Fassungen nicht auseinanderlaufen).

**What's New** — identisch mit dem englischen Block in §5.

**Support URL** — ⛔ TODO: Domain fehlt

```
https://<TODO-DOMAIN>/support
```

**Marketing URL** — ⛔ TODO: Domain fehlt (optional; leer lassen, falls keine eigene Landingpage)

```
https://<TODO-DOMAIN>
```

---

## 7. Screenshot-Spezifikation

### Pflichtgrössen (nur iPhone — **kein iPad**, `supportsTablet: false`)

| Slot | Auflösung (Portrait) | Referenzgerät zum Aufnehmen | Anzahl |
| --- | --- | --- | --- |
| iPhone 6.9" | **1320 × 2868 px** | iPhone 16 Pro Max / 17 Pro Max Simulator | 5 |
| iPhone 6.5" | **1242 × 2688 px** | iPhone 11 Pro Max / XS Max Simulator | 5 |

- Farbraum sRGB, 72 dpi, PNG oder JPG, **kein Alphakanal**.
- Reihenfolge in ASC = Reihenfolge unten. Screenshot 1 ist der wichtigste (wird in Suchergebnissen gezeigt).
- Statusleiste: sauber halten (voller Akku, volles Signal, Uhrzeit `09:41`) — siehe Aufnahme-Anleitung.

### 1.4.3- und 3.1.1-Regeln für alle Screenshots

- **Nicht im Bild:** die Karte „Velocity (Pace) … Beers/hr" (`VelocityMetricCard`), die
  „Hot Streak"-/Streak-Anzeige und das „… took the lead!"-Banner samt Konfetti im
  `HomeHeader`, Meilenstein-Toasts. Vor der Aufnahme wegscrollen bzw. abwarten, bis
  Banner verschwunden sind (Auto-Clear nach 3 s).
- **Keine hohen Mengen:** moderate Testzahlen (siehe unten), keine Lifetime-Zähler im
  dreistelligen Bereich, kein „Century Club" im Fokus.
- **Keine Preise / Kaufflächen** in Screenshots: weder „Promo Codes", „Lifetime Pass"
  noch die Current-Tier-Karte mit den Kauf-Buttons zeigen (Preise variieren je
  Storefront; In-App-Käufe zeigt der Store separat an).
- Der Hinweis „Drink responsibly …" (`ResponsibleDrinkingNotice`) darf und soll im
  Bild bleiben, wo er ohnehin erscheint.

### Testdaten-Setup (einmalig, gilt für alle Screenshots)

Vor der Aufnahme im Simulator anlegen (Settings → „Admin Tools" → „Add Member";
danach über Settings → „Switch Member" zurück auf das Organizer-Profil):

- **5 Nutzer:** `Lena`, `Jonas`, `Mira`, `Timo`, `Fabi` — je ein Avatar/Emoji setzen.
- **1 aktives Event:** gestartet vor ~3 Stunden, Preis pro Bier z. B. `4.50`.
  (Der Rundenname wird beim Start fest als `Night Out` gesetzt,
  `useEventActions.ts:66` — nicht als Caption-Versprechen verwenden.)
- **Beer-Log (moderat):** Lena 4, Jonas 3, Mira 3, Timo 2, Fabi 2 Biere, Zeitstempel
  locker über die letzten 3 Stunden verteilt.
- **Kommentare:** mindestens 3 Kommentare an unterschiedlichen Einträgen, kurze
  Texte ohne echte Namen Dritter und ohne Mengen-/Tempo-Bezug, z. B.
  „Das war ein Halbes, zählt nicht!", „Prost auf Timos Grill", „Wer hat die Zange?".
- **Abzeichen:** `Hat Trick` schaltet beim **3. Bier derselben Person im selben Event**
  frei, unabhängig vom Zeitabstand (Commit `c73845c`, Migration
  `019_hat_trick_no_speed.sql`) → ergibt sich bei Lena automatisch.
  `Early Bird` (Eintrag vor 18:00) ebenfalls bei Lena freischalten.
- **Vor-Events:** mindestens ein abgeschlossenes Vor-Event, damit History und
  Legends Gallery nicht leer sind.
- **Profil-Physiologie:** Gewicht 72 kg, Geschlecht gesetzt — nur relevant für den
  Reserve-Screen „Get Home Safely".

⚠️ Keine echten Personennamen, keine echten Fotos, keine realen Lokalnamen.

### Die 5 Screens

Captions englisch (wie UI und Primärsprache); deutsche Variante in Klammern für eine
optionale DE-Lokalisierung.

#### Screenshot 1 — Gemeinsame Live-Strichliste (Home)
- **App-Screen:** `app/src/app/index.tsx` (Home mit aktivem Event)
- **Testdaten:** aktives Event, 5 Nutzer mit obiger Verteilung
- **Caption:** `Everyone sees the same tally.` (`Alle sehen dieselbe Strichliste.`)
- **Subcaption:** `Synced live to every phone at the table.` (`Live auf jedem Handy am Tisch.`)
- Velocity-Karte, Hot-Streak und Leader-Banner **nicht** im Frame (s. o.).

#### Screenshot 2 — Bier eintragen
- **App-Screen:** `app/src/app/add.tsx` (Nutzer-Grid + ausgewählte Person)
- **Testdaten:** `Jonas` ausgewählt, Button „Add 1 Beer!" sichtbar
- **Caption:** `One tap. Logged.` (`Ein Tipp. Eingetragen.`)
- **Subcaption:** `No sign-up, no password.` (`Keine Registrierung, kein Passwort.`)

#### Screenshot 3 — QR-Code für den Tisch
- **App-Screen:** QR-Modal aus `app/src/app/add.tsx` → `components/add/AddQrModal.tsx` / `components/features/QRGenerator.tsx`
- **Testdaten:** `Mira` ausgewählt, „User QR (Admin Log)", QR sichtbar gerendert
- **Caption:** `One phone is enough.` (`Ein Handy reicht.`)
- **Subcaption:** `Scan the code and the entry lands under the right name.` (`QR scannen, der Eintrag landet beim richtigen Namen.`)

#### Screenshot 4 — Der Deckel (Kosten)
- **App-Screen:** `app/src/app/profile.tsx`, Abschnitt „Current Round Spending"
  (`components/features/CostSummaryCard.tsx`) und darunter die Abzeichen
- **Testdaten:** `Lena` aktiv, 2 freigeschaltete Abzeichen (Hat Trick, Early Bird)
- **Caption:** `Keep the tab straight.` (`Der Deckel stimmt.`)
- **Subcaption:** `Everyone sees their own total. You settle up yourselves.` (`Alle sehen ihre Summe. Abgerechnet wird unter euch.`)
- ⚠️ Promille-Karte („Soberness Estimator", `ProfileBACCard`) **nicht** im Frame.

#### Screenshot 5 — Verlauf mit Kommentaren
- **App-Screen:** `app/src/app/history.tsx` (`components/features/BeerLogItemWithComments.tsx` / `CommentsList.tsx`)
- **Testdaten:** Einträge mit den 3 Kommentaren von oben
- **Caption:** `The best lines of the night.` (`Die besten Sprüche des Abends.`)
- **Subcaption:** `Comment on any entry and remember the evening together.` (`Jeden Eintrag kommentieren, gemeinsam erinnern.`)

**Optionaler Reserve-Screen** — „Get Home Safely" (`components/features/SafeRideCard.tsx`
auf Home): niedrigen, unkritischen Schätzwert zeigen, Disclaimer und Uber/Taxi-Buttons
vollständig im Frame. Caption `Get home safely.` (`Sicher nach Hause.`), Subcaption
`Never drive after drinking - one tap to a ride.`

**Bewusst nicht als Screenshot:** Legends Gallery (`legends.tsx`) — zeigt pro Runde
Gewinner + „BEERS"-Zahl, also einen Mengen-Wettbewerb (1.4.3-Risiko).

### Aufnahme-Anleitung (abarbeitbar)

1. Simulator starten:
   `xcrun simctl boot "iPhone 16 Pro Max"` (6.9") bzw. `"iPhone 11 Pro Max"` (6.5").
2. Statusleiste normieren (pro Simulator einmal, vor jedem Screenshot wiederholen, falls sie zurückspringt):
   ```
   xcrun simctl status_bar booted override --time "09:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
   ```
3. App im Release-ähnlichen Modus starten (kein Expo-Dev-Overlay, kein LogBox-Banner):
   ```
   npx expo start --no-dev --minify
   ```
   Dev-Menü und Fast-Refresh-Banner müssen aus sein.
4. Testdaten wie oben anlegen. Danach einmal die App neu starten, damit keine
   Toasts/Modals mehr offen sind.
5. Zum Screen navigieren, kurz warten bis Animationen ausgelaufen sind, dann:
   ```
   xcrun simctl io booted screenshot ~/Desktop/shots/6.9/01-tally.png
   ```
   Dateinamen `01`…`05` verwenden — ASC übernimmt die Sortierung nicht automatisch.
6. Auflösung verifizieren:
   ```
   sips -g pixelWidth -g pixelHeight ~/Desktop/shots/6.9/*.png
   ```
   Muss exakt `1320 × 2868` bzw. `1242 × 2688` ergeben. Abweichung → falscher Simulator.
7. Alphakanal entfernen (Apple lehnt PNGs mit Alpha ab):
   ```
   sips -s format jpeg -s formatOptions 95 ~/Desktop/shots/6.9/01-tally.png --out 01-tally.jpg
   ```
8. Captions als Overlay setzen (Figma/Sketch-Template oder Fastlane `frameit`).
   Textgrösse so wählen, dass sie in der Store-Vorschau (ca. 1/3 Grösse) noch lesbar ist.
9. Alle 5 Screens für **beide** Grössen wiederholen. Gleiche Testdaten, gleiche
   Reihenfolge, gleiche Captions — sonst wirkt das Listing inkonsistent.
10. In ASC hochladen: `App Store` → `iOS App 1.0.0` → `App Previews and Screenshots`
    → Tab `iPhone 6.9" Display` und `iPhone 6.5" Display`. **iPad-Tabs leer lassen.**

### App Icon
- 1024 × 1024 px, PNG, **kein Alphakanal**, keine Transparenz, keine abgerundeten Ecken
  (Apple rundet selbst), keine Store-Badges oder „Neu"-Sticker im Icon.

### App Preview Video (optional, für v1.0 nicht nötig)
- 15–30 Sekunden, gleiche Zielauflösungen, nur echtes App-Material (kein Renderfilm).
- Falls doch gedreht: keine Szene, die Trinkgeschwindigkeit, Mengen oder Ranglisten zeigt.

---

## 8. App Review Information (Review-Notes)

### Kontaktdaten — **Platzhalter, vom Menschen zu füllen**

| Feld | Wert |
| --- | --- |
| First name / Last name | `<TODO>` |
| Phone number | `<TODO, inkl. Ländervorwahl>` |
| Email | `<TODO>` |

### Sign-in required?

Die App hat **keinen Login, kein Passwort, keine E-Mail/Telefonnummer**. Ein „Profil"
ist nur ein Anzeigename, der **in Supabase gespeichert** wird (nicht lokal) und von jedem
Gerät aus in Settings → „Switch Member" auswählbar ist. Kein Supabase-Auth-Flow, der
Client nutzt den Anon-Key.

→ In ASC **„Sign-in required" auf NEIN** setzen. Username/Passwort-Felder leer lassen.

### Reviewer-Zugang — **Platzhalter, vom Menschen zu füllen**

Ein frisch angelegtes Profil ist auf der Produktions-DB **kein Admin** (nur das allererste
Profil eines leeren Projekts wird Admin, und der Client kann sich keine Admin-Rechte geben).
Ohne Admin-Recht kann der Reviewer **keine Runde starten** — und ohne Runde lassen sich
weder Biere loggen noch QR-Codes testen. Darum braucht der Reviewer ein vorbereitetes
Admin-Profil. Weitere Runden kauft der Reviewer im **Sandbox** (In-App-Kauf, kein echtes
Geld); ein Promo-Code ist nur noch Fallback.

> ⚠️ Der Review-Build zeigt auf das Projekt `stangelispass-review`: dort müssen ebenfalls die
> Migration `20261219001000_iap_transactions.sql` laufen und die Edge Function
> `verify-iap-purchase` deployt sein (`app-store-todo.md` §4b), sonst schlägt der
> Testkauf mit „Purchase Received … could not confirm" fehl.


| Feld | Wert |
| --- | --- |
| Reviewer-Profil (Name in „Switch Member") | `App Review` (id `e73cdb55-5348-4184-9d07-8a83cb723d1f`, Admin, Produktions-DB) |
| Reviewer-Promo-Code | `DFCD4742` (lifetime, einmalig, Stand 2026-12-19) |
| Ersatz-Code | `0779A27E` (event_day, 5 Credits) — nur falls der erste schon eingelöst ist |
| Reviewer-DB | Produktion (`rsduijvlwlyspilrjalm`). Testprojekt `stangelispass-review` hat eigene Codes (`F4F6C66B` / `13A5C124`), die in der Store-App NICHT funktionieren |

#### So wird der Reviewer-Zugang angelegt (vom Menschen, vor dem Submit)

⚠️ Schreibt in die Produktions-DB → bewusst manuell, nicht durch einen Agenten.

1. **Admin-Profil anlegen.** Im Supabase SQL Editor (läuft als Owner, nicht als `anon`,
   daher greift der Guard-Trigger aus 017 nicht):
   ```sql
   INSERT INTO public.users (name, is_admin)
   VALUES ('App Review', true)
   RETURNING id;
   ```
   Die zurückgegebene `id` notieren (= `<REVIEWER_UUID>`).
   *Alternative ohne SQL:* in der App mit einem bestehenden Admin-Profil kann man das
   Admin-Flag **nicht** setzen (017 überschreibt `is_admin` bei jedem Client-Update) —
   SQL ist der einzige Weg.
2. **Promo-Code erzeugen.** Zwei Wege, beide über die RPC `public.create_promo_code`:
   - **In der App** (mit einem Admin-Profil, z. B. dem gerade angelegten): Settings →
     „Promo Codes" → „Generate Day Pass Code" bzw. „Generate Weekend Pass Code". Erzeugt
     immer **1 Credit** pro Code; der Code steht im Alert „Code Generated" und in der Liste.
   - **Per SQL** (mehr Credits oder Lifetime möglich):
     ```sql
     -- 5 Day-Credits:
     SELECT public.create_promo_code('event_day', '<REVIEWER_UUID>', 5);
     -- oder unbegrenzte Runden (setzt lifetime_pass beim Einlösen):
     SELECT public.create_promo_code('lifetime', '<REVIEWER_UUID>');
     ```
     `p_created_by` muss ein Admin sein, sonst `not authorized`. Rückgabe ist die Zeile
     als JSON; der Code steht in `code` (8 Zeichen, Grossbuchstaben/Ziffern).
   - Empfehlung: **`lifetime`** oder `event_day` mit ≥ 5 Credits — eine Review kann mehrere
     Runden brauchen.
3. **Code nicht vorab einlösen.** Codes sind **einmalig** einlösbar (danach `already_redeemed`).
   Bei jeder erneuten Einreichung einen **neuen** Code erzeugen und hier eintragen.
4. Optional prüfen: `SELECT code, type, credits, redeemed_by FROM public.promo_codes WHERE created_by = '<REVIEWER_UUID>';`

Tabellen/RPCs (Quelle): Tabelle `promo_codes` in
`app/supabase/migrations/20260215194500_event_pass_credits.sql:11-22`; RPCs
`redeem_promo_code` (`20261219000100_rls_hardening.sql:159-226`), `create_promo_code` (`017:270-307`),
`list_promo_codes` (`017:328-345`); direkter Tabellenzugriff für `anon` entzogen (`017:96-100`).
Separates Lifetime-System: Tabelle `lifetime_pass_codes`
(`20260213090000_lifetime_pass_codes.sql:8-16`), RPCs `create_lifetime_pass_code` /
`redeem_lifetime_pass_code` (`017:104-155`, `017:230-268`), in der App unter
Settings → „Lifetime Pass". Für den Reviewer reicht der Promo-Code.

### Notes (Feld „Notes" in ASC — englischer Text zum Kopieren)

```
ABOUT THE APP
Stängelispass is a social beer-logging app for adults in the German-speaking
market (DE/AT/CH). Friends record the beers they drink during a round
("event"), see a live leaderboard, comment on entries, and crown an MVP at the
end of a round.

AGE GATE (18+)
On first launch the app shows a blocking screen asking the user to confirm they
are 18 or older. "I am under 18" locks the app on a "Not available" screen with
no way in. Only the answer is stored on the device - no date of birth. The same
screen states: "By continuing you agree to the Terms of Use. No tolerance for
objectionable content or abusive users." with a link to the Terms of Use.

USER-GENERATED CONTENT (GUIDELINE 1.2)
The only user-generated content is short text comments on logged beers and
profile display names.
- Filter: comments are checked against a word list (English and German slurs
  and strong profanity) before they are posted; matches are rejected with a
  friendly message.
- Report: in the "History" tab, tap "Comment" on an entry, then long-press
  another member's comment or tap its "..." button. Choose "Report comment" or
  "Report <name>", pick a reason (spam, harassment, inappropriate, other) and
  optionally add details. A reported comment is hidden for the reporter
  immediately.
- Block: the same menu has "Block <name>". The member's comments are hidden on
  this device right away; the block is stored on our server for this
  installation. Unblock in Settings -> "Blocked Members".
- Moderation: admins see Settings -> "Admin Tools" -> "Reports" with all open
  reports and can "Delete comment" or "Dismiss". The developer reviews and acts
  on reports within 24 hours and removes users who post objectionable content.

NO SIGN-UP, NO PASSWORD
There is no sign-up or login. A profile is only a display name; no email, phone
number or password is collected.

HOW TO REVIEW
1. Confirm the age gate ("I am 18 or older").
2. Open Settings -> "Switch Member" and select the prepared profile
   "App Review". It has organizer rights, which are needed to
   start a round. New profiles cannot give themselves organizer rights.
3. Every profile gets one free round. Further rounds use an event pass,
   sold as an in-app purchase (sandbox, no charge):
   - Settings -> "Current Tier" card -> "Buy Event Pass (<price>)", or
   - Home -> "Start a Round" when no pass is left -> "Event Pass Required"
     prompt -> "Buy Event Pass (<price>)" (first option). After the purchase
     the round starts automatically.
   - Lifetime Pass (non-consumable): Settings -> "Current Tier" ->
     "Buy Lifetime Pass (<price>)".
   - Restore Purchases: Settings -> "Current Tier" -> "Restore Purchases".
   - Alternatively, without a purchase: Settings -> "Promo Codes" -> enter
     DFCD4742 -> "Redeem Code" unlocks further rounds.
4. Home -> "Start a Round". Then open the "Add" tab, select a member and tap
   "Add 1 Beer!". The leaderboard on Home updates immediately.
5. Account deletion: Settings -> "Account" -> "Delete Account" (two
   confirmation dialogs, deletion is immediate and permanent).
6. Report / block: add a second member (see "HOW TO TEST QR SCANNING" step 1),
   post a comment as that member in "History", switch back to "App Review",
   then long-press the comment. The "App Review" profile is an admin, so the
   report also appears under Settings -> "Admin Tools" -> "Reports".

NO ALCOHOL IS SOLD
The app does NOT sell, deliver, or facilitate the purchase of alcohol. There is
no shop, no ordering, no delivery partner, and no affiliate link to any vendor.
It only records what users say they drank. The optional beer price is a number
the organizer types in so the group can see a bill total; no payment is
processed.

NO GAMBLING
The "Who Pays?" button randomly picks one participant of the round to buy the
next round. Nothing is staked, won or paid out, and the app processes no
payments between users.

IN-APP PURCHASES
- "Event Pass" (consumable): starts one round, never expires.
- "Lifetime Pass" (non-consumable): unlimited rounds for the profile.
Both are sold only through Apple in-app purchase (StoreKit 2). Each purchase is
verified on our server before the pass is added. "Restore Purchases" is in
Settings -> "Current Tier". Promo codes in Settings are free giveaways that
organizers create for friends; they are not sold anywhere.

RESPONSIBLE DRINKING
- A "Drink responsibly ... never drive after drinking" notice is shown on the
  age gate, Home, Add and Settings screens.
- Badges do not reward drinking speed. The former "3 beers in under 1 hour"
  badge was changed to "Logged 3 beers at the same event", on the device and
  on the server. The other badges are based on time of day, weekday, a
  lifetime total or being first in a round - none on pace.
- The "Get Home Safely" card shows a rough blood alcohol estimate, always with
  "Never drive after drinking." and the disclaimer "Not a measurement, not
  legal advice, and no indication that you are fit to drive." It offers
  buttons to open Uber or a taxi search in Maps.

BLOOD ALCOHOL ESTIMATE
The estimate (Widmark formula) uses the logged beers and, if the user entered
them in Settings, weight and gender. The profile screen labels it "Strictly
for entertainment. Never drive after drinking."

HOW TO TEST QR SCANNING WITH A SINGLE DEVICE
QR codes let an organizer log a beer for another person at the same table.
1. As "App Review", go to Settings -> "Admin Tools", type a name
   (e.g. "Reviewer B") and tap "Add Member". Note: the app switches to the new
   profile after creating it - switch back via Settings -> "Switch Member" ->
   "App Review".
2. Start a round on Home if none is running.
3. Open the "Add" tab, select "Reviewer B" and tap "User QR (Admin Log)". The
   app shows that member's QR code.
4. Tap "Share QR" and send the PNG to any second screen (AirDrop to a Mac,
   save to Photos and open it on a laptop, or print it).
5. On Home, tap "Scan". iOS asks for camera permission at this point.
6. Point the camera at the QR code. The beer is logged for "Reviewer B" and
   shows up in the leaderboard.
If no second screen is available, the same result comes from step 3 by
tapping "Add 1 Beer!" instead. The QR code is a shortcut, not a gate.

CAMERA AND PHOTOS
The camera is only used inside the QR scanner and permission is requested only
when the scanner opens, never at launch. No photo or video is captured or
stored. Photo library access is only used to save a share card when the user
chooses to.

PRIVACY
No advertising, analytics or crash-reporting SDKs and no tracking across apps
or websites. Data is stored in Supabase (database). Push notifications are
delivered through Expo's push service.
```

#### Verification (Stand `a65b9e0` + Arbeitskopie, jede Aussage der Notes am Code geprüft)

| Aussage in den Notes | Beleg (file:line) |
| --- | --- |
| Age-Gate blockiert beim ersten Start | `app/src/app/_layout.tsx:62-64` (umschliesst die App), `app/src/components/AgeGate.tsx:63-65` (App nur bei `confirmed`), `:90-113` (Frage + Buttons) |
| „under 18" sperrt ohne Ausweg | `app/src/components/AgeGate.tsx:67-81` |
| Nur das Ergebnis wird gespeichert, kein Geburtsdatum, Mindestalter 18 | `app/src/services/ageGate.ts:18-22`, `:53-61`; bei Lesefehler wird neu gefragt `:41-51` |
| Kein Login, kein Passwort, Profil = Name | `app/src/services/client.ts:98` (Anon-Key-Client), `app/src/services/users.ts:60-62` (Insert nur `name`, `is_admin`) |
| Neue Profile können sich keine Admin-Rechte geben; Admin nötig zum Starten | `app/supabase/migrations/20261219000100_rls_hardening.sql:382-385` (nur erstes Profil wird Admin), `:399-400` (Client-Update überschreibt `is_admin` nicht), `app/src/providers/useAppProviderState.ts:38-39`, `:155-156`, `app/src/hooks/home/useHomeActions.ts:74-76` |
| „Switch Member" in Settings | `app/src/screens/settings/SettingsSections.tsx:256-264` |
| „Promo Codes" → „Redeem Code" | `app/src/screens/settings/SettingsSections.tsx:184-198`, `app/src/components/settings/PromoCodeSection.tsx:87-97`, RPC `20261219000100_rls_hardening.sql:159-226` |
| Eine Gratis-Runde pro Profil, weitere per Credit | `20261219000100_rls_hardening.sql:395` (`free_event_credits` = 1 bei Insert), `:425-469` (`consume_event_credit`, Gratis zuerst), `app/src/providers/useAppProviderState.ts:159-173`; Lifetime überspringt den Verbrauch `app/src/services/eventPasses.ts:9-11` |
| „Start a Round" auf Home | `app/src/components/home/HomeHeader.tsx:77-83` |
| „Add 1 Beer!" im Add-Tab | `app/src/components/add/SelectedUserCard.tsx:43-47` |
| Account-Löschung Settings → Account → „Delete Account", zwei Dialoge, sofort | `app/src/screens/settings/SettingsSections.tsx:266-273`, `app/src/components/settings/AccountSection.tsx:31-44`, `app/src/hooks/settings/useUserManagement.ts:115-189`, `app/src/services/account.ts:47`, `app/supabase/migrations/20261219000200_delete_user_account.sql:19-93` |
| Kein Verkauf, kein Shop, keine Affiliate-Links | `app/package.json:23-67` (keine Commerce-/Affiliate-Libs); einzige externen Links sind Uber/Karten-Suche `app/src/components/features/SafeRideCard.tsx:19-58` und Legal-Seiten |
| Bierpreis = manuelle Zahl, nur Summenanzeige | `app/src/hooks/home/useEventActions.ts:60-66` (Preis-Eingabe), `app/src/utils/home/homeHelpers.ts:41-43` (`calculateBill`) |
| „Who Pays?" = Zufallsauswahl, kein Einsatz | `app/src/utils/home/homeHelpers.ts:18-30`, Button `app/src/components/home/HomeHeader.tsx:99-107` |
| IAP über StoreKit 2 (`expo-iap`), serverseitig verifiziert, Restore in Settings | `app/src/services/iap.ts` (`IAP_ENABLED = true`), `app/src/services/iapService.ts` (finish erst nach Server-OK), `app/supabase/functions/verify-iap-purchase/`; Buttons + „Restore Purchases" `app/src/components/settings/PremiumTierCard.tsx`; Paywall auf Home `app/src/hooks/home/usePassPaywall.ts` |
| Promo-Codes = Gratis-Giveaway, kein Kaufweg | `app/src/components/settings/PromoCodeSection.tsx` (Untertitel), `redeem_promo_code` (`20261219000500`) |
| Responsible-Drinking-Hinweis auf Age-Gate, Home, Add, Settings | `app/src/components/AgeGate.tsx:95-98`, `app/src/components/features/ResponsibleDrinkingNotice.tsx:31-35`; eingebunden `app/src/app/index.tsx:288`, `app/src/app/add.tsx:163`, `app/src/screens/settings/SettingsSections.tsx:281` |
| Hat Trick ohne Zeitfenster („Logged 3 beers at the same event"), Client + Server | `app/src/services/achievements.ts:13-23`, `:91-103`; `app/supabase/migrations/20261219000300_hat_trick_no_speed.sql:40-49`; Commit `c73845c` |
| Übrige Badges: Tageszeit, Wochentag, Lifetime-Summe, erstes Bier — kein Tempo | `app/src/services/achievements.ts:24-58`, `:69-89`, `:105-108`; `20261219000300_hat_trick_no_speed.sql:19-38`, `:51-57` |
| „Get Home Safely"-Karte, immer „Never drive after drinking." + Disclaimer, Uber/Taxi | `app/src/components/features/SafeRideCard.tsx:78`, `:93-95`, `:97-101`, `:103-127`; eingebunden `app/src/app/index.tsx:280-284` |
| Promille: Widmark, Gewicht/Geschlecht aus Settings, Profil-Label | `app/src/app/profile.tsx:50-54`, `:95`; `app/src/components/profile/ProfileBACCard.tsx:40-43`; Eingabe `app/src/app/settings.tsx:75-97` |
| QR-Flow: „Admin Tools" → „Add Member", danach Wechsel aufs neue Profil | `app/src/components/settings/AddUserSection.tsx:57-64`, `app/src/screens/settings/SettingsSections.tsx:119-134`, `app/src/hooks/settings/useUserManagement.ts:70` |
| „User QR (Admin Log)" braucht aktive Runde | `app/src/components/add/SelectedUserCard.tsx:63-71`, `app/src/app/add.tsx:88-97` |
| „Share QR" | `app/src/components/add/AddQrModal.tsx:60-65` |
| „Scan" auf Home, Kamera-Permission erst beim Öffnen | `app/src/components/home/HomeHeader.tsx:117-124`, Scanner nur im Modal `app/src/components/home/HomeModals.tsx:57-61`, Permission-Request beim Mount `app/src/components/features/QRScanner.tsx:21-33` |
| Bier für andere loggen nur als Organizer (Reviewer-Profil) | `app/src/hooks/home/useScanHandler.ts:218-224`, `app/src/hooks/add/useAddBeerAction.ts:51` |
| Kamera nur im Scanner, keine Aufnahme | einzige `CameraView`: `app/src/components/features/QRScanner.tsx:94-96`; Purpose-String `app/app.json:22` |
| Fotomediathek nur zum Sichern der Sharecard | `app/src/utils/shareImage.ts:31-34`, `app/app.json:23-24` |
| Keine Ads/Analytics/Crash-SDKs, kein Tracking | `app/package.json:23-67`; Logger schreibt nur auf die Konsole `app/src/utils/logger.ts:85-100`; `app/PrivacyInfo.xcprivacy:5-8` |
| Supabase als Datenbank, Push über Expo | `app/src/services/client.ts:98`; `app/src/services/notifications.ts:29-38`; `app/supabase/functions/processNotifications/index.ts:13` (`exp.host`) |

**Korrigiert gegenüber der Vorfassung:**
- „creates one or more **local** profiles" → falsch: Profile liegen in Supabase (`users.ts:60-62`) und sind global sichtbar.
- „Settings -> add user" → UI heisst „Admin Tools" → „Add Member"; Hinweis ergänzt, dass die App danach aufs neue Profil wechselt (sonst scheitert der QR-Schritt an fehlenden Organizer-Rechten).
- „On the Home screen, start a round" ohne Admin → auf der Produktions-DB unmöglich für ein frisches Profil; Reviewer-Profil + Promo-Code ergänzt.
- „tap the QR button" / „Share" / „scan icon" / „log button" → echte Button-Labels „User QR (Admin Log)", „Share QR", „Scan", „Add 1 Beer!".
- „no paywall" entfernt — nach der Gratis-Runde blockiert die App mit „Redeem a promo code" (`iap.ts:29-31`). „no StoreKit call reachable" präzisiert zu „no purchase library is included".
- „The only backend is Supabase" → Push läuft zusätzlich über Expo Push Service.
- „The profile screen can show…" → die Schätzung erscheint auch auf Home („Get Home Safely"); Disclaimer-Texte wörtlich übernommen.
- Neu (aus `app-store-todo.md` §7): Age-Gate, Safe-Ride-Disclaimer, Hat-Trick-Änderung, Account-Löschung, Promo-Code.
- IAP: „NO IN-APP PURCHASES" ersetzt durch „IN-APP PURCHASES" (Sandbox-Kauf, Restore-Ort); Schritt 3 kauft statt Promo-Code.

### Häufige Rückfragen der Review-Abteilung — vorbereitete Antworten

**Q: Wie werden nutzergenerierte Inhalte moderiert? (1.2)**
A: Wortfilter beim Absenden (`app/src/services/contentFilter.ts`), „Report comment" /
„Report <name>" / „Block <name>" per Long-Press oder „…" auf jedem fremden Kommentar
(`app/src/components/features/moderation/ContentModerationSheet.tsx`), Blockliste unter
Settings → „Blocked Members", Moderations-Queue für Admins unter Settings → „Admin Tools"
→ „Reports" (`app/src/components/settings/ContentReportsModal.tsx`). Server:
`app/supabase/migrations/20261219002000_ugc_reports_blocks.sql` (`report_content`,
`admin_list_content_reports`, `resolve_content_report`, `admin_delete_comment`,
`user_blocks` mit RLS auf `auth.uid()`). Zustimmung zu den Nutzungsbedingungen mit
Null-Toleranz-Satz auf dem Age-Gate (`app/src/components/AgeGate.tsx`).
**Zusage „within 24 hours" in den Notes ist ein Prozessversprechen — der Betreiber muss
die Reports-Queue entsprechend prüfen.**

**Q: Verkauft, vermittelt oder bewirbt die App Alkohol?**
A: Nein. Es gibt keinen Shop, keine Bestellung, keine Lieferung, keinen Händler-Link
und keine Affiliate-Verknüpfung. Die App protokolliert ausschliesslich vom Nutzer
selbst eingegebene Konsumdaten.

**Q: Warum braucht die App Kamerazugriff?**
A: Ausschliesslich zum Scannen von QR-Codes (Bier für ein Gruppenmitglied loggen, Event
beitreten, Bier-Stempel einlösen). Der Zugriff wird erst beim Öffnen des Scanners angefragt,
nicht beim App-Start. Es werden keine Fotos oder Videos aufgenommen oder gespeichert
(`NSCameraUsageDescription` in `app/app.json:22`).

**Q: Ist die „Who Pays?"-/MVP-Funktion Glücksspiel?**
A: Nein. Es wird kein echtes Geld eingesetzt, gewonnen oder ausgezahlt. Der optionale
Preis pro Bier ist eine manuell eingegebene Zahl, die nur als Summe angezeigt wird.
Zwischen Nutzenden findet keine Zahlungsabwicklung statt.

**Q: Fördert die App übermässigen Alkoholkonsum?**
A: Nein. Blockierendes 18+-Gate, Hinweis „Drink responsibly … never drive after drinking"
auf allen Hauptscreens, Promille-Karte mit explizitem Nicht-Fahren-Hinweis, und kein
Abzeichen belohnt Trinkgeschwindigkeit (Hat Trick seit `c73845c` ohne Zeitfenster).
Die App gibt keine Trinkziele vor und setzt keine Mindestmengen.

**Q: Warum werden Gesundheitsdaten (Gewicht, Geschlecht) erhoben?**
A: Optional und nur für die Promille-Schätzung. Ohne Eingabe funktioniert die App
vollständig; es wird dann ein Standardwert benutzt (Profil: 80 kg / „neutral",
`app/src/app/profile.tsx:50-54`). Die Werte werden im Profil in Supabase gespeichert
(`users.weight_kg`, `users.gender`). Keine HealthKit-Anbindung, keine Weitergabe an Dritte.

**Q: Gibt es In-App-Käufe?**
A: Ja: Event-Pass (Consumable, eine Runde) und Lifetime-Pass (Non-Consumable), nur über
StoreKit. Kauf in Settings → „Current Tier" oder im „Event Pass Required"-Dialog auf Home;
„Restore Purchases" in Settings → „Current Tier". Promo-Codes sind kostenlose Giveaways.

**Q: Wie löscht man sein Konto? (5.1.1(v))**
A: Settings → „Account" → „Delete Account", zwei Bestätigungen, sofortige und endgültige
Löschung von Profil, Bieren, Abzeichen, Kommentaren, Event-Mitgliedschaften und Push-Tokens.

---

## 9. Age Rating — ASC-Fragebogen (Ziel: höchste Stufe, 18+)

Die App soll bewusst in der **höchsten** Alterskategorie landen. Apple hat 2025 auf die
Stufen 4+/9+/13+/16+/18+ umgestellt; der Fragebogen fragt Häufigkeiten
(None / Infrequent / Frequent) und zusätzlich Fähigkeiten der App ab. Feldnamen können in
ASC leicht abweichen — sinngemäss nach dieser Tabelle beantworten; im Zweifel die strengere
Antwort wählen.

**Inhalte**

| Frage | Antwort | Begründung |
| --- | --- | --- |
| **Alcohol, Tobacco, or Drug Use or References** | **Frequent** | Alkoholkonsum ist das zentrale Thema der App |
| Profanity or Crude Humor | **Infrequent** | Abzeichen-/UI-Texte flapsig („First Blood"), nicht vulgär |
| Mature or Suggestive Themes | **Infrequent** | Partykontext |
| Horror/Fear Themes | **None** | — |
| Cartoon or Fantasy Violence | **None** | — |
| Realistic Violence | **None** | — |
| Prolonged Graphic or Sadistic Realistic Violence | **None** | — |
| Sexual Content or Nudity | **None** | — |
| Graphic Sexual Content and Nudity | **None** | — |
| Medical or Treatment Information | **None** | Promille-Schätzung ist ausdrücklich keine Messung/kein Medizinprodukt (`SafeRideCard.tsx:97-101`) |
| Health or Wellness Topics | **Yes** | Promille-Schätzung, Responsible-Drinking-Hinweise — konservativ angeben |
| Simulated Gambling | **None** | „Who Pays?" = Zufallsauswahl ohne Einsatz (`homeHelpers.ts:18-30`) |
| Contests | **None** | MVP-Kürung ist rein sozial, kein Preis |

**Fähigkeiten / Zusatzfragen**

| Frage | Antwort | Begründung |
| --- | --- | --- |
| Unrestricted Web Access | **No** | Kein In-App-Browser; Links öffnen extern (Legal-Seiten, Uber, Karten) |
| User-Generated Content | **Yes** | Profilnamen, Event-Namen und Kommentare sind für alle Nutzenden sichtbar (`privacy.html:43-52`, `:72-75`) |
| Messaging and Chat | **No** | Nur Kommentare an Bier-Einträgen, keine Direktnachrichten — ⚠️ menschliche Einschätzung, siehe ⚠️ Punkt 4 |
| Advertising | **No** | Keine Werbe-SDKs (`app/package.json:23-67`) |
| Gambling (real money) | **No** | — |
| Loot Boxes | **No** | — |
| Parental Controls | **No** | — |
| Age Assurance | **Yes** (Selbstauskunft) | Blockierendes 18+-Gate beim ersten Start (`AgeGate.tsx:63-81`, `_layout.tsx:62-64`) |
| Made for Kids | **No** | — |

**Ergebnis:** Mit `Alcohol … Frequent` wird die höchste Stufe erwartet (alt: 17+, neu: 18+).
⚠️ **Vom Menschen in ASC prüfen:** Zeigt der Rechner eine niedrigere Stufe als **18+**,
über die Option, eine höhere Altersfreigabe zu wählen (Age-Rating-Override), manuell auf
**18+** anheben. Nicht abmildern. (Die Zuordnung Häufigkeit → Stufe legt Apple fest; sie
ist hier nicht am Code überprüfbar.)

**In-App-Absicherung (am Code verifiziert ✅):** Blockierendes Age-Gate beim ersten Start
mit „I am 18 or older" / „I am under 18"; „under 18" sperrt dauerhaft
(`app/src/components/AgeGate.tsx:63-113`, `app/src/services/ageGate.ts:20`,
`app/src/app/_layout.tsx:62-64`). Passt zur 18+-Einstufung.

**Territorien:** Vertrieb auf **DE, AT, CH** beschränken (ASC → Pricing and
Availability). Länder mit Alkoholwerbeverbot (u. a. Saudi-Arabien, VAE, Kuwait,
Katar, Iran) nicht freigeben. ⚠️ Finale Länderliste = Entscheidung des Menschen.

---

## 10. App Privacy — Nutrition Labels

Quellen, gegeneinander abgeglichen: `app/PrivacyInfo.xcprivacy` (Manifest),
`web/legal/public/privacy.html` (Policy) und der Code.

Manifest deklariert (`PrivacyInfo.xcprivacy:9-71`): `UserID`, `DeviceID`, `Name`,
`Health`, `OtherUserContent` — alle `Linked = true`, `Tracking = false`, Zweck
`AppFunctionality`. `NSPrivacyTracking = false`, `NSPrivacyTrackingDomains` leer (`:5-8`).

**ASC-Antworten (deckungsgleich mit dem Manifest; Policy-Abweichungen siehe unten):**

| ASC-Kategorie | Datentyp | Erhoben? | Zweck | Mit Identität verknüpft | Tracking | Manifest | Policy | Code |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Contact Info | **Name** (frei wählbarer Profilname) | Ja | App Functionality | **Ja** | Nein | `…TypeName` (`:35-46`) | `privacy.html:43-44` | `users.ts:60-62` |
| Contact Info | Email, Phone, Address, Other | Nein | — | — | — | nicht deklariert | nicht erwähnt | kein Feld |
| Health & Fitness | **Health** — Gewicht, Geschlecht **und** Alkoholkonsum-Logs (Biere mit Zeitstempel) | Ja | App Functionality | **Ja** | Nein | `…TypeHealth` (`:47-58`) | `privacy.html:46-50` (beides als Gesundheitsdaten Art. 9 DSGVO) | `010_profile_and_beer_stamps.sql:9-10`, `useUserManagement.ts:191-196` |
| Health & Fitness | Fitness | Nein | — | — | — | nicht deklariert | — | — |
| Identifiers | **User ID** (App-interne Profil-UUID) | Ja | App Functionality | **Ja** | Nein | `…TypeUserID` (`:11-22`) | `privacy.html:45` | — |
| Identifiers | **Device ID** (Expo-Push-Token) | Ja | App Functionality | **Ja** | Nein | `…TypeDeviceID` (`:23-34`) | `privacy.html:51` | `notifications.ts:29-38` |
| User Content | **Other User Content** (Kommentare, Toasts, Event-Namen, Bier-Stempel) | Ja | App Functionality | **Ja** | Nein | `…TypeOtherUserContent` (`:59-70`) | `privacy.html:49`, `:52` | — |
| User Content | Photos or Videos | Nein | — | — | — | — | `privacy.html:58-61` (Kamera nur Live-Scan; Mediathek nur schreibend) | `shareImage.ts:31-34` (nur Speichern auf dem Gerät, kein Upload) |
| User Content | Audio, Gameplay Content, Customer Support, E-Mails/Messages | Nein | — | — | — | — | — | — |
| Usage Data | Product Interaction, Advertising Data, Other Usage Data | **Nein** | — | — | — | nicht deklariert | ⚠️ `privacy.html:53` nennt „Nutzungsdaten" — siehe Abweichung A | keine Analytics (`package.json:23-67`) |
| Diagnostics | Crash Data, Performance Data, Other Diagnostic Data | **Nein** | — | — | — | nicht deklariert | `privacy.html:66-67` (kein Crash-Reporting) | Logger nur Konsole (`logger.ts:85-100`) |
| Financial Info | — | **Nein** | — | — | — | — | — | Bierpreis ist Event-Einstellung; Zahlungen wickelt Apple ab, die App sieht keine Zahlungsdaten |
| Purchases | **Purchase History** (gekaufte Event-/Lifetime-Pässe: Produkt, App-Store-Transaktions-ID, Datum, Umgebung) | **Ja** | App Functionality | **Ja** (Tabelle `iap_transactions`, Spalte `profile_id`) | Nein | `…TypePurchaseHistory` | ⛔ Policy ergänzen (In-App-Käufe, Apple als Zahlungsabwickler, keine Zahlungsdaten bei uns) | `20261219001000_iap_transactions.sql`, `verify-iap-purchase` |
| Location | Precise / Coarse | **Nein** | — | — | — | — | — | Taxi-Suche übergibt keinen Standort aus der App (`SafeRideCard.tsx:40-58`) |
| Contacts, Search History, Browsing History, Sensitive Info, Other Data | — | **Nein** | — | — | — | — | — | — |

**Tracking:** „Do you or your third-party partners use data for tracking?" → **NEIN**
(`NSPrivacyTracking = false`). Kein ATT-Prompt, kein `NSUserTrackingUsageDescription`, kein IDFA.

**Purchases:** Beim Löschen des Profils wird `iap_transactions.profile_id` auf NULL gesetzt
(FK `ON DELETE SET NULL`); die Zeile bleibt ohne Personenbezug als Kaufbeleg (Rückerstattungen).

**Mit Identität verknüpft = Ja** für alle Typen — so im Manifest. Grund: alle Daten hängen
an der Profil-UUID und am Profilnamen, die für alle sichtbar sind (`privacy.html:72-75`).

**Konto/Löschung:** Profile werden serverseitig angelegt (`users.ts:60-62`) → für
Guideline 5.1.1(v) als Account-Erstellung behandeln. In-App-Löschung vorhanden
(Settings → Account, siehe §8 Verification); die Policy beschreibt sie (`privacy.html:113-122`).
ASC hat dafür kein eigenes Label-Feld; Hinweis steht in den Review-Notes.

#### Abweichungen Policy ↔ Manifest ↔ Doc (nur Doc-Seite angepasst)

| # | Abweichung | Status |
| --- | --- | --- |
| A | Policy `privacy.html:53` listet „Nutzungsdaten: App-Interaktionen wie Event-Teilnahmen und Achievements". Manifest deklariert keinen Usage-Data-Typ. Im Code gibt es keine Interaktions-Analytics; Event-Mitgliedschaften und Achievements sind App-Inhalte. | **Offen (Mensch):** entweder die Policy-Zeile umformulieren (z. B. „App-Inhalte: Event-Teilnahmen und Achievements", keine Analyse) **oder** `NSPrivacyCollectedDataTypeProductInteraction` ins Manifest und ins Label aufnehmen. ASC-Antwort hier = Manifest (Nein). |
| B | Doc-Vorfassung führte Alkohol-Logs unter „Other User Content", Health nur mit Gewicht/Geschlecht. Policy (`privacy.html:49-50`) stuft Konsumdaten als Gesundheitsdaten ein. | **Doc korrigiert:** Health = Gewicht, Geschlecht, Alkohol-Logs. |
| C | `app-store-todo.md` §7 sagt „not linked to identity"; Manifest sagt überall `Linked = true`. | **Offen (Mensch):** Todo-Text ist falsch; ASC-Antwort = **Ja, verknüpft** (Manifest). Nicht in diesem Schritt geändert. |
| D | Push-Token geht an Expo Push Service (`exp.host`, `processNotifications/index.ts:13`); Policy nennt Expo nur als „Build- und Update-Infrastruktur" (`privacy.html:98`). | **Offen (Mensch):** Policy um „Expo Push Service: Zustellung von Push-Benachrichtigungen" ergänzen. Label unverändert (Device ID ist deklariert). |
| E | Policy erwähnt Kamera auch für „Event beitreten, Bier-Stempel einlösen" (`privacy.html:58-59`), aber nicht für das Loggen per User-QR (`useScanHandler.ts:188-247`). | Kosmetisch, kein Label-Effekt. Optional Policy ergänzen. |

### ⚠️ Vor dem Submit prüfen

**Am Code geklärt ✅**

1. **Diagnostics = Nein ist belastbar.** Kein Sentry/Crashlytics/Bugsnag/PostHog/Amplitude/
   Firebase in `app/package.json:23-67`; `reportError` schreibt nur auf die Konsole
   (`app/src/utils/logger.ts:85-100, 118-139`). Kommt ein solches SDK dazu: `Crash Data` /
   `Performance Data` im Label **und** im Manifest ergänzen.
2. **Health bleibt „collected".** Gewicht und Geschlecht gehen an Supabase:
   `settings.tsx:75-97` → `handleUpdateUserField` → `updateUser` (`useUserManagement.ts:191-196`)
   → Spalten `users.weight_kg` / `users.gender` (`010_profile_and_beer_stamps.sql:9-10`).
   Ausserdem sind die Alkohol-Logs laut Policy Gesundheitsdaten. Manifest und Label korrekt.
3. **Name bleibt deklariert.** Profilnamen sind frei wählbar, werden in Supabase gespeichert
   und sind für alle sichtbar (`privacy.html:43-44`). Konservative Deklaration beibehalten.
4. **Age-Gate existiert** (vorher „nicht am Code verifiziert") — siehe §9.

**Für den Menschen offen ⛔**

5. **Reviewer-Zugang anlegen** (Admin-Profil per SQL; Promo-Code nur Fallback), Platzhalter in §8 füllen.
   Ohne das kann der Reviewer keine Runde starten → sichere Ablehnung nach 2.1.
6. **Guideline 3.1.1 — gelöst durch IAP (Branch `feat/iap-event-passes`).** Weitere Runden
   kauft man als Event-Pass per StoreKit; Home zeigt den lokalisierten StoreKit-Preis nur, wenn
   ein Kauf nötig ist (`homeHelpers.ts` `getStartRoundPriceLabel`), nie einen festen CHF-Betrag.
   Promo-Codes bleiben als Gratis-Giveaway von Organisatoren; kein Text stellt sie als
   Kaufweg dar. Restrisiko: Apple könnte auch Gratis-Codes als „eigenen Freischaltmechanismus"
   werten — dann auf App-Store-Offer-Codes umstellen.
7. **Guideline 1.2 — nutzergenerierte Inhalte.** Kommentare, Profil- und Event-Namen sind für
   alle Installationen sichtbar (`privacy.html:72-75`), es gibt aber keine Melde-/Blockierfunktion
   in den Kommentar-Komponenten. Apple verlangt bei UGC Filter, Melden, Blockieren und
   Kontaktmöglichkeit. Gehört auch zur Frage „Messaging and Chat" in §9.
8. **Ein gemeinsamer Datenbestand für alle Nutzenden.** `getUsers` lädt **alle** Profile
   (`app/src/services/users.ts:14-21`) und die aktive Runde ist global die neueste mit
   `is_active = true` (`app/src/hooks/useEventsQuery.ts:50-55`). Der Reviewer (und jede
   App-Store-Installation) sieht also die echten Profile und die laufende Runde der eigenen
   Gruppe und kann jedes Profil auswählen. Policy legt das offen, der Reviewer bekommt aber
   mit dem Admin-Profil auch „Reset Event Data" (`AddUserSection.tsx:75-83`) über echte Daten.
   Entscheiden: echte Daten vorher sichern / eigenes Review-Projekt / Produktentscheidung.
9. **Policy-Abweichungen A, C, D** (Tabelle oben) — Policy/Todo anpassen; Manifest bleibt.
10. **Tempo-Anzeigen auf Home:** „Hot Streak: <Name> x<n>" und eine Velocity-Karte
    (`HomeHeader.tsx:171-196`). Kein Abzeichen, aber für 1.4.3 sichtbar. Prüfen, ob das im
    Screenshot/Review stört; die Notes behaupten nur, dass **Badges** kein Tempo belohnen.
11. **Kleiner Code-Befund (kein Doc-Thema):** die „Get Home Safely"-Karte auf Home liest
    `user.physiology?.weight_kg` (`app/src/services/safety.ts:32`, `:42`), gespeichert wird aber
    `users.weight_kg` / `users.gender` → Home rechnet immer mit Standardwerten. Die Notes
    formulieren deshalb „if the user entered them" vorsichtig.

---

## 11. Kategorien

| Slot | Kategorie | Begründung |
| --- | --- | --- |
| **Primär** | **Social Networking** | Kern der App ist die Gruppeninteraktion: gemeinsame Events, Live-Rangliste über mehrere Geräte, Kommentare, Peer-Logging per QR, Push-Benachrichtigungen zwischen Teilnehmenden. Die Konkurrenz in `Lifestyle` ist deutlich generischer, `Social Networking` beschreibt die tatsächliche Nutzung am präzisesten und passt zur ASO-Erwartung („mit Freunden"). |
| **Sekundär** | **Entertainment** | Die Gamification-Schicht — Abzeichen, MVP-Kürung, Hall of Fame, Sharecards — ist Unterhaltung, kein Utility. |

**Bewusst nicht gewählt:**

- `Health & Fitness` — trotz Promille-Schätzung. Die Kategorie zieht bei Apple
  strengere Prüfung nach sich (Gesundheitsdaten, medizinische Aussagen) und die App
  ist ausdrücklich **kein** Gesundheitsprodukt. Risiko einer Ablehnung ohne Nutzen.
- `Food & Drink` — würde die Erwartung „Rezepte/Bestellen/Restaurantsuche" wecken
  und die Frage aufwerfen, ob Alkohol verkauft wird. Vermeiden.
- `Games` — würde Game-Center-/Gaming-Erwartungen setzen, die die App nicht erfüllt,
  und die Alkohol-Gamification unnötig zuspitzen.
- `Utilities` / `Lifestyle` — zu generisch, schlechte Auffindbarkeit.

---

## 12. Restliche ASC-Pflichtfelder — Kurzreferenz

| Feld | Wert | Status |
| --- | --- | --- |
| Bundle ID | `com.stangelispass.app` | ✅ aus `app.json` |
| Version | `1.0.0` | ✅ aus `app.json` |
| Build (Android `versionCode`-Pendant) | `1` | ✅ |
| SKU | `STANGELISPASS-IOS-001` | Vorschlag, frei wählbar |
| Primärsprache | Deutsch (Deutschland) | ✅ |
| Copyright | `2026 <TODO — Firmenname oder Einzelperson>` | ⛔ offen |
| Content Rights — Third-party content? | **No** | ✅ |
| Export Compliance | Nur Standard-HTTPS/TLS → `ITSAppUsesNonExemptEncryption = false` | ✅ bereits in `app.json` gesetzt |
| Advertising Identifier (IDFA) | **No** | ✅ konsistent zu `NSPrivacyTracking = false` |
| Verfügbarkeit | DE, AT, CH | ⛔ manuell setzen |
| Preis | Kostenlos, mit In-App-Käufen (Event-Pass, Lifetime-Pass) | ⛔ Produkte in ASC anlegen (`app-store-todo.md` §7) |
| Release-Option | Manuell freigeben nach Genehmigung | Empfehlung |

---

## 13. Offene Punkte für den Menschen

- [ ] **Domain festlegen** und `<TODO-DOMAIN>` in Abschnitt 6 ersetzen (4 URLs).
- [ ] Legal-Seiten auf der Live-Domain deployen und alle vier Routen auf HTTP 200 prüfen.
- [ ] Review-Kontaktdaten (Name, Telefon, E-Mail) in Abschnitt 8 eintragen.
- [ ] Copyright-Inhaber in Abschnitt 12 eintragen.
- [ ] Alters-Gate beim ersten Start verifizieren bzw. ergänzen (Abschnitt 9).
- [ ] Klären, ob `physiology` (Gewicht/Geschlecht) serverseitig persistiert wird →
      entscheidet über `Health` im Nutrition Label (Abschnitt 10).
- [ ] Entscheiden, ob die UI vor dem Submit auf Deutsch lokalisiert wird (siehe Warnung ganz oben) —
      betrifft mindestens die 5 Screens, die in den Screenshots landen.
- [ ] Screenshots für **beide** iPhone-Grössen erstellen (Abschnitt 7), iPad-Slots leer lassen.
