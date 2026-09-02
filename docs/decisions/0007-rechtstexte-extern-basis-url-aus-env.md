# ADR 0007 — Rechtstexte extern gehostet, Basis-URL aus der Umgebung

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 5.1 und 5.5

## Kontext

App Store Connect verlangt eine erreichbare Privacy-Policy-URL und eine Support-URL.
Dafür existiert bereits eine statische Site unter `web/legal/` (reines HTML/CSS, kein
JS, kein Tracking), gespeist aus den Markdown-Quellen in `docs/legal/`.

Gleichzeitig gab es **keinen einzigen In-App-Link** auf diese Texte — die Suche nach
`privacy`, `datenschutz`, `impressum`, `terms` in `app/src` lieferte null Treffer,
während die Datenschutzerklärung selbst behauptete: „Die aktuelle Version ist immer in
der App verlinkt."

Die Domain für die Site stand zum Zeitpunkt der Umsetzung noch nicht fest.

## Entscheidung

1. **Die Rechtstexte bleiben extern.** Die App zeigt sie nicht selbst an, sondern
   öffnet sie mit `Linking.openURL`.
2. **Eine Sektion „Legal" in den Settings** verlinkt alle vier Seiten: Privacy Policy,
   Terms of Use, Imprint, Support. Zusätzlich verlinkt das Age-Gate die
   Datenschutzerklärung.
3. **Die Basis-URL kommt aus der Umgebung** (`EXPO_PUBLIC_LEGAL_BASE_URL`), mit einem
   dokumentierten Default. `app/src/config/legal.ts` ist die einzige Stelle, die sie
   kennt; alle Links werden daraus abgeleitet.
4. **Quelle bleiben die Markdown-Dateien** in `docs/legal/`. Textänderungen gehen dort
   zuerst rein und werden anschliessend ins HTML nachgezogen.

Der Zugriff auf die Variable läuft bewusst über einen berechneten Schlüssel:
`babel-preset-expo` ersetzt `process.env.EXPO_PUBLIC_*` beim Bundeln durch einen
direkten Member-Zugriff und umgeht dabei jede `typeof process`-Absicherung — was in
der Jest-Umgebung schon den Modul-Import sprengt.

## Verworfene Alternativen

**Texte in die App einbetten** (lokale Screens). Vorteil: funktioniert offline und
ohne Domain. Verworfen: App Store Connect braucht trotzdem eine URL, also müssten die
Texte doppelt gepflegt werden — und genau daraus entstehen widersprüchliche Fassungen.

**Domain hart im Code.** Verworfen: die Domain stand noch nicht fest, und ein falscher
Link in den Settings ist genau der Fehler, den 5.5 beanstandet.

**Basis-URL aus `app.json` (`extra`).** Gleichwertig machbar, aber die
Env-Variable passt zum bestehenden `EXPO_PUBLIC_*`-Muster und lässt sich pro
EAS-Profil setzen, ohne die eingecheckte Konfiguration zu ändern.

## Konsequenzen

- **Die Domain muss vor dem Production-Build stimmen.** Ist `EXPO_PUBLIC_LEGAL_BASE_URL`
  nicht gesetzt und weicht die echte Domain vom Default ab, zeigen die Settings-Links
  ins Leere — sichtbar für den Reviewer.
- Textänderungen sind ein Zwei-Schritt-Vorgang (Markdown, dann HTML). Das ist der
  Preis dafür, dass die Site ohne Build-Schritt auskommt.
- Die Rechtstexte brauchen einen eigenen Deploy (`web/legal`, Vercel), unabhängig vom
  App-Release.
- Verbleibende Betreiber-Platzhalter blockieren die Einreichung, nicht den Code:
  siehe `docs/legal/betreiberangaben.md`.

## Fundstellen

- `app/src/config/legal.ts`
- `app/src/components/settings/LegalSection.tsx`
- `app/src/components/AgeGate.tsx`
- `web/legal/README.md`
