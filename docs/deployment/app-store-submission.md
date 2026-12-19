# App-Store-Einreichung — Stängelispass 1.0.0

**Stand:** 2026-08-21
**Grundlage:** `docs/deployment/pre-submission-audit.md` (Audit vom 2026-08-16, 6 Blocker)
**Entscheidungen:** `docs/decisions/` (ADR 0001–0008)
**Offene Eingaben:** `docs/legal/betreiberangaben.md`

Dieses Dokument ist der Runbook für die Einreichung: was am Code erledigt ist, was
noch von Hand passieren muss, und in welcher Reihenfolge.

---

## 1. Status der Audit-Befunde

| # | Befund | Status | Wo |
| --- | --- | --- | --- |
| 1.1 | Keine In-App-Account-Löschung ([ADR 0002](../decisions/0002-account-loeschung-serverseitig.md)) | **erledigt** | `20261219000200_delete_user_account.sql`, `app/src/services/account.ts`, `AccountSection.tsx`, `useUserManagement.handleDeleteAccount` |
| 1.2 | Keine Auth — jedes Profil übernehmbar ([ADR 0001](../decisions/0001-keine-supabase-auth-rls-ueber-rpcs.md)) | **bewusst akzeptiert für 1.0.0** | Offengelegt in der Datenschutzerklärung, Abschnitt „Sichtbarkeit für andere Nutzende“; Privilegien-Eskalation ist unterbunden (Trigger in `017`) |
| 2.1 | RLS via `USING (true)` wirkungslos ([ADR 0001](../decisions/0001-keine-supabase-auth-rls-ueber-rpcs.md)) | **erledigt** | `20261219000100_rls_hardening.sql` |
| 2.2 | `device_tokens` ohne RLS | **erledigt** | `20261219000100_rls_hardening.sql`, Zugriff nur noch über RPCs |
| 2.3 | `api.*`-Views umgehen RLS | **erledigt** | `ALTER VIEW … security_invoker = on` in `017` |
| 3.2 | Prod-Build ohne Supabase-Env → Start-Crash ([ADR 0006](../decisions/0006-kein-crash-ohne-supabase-konfiguration.md)) | **erledigt (Code)** | `client.ts` wirft nicht mehr; Env-Setzung siehe Abschnitt 3 |
| 4.1 | Kein Altersgate ([ADR 0003](../decisions/0003-blockierendes-age-gate.md)) | **erledigt** | `app/src/components/AgeGate.tsx`, `app/src/services/ageGate.ts`, eingehängt in `_layout.tsx` |
| 4.2 | „Safe Ride Monitor“ ohne Disclaimer ([ADR 0004](../decisions/0004-safe-ride-ohne-fahrtauglichkeit.md)) | **erledigt** | `SafeRideCard.tsx` — kein Fahrtauglichkeits-Signal mehr, Disclaimer immer sichtbar |
| 4.3 | Gamification belohnt Tempo ([ADR 0005](../decisions/0005-achievements-ohne-tempo.md)) | **erledigt** | „Hat Trick“ ohne Zeitfenster (`achievements.ts`, `20261219000300_hat_trick_no_speed.sql`) |
| 4.4 | Kein Hinweis auf verantwortungsvollen Konsum | **erledigt** | `ResponsibleDrinkingNotice` in Home, Add-Flow, Settings und im Age-Gate |
| 4.5 | Platzhalter-Taxinummer | **erledigt** | `SafeRideCard.findTaxi` öffnet die Taxi-Suche in der Karten-App |
| 5.1 | Platzhalter in den Rechtstexten | **offen — einziger verbleibender Blocker** | Formular: `docs/legal/betreiberangaben.md` |
| 5.2 | Erhobene Daten fehlen in der Policy | **erledigt** | `docs/legal/privacy-policy.md`, `web/legal/public/privacy.html` |
| 5.3 | „Crash-Daten“ über-deklariert | **erledigt** | gestrichen, dafür „Keine Analyse- oder Tracking-Dienste“ |
| 5.5 | Kein In-App-Link auf die Rechtstexte ([ADR 0007](../decisions/0007-rechtstexte-extern-basis-url-aus-env.md)) | **erledigt** | `LegalSection.tsx`, Settings → Legal |
| 6.1 | Pass-Zähler ohne Kaufweg | **erledigt** | `PremiumTierCard` blendet sie ohne IAP aus und nennt den Promo-Code-Weg |
| 6.3 | `expo-notifications` nicht als Plugin | **erledigt (Config)** | `app.json` plugins + `UIBackgroundModes`; APNs-Key siehe Abschnitt 3 |
| 6.4 | UI Englisch, Store-Auftritt Deutsch ([ADR 0008](../decisions/0008-englisch-als-primaersprache.md)) | **erledigt** — Englisch als Primärsprache; Info.plist-Strings in `app.json` auf Englisch | `app/app.json` `infoPlist` |
| 6.5 | `# Code Citations.md` in `src/` | **erledigt** | gelöscht |

