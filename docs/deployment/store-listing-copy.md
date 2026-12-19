# Stängelispass — App Store Connect Listing (v1.0.0)

> Copy-paste-fertige Metadaten für die Erstauslieferung.
> Primärsprache: **Deutsch (Deutschland)**, Zielmärkte DACH (DE/AT/CH).
> Stand: v1.0.0, `app.json` → `version: 1.0.0`, `bundleIdentifier: com.stangelispass.app`.
>
> **Wichtig:** In-App-Käufe / Event-Pässe sind in v1.0 deaktiviert
> (`IAP_ENABLED = false` in `app/src/services/iap.ts`). Sie kommen in **keinem**
> Listing-Text, Screenshot oder Review-Hinweis vor.
> iPad wird nicht unterstützt (`supportsTablet: false`) — **keine iPad-Screenshots hochladen.**
>
> ⚠️ **Sprach-Diskrepanz (am Code verifiziert):** Die App-UI ist derzeit **englisch**
> (`Legends Gallery`, `Who Pays?`, `Manage Users`, Badge-Namen `Hat Trick`, `Night Owl`, …),
> das Listing hier ist deutsch. Das ist kein Ablehnungsgrund, wirkt im Store aber
> inkonsistent. Zwei saubere Optionen vor dem Submit:
> **(a)** UI-Strings auf Deutsch ziehen und die Captions unten 1:1 verwenden, oder
> **(b)** Screenshot-Captions auf Deutsch lassen (verkaufen), aber akzeptieren, dass
> die Screens englisch sind. Empfehlung: (a), zumindest für die Screens, die in den
> Screenshots landen.

---

## 1. App-Name & Subtitle

### App Name (max. 30 Zeichen)

```
Stängelispass
```

**13 Zeichen** ✅

### Subtitle (max. 30 Zeichen)

```
Biertracker für deine Crew
```

**26 Zeichen** ✅

Alternativen (falls der Name schon vergeben ist bzw. A/B-Test gewünscht):

| Variante | Zeichen |
| --- | --- |
| `Biertracker für deine Crew` | 26 |
| `Runden tracken mit Freunden` | 27 |
| `Biere zählen im Freundeskreis` | 29 |

---

## 2. Keywords (max. 100 Zeichen)

```
bier,trinken,rangliste,freunde,gruppe,party,runde,zählen,statistik,promille,event,stammtisch,qr
```

**95 Zeichen** ✅

Regeln, die hier eingehalten sind:
- Kommasepariert **ohne** Leerzeichen (Leerzeichen zählen als Zeichen und bringen kein Ranking).
- Keine Wiederholung von Wörtern aus Name (`Stängelispass`) oder Subtitle
  (`Biertracker`, `für`, `deine`, `Crew`) — Apple indexiert diese Felder bereits.
- Kein Plural, wenn der Singular reicht (Apple matcht Wortstämme).
- Keine Markennamen Dritter, keine Wettbewerberbegriffe.

Reserve-Keywords für spätere Iterationen (falls Ranking-Optimierung nötig):
`saufen`, `oktoberfest`, `wgleben`, `bestenliste`, `apero`, `feierabend`, `promillerechner`.

---

## 3. Description (max. 4000 Zeichen)

> Zeichenzahl der folgenden Fassung: **ca. 2.480 Zeichen** ✅ (Limit 4000)

