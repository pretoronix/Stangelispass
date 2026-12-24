# Ranking Charts: Design and Steps

**Why:** the list shows where everyone stands, not how the evening got there.

## Design (approved)

- The Ranking tab gets a switch: List (default, unchanged), Timeline, Split. Active round only.
- **Timeline:** one step line per person, beers added up over time. It opens with the top 4 plus yourself;
  other people are added or removed by tapping their name, at most 5 lines. A shown person keeps their
  colour when the ranking changes.
- **Split:** one horizontal bar per person with count and percentage of the round.
- Below three beers both views show a short hint instead of a chart.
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
