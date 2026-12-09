# Authoring CHOKEPOINT rules

Edit `public/chokepoint-data.json`, then start a new campaign. The browser imports the same file as its bundled fallback and fetches the deployed JSON at startup. **Load data.json** accepts a complete replacement in the lobby. Imports validate atomically; errors leave the current rules intact. There is no executable JavaScript in a rules file.

`engineVersion` must be `14.0.0`. `version` is optional content-pack metadata and does not control compatibility. The JSON snapshot, not just its version, is embedded in saves and online room history. A seed is reproducible with the same engine, complete rules, roster, cabinets, and decisions. Upgrading from simulation 13.1.0 requires a new campaign/room.

The shipped pack has 40 standalone crises plus six follow-up cards, 16 events, eight cable twists, and six candidates per ministry (24 ministers). The compact UTF-8 rules snapshot must fit within 128 KB, including metadata. The relay frame limit remains 192 KB. The formatted authoring file can be larger.

## Conditions and cooldowns

Crises, events, and minister passives accept `conditions`:

```json
{
  "minTurn": 3,
  "maxTurn": 12,
  "minTension": 55,
  "straitId": "HOME",
  "straitStatuses": ["blockaded", "contested"],
  "requiredTags": ["ALLY_GUARD"],
  "excludedTags": ["EXPOSED_BLUFF"]
}
```

All listed conditions must match. Optional numeric bounds are `min/maxTurn` (1–15), `min/maxTension` (0–100), `min/maxStability` (0–100), and `min/maxTreasury` (0–140). `turnParity` is `ODD` or `EVEN`. `anyBlockaded` is a boolean. Strait IDs are `hormuz`, `malacca`, `suez`, `panama`, `taiwan`, and `natl`; `HOME` uses the relevant chair's home route. Statuses are `open`, `escorted`, `contested`, and `blockaded`. Tags refer to that chair's decision graph.

Global crisis/event conditions use the primary chair (the first sorted human nation ID in multiplayer). Minister conditions use the minister's chair. All players share one crisis each turn.

`cooldownTurns: 2` prevents activation during the next two turns. A turn-2 activation becomes eligible again on turn 5. Default event cooldown is two turns; default minister cooldown is zero. Crises never repeat within a campaign, even if their cooldown is shorter. Passives can also specify `chancePct` (0–100); eligible chance rolls use the seeded RNG.

## Crises and follow-ups

Keep the existing presentation fields and three options `A`, `B`, and `C`. Each option's `d` supports integer changes to `treasury`, `military`, `stability`, `influence`, `intel`, `cred`, `tension`, and `grudge` (−50 to 50). Grudge is applied to the named suspect's attitude toward the chair. Keep the displayed `cost` and `risk` text consistent with these effects.

`weight` (1–20, default 1) controls selection among eligible unseen cards. The first two turns favor the chair's home route when eligible home cards exist. A pack must contain at least 15 unconditional standalone cards, ensuring a full 15-turn campaign always has a valid crisis. The maximum is 100 cards. A card's theater must match its strait.

Attach a follow-up to any option:

```json
"followUp": { "crisisId": "FU_MALACCA", "delayTurns": 2 }
```

Mark its destination card `"followUpOnly": true` to exclude it from normal selection. The earliest eligible due follow-up takes priority at a later turn, including after summits. Multiple chairs queuing the same card create one shared follow-up. Seen cards are not queued again. Conditions can defer a follow-up; queued cards are not guaranteed to occur before turn 15. Follow-ups contain their own three choices and may schedule further unseen cards.

## Events and effect instructions

Events require a unique `id`, plain `title` and `text`, and `effects`. Optional `weight`, `cooldownTurns`, and `conditions` control eligibility and selection. `blackSwanChancePct` is rolled once per resolution. Eligible events are then selected using a separate weighted draw. If no event is eligible, the turn has no event. The limit is 50 events.

