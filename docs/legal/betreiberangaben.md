# Betreiberangaben — bitte ausfüllen

Diese Datei ist das Formular für die letzten offenen Angaben vor der
App-Store-Einreichung. **Sie ist die einzige Stelle, an der du etwas eintragen musst** —
die Werte werden anschliessend von hier in Impressum, Datenschutzerklärung und
Support-Seite übertragen (siehe „Wohin die Werte gehen" unten).

Trag die Werte einfach hinter die Doppelpunkte. Felder mit `(optional)` können leer
bleiben — dann wird die Zeile in den Rechtstexten entfernt statt leer angezeigt.

> **Status:** offen — das ist der letzte verbleibende Blocker der Einreichung
> (Audit-Befund 5.1). Eine Privacy-Policy-URL mit sichtbaren Platzhaltern erfüllt
> Guideline 5.1.1 nicht.

---

## 1. Betreiber (Impressum + Datenschutz)

```yaml
# Name oder Firma, die die App betreibt. Bei Einzelperson: Vor- und Nachname.
name_firma: Patrick Pfändler

# Strasse und Hausnummer
strasse: Gutstrasse 110

# PLZ und Ort, z. B. "8001 Zürich"
plz_ort: 8055 Zürich

# Land, z. B. "Schweiz"
land: Schweiz

# Kontakt-E-Mail für Datenschutzanfragen (Auskunft, Berichtigung, Beschwerde).
# Darf dieselbe wie die Support-Adresse sein.
email: pretoronix@gmail.com
```

## 2. Betreiber — optionale Angaben

Nur ausfüllen, wenn zutreffend. Leer lassen heisst: Zeile wird aus dem Impressum
entfernt.

```yaml
# (optional) Telefonnummer, international, z. B. "+41 44 123 45 67"
telefon:

# (optional) Handelsregister-Eintrag, z. B. "CHE-123.456.789, Handelsregister Zürich"
handelsregister:

# (optional) USt-IdNr. / MWST-Nummer
ust_idnr:

# (optional) Vertretungsberechtigte Personen (bei juristischen Personen)
vertretungsberechtigte:
```

## 3. Support (Support-Seite)

```yaml
# E-Mail-Adresse, die Nutzende für Support-Anfragen sehen.
support_email: pretoronix@gmail.com

# Übliche Antwortzeit, z. B. "innerhalb von 3 Werktagen"
antwortzeit: innerhalb von 3 Werktagen

# Sprachen, in denen Support angeboten wird.
# Aktuell steht dort "Deutsch". Die App-Oberfläche ist Englisch (siehe ADR 0008) —
# überleg, ob hier "Deutsch und Englisch" stehen soll.
support_sprachen: Deutsch
```

## 4. Domain der Rechtstexte

```yaml
# Domain, unter der web/legal/ deployt wird — ohne abschliessenden Slash,
# z. B. "https://stangelispass.app"
#
# Wird an zwei Stellen gebraucht:
#   1. In App Store Connect als Privacy-Policy- und Support-URL.
#   2. In der App selbst, damit Einstellungen → Legal nicht ins Leere zeigt.
#      Als EAS-Variable setzen:
#      eas env:create --name EXPO_PUBLIC_LEGAL_BASE_URL --value "<domain>" --environment production
#
# Der aktuelle Default im Code ist https://stangelispass.app
# (app/src/config/legal.ts). Stimmt die Domain damit überein, ist keine
# EAS-Variable nötig.
legal_domain:
```

## 5. Apple-Konto (nur zur Vollständigkeit)

Diese Werte stehen bereits als Variablen in `app/eas.json` und müssen in der
Build-Umgebung gesetzt sein — nicht hier eintragen, nur prüfen, dass sie existieren:

- `APP_STORE_CONNECT_APP_ID`
- `APP_STORE_CONNECT_ISSUER_ID`
- `APP_STORE_CONNECT_API_KEY_PATH`
- `ASC_TEAM_ID`

---

## Wohin die Werte gehen

Sobald du oben ausgefüllt hast, werden die Werte an diese Stellen übertragen
(je zweimal: Markdown-Quelle und ausgeliefertes HTML):

| Feld | Datei | Zeile |
| --- | --- | --- |
| `name_firma` | `web/legal/public/imprint.html` | 29 |
| | `web/legal/public/privacy.html` | 29 |
| | `docs/legal/imprint.md` | 3 |
| | `docs/legal/privacy-policy.md` | 6 |
| `strasse` | `web/legal/public/imprint.html` | 33 |
| | `docs/legal/imprint.md` | 4 |
| `plz_ort` | `web/legal/public/imprint.html` | 34 |
| | `docs/legal/imprint.md` | 5 |
| `land` | `web/legal/public/imprint.html` | 35 |
| | `docs/legal/imprint.md` | 6 |
| `strasse` + `plz_ort` + `land` | `web/legal/public/privacy.html` | 30 (als eine Zeile „Adresse") |
| | `docs/legal/privacy-policy.md` | 7 |
| `email` | `web/legal/public/imprint.html` | 39 |
| | `web/legal/public/privacy.html` | 31 |
| | `docs/legal/imprint.md` | 8 |
| | `docs/legal/privacy-policy.md` | 8 |
| `telefon` (optional) | `web/legal/public/imprint.html` | 42 |
| | `docs/legal/imprint.md` | 9 |
| `handelsregister` (optional) | `web/legal/public/imprint.html` | 45 |
| | `docs/legal/imprint.md` | 11 |
| `ust_idnr` (optional) | `web/legal/public/imprint.html` | 48 |
| | `docs/legal/imprint.md` | 12 |
| `vertretungsberechtigte` (optional) | `web/legal/public/imprint.html` | 51 |
| | `docs/legal/imprint.md` | 13 |
| `support_email` | `web/legal/public/support.html` | 34 |
| `antwortzeit` | `web/legal/public/support.html` | 37 |
| `support_sprachen` | `web/legal/public/support.html` | 40 |
| `legal_domain` | EAS-Variable `EXPO_PUBLIC_LEGAL_BASE_URL` + App Store Connect | — |

Zeilennummern sind Stand 2026-08-21. Verlässlicher als die Nummern ist die Suche:

```bash
# Alle verbleibenden Platzhalter anzeigen
grep -rn 'class="placeholder"' web/legal/public
grep -rn 'einfügen' docs/legal
```

## Danach

- [ ] Werte oben ausgefüllt
- [ ] In die vier Dateien übertragen, alle Platzhalter weg (`grep`-Befehle oben liefern nichts mehr)
- [ ] Bei leer gelassenen optionalen Feldern: Zeile im Impressum ganz entfernt, nicht leer stehen lassen
- [ ] `cd web/legal && npx vercel deploy --prod`
- [ ] Seiten im Browser geprüft: `/privacy`, `/imprint`, `/support`, `/terms` erreichbar, keine hervorgehobenen Platzhalter mehr
- [ ] `EXPO_PUBLIC_LEGAL_BASE_URL` gesetzt, falls die Domain vom Default abweicht
- [ ] In App Store Connect eingetragen: Privacy Policy URL, Support URL

Weiter geht es in `docs/deployment/app-store-submission.md`.
