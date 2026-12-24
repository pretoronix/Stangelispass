# Ranking Charts: Design and Steps

**Why:** the list shows where everyone stands, not how the evening got there.

## Design (approved)

- The Ranking tab gets a switch: List (default), Timeline, Split. Active round only.
- **List:** one compact row per person that fills up from the left, relative to the top (changed on
  request). The public leaderboard link keeps its large cards.
- **Timeline:** one step line per person, beers added up over time. It opens with the top 4 plus yourself;
  other people are added or removed by tapping their name, at most 5 lines. A shown person keeps their
  colour when the ranking changes.
- **Split:** one horizontal bar per person with count and percentage of the round.
- **Lead line** (added on request), in every view: "Anna has led since 21:40 · 3 lead changes". The lead
  changes only when someone overtakes; on a tie whoever got there first stays ahead, as on the server.
  Hidden below three beers, from 1000 beers on, and while it would contradict the trophy.
- **Who led when** (added on request), below the timeline: one row per person who has led, with horizontal
  bars on the round's time axis. Hidden while the lead has never changed.
- Below three beers Timeline and Split show a short hint instead of a chart.
- The responsible-drinking notice stays in every view.

**Non-goals:** any pace figure (beers per hour, "fastest"; ADR 0010), several rounds, the public
`leaderboard/[eventId]` link, sharing charts as images, database changes.

## Approaches

- *Active round (chosen):* the data is already loaded on this screen.
- *Across rounds:* needs new queries and its own view; more work.

## Decisions

- Drawn with `react-native-svg`: the installed `react-native-gifted-charts` spaces points evenly,
  which would distort the time axis.
- The axis runs from the first to the last beer, so a round left open does not squash the lines.
- `getBeers` returns at most 1000 rows, the newest. Beyond that, a line starts at the person's older count.
- The view is called "Split", because "Share" is already the button next to it.
- The five colours are checked for colour blindness on the card background; names stand next to the lines.

## Steps

- [x] Tests and code for the calculations: `utils/rankingCharts.ts`
- [x] `RankingTimeline`, `RankingSplit`, switch in `app/ranking.tsx`
- [x] Full test suite, types, lint, look at it in a browser
