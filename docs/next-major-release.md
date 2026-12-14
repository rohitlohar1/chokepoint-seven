# Chokepoint next major release proposal

**Recommendation — Make a campaign with friends worth finishing.** A group should be able to start a room in a few minutes, make a deal that changes the course of the game, survive a dropped connection, and understand the result well enough to ask for a rematch.

This is a product proposal for the next major release. Priorities, example rules and targets below are recommendations for playtesting. They are neither measurements of current performance nor a committed schedule.

## Contents

- [Release priorities](#release-priorities)
- [A multiplayer session from invitation to rematch](#a-multiplayer-session-from-invitation-to-rematch)
- [Rooms and player identity](#rooms-and-player-identity)
- [Simultaneous turns and recovery](#simultaneous-turns-and-recovery)
- [Diplomacy between people](#diplomacy-between-people)
- [Fairness and shared-device play](#fairness-and-shared-device-play)
- [The situation room and world map](#the-situation-room-and-world-map)
- [Campaign variety and replay](#campaign-variety-and-replay)
- [Presentation and accessibility](#presentation-and-accessibility)
- [Delivery plan and release tests](#delivery-plan-and-release-tests)

## Release priorities

Chokepoint already gives twelve nations different advantages across six sea passages. It has contracts, treaties, Congress, cabinets, research, several victory paths and campaigns of 15, 30 or 45 turns. The [earlier roadmap](roadmap.md) describes many of those systems. The biggest opportunity now is to connect them through decisions players can see, negotiate and remember.

| Priority | Player outcome | What belongs in this release |
| --- | --- | --- |
| Essential | Everyone enters the intended room and understands the rules. | Separate host and join flows, live seat availability, readiness, recovery and host succession. |
| Essential | Players can trust what the game says happened. | Confirmed submissions, authoritative deadlines, consistent crisis selection, safe replay and accurate turn reports. |
| Essential | A group can finish across devices or on one device. | Private handoffs, separate cabinets, mobile layouts, interruption recovery and an end-of-match record. |
| Signature feature | Friends can make a consequential deal without arguing about its terms. | A shared treaty record, one counteroffer, explicit expiry, a map preview and a settlement receipt. |
| High value | Players can decide what to do next without visiting every tab. | A prioritized briefing, route inspection, a shared review screen and a short explanation of what changed. |
| Stretch | Groups have a reason to play again. | Rematch with rotating nations, a curated scenario and a shareable public recap. |

**If scope gets tight**, keep the reliability work and ship one complete negotiation type. Cut the extra scenario, animated replays and shareable recap first. A reliable two-player game is a better reason to invite someone back than a larger room that fails on turn twelve.

## A multiplayer session from invitation to rematch

Use this as the first end-to-end playtest. It crosses screens that can look polished individually while still leaving a group confused.

1. **Invite.** Mira hosts a 15-turn campaign with a two-minute clock. She sees when the clock starts, what a missed turn means and which settings become fixed. She sends the room link to two friends.
2. **Join.** Dev opens it on a phone. Suez is already represented by another player, but a different nation with the same home route is still available. The picker explains that distinction. Dev chooses the Nile–Maghreb Accord and appoints his cabinet.
3. **Plan.** On turn four, Dev sees that a Suez disruption threatens two contracts. The map lists each contract, its remaining income and when it expires. Dev offers a passage agreement to Mira.
4. **Negotiate.** Mira has already submitted. Her sealed orders stay intact. The offer first becomes actionable on turn five, with the same deadline and terms visible to both players.
5. **Recover.** The third player loses connection immediately after pressing Submit. On reconnect, the game checks whether the room accepted the orders. The player sees the original receipt or recovers the editable draft.
6. **Resolve.** A summit follows turn five. Every player sees a separate voting deadline. The turn report explains which treaty took effect and whether the vote affected either contract.
7. **Finish.** A player wins through diplomacy while another finishes first in power. The final screen explains both standings, identifies the deciding vote and offers a rematch with nations rotated.

**Pass condition.** Each player can explain whose action is due, which commitments are binding and why the winner won. Nobody has to ask the host to refresh the room or interpret a contradictory status.

## Rooms and player identity

### Give hosting, joining and returning distinct paths

The current online setup accepts both new and existing room codes. The first player to enter creates the room. This means invite order matters, and a mistyped code can send friends into different rooms. A guest also sees settings that an existing room already controls.

| Entry | Proposed behavior | Recovery when something goes wrong |
| --- | --- | --- |
| Host a room | Create the room and reserve the host seat before enabling Copy invite. Show campaign length, scenario, difficulty, timer and absence policy. | If creation fails, retain the settings and explain whether a room was created before offering Retry. |
| Join a room | Look up the exact code, then show a read-only summary, roster and available nations. | Distinguish unknown, expired, full and already started. An unknown code never creates a room. |
| Return to a game | List recent rooms with nation, turn, phase, deadline, last activity and whether the player owes an action. | Explain whether the seat belongs to another session, the room ended or the local credentials are gone. |

A room link should open the relevant summary immediately. After the player deliberately leaves, returning to the homepage should clear the invitation from the active address. Refreshing the homepage should respect that choice.

### Make the lobby a shared decision

- **Nation selection.** Show nation, crest, ability, home route and current occupant. Reserve a selection while the player finishes their cabinet. For the first test, try a 90-second reservation with an explicit extension. If two people request the same nation, preserve the second player’s name and compatible cabinet choices.
- **Readiness.** Give each seat four states — choosing, ready, reconnecting and absent. Let players change their minds until the host starts. Changing a rule clears readiness for everyone and highlights the exact change. A cosmetic rename leaves readiness intact.
- **Starting.** Keep the host’s Start control beside the roster on small screens. Explain every disabled state in plain language, such as “Waiting for Dev to choose a cabinet.” The room checks that all occupied seats are connected and ready before starting.
- **Short rooms.** State explicitly that AI controls the remaining nations. Show which nations have human players on the globe, in treaty screens and in the standings. Always pair the player’s name with their nation.
- **House rules.** Show whether the host chose the standard rules or a custom pack. Summarize any changes the game can describe reliably. Preserve the agreed rules and simulation version for the life of the match.

### Handle host departure without destroying the group

Before play, let the host transfer the role or release an abandoned reservation. If the host disappears, display a grace period. After it expires, offer the role to the longest-connected ready player, using join order to break ties. A returning host keeps their nation if the seat is still reserved.

After play begins, the host has no special control over other players’ orders, the clock or the winner. Separate **Leave for now** from **Retire from this match**. Leaving preserves the seat and explains the next deadline. Retiring requires confirmation, records the decision in the room history and assigns the nation to AI at the next phase boundary. Never give another person access to the departing player’s private history.

### Make recovery honest

The existing recovery path relies on the same browser’s anonymous session and saved seat. Explain that before a player commits to a long game. A room code alone should never recover an occupied seat.

For the first release, support a dependable recent-rooms list and same-browser rejoin. Treat cross-device transfer as a separate feature. It needs proof of seat ownership, an explicit handoff, invalidation of the old session and a clear fallback if the original device is gone. Keep guest play available for short sessions.

## Simultaneous turns and recovery

### Distinguish a draft from a confirmed submission

The current interface can mark a turn as locked as soon as it sends the request. A network failure at that moment leaves the player unsure what the room received. Give orders and summit votes the same visible lifecycle.

| State | What the player sees | What they can do |
| --- | --- | --- |
| Draft | Actions, targets, total cost, unused actions and remaining time. | Edit, discard or review. |
| Sending | “Sending turn 6 orders…” with the selected plan still visible. | Wait or inspect the plan. Prevent duplicate submission. |
| Confirmed | “Turn 6 accepted” with the room’s acceptance time and a personal receipt. | Read the receipt, check public information or chat. The plan is sealed. |
| Checking | “Connection interrupted. Checking whether your orders arrived.” | Reconnect. Keep the draft until the result is known. |
| Rejected | A specific cause and the affected item. | Return to that item with other choices intact if the phase is still open. |
| Resolved | The outcome and whether the player or AI supplied the action. | Open the report or move to the current decision. |

A receipt belongs to one room, seat, turn and phase. Retrying the same request must produce the same outcome. A late response to turn six must never lock turn seven. If the last submission immediately resolves the turn, the report itself can confirm acceptance.

**One decision should have one result.** The current online flow can send a private operation separately from ordinary orders. Resolve the case where one request succeeds and the other fails. Prefer accepting the complete plan together. Until then, show separate confirmations, allow correction before the cutoff and make it impossible to charge twice on retry.

### Design for three different ways to play

| Format | Starting recommendation | What keeps it comfortable |
| --- | --- | --- |
| Live | Existing two-minute timer and 15-turn campaign. | Persistent countdown, optional final warning, quick review and explicit handling of missed actions. |
| Asynchronous | Existing one-hour or 24-hour cadence. | Local deadline, recent rooms, concise return briefing and optional reminders for actions still owed. |
| Untimed | Existing manual cadence. | Clear list of outstanding seats, agreed breaks and a way to end an abandoned room by consent. |

A 15-turn game has two additional summit ballots. If every phase uses a full two-minute allowance, the group spends up to 34 minutes on those clocks. Setup and any breaks add time. Show this estimate in the lobby and calculate it from the actual campaign schedule.

Use the room’s saved cutoff as the authority. Show both remaining time and local clock time. On mobile wake or reconnect, refresh the deadline before enabling submission. When the cutoff passes, display “Resolving turn 6” even if the next update takes a few seconds. A slow update must never imply extra decision time.

**Reports and live deadlines can coexist.** If a player is reading turn six while turn seven is open, label the report “Turn 6 results” and the persistent action “Turn 7 orders due in 1m 42s.” If a summit begins, replace that action with “Vote now.” Let the player return to the report later.

### Give absences a predictable outcome

- **Single missed phase.** Keep the existing AI fallback for missing orders. Label the replacement action in the private report and say which public outcomes it caused. Explain the separate default for a missed summit vote before the match starts.
- **Repeated absence.** For live friend rooms, test a pause after two consecutive missed phases by the same seat. Require advance agreement in the lobby. Show the pause duration and the exact rule for resuming. Keep asynchronous clocks running under their published policy.
- **Everyone disconnects.** Decide explicitly how far an unattended campaign can advance. The current deadline process can catch up multiple phases. I recommend pausing after one completely unattended phase in private rooms. Resume only after a human returns and sees the new cutoff.
- **Untimed games.** Show a room inactivity warning and a concrete expiry timestamp. The current database migration refreshes expiry to 72 hours on a room write. Distinguish room retention from the turn deadline so “No timer” does not suggest permanent storage.

### Make returning a first-class part of play

Open a short “Since you left” briefing. Show the last confirmed turn, actions taken on the player’s behalf, changed routes, expiring agreements and the next required input. Keep the full history one tap away.

Restore private drafts only for the same seat and open phase. On a shared browser, remove stale drafts when the player signs out or changes identity. When a second tab takes over, the old tab should become read-only and explain where control moved.

If clients disagree on a result, pause new submissions for the affected view, fetch the recorded history and rebuild once. If the mismatch persists, offer a support reference and a safe exit. Preserve the room for investigation. Never ask players to guess whose screen is correct.

## Diplomacy between people

### Make one treaty worth discussing

Start with a single passage agreement built on the existing treaty system. A player selects a passage, a partner, a payment and a duration. The receiving player sees a compact proposal showing when it starts, which actions it covers, what happens on breach and what remains outside the agreement.

**Example for playtesting.** On turn four, Dev offers Mira 3 treasury for two turns of passage through Suez. The proposal opens for response on turn five. Mira counters at 5. Dev can accept on turn six. If accepted and affordable at resolution, the agreement covers turns seven and eight. A third nation can still disrupt the route. The map must show that remaining exposure.

| Decision | Proposed rule |
| --- | --- |
| When does an offer become visible? | At the next planning phase. Offer timing cannot reveal an opponent’s sealed plan. |
| What can the recipient change? | Allow one counteroffer changing price or duration. Highlight the difference. The counteroffer replaces the original. |
| What if the reply never arrives? | Expire the offer after its stated response phase. Silence creates no obligation. |
| What if funds are unavailable? | Recheck at settlement in a published order. Explain a failed settlement to both sides and charge neither. |
| What proves a breach? | Evaluate the named obligation against resolved actions. Record the responsible party and agreed consequence. An unrelated closure is not a breach. |
| What happens near the end? | Block terms that cannot take effect before the game ends. State the last useful acceptance turn. |

The agreement should use the same wording in the inbox, map, review screen and report. A player can open its history to see the original proposal, counteroffer, acceptance, payment, covered turns and final settlement.

### Keep conversation and commitments distinct

Retain room chat for public discussion. Add a way to attach a public passage, vote or published treaty to a message. Tapping “Suez, turn 6” should open that historical context and offer a return to the conversation. An ordinary chat message can never create a binding agreement.

Give players a compact inbox for items that need decisions. Group messages by deadline and show a count of unanswered offers. Let players mute chat, report disruptive behavior and hide messages locally while preserving official room notices. Keep treaty history available independently of the rolling chat window.

Defer private messaging until access, retention and reporting rules are clear. A private negotiation should never appear in a public replay, notification preview or another player’s exported summary.

### Give waiting players something useful to do

After confirmation, let a player inspect public route changes, review their own receipt, read the last report or prepare a note for the next turn. Show only who is outstanding and how much time remains. Do not reveal who is editing a treaty, who changed a vote or which nation someone is inspecting.

### Make rematches effortless

After the result, show three turning points, the deciding victory condition and a separate power ranking. Offer the same scenario with a fresh seed, the same seed with nations rotated, or a return to the lobby. Create a new room only after the group opts in. Preserve the finished match and leave anyone who declined out of the new roster.

## Fairness and shared-device play

### Give every player the same world

The [rules guide](rules.md) describes a shared crisis. The simulation currently uses the first sorted human nation as the primary chair, and the opening crisis selection favors that chair’s home route. This is repeatable, but it gives a technical ordering decision a role in the campaign’s opening.

There is a second issue to test. In a local two-player browser run, the players saw different cable headlines after advancing from the first report. A national perspective can legitimately change the text. The risk is that a player may preview one set of choices while the simulation resolves another.

**Recommended rule.** Choose the common event once from the shared world state. Give each seat a separate interpretation based on its exposure, cabinet and intelligence. Show a common event title and a clearly labeled national assessment. If a player sees a better estimate because of intelligence, the game should explain the source of that advantage.

- Use global measures for global eligibility. For a crisis tied to a particular country, name the affected nation in the rule. Avoid implicit reliance on the first player.
- For an introductory campaign, rotate early attention among represented home routes using the campaign seed. Avoid giving a route extra weight simply because several players share it.
- Resolve simultaneous effects in a documented order. Test cases where several responses change the same capped resource, alter eligibility or compete for one opportunity.
- Compare clients after each resolution using the shared outcome. Check private briefings separately. A difference in private information should never produce a false disagreement about the world.

**Acceptance test.** Use the same seed, nations, cabinets and orders with different hosts, join orders and reconnect timings. Compare the event identifier, available responses, actual effects, votes and winner across all clients. Then change one nation and check whether any opening bias follows the nation’s identifier rather than the scenario.

### Keep casual play honest about hidden information

The [current architecture](../README.md) stores room history on the server and lets browsers run the simulation. Some private actions already have separate server handling. An interface can hide information while the underlying client still holds enough data to reconstruct it.

For this release, keep online rooms positioned as private games among friends. Before offering ranked competition, verify that the server can independently determine legal outcomes and send each participant only the information they are entitled to see. The same boundary must cover reports, old turns, reconnects, exports and any future spectator view.

### Make passing the device part of the game

Shared-device play currently uses one cabinet draft for all selected nations. Give groups a choice between **Quick setup**, with a shared cabinet, and **Private cabinets**, where each player appoints their own ministers behind a handoff screen.

1. Let each player choose a display name, nation and seat order. Show a public seating chart before the first private decision.
2. Hand over a neutral screen showing only the next player’s name, crest, turn and phase. Conceal the previous player’s plan, messages, tooltips and selected map targets. Focus the Take the chair button.
3. Start every seat with its own cable response, orders, counterpart, minister directive and ballot. A previous player’s selections must never become the next player’s defaults.
4. After everyone confirms, show the public result once. Put private economic details, minister reports and intelligence behind the next player’s handoff.
5. Resume a saved game at a neutral handoff. If only completed turns are recoverable, warn the group before leaving mid-round and identify the last recoverable turn.

Optional seat PINs can discourage accidental viewing on a shared screen. Explain the limits of privacy on a device controlled by the group. Avoid storing readable private plans in a general-purpose export.

## The situation room and world map

### Let the dashboard explain the next decision

The current room already recommends an action and links to the strategy desk. Build on that by explaining **what changed, why it matters to this nation and what the player can still do**.

A turn-six dashboard might read “Suez is contested. Two contracts are exposed. Your agreement expires next turn.” The primary action opens Suez with those contracts selected. The secondary action opens the full order review. A player who has already dealt with the risk can dismiss the suggestion for this turn.

| Priority on screen | Example | Expected behavior |
| --- | --- | --- |
| Room status | Reconnecting after submission | Restore the confirmed state before inviting a second action. |
| Required decision | Summit ballot due in 48 seconds | Open the correct ballot, show the default and keep the countdown visible. |
| Expiring decision | Last chance to accept passage | Show terms and consequences. Allow an explicit decline or deferral. |
| Strategic risk | Two contracts depend on Suez | Compare likely exposure with the cost of available responses. |
| Optional opportunity | A specialist is available | Keep it in the relevant dossier unless the player has asked to track it. |

Keep the difference between advice and a rule visible. A player may deliberately leave an action unused or decline a deal. Provide a direct path to Review even when a different action is recommended. A warning should explain the consequence and allow a legal choice.

### Use the same review everywhere

Quick orders and the strategy desk should produce the same final review. Group the cable response, orders, diplomatic replies, projects, minister directive and vote by effect. Show the treasury available now, guaranteed costs, conditional amounts and the balance if all selected commitments settle.

Each item needs **Edit** and a return path to the same review position. If changing a route invalidates a dependent choice, identify the affected item before discarding it. A player should never discover an unaffordable combination only after trying to submit.

In multiplayer, label forecasts as estimates. “You pay 4 now” and “You could earn 7 if the route stays open” answer different questions. Keep hidden rival orders out of the preview.

### Make the 3D globe useful under pressure

The homepage atlas and strategy globe already support geographic exploration. The next improvement should turn a map selection into a decision without losing the player’s place.

- **Inspect a passage.** Open a panel showing current condition, last change, trade volume, affected contracts, relevant treaties and an action that leads to the correct desk section. Show the selected nation’s own exposure first.
- **Trace a contract.** Highlight its origin, destination and every passage used by the simulation. Distinguish a real contract from illustrative shipping traffic. If the rules model a dependency without an exact path, label it as such.
- **Compare two routes.** Pin one route and select another. Compare guaranteed cost, likely return, time remaining and common dependencies side by side. Highlight any shared point of failure.
- **Inspect a nation.** Pair the crest with the full name, human or AI status, current public agreements and a clear Set counterpart action. Looking at a rival should not silently change a drafted order.
- **Follow a change.** Let a player jump from the report to the affected route, then return to the same paragraph. Preserve camera angle, zoom and filters when opening or closing a dossier.
- **Keep the chart equivalent.** Both projections must expose the same decisions. Offer a sortable route list with keyboard navigation and a lightweight rendering option. Remember the player’s choice across sessions.

During a timed phase, keep the deadline and draft summary visible while the globe moves. Do not move the camera when another player connects, sends chat or submits. Give the selected route and the player’s current target priority when labels compete for space.

## Campaign variety and replay

### Give nations distinct dilemmas

The crests and colors make nations recognizable. The next step is to make the same event prompt different decisions. Prototype these examples using the existing abilities before adding new permanent bonuses.

| Nation | Player dilemma | Counterplay for others |
| --- | --- | --- |
| Malacca Nusantara | Spend scarce treasury keeping Malacca open or negotiate for partners to share the cost. | Diversify contracts or offer support in exchange for future concessions. |
| Nile–Maghreb Accord | Preserve influence from an open Suez route or support a coalition whose proposal risks disruption. | Offer a time-limited guarantee or challenge its coalition at Congress. |
| Arabian Gulf Council | Accept a short-term treasury gain from disruption or protect longer-term relationships with customers. | Coordinate alternate supply or negotiate a settlement before the disruption compounds. |
| Euro-Med Union | Pursue another profitable pact or preserve room to respond to a partner becoming unreliable. | Compete for the same partner or insist on shorter terms. |

Treat these as scenario prompts. Playtest whether each choice has a plausible alternative and whether a rival can respond using public information. Expand to all twelve nations only after the first four create recognizably different games.

### Prototype one scenario with a clear ending

**The Two Canal Crisis** would be a 15-turn scenario for solo or two to four human players. Use Suez and Panama to create two simultaneous problems. Give the group enough information to anticipate the second disruption.

- **Turns 1–4.** Open with a warning at one canal. Offer profitable contracts with concentrated exposure and slower alternatives. Give every nation at least one useful response.
- **Turns 5–9.** Put a shared relief measure to a vote. Make the second canal vulnerable if the group diverts too much traffic there. Explain the threshold before players commit.
- **Turns 10–15.** Resolve the delayed cost of earlier commitments. Keep normal victory paths available. Recognize the group’s success in restoring trade separately from the individual winner.

Test the same seed with different human rosters. Reject a setup if one starting nation can lock in victory before another player has a meaningful response. Keep this scenario optional while the underlying multiplayer rules mature.

### Make long campaigns easier to resume

Add named local save slots with nation, scenario, turn, difficulty, rules version and last played date. Keep the autosave separate and show which slot a new campaign would replace. Let players duplicate a save before exploring an alternative strategy.

When reopening a 30- or 45-turn campaign, show the last three consequential events, current objectives and obligations due within two turns. Explain why an older save cannot load, preserve its original file and offer a compatible path when one exists. Keep online room recovery visibly separate from local save import.

### Explain victory with evidence

The debrief should answer three questions in order. Who won and by what rule? When did the lead become decisive? What could the player have changed using information available at the time?

Link the deciding vote, treaty or contract to the relevant turn. Show power rank separately from victory-track eligibility and any tie-break. Avoid hindsight advice based on information that was secret during play. Allow a player to share a public summary without their private notes, chat history, invite link or seat details.

## Presentation and accessibility

### Preserve the atmosphere and reduce friction

The title scene already has weather, lighting, a moving ship environment and an atlas entry point. Keep the typography still. Put the next visual effort into transitions that explain where the player is going. Selecting a nation in the atlas could center its home passage and carry its crest into cabinet selection. Skip the transition immediately when the player acts.

Give returning players a direct action such as “Resume online room, turn 8” beside the local Continue option. Display room details only after verifying the current seat. Keep the homepage usable while online status is loading or unavailable.

Put sound, motion, visual quality, text size and map preference together. Provide a static harbor option, reduced camera travel and a way to stop ambient movement while retaining all state changes. Respect the operating system’s motion preference on first launch.

### Reuse behavior across every screen

| Shared component | Use it in | Invariant |
| --- | --- | --- |
| Nation identity | Picker, cabinet, handoff, map, chat, standings and recap | One crest, one name and one palette. Show the ability where it affects a decision. |
| Room and turn status | Lobby, cable, dashboard, review, summit and report | The same deadline, phase, connectivity and submission state on every surface. |
| Decision review | Quick orders, full desk and ballots | Identical costs, validation, edit paths and confirmation language. |
| Route summary | Atlas, dashboard, contracts, diplomacy and reports | Label base trade, live trade and forecast values distinctly. |
| Dropdown and dialog controls | Setup, targets, offers and filters | Consistent keyboard controls, focus restoration, accessible names and empty states. |
| Outcome record | Notifications, activity history, reports and replay | One event identity, with public and private details appropriate to the viewer. |

**Small-screen acceptance.** At 360 pixels wide and at 200% browser zoom, a player must be able to find the deadline, select a nation, inspect a route, respond to an offer and submit a vote without a hidden button or horizontal page scrolling. Test touch input on real devices. Provide text alternatives for map labels, visible focus for every action and a non-color cue for each route condition. Announce meaningful status changes once. A countdown should never interrupt a screen reader every second.

## Delivery plan and release tests

### Sequence the work by dependency

| Stage | Deliverable | Exit condition |
| --- | --- | --- |
| 1. Establish the rules | Document room ownership, phase transitions, common crisis selection, absence policy and final settlement order. | Two testers independently predict the same outcome for a late order, host departure and missed vote. |
| 2. Prove a complete match | Host, join, ready, submit, reconnect, vote, finish and rejoin a completed room. Include private shared-device handoffs. | Complete the essential multiplayer tests below on the hosted environment. |
| 3. Connect the game systems | Shared briefing and review, passage agreement, map inspection, treaty settlement and debrief. | Players can trace one negotiated agreement from the map to the final ledger. |
| 4. Test repeat play | Rematch, long-campaign return briefing, accessibility and performance review. | A returning group can start a second game without losing its first result. |

Keep existing matches on their original rules and simulation behavior. Introduce the changed crisis selection and negotiation timing only for new campaigns. If a new room flow has to be withdrawn, preserve the ability to finish, recover and inspect existing rooms.

### Multiplayer release checklist

The development checks so far include local browser play with the Go relay, test storage and simulated sign-in and update notifications. That validates much of the player flow. Hosted authentication, real notification delivery, database permissions and scheduled deadlines still need independent confirmation using the [deployment checks](deployment.md).

| Test | Exercise | Required result |
| --- | --- | --- |
| Invitation | Open an invalid code and an expired invitation in a fresh browser. | Neither creates a room or reserves a nation. |
| Seat conflict | Two players select the same nation nearly simultaneously. | Exactly one gets it. The other can choose again without repeating setup. |
| Ready race | Start while a player changes a rule, loses connection or withdraws readiness. | Everyone sees the same final roster and rules, or the start is blocked with a reason. |
| Host loss | Disconnect the host before start and again during active play. | Succession follows the lobby policy. Active play continues without reopening sealed plans. |
| Lost acknowledgement | Drop connectivity immediately before and immediately after acceptance. | Restore the draft or the receipt as appropriate. Charge once and record one submission. |
| Two tabs | Reclaim a seat from a second tab while the first still has a draft. | The previous tab loses control. Its stale draft cannot replace the confirmed plan. |
| Clock boundary | Submit just before, at and after the saved cutoff with a device clock several minutes wrong. | All clients follow the same published cutoff rule. Each phase resolves once. |
| Closed browsers | Close every client in a timed room and let the deadline pass. | Hosted scheduling applies the agreed absence policy. The return briefing explains what occurred. |
| Missed updates | Suppress live updates through an order resolution and a summit. | Rejoining or catching up restores each event once, in order, without duplicate rewards. |
| Different perspectives | Compare two, three and four players with different cabinets and home routes. | Everyone gets the same common crisis and outcome. Private effects match the correct seat. |
| Negotiation | Counter an offer, let one expire, then accept another with insufficient funds. | One final result per offer. Both parties see the same explanation and balances. |
| Privacy | Compare waiting, voting, reconnect, chat, recap and export views for each seat. | No private draft, uncast ballot, private operation or recovery credential appears in another player’s view. |
| Shared device | Rotate four players, change cabinet choices, return from a backgrounded tab and reload mid-round. | No previous player’s selection leaks. The recoverable checkpoint is explicit. |
| Campaign finish | Finish 15-, 30- and 45-turn campaigns, including a winner who is behind in power. | Each client agrees on the winner, deciding rule and final turn. A rematch starts cleanly. |

A duplicated resolution, wrong winner, leaked private decision or unrecoverable accepted order should block release. Repeat failures with the original seed, rules version, room size, turn and phase. Keep private plans and credentials out of ordinary diagnostic reports.

### Measure whether the changes helped

Collect a baseline before adopting targets. Separate live, asynchronous and shared-device campaigns. A week-long game that is still active should not count as abandoned.

| Question | How to measure it | Initial target to validate |
| --- | --- | --- |
| Can friends get started? | Time from the second player joining to the first playable cable in standard live rooms. | Median under two minutes. |
| Can players recover? | Interrupted sessions that restore the correct open draft or confirmed receipt within 30 seconds of connectivity returning. | At least 95% in controlled interruption tests. |
| Can players understand a deal? | Ask both parties to state price, start turn, expiry and breach conditions independently. | Both answer correctly in at least 8 of 10 observed negotiations. |
| Do groups finish? | Completed matches divided by started matches after the observation window closes, grouped by length and cadence. | Improve relative to the baseline without increasing AI substitutions. |
| Do players understand victory? | Ask each participant to explain the result without prompting immediately after the debrief. | At least 9 of 10 can name the winning condition and deciding event. |

Track coarse events such as room started, phase confirmed, recovery completed and match finished. Exclude chat text, private decisions, names, room codes and seat credentials. Report sample sizes alongside results. Small playtests are useful for discovering problems, but they cannot establish reliable population-wide rates.

### Decisions to settle before expanding scope

1. **Should the default be live or asynchronous?** Start with a visible choice and remember the host’s last preference. Compare time to first turn and completion by format before choosing a universal default.
2. **How forgiving should a private room be?** Playtest the proposed unattended pause against uninterrupted clocks. Ask groups whether returning to an AI-played campaign feels worse than waiting for a friend.
3. **How much negotiation is enough?** Begin with one counteroffer and one passage agreement. Expand only when players use it voluntarily and can explain settlement without support.
4. **When is competition appropriate?** Defer public matchmaking, ranked ladders, spectators, larger human rosters and persistent progression until the group can trust outcomes, recover seats and protect private information.

The strongest demonstration of this release would be three friends finishing a match after a disconnect, disagreeing about a treaty, opening the same record to settle the question and immediately choosing new nations for the rematch.