```
Stängelispass macht aus dem gemeinsamen Feierabendbier ein Spiel: Wer hat heute
die Nase vorn, wer schuldet der Runde noch was – und wer war der Held des Abends?

BIER LOGGEN IN ZWEI SEKUNDEN
Ein Tipp, und das Bier ist eingetragen. Kein Formular, kein Login, keine Hürde.
Wer will, ergänzt Sorte und Preis für die Kostenübersicht.

QR-CODE STATT DISKUSSION
Jede Person hat ihren eigenen QR-Code. Einmal scannen und der Eintrag landet beim
richtigen Namen – auch wenn nur ein Handy am Tisch liegt. Die Kamera wird
ausschliesslich zum Scannen genutzt, es werden keine Fotos gespeichert.

EVENTS UND RUNDEN
Startet eine Runde für den Abend, das Grillfest oder das Turnier. Alle Einträge,
Statistiken und Ranglisten laufen sauber getrennt pro Event.

LIVE-RANGLISTE
Die Bestenliste aktualisiert sich in Echtzeit auf allen Geräten. Tempo,
Gesamtzahl und Platzierung immer im Blick.

KOMMENTARE
Jeder Eintrag lässt sich kommentieren. Die Sprüche vom Abend bleiben da, wo sie
hingehören: beim Beweisstück.

WER ZAHLT?
Ein Tipp, und die App würfelt aus, wer die nächste Runde übernimmt. Rein zum
Spass — es wird kein Geld eingesetzt und keine Zahlung abgewickelt.

KOSTENÜBERSICHT
Wenn ihr Preise mitschreibt, seht ihr pro Event, was zusammengekommen ist. Die
Zahlen tippt ihr selbst ein, die App wickelt nichts ab.

AUSZEICHNUNGEN
Hat Trick, Early Bird, Night Owl, Century Club und mehr. Abzeichen für alle, die
Statistik ernster nehmen als nötig.

HALL OF FAME
Am Ende jeder Runde wird der MVP gekürt und in die Legenden-Liste aufgenommen.
Die Rekorde bleiben, auch wenn der Abend vorbei ist.

SHARECARDS
Ergebnisse als Bild teilen – für die Gruppenchat-Nachbesprechung am nächsten
Morgen.

PUSH-BENACHRICHTIGUNGEN
Wenn dich jemand überholt, ein Kommentar reinkommt oder eine Runde endet.

DEIN PROFIL
Persönliche Statistiken, verdiente Abzeichen und – wenn du Gewicht und
Geschlecht hinterlegst – eine grobe Promille-Schätzung nach der
Widmark-Formel inklusive Hinweis, ob Fahren tabu ist.

--------------------------------

VERANTWORTUNG

Stängelispass ist eine Spass- und Protokoll-App für Erwachsene. Sie verkauft
keinen Alkohol, vermittelt keine Bestellungen und fordert niemanden zum
Übermässigen Trinken auf.

Die Promille-Anzeige ist eine grobe Schätzung auf Basis der Widmark-Formel und
ersetzt KEIN Messgerät. Verlasse dich niemals darauf, um zu entscheiden, ob du
fahren kannst. Im Zweifel: Fahrzeug stehen lassen.

Nutzung ab 18 Jahren. Bitte trinke verantwortungsvoll.
```

> **Formatierungshinweis:** App Store Connect zeigt reinen Text mit Zeilenumbrüchen.
> Keine Emojis in der Description verwenden (Apple lehnt Emoji-Überladung gelegentlich ab),
> Grossbuchstaben-Zwischenüberschriften sind erlaubt und funktionieren gut als visuelle Trennung.

### Kürzestfassung (falls Localizations gekürzt werden müssen, ~490 Zeichen)

```
Stängelispass macht aus dem Feierabendbier ein Spiel. Bier mit einem Tipp
eintragen, per QR-Code auch für Freunde, alles sauber getrennt nach Event.
Live-Rangliste, Kommentare zu jedem Eintrag, Abzeichen, MVP-Kürung und eine
Hall of Fame für legendäre Abende. Ergebnisse als Sharecard teilen.

Kein Login nötig. Kein Alkoholverkauf, keine Vermittlung. Die optionale
Promille-Schätzung ist nur ein Richtwert und ersetzt kein Messgerät.

Ab 18 Jahren. Bitte trinke verantwortungsvoll.
```

---

## 4. Promotional Text (max. 170 Zeichen)

```
Wer trinkt heute am schnellsten? Bier per Tipp oder QR-Code eintragen, Live-Rangliste checken, MVP küren. Ab 18 – und bitte verantwortungsvoll.
```

**143 Zeichen** ✅

> Der Promotional Text lässt sich **ohne neues Review** jederzeit ändern —
> gut für Saison-Aktionen (Oktoberfest, Feierabend-Kampagnen).

---

## 5. What's New in This Version (v1.0.0)

