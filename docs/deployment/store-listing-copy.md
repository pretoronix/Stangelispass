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

> Englische Primärfassung: **2731 Zeichen** ✅ (Limit 4000). Gezählt per Skript, siehe §6a.

```
Stängelispass is a shared beer log for your group of friends. Keep track of who had what during a night out, keep the tab straight, and look back on the evening together the next day.

ONE TAP TO LOG
Pick a name and tap "Add 1 Beer". No sign-up and no password - a profile is just a display name. A round can also count spritz, cocktails or all drinks, including non-alcoholic ones.

QR CODES FOR THE TABLE
Friends join a round by scanning its QR code. Every member also has a personal QR code: the organizer scans it and the entry lands under the right name. The organizer can log for everyone, so one phone on the table is enough.

ROUNDS
Start a round for the barbecue, the pub night or the regulars' table. Entries, totals and costs are kept separate for each round.

EVENT PASSES
Your first round is free. Each further round uses one event pass, available as an in-app purchase. A one-time Lifetime Pass covers all future rounds for your profile.

SHARED, LIVE TALLY
The round's tally updates in real time on every phone, so the whole group sees the same numbers and nobody has to keep count on a beer mat.

THE TAB
The organizer sets a price per drink when starting a round, and everyone sees their running total. The round bill shows each person's share. You settle up among yourselves - the app does not handle payments between you. Export the running round as a CSV file if you want to keep the numbers.

WHO PAYS?
Can't decide who gets the next one? One tap picks someone from the round at random. Just for fun - nothing is staked and nothing is won.

COMMENTS AND PHOTOS
Comment on any entry in the history of the round or react with an emoji. Take optional group photos ("Moments") that are shared only with the people in the round. The camera is used only for scanning QR codes and for these photos.

BADGES
Light-hearted badges such as Early Bird, Night Owl and Weekend Warrior. None of them reward drinking fast.

PAST ROUNDS
Finished rounds are kept in the Rounds tab, so good nights stay with the group.

NOTIFICATIONS
Get a push notification when someone in your group starts a round.

GET HOME SAFELY
A rough blood alcohol estimate (Widmark formula; entering weight and gender is optional) with a clear reminder never to drive after drinking, buttons to open Uber or search for a taxi, and an "I'm Home Safe" check-in for the group. The estimate is not a measurement and never tells you that you are fit to drive.

--------------------------------

RESPONSIBILITY
Stängelispass is for adults aged 18 and over. It does not sell alcohol, take orders or link to any seller of alcohol, and it does not reward drinking speed.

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

### Deutsche Lokalisierung (optional, 2909 Zeichen)

```
Stängelispass ist das gemeinsame Bier-Logbuch für deine Freunde. Haltet fest, wer was hatte, führt den Deckel sauber und schaut am nächsten Tag gemeinsam auf den Abend zurück.

EIN TIPP ZUM EINTRAGEN
Namen wählen, „Add 1 Beer" tippen, fertig. Keine Registrierung, kein Passwort - ein Profil ist nur ein Anzeigename. Eine Runde kann auch Spritz, Cocktails oder alle Getränke zählen, auch alkoholfreie.

QR-CODES FÜR DEN TISCH
Einer Runde tritt man bei, indem man ihren QR-Code scannt. Jede Person hat zudem einen eigenen QR-Code: Wer die Runde organisiert, scannt ihn, und der Eintrag landet beim richtigen Namen. Die Organisation kann für alle eintragen, ein Handy am Tisch reicht also.

RUNDEN
Startet eine Runde für den Grillabend, die Kneipe oder den Stammtisch. Einträge, Summen und Kosten bleiben pro Runde getrennt.

EVENT-PÄSSE
Die erste Runde ist gratis. Jede weitere Runde braucht einen Event-Pass, erhältlich als In-App-Kauf. Ein einmaliger Lifetime-Pass deckt alle künftigen Runden deines Profils ab.

