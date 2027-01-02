# Weekend Rounds: Design

**Why:** groups use the app on weekend trips. A round for 3 days exists ("Weekend"), but "Single Event" (1 day) is always
preselected. Whoever does not notice has an expired round on the second day: nobody can add a drink, and the organizer
can only end it and start again from zero, with another pass.

This is the second of four parts: offline (done), weekend rounds, joining by QR code, drink sizes.

## Design (approved)

- From Friday to Sunday "Weekend" is preselected when a round is started. Everybody can still choose "Single Event".
- An organizer can extend a one-day round to 3 days.

**Non-goals:** rounds longer than 3 days, free choice of the end, making a round shorter, extending without a connection.

## Approaches for extending

- *A server function `extend_round` (chosen):* the end of a round is only written by server functions
  (`20261226000200`). One more keeps that rule and can check the limits.
- *Let organizers change the end directly:* no new function, but the app would decide how long a pass lasts.
- *Start a follow-up round and move the drinks:* no change on the server, but the ranking and the bill would be split.

## Decisions

- **Free.** A round costs one pass, for 1 day or 3 days (`start_round`, pooled passes). Extending gives nothing that
  could not have been chosen at the start.
- The new end is 3 days after the start, the same as for a round started as "Weekend". It can be extended once.
- Also possible when the first day is over, as long as the third is not: that is when people notice.
- Every organizer who may end the round may extend it. A repeated request (lost answer) changes nothing.
- Home shows "Extend" next to "End". When the time is over it is a large button, because adding drinks is blocked then.
- The preselection uses the weekday rule that exists already (`getEventPricingType`: Friday to Sunday) at the moment the
  dialog opens.
- **Compatibility:** run the migration before the new app build goes live; without it "Extend" shows an error. Older apps
  show an extended round correctly, they only cannot extend one.
