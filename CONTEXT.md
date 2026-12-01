# Secret Santa

An app for organizing gift-exchange draws in which each Participant is secretly assigned one other Participant to give a gift to, subject to Exclusions.

## People

**Organizer**:
The person who creates and manages an Event. May also be a Participant in it.
_Avoid_: Admin, host, owner

**Participant**:
A person taking part in an Event, acting as both a Giver and a Recipient.
_Avoid_: User, member, player

**Giver**:
The Participant in an Assignment who gives the gift.
_Avoid_: Santa, sender

**Recipient**:
The Participant in an Assignment who receives the gift.
_Avoid_: Giftee, receiver, target

## Event lifecycle

**Event**:
One gift-exchange round, with its own Participants, Exclusions and Assignments.
_Avoid_: Game, group, exchange

**Draft**:
The state of an Event before the Draw, while Participants and Exclusions can be freely edited.

**Drawn**:
The state of an Event after a successful Draw, in which its Assignments exist and it is locked.
_Avoid_: Closed, finished

**Reset**:
Discarding all Assignments of a Drawn Event and returning it to Draft.
_Avoid_: Redraw, undo

**Late Join**:
Adding a Participant to an Event that is already Drawn, without a Reset.
_Avoid_: Late add, append

**Withdrawal**:
Removing a Participant from an Event that is already Drawn, without a Reset.
_Avoid_: Drop-out, removal

**Splice**:
Changing a single existing Assignment to insert or remove a Participant during a Late Join or Withdrawal, leaving every other Assignment untouched.
_Avoid_: Patch, rewire

## Rules and results

**Exclusion**:
A rule that two Participants must never be assigned to each other, in either direction.
_Avoid_: Restriction, constraint, block

**Feasible**:
Said of an Event when at least one complete set of Assignments exists that respects every Exclusion and assigns no one to themselves.
_Avoid_: Valid, solvable

**Draw**:
The act of randomly generating a complete set of Assignments for a Feasible Event.
_Avoid_: Shuffle, match, raffle

**Assignment**:
A single Giver-to-Recipient pairing produced by a Draw.
_Avoid_: Match, pair, result

**Wishlist**:
A Participant's free-text gift preferences, visible only to their Giver.
_Avoid_: Preferences, notes, wishes

## Access

**Admin Link**:
The private link, emailed to the Organizer, through which they manage an Event.

**Join Link**:
The shareable link to a Draft Event through which anyone who has it registers themselves as a Participant with their name and email. Closed by the Draw; the Organizer can replace it if it spreads too far.
_Avoid_: Open invite, public link, invite link

**Self-registered**:
Said of a Participant who joined through the Join Link rather than being added by the Organizer. Their Exclusions are still set only by the Organizer.

**Participant Link**:
The private link, emailed only to its Participant, through which they edit their own Wishlist and view only their own Assignment.
_Avoid_: Token

**Invitation**:
The email a Participant receives when added to an Event or after registering through the Join Link, containing their Participant Link.
_Avoid_: Invite email, welcome email

**Result Notice**:
The email a Participant receives after the Draw telling them their Assignment is ready, without ever naming their Recipient.
_Avoid_: Result email, assignment email

**Delivery Status**:
Whether a Participant's emails were sent, bounced, or their Participant Link has been Viewed; the only per-Participant information the Organizer sees after the Draw.

**Viewed**:
Said of a Participant once they have seen their Assignment for the first time.
_Avoid_: Seen, revealed, claimed
