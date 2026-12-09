# Chokepoint development roadmap inspired by Brave New World

Build a maritime strategy game where trade creates dependencies, diplomacy changes the rules, and several routes to victory remain viable. Keep the simultaneous orders, cabinet choices, escalating crises and readable turn resolution. The phases below are proposals; none of these new systems is implemented by this document.

The relevant inspirations are trade routes, Congress proposals, ideologies, cultural influence and international projects. See the [official expansion description](https://store.steampowered.com/app/235580/) and [manual](https://steamcdn-a.akamaihd.net/steam/apps/235580/manuals/CIV_V_BNW_PC_ONLINE_MANUAL_ENG.pdf). The features below adapt those ideas to Chokepoint.

## Phase 1 Trade empires and consequential deals

Goal: each turn changes a visible economic network, and players have different reasons to take risks. Keep the existing short campaign while establishing reusable systems.

| Feature | Proposed player experience |
| --- | --- |
| Contracted shipping routes | Select origin, destination, cargo and duration. Compare profit, chokepoint exposure and escort cost. Start with bounded port nodes connected through the existing six lanes. |
| Persistent port upgrades | Build container terminals, repair yards or bonded warehouses over several turns. Pay upkeep and choose throughput, resilience or naval reach. No upgrade should be best for every strategy. |
| Negotiated treaties | Offer passage rights, escorts or non-aggression in exchange for treasury or access. Both parties accept explicit terms; expiry and breach consequences are visible. |
| Three initial victory tracks | Trade leadership, diplomatic leadership and maritime security objectives. Expose requirements and rival progress; add minimum-turn eligibility, a holding period and a deterministic tie-break rule. |
| Asymmetric national mandates | Give each bloc a signature advantage and a drawback: an insurance hub, resource exporter, canal operator or escort specialist. Add seeded secondary objectives for replayability. |
| Insurance and exposure | Let players insure a contract, accept uninsured risk, or pay for escorts. Show dependency concentration so the richest route is not always the safest choice. |
| Economic map and aftermath | Show contracts and port projects on the map. Explain exactly which closure, treaty or investment changed each payoff; carry significant incidents into later crisis eligibility. |

AI: give each opponent a multi-turn goal, a reserve budget and a treaty reliability score. Merchants protect profitable dependencies; security blocs prioritize exposed lanes; opportunists exploit observable gaps. Plans persist unless events justify changing them. Difficulty changes planning quality and risk tolerance, while all choices remain seeded and reproducible.

## Phase 2 Congress coalitions and ideological rivalry

Goal: players can win by making the world depend on their coalition, even without the largest fleet.

| Feature | Proposed player experience |
| --- | --- |
| Player-driven Maritime Congress | Propose embargoes, demilitarized lanes, inspection rules and emergency aid. Give resolutions explicit duration, enforcement, costs and repeal procedures. |
| Delegates and vote commitments | Earn delegate influence through relationships and recognized projects. Negotiate a public vote commitment; lock accepted exchanges into the same treaty framework. |
| Independent ports and authorities | Compete for services, docking access and diplomatic backing through contracts, protection and requests. Their autonomy and distrust prevent permanent ownership through repeated payments. |
| Three policy doctrines | Choose Open Seas, Sovereign Industry or Security Compact. Each provides a branching set of benefits and trade-offs that changes relationships and domestic political pressure. |
| Soft power and resilience | Build international appeal through reliable aid, media reach and academic exchange. Each bloc's domestic resilience resists pressure; introduce an influence victory with visible counterplay. |
| International megaprojects | Congress can approve a disaster-response fleet, green shipping corridor or shared cable network. Contributors receive tiered benefits; the project can stall or become a diplomatic dispute. |
| Specialist careers | Develop an admiral, negotiator, logistics expert or public diplomat. Choose between a sustained assignment and a powerful one-time intervention. |

AI: evaluate proposals against route exposure, doctrine, domestic stability and victory progress. Form issue-specific coalitions, price vote commitments and remember fulfilled or broken deals. Explain refusals and likely interests in diplomacy without exposing internal calculations or allowing access to pending human orders.

## Phase 3 Campaigns with technological change and lasting history

Goal: campaigns develop distinct stories, with infrastructure, discoveries and past decisions changing later opportunities.

| Feature | Proposed player experience |
| --- | --- |
| Optional 30–45-turn campaign | Keep the original short mode and add campaign stages with pacing appropriate to investment, coalition building and endgame competition. Durations require playtesting. |
| Focused research branches | Choose logistics, maritime security, intelligence or energy resilience. Unlock actions such as autonomous convoys, better detection, alternative fuels and faster repairs. Research costs compete with immediate defense. |
| Strategic supply chains | Move oil, food, semiconductors and critical minerals through actual contracts. Stockpiles, substitution and reserves provide counters to disruption. |
| Persistent naval taskforces | Assign escort, reconnaissance or blockade groups to connected sea lanes. Range, fuel, readiness and repair time make deployment commitments matter beyond a single turn. |
| Conditional world changes | Persistent piracy, climate damage, port strikes and cable outages emerge from world conditions. Telegraph danger, allow intervention and cap simultaneous shocks. |
| Covert operations | Assign agents to surveillance, counterintelligence or sabotage with preparation time and exposure risk. Genuine secret intelligence requires server-held secrets and filtered client views before shipping this system. |
| Maritime legacies | Earlier battles, rescues and disasters leave wreck sites, memorials or investigation records. Salvage, preserve or publish evidence for economic, diplomatic or domestic benefits. This adapts the idea of history leaving sites on the map. |
| Projects that change geography | Compete over an expanded canal, bypass railway or major alternative energy terminal. Completion changes route economics and bargaining power for the rest of the match. |
| Scenario seeds and campaign chronicles | Offer reproducible supply crises and coalition challenges. Endgame timelines explain turning points, promises broken, routes protected and why a victory occurred. |

AI: use bounded planning over candidate strategies, anticipate dependency shocks, coordinate limited coalition goals and recognize victory threats. Profile this against the backend and browser budgets. Prefer useful planning and reproducible decisions over simply increasing random noise or adding an external AI API.

## Implementation order

Deploy and verify the existing game using [deployment.md](deployment.md), then start with Phase 1 routes, port projects and accepted treaties. Reuse those systems for Congress and campaign features. Teach the AI each mechanic as it ships.

Longer games require coordinated browser and relay changes: the current match ends after 15 turns, summits occur at 5 and 10, and server history is capped at 17 entries. Update save validation, deadlines and room limits together, with explicit version compatibility.

Secret operations require server-held state, private randomness and player-specific responses. The current browser simulation exposes the world state. Adding rules JSON alone cannot implement these new systems.
