# ADR 0006 — Fehlende Supabase-Konfiguration darf die App nicht abstürzen lassen

**Status:** Akzeptiert
**Datum:** 2026-08-21
**Auslöser:** Pre-Submission-Audit 3.2 (Guideline 2.1, App Completeness)

## Kontext

`app/src/services/client.ts` warf beim Import eine Exception, wenn
`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` fehlten **und**
`NODE_ENV === "production"` galt. Im Dev-Modus fiel dieselbe Stelle auf einen
Noop-Client zurück.

Das Modul wird beim App-Start importiert. Das `production`-Build-Profil in `eas.json`
hat keinen `env`-Block, `app/.env` ist gitignored und wird von EAS nicht hochgeladen,
und `app.json` hat keinen `extra`-Fallback. Sind die Variablen im EAS-Projekt nicht
gesetzt, stürzt der Release-Build also **beim Öffnen** ab — während er im Dev-Client
sauber läuft. Genau der Fall, den ein Reviewer als Erstes trifft.

## Entscheidung

Der `throw` in Production entfällt. Bei fehlender Konfiguration gilt einheitlich:

- Noop-Client (inklusive `rpc`, das vorher fehlte),
- `isSupabaseConfigured === false`,
- eine Warnung im Log.

Die App startet, statt zu sterben. Ein fehlkonfigurierter Build zeigt eine leere,
erklärbare Oberfläche statt eines Absturzes.

Ergänzend wird die Env-Prüfung zur Pflicht im Release-Runbook aufgenommen
(`eas env:list --environment production`), damit der stille Zustand nicht unbemerkt
in den Store geht.

## Verworfene Alternativen

**Credentials als `extra`-Block in `app.json`.** Der Client liest diesen Fallback
bereits. Verworfen: `app.json` ist eingecheckt — der Anon-Key ist zwar per Design
öffentlich, aber die Projekt-URL gehört trotzdem nicht ins Repo, und es macht das
Wechseln der Umgebung zur Code-Änderung.

**Den `throw` behalten und nur die Env-Prüfung dokumentieren.** Verworfen: eine
Checkliste schützt nicht davor, dass eine Variable irgendwann fehlt. Der Absturz wäre
dann wieder das Symptom — und zwar beim Nutzer, nicht beim Build.

**Eine eigene Fehler-Oberfläche bei `!isSupabaseConfigured`.** Sinnvolle Ergänzung,
aber nicht Voraussetzung für die Einreichung. Offen gelassen.

## Konsequenzen

- Eine fehlende Konfiguration fällt später auf: die App startet und wirkt nur „leer".
  Deshalb ist `eas env:list` fester Schritt vor jedem Production-Build.
- Der Noop-Client muss jede Client-Methode kennen, die der Code benutzt. Mit den RPCs
  aus ADR 0001 kam `rpc` dazu; jede weitere Methode ist dort nachzuziehen.
- `isSupabaseConfigured` ist das Signal für die UI, wenn ein erklärender Zustand
  ergänzt wird.

## Fundstellen

- `app/src/services/client.ts`
- `app/eas.json` — `production`-Profil ohne `env`-Block
- `docs/deployment/app-store-submission.md` — Abschnitt 3