```json
{
  "id": "SW_CUSTOM",
  "title": "BLACK SWAN · REPAIR WINDOW",
  "text": "Emergency repairs restore shipping capacity.",
  "weight": 2,
  "cooldownTurns": 3,
  "conditions": { "minTurn": 3 },
  "effects": [
    { "type": "TRADE", "target": "LOWEST", "delta": [3, 5] },
    { "type": "STATS", "target": "AFFECTED", "deltas": { "stability": 2 } },
    { "type": "TENSION", "delta": -3 }
  ]
}
```

Supported effects (at most eight per list):

| Type | Fields and behavior |
| --- | --- |
| `STATS` | `deltas`: supported bloc stats, −20 to 20. Event targets: `ALL` or `AFFECTED`. Minister targets: `SELF` or `RIVAL`. |
| `TENSION` | `delta`: −20 to 20, applies globally. |
| `TRADE` | Events only. `target`: a strait ID, `RANDOM`, `LOWEST`, or `ALL`. `delta`: −10 to 10, applied after market changes and before income. |
| `GRUDGE` | Ministers only. `target`: `RIVAL` or `ALL_RIVALS`, `delta`: −20 to 20. Changes rivals' grudges toward the chair. |
| `REVEAL` | Ministers only. `count`: 1–11 leading rivals, ordered by power then ID. |
| `PURGE` | Ministers only. Clears this chair's compromised ministries. |
| `BLUFF_SHIELD` | Ministers only. Protects this chair's bluff in the current resolution. |

`STATS` and `TENSION` values, and `TRADE.delta`, may use an inclusive integer range `[minimum, maximum]`. A ranged global effect draws one common magnitude for all affected blocs/routes. `LOWEST` means the lane with the lowest trade before the event; ties use strait ID. `AFFECTED` means all blocs whose home is that same lane. Stat changes clamp to the engine's normal stat limits. Event logs include the sampled sizes and affected trade routes. The five legacy `kind` event shapes are normalized into explicit effects on import; prefer the effect format for new content.

Cable twists keep strictly increasing cumulative `maxRoll` thresholds (0–100). Their `d` supports the six stats and tension, −30 to 30. The remaining probability after the last threshold produces no twist. At most 20 twists are allowed.

## Ministers, passives, directives, and synergies

Exactly four ministry IDs are required: `treasury`, `defense`, `intel`, and `foreign`. Each has 1–8 candidates with unique safe IDs, names, descriptive fields, a hex color on the ministry, `risk` (0–100), and starting `bonus` stat deltas (−10 to 10).

Each minister defines `passives` (at most four), `directiveEffects` (red-phone instruction list), and `modifiers`. All abilities are interpreted from the file; adding a minister does not require an ID-specific engine branch.

```json
"passives": [{
  "text": "Emergency reserves released (+2 Treasury).",
  "conditions": { "maxTreasury": 35 },
  "cooldownTurns": 2,
  "effects": [{ "type": "STATS", "target": "SELF", "deltas": { "treasury": 2 } }]
}]
```

Passives execute in ministry and array order. Conditions are checked against state at that moment. Cabinet compromise checks follow passive actions; a successful red-phone purge can still be followed by a new compromise. Red-phone directives share the existing three-turn cooldown. Reveals survive the current resolution; they are cleared before the next turn's minister actions.

Supported additive modifiers (integer −30 to 30 unless specified):