GEMEINSAM UND LIVE
Die Strichliste der Runde aktualisiert sich in Echtzeit auf allen Handys. Alle sehen dieselben Zahlen, niemand muss auf dem Bierdeckel mitzählen.

DER DECKEL
Beim Start der Runde wird ein Preis pro Getränk festgelegt, und alle sehen ihre laufende Summe. Die Rundenrechnung zeigt den Anteil jeder Person. Abgerechnet wird unter euch - die App wickelt keine Zahlungen zwischen euch ab. Wer will, exportiert die laufende Runde als CSV-Datei.

WER ZAHLT?
Ihr könnt euch nicht einigen, wer die nächste übernimmt? Ein Tipp wählt zufällig jemanden aus der Runde. Rein zum Spass - es wird nichts eingesetzt und nichts gewonnen.

KOMMENTARE UND FOTOS
Jeder Eintrag im Verlauf der Runde lässt sich kommentieren oder mit einem Emoji versehen. Dazu gibt es freiwillige Gruppenfotos („Moments"), die nur mit den Personen der Runde geteilt werden. Die Kamera wird nur zum Scannen von QR-Codes und für diese Fotos genutzt.

ABZEICHEN
Augenzwinkernde Abzeichen wie Early Bird, Night Owl und Weekend Warrior. Keines davon belohnt schnelles Trinken.

VERGANGENE RUNDEN
Abgeschlossene Runden bleiben im Tab „Rounds" - so bleiben gute Abende in der Gruppe.

BENACHRICHTIGUNGEN
Push-Nachricht, wenn jemand aus deiner Gruppe eine Runde startet.

SICHER NACH HAUSE
Eine grobe Promille-Schätzung (Widmark-Formel; Gewicht und Geschlecht sind freiwillig) mit dem klaren Hinweis, nach dem Trinken nie zu fahren, dazu Buttons für Uber oder die Taxi-Suche und ein „I'm Home Safe"-Check-in für die Gruppe. Die Schätzung ist keine Messung und sagt nie, dass du fahrtüchtig bist.

--------------------------------

VERANTWORTUNG
Stängelispass ist für Erwachsene ab 18 Jahren. Die App verkauft keinen Alkohol, nimmt keine Bestellungen an, verlinkt auf keine Alkoholhändler und belohnt kein schnelles Trinken.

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
- Join a round by QR code; the organizer can log for everyone
- Rounds with separate tallies, synced live to every phone
- A shared tab with a price per drink, a round bill and CSV export
- Comments and reactions on every entry, optional group photos
- Light-hearted badges and a history of past rounds
- Push notification when a round starts
- "Get Home Safely" card with a rough blood alcohol estimate and taxi shortcuts

For adults 18+. Drink responsibly. Feedback is welcome via the support page.
```

**600 Zeichen** ✅

Deutsche Lokalisierung (optional, 636 Zeichen):

```
Willkommen bei Stängelispass - die erste Version ist da.

- Bier mit einem Tipp eintragen, ohne Registrierung
- Runden per QR-Code beitreten; die Organisation kann für alle eintragen
- Runden mit getrennter Zählung, live auf allen Handys
- Gemeinsamer Deckel mit Preis pro Getränk, Rundenrechnung und CSV-Export
- Kommentare und Reaktionen zu jedem Eintrag, freiwillige Gruppenfotos
- Augenzwinkernde Abzeichen und ein Verlauf vergangener Runden
- Push-Nachricht, wenn eine Runde startet
- Karte „Get Home Safely" mit grober Promille-Schätzung und Taxi-Abkürzungen

Ab 18. Trink verantwortungsvoll. Feedback gern über die Support-Seite.
```

---

## 6. URLs

> Domain seit 2026-12-20 live. Kommt später eine eigene Domain, hier und per EAS-Env
> `EXPO_PUBLIC_LEGAL_BASE_URL` ändern (Default: `app/src/config/legal.ts`).

| Feld in ASC | Wert | Pflicht | Status |
| --- | --- | --- | --- |
| Support URL | `https://legal-nu-fawn.vercel.app/support` | ✅ Pflicht | ✅ live |
| Marketing URL | `https://legal-nu-fawn.vercel.app` | optional | ✅ live |
| Privacy Policy URL | `https://legal-nu-fawn.vercel.app/privacy` | ✅ Pflicht | ✅ live |
| Terms (in Description/EULA verlinkbar) | `https://legal-nu-fawn.vercel.app/terms` | optional | ✅ live |
| Impressum (DACH, von Support-Seite verlinkt) | `https://legal-nu-fawn.vercel.app/imprint` | rechtlich empfohlen | ✅ live |

**Checkliste vor Submit:**
1. ⛔ TODO: Domain registrieren und in Vercel als Production-Domain verbinden.
2. ⛔ TODO: Alle vier Routen im Browser öffnen und auf HTTP 200 prüfen (`/privacy`, `/terms`, `/imprint`, `/support`).
3. Routen müssen **ohne Login** und **ohne Redirect auf einen App-Store-Link** erreichbar sein — Apple lehnt sonst ab.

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
| Description | 4000 | 2731 | 2733 | ✅ |
| What's New | 4000 | 600 | 601 | ✅ |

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

**Support URL** — ✅ live

```
https://legal-nu-fawn.vercel.app/support
```

**Marketing URL** — ✅ live (optional; leer lassen, falls keine eigene Landingpage)

```
https://legal-nu-fawn.vercel.app
```

---

## 7. Screenshot-Spezifikation

### Pflichtgrössen (nur iPhone — **kein iPad**, `supportsTablet: false`)

| Slot | Auflösung (Portrait) | Referenzgerät zum Aufnehmen | Anzahl |
| --- | --- | --- | --- |
| iPhone 6.9" | **1320 × 2868 px** | iPhone 16 Pro Max / 17 Pro Max Simulator | 5 |

- 6.5" ist nur nötig, wenn 6.9" fehlt: Apple skaliert die 6.9"-Bilder für kleinere iPhones.
- Farbraum sRGB, 72 dpi, PNG oder JPG, **kein Alphakanal**.
- Reihenfolge in ASC = Reihenfolge unten. Screenshot 1 ist der wichtigste (wird in Suchergebnissen gezeigt).
- Statusleiste: sauber halten (voller Akku, volles Signal, Uhrzeit `09:41`) — siehe Aufnahme-Anleitung.

### 1.4.3- und 3.1.1-Regeln für alle Screenshots

- **Nicht im Bild:** Promille-Schätzung („Est. BAC", „Alcohol Estimate"), Meldungen über
  Abzeichen und die Zeitachse der Führungswechsel in der Rangliste.
- **Keine hohen Mengen:** moderate Testzahlen (siehe unten), keine Lifetime-Zähler im
  dreistelligen Bereich, kein „Century Club" im Fokus.
- **Keine Preise / Kaufflächen** in Screenshots: weder „Promo Codes", „Lifetime Pass"
  noch die Current-Tier-Karte mit den Kauf-Buttons zeigen (Preise variieren je
  Storefront; In-App-Käufe zeigt der Store separat an).
- Der Hinweis „Drink responsibly …" (`ResponsibleDrinkingNotice`) darf und soll im
  Bild bleiben, wo er ohnehin erscheint.

### Testdaten-Setup (einmalig, gilt für alle Screenshots)

Nur gegen die **lokale** Datenbank, nie gegen Produktion: `app/scripts/seed-staging.sql` laden,
siehe `docs/testing/simulator-tests.md`, Schritte 1–3. Das ergibt fünf erfundene Personen (Lena, Jonas,
Mira, Timo, Fabi), eine laufende Runde mit moderaten Zahlen, drei Kommentare, Abzeichen und eine
frühere Runde.

⚠️ Keine echten Personennamen, keine echten Fotos, keine realen Lokalnamen.

### Die 5 Screens

Captions englisch (wie UI und Primärsprache); deutsche Variante in Klammern für eine
optionale DE-Lokalisierung.

#### Screenshot 1 — Gemeinsame Live-Strichliste (Home)
- **App-Screen:** `app/src/app/index.tsx` (Home mit aktivem Event)
- **Testdaten:** aktives Event, 5 Nutzer mit obiger Verteilung, dazu Timo als VIP („Birthday") mit
  aufgeklappter Quote Wall (3 Sprüche) und ein Treffpunkt. Sonst rutscht die Karte „Get Home Safely" ins Bild.
- **Caption:** `Everyone sees the same tally.` (`Alle sehen dieselbe Strichliste.`)
- **Subcaption:** `Synced live to every phone at the table.` (`Live auf jedem Handy am Tisch.`)
- Karte „Est. BAC" **nicht** im Frame (s. o.).

#### Screenshot 2 — Bier eintragen
- **App-Screen:** `app/src/app/add.tsx` (Nutzer-Grid + ausgewählte Person)
- **Testdaten:** `Jonas` ausgewählt, Button „Add 1 Beer" sichtbar
- **Caption:** `One tap. Logged.` (`Ein Tipp. Eingetragen.`)
- **Subcaption:** `No sign-up, no password.` (`Keine Registrierung, kein Passwort.`)

#### Screenshot 3 — QR-Code für den Tisch
- **App-Screen:** QR-Modal aus `app/src/app/add.tsx` → `components/add/AddQrModal.tsx` / `components/features/QRGenerator.tsx`
- **Testdaten:** `Mira` ausgewählt, „User QR (Admin Log)", QR sichtbar gerendert
- **Caption:** `One phone is enough.` (`Ein Handy reicht.`)
- **Subcaption:** `Scan the code and the entry lands under the right name.` (`QR scannen, der Eintrag landet beim richtigen Namen.`)

#### Screenshot 4 — Der Deckel (Kosten)
- **App-Screen:** Home → „Share Bill" (`components/features/RoundBillModal.tsx`): Summe pro Person und total
- **Testdaten:** `Lena` aktiv, laufende Runde mit allen fünf Personen
- **Caption:** `Keep the tab straight.` (`Der Deckel stimmt.`)
- **Subcaption:** `Everyone sees their own total. You settle up yourselves.` (`Alle sehen ihre Summe. Abgerechnet wird unter euch.`)
- Nicht das Profil („Trophy Case"): dort steht die Promille-Schätzung direkt unter den Kosten.

#### Screenshot 5 — Verlauf mit Kommentaren
- **App-Screen:** `app/src/app/history.tsx` (`components/features/BeerLogItemWithComments.tsx` / `CommentsList.tsx`)
- **Testdaten:** oberster Eintrag mit zwei Kommentaren (Timo, Lena), aufgeklappt
- **Caption:** `The best lines of the night.` (`Die besten Sprüche des Abends.`)
- **Subcaption:** `Comment on any entry and remember the evening together.` (`Jeden Eintrag kommentieren, gemeinsam erinnern.`)

**Optionaler Reserve-Screen** — „Get Home Safely" (`components/features/SafeRideCard.tsx`
auf Home): niedrigen, unkritischen Schätzwert zeigen, Disclaimer und Uber/Taxi-Buttons
vollständig im Frame. Caption `Get home safely.` (`Sicher nach Hause.`), Subcaption
`Never drive after drinking - one tap to a ride.`

### Aufnahme-Anleitung (abarbeitbar)

1. Simulator starten: `xcrun simctl boot "iPhone 17 Pro Max"` (6.9").
2. Statusleiste normieren (pro Simulator einmal, vor jedem Screenshot wiederholen, falls sie zurückspringt):
   ```
   xcrun simctl status_bar booted override --time "09:41" --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
   ```
3. App mit `app/scripts/sim-build.sh` und der lokalen Adresse bauen (`simulator-tests.md`, Schritt 3).
   **Nicht** `expo start`: `app/.env` zeigt auf Produktion.
4. Testdaten wie oben laden, App neu starten, damit keine Meldungen mehr offen sind.
5. Zum Screen navigieren, kurz warten bis Animationen ausgelaufen sind, dann:
   ```
   xcrun simctl io booted screenshot ~/Desktop/shots/6.9/01-tally.png
   ```
   Dateinamen `01`…`05` verwenden — ASC übernimmt die Sortierung nicht automatisch.
6. Auflösung verifizieren:
   ```
   sips -g pixelWidth -g pixelHeight ~/Desktop/shots/6.9/*.png
   ```
   Muss exakt `1320 × 2868` ergeben. Abweichung → falscher Simulator.
7. Alphakanal entfernen (Apple lehnt PNGs mit Alpha ab):
   ```
   sips -s format jpeg -s formatOptions 95 ~/Desktop/shots/6.9/01-tally.png --out 01-tally.jpg
   ```
8. Captions als Overlay setzen (Figma/Sketch-Template oder Fastlane `frameit`).
   Textgrösse so wählen, dass sie in der Store-Vorschau (ca. 1/3 Grösse) noch lesbar ist.
9. Danach die beiden Bilder für die Kauf-Prüfung (`screenshots/iap/`): Settings → „Current Tier" mit
   „Event Pass" und „Lifetime Pass". Auch hier: kein Alphakanal.
10. In ASC hochladen: `App Store` → `iOS App 1.0.0` → `App Previews and Screenshots`
    → Tab `iPhone 6.9" Display`. **iPad-Tabs leer lassen.**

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

### Reviewer-Zugang

Kein vorbereitetes Profil und kein Code nötig (ab dem Build mit
[ADR 0013](../decisions/0013-unabhaengige-runden.md)): Der Reviewer gibt einen Namen ein,
startet mit dem Gratis-Pass eine eigene Runde und sieht nur diese. Weitere Runden kauft er
im **Sandbox** (In-App-Kauf, kein echtes Geld).

Voraussetzung in Produktion: alle Migrationen bis `20261224000500` und die Edge Function
`verify-iap-purchase`, sonst scheitert der Start bzw. der Testkauf.

Codes und Profil-IDs gehören nicht in dieses Dokument, das Repo ist öffentlich.

### Notes (Feld „Notes" in ASC — englischer Text zum Kopieren)

Das Feld nimmt höchstens 4000 Zeichen.

```
ABOUT
Stängelispass is a social beer-logging app for adults. Friends log the beers of
a round, see a live ranking and comment. The app does not sell, deliver or link
to alcohol. The price per drink is a number the organizer types in to show a
bill total. "Who Pays?" picks a random participant; nothing is staked and no
money moves between users.

NO LOGIN
No sign-up and no password. A profile is only a display name.

HOW TO REVIEW
1. Confirm the age gate ("I am 18 or older"). Please do not tap "I am under 18":
   it locks the app for good on this device, also after reinstalling it.
2. Home -> "Start a Round": enter any name and a price per beer, tap "Start".
   Everybody can start a round. The first one is free.
3. "Add" tab: select yourself, tap "Add 1 Beer". See the "Ranking" tab.
4. In-app purchases: Settings -> "Current Tier" -> "Buy Event Pass" or "Buy
   Lifetime Pass", also "Restore Purchases". To see the same options when a
   round needs a pass: Home -> "End" (swipe the row of buttons to the left),
   then "Start a Round" again.
   Event Pass (consumable) starts one round and never expires. Lifetime Pass
   (non-consumable) gives the profile unlimited rounds. Both are verified on
   our server before the pass is added.
5. Account deletion: Settings -> "Account" -> "Delete Account".

USER-GENERATED CONTENT (GUIDELINE 1.2)
Comments, group photos ("Moments"), polls, quotes ("VIP Spotlight"), profile
and round names, the meeting point and messages to the group ("Notify All").
A round is visible only to the people in it, and to us for moderation.
- Terms: the first screen requires agreement, with no tolerance for
  objectionable content or abusive users.
- Filter: texts are checked in the app and again on the server.
- Report: "History" tab -> "Comment" below a beer -> "..." or long-press on
  another member's comment -> "Report comment". Photos, polls and quotes have
  their own report button. Members: long-press a name in "Ranking".
- Block: same menu -> "Block <name>". Undo in Settings -> "Blocked Members".
- The developer acts on reports within 24 hours, removes the content and the
  users who posted it.
To try it on one device, with your round running:
a) Settings -> "Rounds & Management": type "Reviewer B", tap "Add Member".
b) Same screen, "Event Administration" -> "Add Existing User": tap "Add" next
   to Reviewer B.
c) Settings -> "Switch Member" -> Reviewer B. "History" tab -> "Comment" below
   your beer, send a comment.
d) Settings -> "Switch Member" -> your first name. Open the comment in
   "History" and long-press it.

QR CODES AND CAMERA
QR codes let people join a round or log a beer for each other. With one device:
"Add" tab -> select a member -> "User QR (Admin Log)" -> "Share QR", show the
picture on a second screen, then Home -> "Scan". "Add 1 Beer" gives the same
result. The camera is used for scanning and for optional group photos, and
asked for only then. Photos are stored privately.

RESPONSIBLE DRINKING
"Drink responsibly" notices appear on the age gate, Home, Add, Ranking and
Settings. No badge rewards drinking speed. The blood alcohol estimate (Widmark
formula) is labelled as a rough estimate, not a measurement, with "Never drive
after drinking". The "Get Home Safely" card opens Uber or a taxi search in Maps.

PRIVACY
No ads, analytics, crash-reporting SDKs or tracking. Data is stored in Supabase;
push notifications go through Expo's push service.
```

> **Stand 2026-12-24:** Die Notes oben gelten erst ab dem Build mit
> [ADR 0013](../decisions/0013-unabhaengige-runden.md) und den Migrationen
> `20261224000100`–`000500`. Das Profil „App Review" wird dann nicht mehr gebraucht.
> Die Tabelle unten stammt vom früheren Stand; ihre Zeile zu Admin-Rechten beim
> Rundenstart ist überholt.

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
A: Wortfilter beim Absenden, in der App (`app/src/services/contentFilter.ts`) und nochmals auf dem
Server, für Kommentare, Foto-Texte, Umfragen, Zitate, Namen, Treffpunkt und Gruppennachrichten.
Fotos, Umfragen und Zitate haben einen eigenen Melde-Knopf. Für Kommentare: „Report comment" /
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
A: Für zwei Dinge: QR-Codes scannen (Runde beitreten, Getränk für ein Gruppenmitglied
eintragen, Bier-Stempel einlösen) und freiwillige Gruppenfotos („Moments"). Der Zugriff wird erst
beim Öffnen des Scanners bzw. der Foto-Kamera angefragt, nicht beim App-Start. Gepostete Fotos
liegen in einem privaten Speicher und sind nur für die Personen der Runde und für die Moderation
abrufbar. Videos und Ton werden nicht aufgenommen.

**Q: Ist die „Who Pays?"-Funktion Glücksspiel?**
A: Nein. Es wird kein echtes Geld eingesetzt, gewonnen oder ausgezahlt. Der optionale
Preis pro Bier ist eine manuell eingegebene Zahl, die nur als Summe angezeigt wird.
Zwischen Nutzenden findet keine Zahlungsabwicklung statt.

**Q: Fördert die App übermässigen Alkoholkonsum?**
A: Nein. Blockierendes 18+-Gate, Hinweis „Drink responsibly" auf Age-Gate, Home, Add, Ranking
und Settings, Promille-Karte mit explizitem Nicht-Fahren-Hinweis, kein Abzeichen für
Trinkgeschwindigkeit und keine Push-Nachrichten zu Menge oder Führung. (Nicht „keine Trinkziele"
behaupten: Es gibt das Abzeichen „Century Club" für 100 Biere und eine Rangliste.)

**Q: Warum werden Gesundheitsdaten (Gewicht, Geschlecht) erhoben?**
A: Optional und nur für die Promille-Schätzung. Ohne Eingabe funktioniert die App
vollständig; gerechnet wird dann mit 75 kg und dem vorsichtigeren Verteilfaktor
(`app/src/utils/parseWeightKg.ts`, `bacCore.ts`). Die Werte werden im Profil in Supabase gespeichert
(`users.weight_kg`, `users.gender`) und sind für andere nicht abrufbar. Keine HealthKit-Anbindung,
keine Weitergabe an Dritte.

**Q: Gibt es In-App-Käufe?**
A: Ja: Event-Pass (Consumable, eine Runde) und Lifetime-Pass (Non-Consumable), nur über
StoreKit. Kauf in Settings → „Current Tier" oder im Startdialog auf Home, wenn kein Pass übrig ist;
„Restore Purchases" an beiden Stellen. Die iOS-App hat keine Eingabe für Codes.

**Q: Wie löscht man sein Konto? (5.1.1(v))**
A: Settings → „Account" → „Delete Account", zwei Bestätigungen, sofortige und endgültige
Löschung von Profil, Bieren, Abzeichen, Kommentaren, Reaktionen, Umfragen, VIP-Zitaten, Fotos
(auch die Bilddateien), Event-Mitgliedschaften und Push-Tokens. Voraussetzung in Produktion:
Migration `20261228000100`.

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
`Health`, `OtherUserContent`, `PhotosorVideos`, `PurchaseHistory` — alle `Linked = true`, `Tracking = false`, Zweck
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
| User Content | **Other User Content** (Kommentare, Reaktionen, Umfragen, VIP-Zitate, Toasts, Event-Namen, Treffpunkt, „Home Safe", Gruppennachrichten, Bier-Stempel) | Ja | App Functionality | **Ja** | Nein | `…TypeOtherUserContent` (`:59-70`) | `privacy.html:49`, `:52` | — |
| User Content | **Photos or Videos** (freiwillige Gruppenfotos „Moments") | **Ja** | App Functionality | **Ja** | Nein | `…TypePhotosorVideos` | Abschnitt „Event Moments" | `MomentsModal.tsx`, `moments.ts` (Upload in den privaten Bucket `event-moments`) |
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

5. **Kontaktdaten** in §8 füllen (kein vorbereitetes Reviewer-Profil mehr nötig).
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
8. **Gemeinsamer Datenbestand:** gelöst durch
   [ADR 0013](../decisions/0013-unabhaengige-runden.md). Jede Runde ist eine eigene Gruppe;
   „Reset Event Data" sieht nur noch das Betreiber-Profil.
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

- [ ] Legal-Seiten auf der Live-Domain deployen und alle vier Routen auf HTTP 200 prüfen.
- [ ] Review-Kontaktdaten (Name, Telefon, E-Mail) in Abschnitt 8 eintragen.
- [ ] Copyright-Inhaber in Abschnitt 12 eintragen.
- [ ] Alters-Gate beim ersten Start verifizieren bzw. ergänzen (Abschnitt 9).
- [ ] Klären, ob `physiology` (Gewicht/Geschlecht) serverseitig persistiert wird →
      entscheidet über `Health` im Nutrition Label (Abschnitt 10).
- [ ] Entscheiden, ob die UI vor dem Submit auf Deutsch lokalisiert wird (siehe Warnung ganz oben) —
      betrifft mindestens die 5 Screens, die in den Screenshots landen.
- [ ] Screenshots für **beide** iPhone-Grössen erstellen (Abschnitt 7), iPad-Slots leer lassen.
