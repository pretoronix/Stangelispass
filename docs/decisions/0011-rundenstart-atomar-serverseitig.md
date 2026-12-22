# ADR 0011 — Eine Runde startet in einer einzigen Server-Transaktion

**Status:** Akzeptiert (2026-12-21)
**Datum:** 2026-12-21
**Auslöser:** Funktions-Review (Guidelines 2.1 und 3.1.1)

## Kontext

Der Client bucht zuerst den Pass ab (`consume_event_credit`) und legt danach das Event
an. Scheitert der zweite Schritt, ist der Pass weg, und der Client darf nicht erstatten.
Ob jemand einen Lifetime-Pass hat, entscheidet der Client anhand einer gespeicherten Kopie
des Profils, die nach dem Kauf nicht aktualisiert wird: Käufer sehen weiter die Paywall.

## Vorschlag

1. Neue RPC `start_round(...)`: prüft Eigentum, Berechtigung und Rundenname, erkennt den
   Lifetime-Pass serverseitig, bucht sonst einen Pass ab und legt das Event an. Alles in
   einer Transaktion.
2. `currentUser` wird nach jedem Laden der Nutzerliste abgeglichen
   (`syncCurrentUserFromList`).

## Alternativen

**Erstattungs-RPC.** Zweiter Netzaufruf, der genau dann nötig ist, wenn das Netz
schlecht ist, und eine zusätzliche Stelle für Missbrauch.

**Nur den Rundennamen vorher prüfen.** Als Sofortmassnahme sinnvoll, löst aber
Netzwerkabbrüche nicht.

## Konsequenzen

- Pass-Regel und Rundenstart liegen auf dem Server.
- Reihenfolge beim Ausrollen: erst Migration, dann App-Build.