```
Willkommen bei Stängelispass – die erste Version ist da.

• Bier mit einem Tipp eintragen, optional mit Sorte und Preis
• QR-Codes, um Freunden am selben Tisch ein Bier einzutragen
• Events und Runden mit getrennter Zählung
• Live-Rangliste, die sich in Echtzeit auf allen Geräten aktualisiert
• Kommentare zu jedem einzelnen Eintrag
• Abzeichen, MVP-Kürung und Hall of Fame
• Sharecards für den Gruppenchat
• Push-Benachrichtigungen bei Überholmanövern und Rundenende
• Optionale Promille-Schätzung im Profil (Richtwert, kein Messgerät)

Feedback willkommen – schreib uns über die Support-Seite.
```

---

## 6. URLs — **Platzhalter, vom Menschen zu füllen**

Die Domain steht noch nicht fest. Die Legal-Seiten liegen unter `web/legal/` und
werden auf Vercel deployt; die Routen sind bereits fix.

| Feld in ASC | Wert | Pflicht | Status |
| --- | --- | --- | --- |
| Support URL | `https://<TODO-DOMAIN>/support` | ✅ Pflicht | ⛔ Domain fehlt |
| Marketing URL | `https://<TODO-DOMAIN>` | optional | ⛔ Domain fehlt |
| Privacy Policy URL | `https://<TODO-DOMAIN>/privacy` | ✅ Pflicht | ⛔ Domain fehlt |
| AGB / Terms (EULA-Ersatz, App-Beschreibung) | `https://<TODO-DOMAIN>/terms` | optional | ⛔ Domain fehlt |
| Impressum (DACH-Pflicht, in Support-Seite verlinken) | `https://<TODO-DOMAIN>/imprint` | rechtlich empfohlen | ⛔ Domain fehlt |

**Checkliste vor Submit:**
1. Domain registrieren und in Vercel als Production-Domain verbinden.
2. Alle vier Routen im Browser öffnen und auf HTTP 200 prüfen (`/privacy`, `/terms`, `/imprint`, `/support`).
3. Routen müssen **ohne Login** und **ohne Redirect auf einen App-Store-Link** erreichbar sein — Apple lehnt sonst ab.
4. `<TODO-DOMAIN>` in diesem Dokument, in `app.json` (falls dort verlinkt) und in der In-App-Settings-Verlinkung ersetzen.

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

### Testdaten-Setup (einmalig, gilt für alle Screenshots)

Vor der Aufnahme im Simulator anlegen (Settings → Nutzerverwaltung):

- **5 Nutzer:** `Lena`, `Jonas`, `Mira`, `Timo`, `Fabi` — je ein Avatar/Emoji setzen.
- **1 aktives Event:** Name `Grillabend bei Timo`, gestartet vor ~3 Stunden.
- **Beer-Log:** Lena 7, Jonas 6, Mira 4, Timo 3, Fabi 2 Biere, Zeitstempel über die
  letzten 3 Stunden verteilt (nicht alle in derselben Minute — sonst wirkt die Velocity-Anzeige tot).
- **Kommentare:** mindestens 3 Kommentare an unterschiedlichen Einträgen, kurze
  Texte ohne echte Namen Dritter, z. B. „Das war ein Halbes, zählt nicht!", „Rekordverdächtig", „Beweisfoto fehlt".
- **Abzeichen:** so loggen, dass `Hat Trick` (3 Biere in unter 1 Stunde) und
  `Early Bird` (Eintrag vor 18:00) bei Lena freigeschaltet sind.
- **Hall of Fame:** mindestens ein abgeschlossenes Vor-Event mit gekürtem MVP,
  damit der Legends-Screen nicht leer ist.
- **Profil-Physiologie:** Gewicht 72 kg, Geschlecht gesetzt — sonst zeigt die
  Promille-Karte nur Defaultwerte.

⚠️ Keine echten Personennamen, keine echten Fotos, keine Preise in Fremdwährung
mit realen Lokalnamen. Keine Screenshots von Kaufflächen (IAP ist deaktiviert).

### Die 5 Screens

#### Screenshot 1 — Live-Rangliste (Home)
- **App-Screen:** `app/src/app/index.tsx` (Home mit aktivem Event + Leaderboard)
- **Testdaten:** aktives Event `Grillabend bei Timo`, 5 Nutzer mit obiger Verteilung, Lena auf Platz 1
- **Caption (Overlay):** `Wer führt gerade?`
- **Subcaption:** `Live-Rangliste, die sich bei jedem Bier aktualisiert.`

