# Offline Drinks: Design

**Why:** the app should work on a weekend trip where reception is bad. Drinks are saved on the phone without a
connection and sent once later, but three things go wrong.

This is the first of four parts: offline, weekend rounds, joining by QR code, drink sizes. Each gets its own pull request.

## What goes wrong today

1. A drink logged offline on Saturday and sent on Monday gets Monday's time. History, the ranking over time and the
   alcohol estimate are wrong.
2. With a weak signal the phone still counts as online. The drink is not kept: the person sees an error and has to
   add it again.
3. The phone forgets the round and its people when the app was not used for 24 hours, or when the last refresh failed
   and the app is started again without a connection. Then nobody can be picked, so no drink can be added.

## Design (approved)

- A drink keeps the time at which it was logged on the phone.
- If the server does not answer, the drink is saved on the phone and sent later, as it already is offline.
- The phone remembers the round and its people for its full length. A round lasts up to 3 days; the phone keeps them
  for 7, so that there is time to send the drinks afterwards.

**Non-goals:** logging by QR scan without a connection, joining a round offline, showing unsent drinks in the ranking.

## Approaches for the time of a drink

- *Send the time with the drink, the server checks it (chosen):* one more column in the same request. Works with
  every combination of app and server version.
- *A second column for the phone's time:* leaves the server time alone, but every screen and ranking rule would have
  to choose between two times.
- *A server function for late drinks:* clean, but the app would need a fallback for servers without it.

## Decisions

- The server set the time itself so that nobody can invent one (migration `20261224000100`). It now accepts a time in
  the past only from the owner of the profile or an organizer of the round, and never before the start of the round.
  Everything else gets the server time: a future time, a missing one, a drink by stamp, a drink without a round.
- Stamps keep the server time because "one stamp is one drink" is checked with it.
- A late drink must not move somebody's last drink back: `last_beer_at` is the newest drink, not the one sent last. It
  decides ties in the ranking (ADR 0014).
- The message for a weak signal says that the drink is saved, so nobody adds it a second time. A drink whose answer got
  lost keeps its id and is not counted twice.
- The alcohol estimate counts unsent drinks from the time they were logged.
- **Compatibility:** migration and app build can go live in any order. Older apps send no time and get the server time
  as before. A server without the migration ignores the time of a newer app.
