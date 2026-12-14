# Multiplayer release guide

This guide describes the v2 room protocol. The [release proposal](next-major-release.md) also contains experiments and release checks. Simulation v2 is stored on new rooms separately from the existing content pack version. Deploy the Go API before serving the new client. Refresh old tabs before joining new rooms. Existing campaigns keep their original simulation, including crisis selection and offer timing.

## Before a game

A code lookup creates no seat. Choosing a cabinet reserves that nation for 90 seconds in new rooms. Extend the hold from cabinet setup if necessary. A hold can expire before final submission. The server checks capacity, ownership and availability again when joining. Use the same browser profile to reclaim a seat. A room code alone grants no control over an occupied nation.

The lobby needs two to four connected players, no open reservations and a ready signal from every seat. A timer or difficulty change increments the rules revision and clears all ready signals. Each ready command and start request must match the revision. The first committed operation wins a race between starting and editing. Owners can transfer the role before play. After the host goes offline there is a minute of grace, then the next room update promotes the ready player with the longest continuous connection. Join order breaks ties. Offline seats remain reserved until released by the host after the grace period.

## During a game

The saved deadline is exclusive. At or after the cutoff the relay advances before it considers a new order. The countdown is a display estimate. A turn contains orders and sometimes a separate summit ballot. The 15-turn summits occur at turns 5 and 10. Longer games vote at turns 6, 12, 18 and 24 or 9, 18, 27 and 36. A fresh phase receives a new clock. Manual rooms have no clock. Room storage expires after 72 hours without writes.

A single missing decision uses AI orders or the simulated summit stance. A phase with no connected active players and no submissions pauses after resolution. Live hosts may also enable a pause on the second consecutive miss. Any remaining player can restart a paused clock for a full phase. Leaving preserves the seat. Retirement keeps any accepted action and lets AI supply future decisions. The last active player cannot retire.

The relay commits ordinary orders and the private operation together. The first valid submission for the seat and phase is final. A normalized fingerprint recognizes retries, even after resolution. Only the submitting seat receives its pending receipt. After resolution the canonical history supplies the result. Open drafts and personal notes use session storage, so closing a tab can lose them. Reconnecting from another tab replaces the old session.

The opening two crises prefer different represented home passages when eligible. Distinct passages have equal representation. The seed determines the starting index. Crisis conditions may match any represented seat. Each seat applies its cable in canonical nation order before ordinary orders resolve. The projected cable uses the corresponding random roll. Simulation checks use the common state before applying private presentation.

## Passage settlement

1. A human chair proposes a route, payment and term of one to three turns. The proposal opens on the next turn. It must fit within the remaining campaign.
2. The recipient can accept, decline or counter once at a different price or duration. The original proposer remains the payer. A counter opens for one final response next turn. Silence expires the offer.
3. Resolve pending responses in offer order after ordinary orders and before new offers and projects. Check for an existing agreement, remaining turns, available treasury and recipient capacity. Record a failure without transferring funds. A successful transfer covers the following turns starting one turn after acceptance.
4. Either signatory blocking the covered route or sanctioning the other breaks the pact and loses 10 credibility and 4 influence. An outside closure does not break it. The route bonus is one gross treasury per eligible contract per turn. Coverage does not guarantee profit.

Review the passage ledger in the situation room, treaty desk or reports. Chat cannot authorize a treaty. Local reports must be shared manually with the organizer. The public recap excludes player names, credentials, chat and drafts.

## Release verification

Run `npm run verify` and `npm run check:server`. Keep the [deployment checklist](deployment.md#4-verify-the-complete-deployment) separate from local test results. Browser fixtures use simulated identities and notification delivery. Hosted sign-in, role policies, real-time delivery, scheduled sweeps with all clients closed, physical touch devices and observed usability targets require independent acceptance testing.

For a replay discrepancy record the rules hash, seed, player count, turn, phase and simulation version. Omit credentials, player identities, private actions and chat. Compare the common hash at resolution before advancing the next turn.