#### Screenshot 2 — Bier eintragen
- **App-Screen:** `app/src/app/add.tsx` (Nutzer-Grid + ausgewählte Person)
- **Testdaten:** `Jonas` ausgewählt, Sorte und Preis ausgefüllt, Button aktiv
- **Caption:** `Ein Tipp. Eingetragen.`
- **Subcaption:** `Sorte und Preis optional — für die Kostenübersicht.`

#### Screenshot 3 — QR-Code fürs Peer-Logging
- **App-Screen:** QR-Modal aus `app/src/app/add.tsx` → `components/features/QRGenerator.tsx` / `components/add/AddQrModal.tsx`
- **Testdaten:** `Mira` ausgewählt, QR-Modus `log`, QR sichtbar gerendert
- **Caption:** `Ein Handy reicht.`
- **Subcaption:** `QR scannen und das Bier landet beim richtigen Namen.`

#### Screenshot 4 — Profil mit Abzeichen
- **App-Screen:** `app/src/app/profile.tsx` (`ProfileHeader`, `ProfileStats`, `ProfileAchievements`)
- **Testdaten:** `Lena` aktiv, mindestens 2 freigeschaltete Abzeichen sichtbar, Lifetime-Zähler > 50
- **Caption:** `Deine Bilanz.`
- **Subcaption:** `Statistiken und Abzeichen, die niemand gebraucht hat — aber alle wollen.`
- ⚠️ Promille-Karte (`ProfileBACCard`) **nicht** als Verkaufsargument gross ins Bild rücken.
  Falls sie sichtbar ist: einen niedrigen, unkritischen Wert zeigen und den Disclaimer-Text im Frame lassen.

#### Screenshot 5 — Hall of Fame / Legends
- **App-Screen:** `app/src/app/legends.tsx` (`components/features/WallOfFame.tsx`)
- **Testdaten:** mindestens 3 abgeschlossene Events mit gekürten MVPs
- **Caption:** `Legenden vergisst man nicht.`
- **Subcaption:** `Nach jeder Runde wird der MVP gekürt.`

