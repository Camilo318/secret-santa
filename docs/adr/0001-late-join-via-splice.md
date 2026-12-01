# Late Join and Withdrawal via Splice instead of a new Draw

Adding or removing a Participant after an Event is Drawn changes exactly one existing Assignment (a Splice: Ana→Ben becomes Ana→Newcomer→Ben, or Ana→Carl→Dana becomes Ana→Dana) rather than running a new Draw. A new Draw would change results that Participants have already Viewed and may have already bought gifts for; a Splice disturbs only one Giver, and we prefer a Giver who has not yet Viewed their Assignment.

## Consequences

- A Splice must respect Exclusions; if no eligible Assignment exists, the only option offered is a Reset.
- Splicing makes the result slightly less random than a fresh Draw, which we accept for a gift exchange.
- The one Giver whose Recipient changes is emailed (never naming the new Recipient) and is no longer Viewed. A Late Join newcomer gets a Result Notice directly; someone withdrawing gets no email.
- When a Splice is impossible the API answers only `reset_required`: the reason (a two-person circle, or an Exclusion between the leaving person's Giver and Recipient) would reveal Assignments to the Organizer.
- A Reset emails only the Participants who had already Viewed, telling them their old Assignment no longer counts.