---

## 2. Was noch von Hand passieren muss

### 2.1 Rechtstexte ausfüllen (Blocker)

Formular mit allen Feldern und ihren Zielorten: **`docs/legal/betreiberangaben.md`**.

Alle verbleibenden Platzhalter finden:

```bash
grep -rn 'class="placeholder"' web/legal/public
grep -rn 'einfügen' docs/legal
```

Zu ersetzen: Name/Firma des Betreibers, Adresse, E-Mail (Impressum + Datenschutz),
Support-E-Mail und übliche Antwortzeit (Support-Seite). Eine Privacy-Policy-URL mit
sichtbaren Platzhaltern erfüllt Guideline 5.1.1 nicht.

Danach die Site deployen und die Domain fixieren:

```bash
cd web/legal && npx vercel deploy --prod
```

### 2.2 Legal-Domain in der App setzen

Die App verlinkt die Texte über `EXPO_PUBLIC_LEGAL_BASE_URL` (Default:
`https://stangelispass.app`, siehe `app/src/config/legal.ts`). Passt die tatsächliche
Domain nicht, als EAS-Variable für das `production`-Profil setzen — sonst zeigen die
Settings-Links ins Leere.

### 2.3 Info.plist-Strings auf Englisch

_Erledigt (2026-09-02):_ `NSCameraUsageDescription`,
`NSPhotoLibraryAddUsageDescription` und `NSPhotoLibraryUsageDescription` in
`app/app.json` sind auf Englisch. Nichts weiter zu tun.

---

## 3. Build- und Release-Schritte

```bash
# 1. Migrationen einspielen — 017 zuerst, dann 018, dann 019.
cd app && ./scripts/push-migrations.sh

# 2. Environment für das production-Profil prüfen.
eas env:list --environment production
#    Erwartet: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,
#              EXPO_PUBLIC_LEGAL_BASE_URL

# 3. APNs-Key hinterlegen (Push).
eas credentials

# 4. Build und Einreichung.
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

### Nach den Migrationen unbedingt verifizieren

Die Härtung aus `017` ändert die Rechte der `anon`-Rolle. Auf einem echten Build
gegen die migrierte Datenbank durchspielen:

- [ ] Profil anlegen → es entsteht **kein** Admin (ausser beim allerersten Profil)
- [ ] Promo-Code ausgeben (als Admin) und einlösen → Guthaben genau **einmal** gutgeschrieben
- [ ] Lifetime-Code einlösen → Pass aktiv
- [ ] Event starten → Gratis-Guthaben wird verbraucht
- [ ] Push-Benachrichtigung kommt auf einem echten Gerät an
- [ ] Account löschen → Profil verschwindet aus der Nutzerliste und kehrt nach Neustart nicht zurück
- [ ] Age-Gate erscheint beim ersten Start und bleibt nach „Ich bin unter 18“ gesperrt

---

## 4. App Store Connect

| Feld | Wert |
| --- | --- |
| Primärsprache | Englisch |
| Age Rating | **17+** |
| „Alcohol, Tobacco, or Drug Use or References“ | **Frequent/Intense** |
| Privacy Policy URL | `https://<domain>/privacy` |
| Support URL | `https://<domain>/support` |
| EULA / Terms (optional) | `https://<domain>/terms` |

**Privacy Nutrition Labels** deckungsgleich zu `app/PrivacyInfo.xcprivacy` ausfüllen:
Name, Health (Gewicht/Geschlecht), User Content (Bier-Logs, Kommentare), Device ID
(Push-Token). Tracking: **nein**.

**Review Notes** (Kurzfassung; vollständiger, verbindlicher Text in
`store-listing-copy.md` §8):

> The app has no login. On first launch you confirm you are 18 or older. Then open
> Settings → "Switch Member" and select the prepared reviewer profile (it has the
> organizer rights needed to start a round; new profiles cannot give themselves these
> rights). Every profile gets one free round; further rounds are unlocked with the
> provided promo code under Settings → "Promo Codes" → "Redeem Code". In-app purchases
> are disabled in this version. Start a round via Home → "Start a Round", log a beer
> via the "Add" tab → "Add 1 Beer!". Account deletion: Settings → "Account" →
> "Delete Account".

Store-Texte und Screenshots: `docs/deployment/store-listing-copy.md`.