| Area | Keys |
| --- | --- |
| Order costs | `costAll`, `costInvest`, `costPact`, `costEscort`, `costSanction`, `costMobilize`, `costBlockade`, `costProxy`, `costEspionage` |
| Economy | `investTreasuryBonus`, `investStabilityBonus`, `pactTreasuryBonus`, `pactInfluenceBonus`, `homeIncomeBonus`, `sanctionIncome` |
| Military | `blockadeStrength` (0–30), `mobilizeMilitaryBonus`, `mobilizeTensionDelta`, `escortStabilityBonus`, `escortCredBonus`, `proxyDamageBonus` |
| Intelligence | `confidenceBonus`, `espionageIntelBonus`, `bluffDetectionDelta`, `revealTargets` (0 or 1), `blocksWhistleblower` (0 or 1) |
| Diplomacy | `summitVoteBonus`, `grudgeDecayBonus`, `ultimatumInfluenceBonus`, `ultimatumCredBonus`, `cableStabilityBonus`, `cableInfluenceBonus` |
| Protection | `credLossCap` (0–30), `compromiseRiskMultiplier` and `exposedBluffMultiplier` (0–3, may be fractional) |

Costs and mobilization tension clamp at zero. Multipliers combine multiplicatively; other values add, except multiple credibility loss caps use the lowest cap. Credibility protection applies to resolution losses relative to the post-cable state; it does not undo cable losses. Keep descriptive perk/directive text consistent with the configured effects.

`synergies` entries define unique `id`, `ministers` (2–4 required IDs), `orders` (0–2 required order IDs), plain `text`, and minister `effects`. They trigger once per eligible chair per resolution. The lobby displays synergies for the selected cabinet. The shipped Vance/Al-Mansoor combination is defined here.

## AI and delayed consequences

Every accepted AI parameter affects gameplay:

| Setting | Effect |
| --- | --- |
| `wildGambitChancePct`, `gambits` | Seeded chance to give listed two-order pairs an eight-point utility bonus. Legal affordability and emergency priorities still apply. |
| `grudgeRetaliationThreshold` | Grudges below this threshold contribute one quarter of their normal attack utility. |
| `hardcorePowerGap` | Minimum leading-opponent power gap before Hardcore adds its leader-threat utility. |
| `homeReliefChancePct` | Scales home-route relief utility (75 reproduces baseline urgency); this is a priority weight, not a coin-flip override. |
| `lowStabilityThreshold` | Stability below which investment and survival take priority. |
| `blackSwanChancePct` | Per-resolution event chance before event eligibility/weighting. |
| `decisionNoiseStandard`, `decisionNoiseHardcore`, `decisionNoiseChaos` | Seeded candidate utility noise for each difficulty. |
| `forecastWeight` | Weight assigned to blockaders/escorts in publicly resolved previous-turn plans. |
| `alliancePenalty` | Utility penalty for sanctioning/proxying an existing pact partner. |
| `reserveTreasury` | Treasury threshold below which saving and rebuilding reserves receive more weight. |

All scalar AI settings are integers 0–100, except `reserveTreasury` (0–140). AI does not read pending human orders. These settings tune a utility-based opponent; there is no external model or API call.

`causalRules.superpowerVengeance` and `.coalitionDividend` use `minTurnDelay`, `topRankCutoff`, `treasuryDelta`, and `influenceDelta`. Other settings control `whistleblowerChancePct`, `whistleblowerCredDelta`, `insuranceBacklashChancePct`, `insuranceTreasuryDelta`, `armsRaceHawkThreshold`, and `armsRaceTensionDelta`. Secret-operation and profiteering consequences retain a two-turn minimum delay. At most one delayed decision consequence fires globally per resolution; arms-race checks then run independently for each human chair.

## Validation and testing

Unknown gameplay keys, unknown effects/targets/stats, unsafe text, duplicate IDs, invalid ranges, impossible minimum content counts, and broken follow-up references are rejected. Only crisis titles allow literal `<br>` tags; other content is plain text. Do not embed HTML or scripts.

Run `npm test`, `npm run build`, and the Go relay tests after editing rules or changing the interpreter. Tests exercise all blocs/difficulties, custom minister saves, deterministic multiplayer replay, follow-ups, weighted events, cooldowns, causal settings, and relay membership against frozen rules. Content validation proves structural safety, not game balance; playtest changes to weights and rewards before release.