**Optionaler Reserve-Screen** (falls einer der obigen leer/hässlich wirkt):
Kommentar-Ansicht (`components/features/BeerLogItemWithComments.tsx` / `CommentsList.tsx`)
mit Caption `Die Sprüche bleiben beim Beweisstück.`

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
   xcrun simctl io booted screenshot ~/Desktop/shots/6.9/01-leaderboard.png
   ```
   Dateinamen `01`…`05` verwenden — ASC übernimmt die Sortierung nicht automatisch.
6. Auflösung verifizieren:
   ```
   sips -g pixelWidth -g pixelHeight ~/Desktop/shots/6.9/*.png
   ```
   Muss exakt `1320 × 2868` bzw. `1242 × 2688` ergeben. Abweichung → falscher Simulator.
7. Alphakanal entfernen (Apple lehnt PNGs mit Alpha ab):
   ```
   sips -s format jpeg -s formatOptions 95 ~/Desktop/shots/6.9/01-leaderboard.png --out 01-leaderboard.jpg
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
- Falls doch gedreht: keine Szene, die Trinkgeschwindigkeit glorifiziert.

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
Admin-Profil **und** einen Promo-Code:

| Feld | Wert |
| --- | --- |
| Reviewer-Profil (Name in „Switch Member") | `<TODO-REVIEWER-PROFILE, z. B. "App Review">` |
| Reviewer-Promo-Code | `<TODO-REVIEWER-PROMO-CODE>` |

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
no way in. Only the answer is stored on the device - no date of birth.

NO SIGN-UP, NO PASSWORD
There is no sign-up or login. A profile is only a display name; no email, phone
number or password is collected.

HOW TO REVIEW
1. Confirm the age gate ("I am 18 or older").
2. Open Settings -> "Switch Member" and select the prepared profile
   "<TODO-REVIEWER-PROFILE>". It has organizer rights, which are needed to
   start a round. New profiles cannot give themselves organizer rights.
3. Settings -> "Promo Codes" -> enter <TODO-REVIEWER-PROMO-CODE> -> "Redeem Code".
   Every profile gets one free round; the code unlocks further rounds.
4. Home -> "Start a Round". Then open the "Add" tab, select a member and tap
   "Add 1 Beer!". The leaderboard on Home updates immediately.
5. Account deletion: Settings -> "Account" -> "Delete Account" (two
   confirmation dialogs, deletion is immediate and permanent).

NO ALCOHOL IS SOLD
The app does NOT sell, deliver, or facilitate the purchase of alcohol. There is
no shop, no ordering, no delivery partner, and no affiliate link to any vendor.
It only records what users say they drank. The optional beer price is a number
the organizer types in so the group can see a bill total; no payment is
processed.

NO GAMBLING
The "Who Pays?" button randomly picks one participant of the round to buy the
next round. Nothing is staked, won or paid out, and the app processes no
payments of any kind.

NO IN-APP PURCHASES IN THIS VERSION
In-app purchases are disabled in version 1.0.0 by a build flag and no purchase
library is included. There are no purchase buttons. Rounds beyond the free one
are unlocked only with a promo code (see step 3).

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
1. As "<TODO-REVIEWER-PROFILE>", go to Settings -> "Admin Tools", type a name
   (e.g. "Reviewer B") and tap "Add Member". Note: the app switches to the new
   profile after creating it - switch back via Settings -> "Switch Member" ->
   "<TODO-REVIEWER-PROFILE>".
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
| IAP per Build-Flag aus, keine Kauf-Library, keine Kauf-Buttons | `app/src/services/iap.ts:23` (`IAP_ENABLED = false`), `:44-59` (Stubs werfen), `app/package.json:23-67` (kein `expo-iap`/`react-native-iap`/RevenueCat), Kauf-Buttons nur bei `purchasesEnabled` `app/src/components/settings/PremiumTierCard.tsx:87-104`; Hinweis auf Promo-Code `:81-85`, `app/src/services/iap.ts:29-31` |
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

### Häufige Rückfragen der Review-Abteilung — vorbereitete Antworten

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
Es findet keine Zahlungsabwicklung statt.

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
A: In Version 1.0.0 nicht. Die Funktion ist per Build-Flag deaktiviert
(`IAP_ENABLED = false`), keine Kauf-Library ist eingebunden, es gibt keine Kauf-Buttons.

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
| Financial Info | — | **Nein** | — | — | — | — | — | Bierpreis ist Event-Einstellung, keine Zahlungsdaten |
| Purchases | — | **Nein** | — | — | — | — | — | IAP aus (`iap.ts:23`) |
| Location | Precise / Coarse | **Nein** | — | — | — | — | — | Taxi-Suche übergibt keinen Standort aus der App (`SafeRideCard.tsx:40-58`) |
| Contacts, Search History, Browsing History, Sensitive Info, Other Data | — | **Nein** | — | — | — | — | — | — |

**Tracking:** „Do you or your third-party partners use data for tracking?" → **NEIN**
(`NSPrivacyTracking = false`). Kein ATT-Prompt, kein `NSUserTrackingUsageDescription`, kein IDFA.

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

5. **Reviewer-Zugang anlegen** (Admin-Profil per SQL + Promo-Code), Platzhalter in §8 füllen.
   Ohne das kann der Reviewer keine Runde starten → sichere Ablehnung nach 2.1.
6. **Guideline 3.1.1 — Freischalten per Promo-Code.** Apple verbietet „eigene Mechanismen zum
   Freischalten von Inhalten oder Funktionen (z. B. Lizenzschlüssel, QR-Codes …)". Weitere
   Runden lassen sich in v1.0 nur per Promo-Code freischalten (`iap.ts:29-31`,
   `PremiumTierCard.tsx:81-85`), und Home zeigt „Start a Round (CHF 10.00)"
   (`HomeHeader.tsx:77-84`, `homeHelpers.ts:45-47`, `settingsConstants.ts:16-17`) ohne Kaufoption.
   Das ist ein realistischer Ablehnungsgrund. Optionen: Runden in v1.0 unbegrenzt gratis
   (Credit-Verbrauch aus, Preis-Label weg) oder Risiko bewusst eingehen. Code-Änderung =
   eigener Schritt.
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
| Preis | Kostenlos, keine IAP | ✅ (IAP deaktiviert) |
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
