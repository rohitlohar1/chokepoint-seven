import { TEAL, AMBER, BLUE, VIOLET, RED } from '../game/data.js';

export const TUTORIAL_STORAGE_KEY = 'chokepoint_v14_tutorial_seen';

// Section-specific contextual spotlight tours anchored directly to live DOM targets
const SECTION_TOURS = {
  LOBBY: [
    {
      selector: '.lobby-grid',
      side: 'right',
      kicker: 'LOBBY · 1 OF 4 · MARITIME BLOCS',
      title: 'Pick 1 of 12 Sovereign Capitals',
      body: 'Click any council tile to command its home chokepoint, starting resources, and unique national passive. Every rival bloc is simulated simultaneously.',
      tip: 'Try Malacca Nusantara (Toll Keeper) or Euro-Med Union (Standard Setter) for a balanced opening.'
    },
    {
      selector: '.lobby-globe-wrap',
      side: 'left',
      kicker: 'LOBBY · 2 OF 4 · 3D TACTICAL GLOBE',
      title: 'Inspect Your Home Waters in 3D',
      body: 'Drag the live 3D Globe to spin the planet — selecting any bloc automatically rotates the globe to its home sea lane and shipping arcs.',
      tip: 'Green coastlines and borders mark all world nations; glowing spires mark the six global chokepoints.'
    },
    {
      selector: '.lobby-aside [role="tablist"]',
      side: 'left',
      kicker: 'LOBBY · 3 OF 4 · DOSSIER & MATCH SETUP',
      title: 'Switch Tabs — Never Scroll',
      body: 'Use BLOC DOSSIER to inspect radar stats & mandate, or switch to MATCH SETUP for Opposition AI, 15/30/45-Turn Campaigns, Scenarios, and deterministic Seeds.',
      tip: 'You can also switch between Solo, Hotseat, and live Relay multiplayer from the top bar.'
    },
    {
      selector: '[data-act="go-cabinet"]',
      side: 'left',
      kicker: 'LOBBY · 4 OF 4 · LAUNCH COMMAND',
      title: 'Assemble Cabinet or Start Guided Turn 1',
      body: 'Click ASSEMBLE CABINET to hand-pick your 4 Ministers, or press START GUIDED TURN 1 below to launch immediately with live in-place tips.',
      tip: 'You can reopen a contextual tutorial for ANY screen or desk tab anytime by clicking ? TUTORIAL.'
    }
  ],
  CABINET: [
    {
      selector: '.cabinet-shell [role="tablist"]',
      side: 'bottom',
      kicker: 'CABINET · 1 OF 3 · FOUR MINISTRIES',
      title: 'Balance All Four Chairs',
      body: 'Switch between Treasury, Defense, Intel, and Foreign Affairs tabs. Each minister runs an autonomous action every turn and unlocks a Red Phone emergency directive.',
      tip: 'Click ↻ RANDOMIZE in the top bar for a quick balanced roster.'
    },
    {
      selector: '.cabinet-shell [id^="min-pane-"]:not([style*="display:none"])',
      side: 'right',
      kicker: 'CABINET · 2 OF 3 · PERKS VS COMPROMISE RISK',
      title: 'Watch Every Minister’s Flaw',
      body: 'Stronger ministers carry higher per-turn compromise risk. If a mole flips, they can leak your bluffs or drain reserves until purged.',
      tip: 'The right dossier previews your 4-seat average risk before you take the chair.'
    },
    {
      selector: '[data-act="launch"]',
      side: 'left',
      kicker: 'CABINET · 3 OF 3 · TAKE THE CHAIR',
      title: 'Open Turn 1 Morning Cable',
      body: 'When your 4 seats are ready, click TAKE THE CHAIR to enter Turn 1 with your opening flash crisis.',
      tip: 'Your cabinet choices are locked deterministically into the match seed.'
    }
  ],
  CABLE: [
    {
      selector: '.cable-shell > section:first-child',
      side: 'right',
      kicker: 'MORNING CABLE · 1 OF 2 · FLASH CRISIS',
      title: 'Read the Theater Flash Wire',
      body: 'Every turn opens with a classified cable tied to live chokepoint status and past decisions. Watch the Intel Confidence tag — LOW confidence reports can hide traps.',
      tip: 'Decisions are logged into your Causal Dependency Graph and echo 2–4 turns later.'
    },
    {
      selector: '.cable-shell > aside',
      side: 'left',
      kicker: 'MORNING CABLE · 2 OF 2 · RESPONSE & IMPACT',
      title: 'Preview Exact Stat Shifts & Echoes',
      body: 'Select Option A, B, or C (keys A/B/C) to preview live Treasury, Influence, Credibility, and Stability deltas plus the causal weight before clicking SEND AND GO TO THE TABLE.',
      tip: 'Your Cabinet ministers modify crisis outcomes automatically.'
    }
  ],
  'TABLE:ORDERS': [
    {
      selector: '#table-map-stage',
      side: 'bottom',
      kicker: 'THEATER · 1 OF 4 · 3D GLOBE & 2D CHART',
      title: 'Target Any of the 6 Sea Lanes',
      body: 'Toggle between 2D CHART and 3D GLOBE ★ in the top-left corner. Drag the 3D Globe to orbit, scroll to zoom, and click any glowing chokepoint beacon to target it.',
      tip: 'Use LANES, ROUTES, and PORTS buttons at top-right to toggle live layers on both 2D and 3D views.'
    },
    {
      selector: '.table-hand-dock',
      side: 'top',
      kicker: 'THEATER · 2 OF 4 · ORDER CARDS & FUSION',
      title: 'Play 2 Cards to Fuse a Doctrine',
      body: 'Click any two cards (or press keys 1–8). When you pick one card, matching partner cards show a dashed border — pairing them triggers a bonus Doctrine Fusion!',
      tip: 'Classic opener: Trade Pact + Escort → Safe Conduct (+4 Treasury, +3 Influence).'
    },
    {
      selector: '.p1-desk-tabs',
      side: 'bottom',
      kicker: 'THEATER · 3 OF 4 · OPERATIONS DESK',
      title: 'Manage Your Empire Without Scrolling',
      body: 'Switch tabs across Contracts, Ports & Treaties, Congress, Doctrine, Campaign, and Victory. Click ? TUTORIAL inside any tab for a focused walkthrough of that section.',
      tip: 'All side actions staged across tabs bundle cleanly into your turn when you seal orders.'
    },
    {
      selector: '.table-right-rail',
      side: 'left',
      kicker: 'THEATER · 4 OF 4 · ORDER SLIP & SEAL',
      title: 'Arm Directives & Seal Simultaneously',
      body: 'Review your 2 cards and Doctrine Fusion at top, switch between CABINET (Red Phone), ULTIMATUM (off by default — arm only when pressing a rival), and STAGED deals, then hit SEAL AND TRANSMIT.',
      tip: 'All 12 capitals resolve simultaneously across 5 Chain Reaction tiers.'
    }
  ],
  'TABLE:CONTRACTS': [
    {
      selector: '#p1-body-CONTRACTS',
      side: 'left',
      kicker: 'CONTRACTS · TRADE EMPIRE',
      title: 'Route Global Cargo & Manage Risk',
      body: 'Pick Origin, Destination, Cargo, Duration (2–4T), and Coverage (Uninsured, Insured, or Convoy Escort). Diversifying across different chokepoints prevents single-lane collapse.',
      tip: 'Insured contracts reimburse 75% of blockade losses; Convoy Escorts defend vulnerable lanes directly.'
    }
  ],
  'TABLE:PORTS': [
    {
      selector: '#p1-body-PORTS',
      side: 'left',
      kicker: 'PORTS & TREATIES · INFRASTRUCTURE & PACTS',
      title: 'Upgrade Home Port & Sign Binding Deals',
      body: 'Left side: construct persistent Home Port upgrades (Container Terminal, Naval Repair Yard, or Bonded Warehouse). Right side: offer Passage Rights, Joint Escorts, Non-Aggression, or Vote Commitments.',
      tip: 'Breaking an active treaty scars your Reliability & Credibility — rivals remember!'
    }
  ],
  'TABLE:CONGRESS': [
    {
      selector: '#p1-body-CONGRESS',
      side: 'left',
      kicker: 'MARITIME CONGRESS · GLOBAL LAW',
      title: 'Shape Rules, Megaprojects & Authorities',
      body: 'Use the sub-tabs to switch cleanly between Congress Floor Motions, International Megaprojects, and Independent Authorities. Higher Delegate count lets you pass Embargoes or Demilitarized Lanes.',
      tip: 'Aligning Independent Authorities through escorts & protected routes grants extra Congress Delegates.'
    }
  ],
  'TABLE:DOCTRINE': [
    {
      selector: '#p1-body-DOCTRINE',
      side: 'left',
      kicker: 'DOCTRINE & SPECIALISTS · IDEOLOGY',
      title: 'Commit an Ideology & Recruit Specialists',
      body: 'Adopt Open Seas, Sovereign Industry, or Security Compact (unlocking Tier-II branches 2 turns later). Switch to the Specialists & Soft Power sub-tab to recruit an Admiral, Negotiator, Logistics Director, or Public Diplomat.',
      tip: 'Specialists earn rank passively every turn OR can be spent for a decisive one-time intervention.'
    }
  ],
  'TABLE:CAMPAIGN': [
    {
      selector: '#p1-pane-CAMPAIGN',
      side: 'left',
      kicker: 'CAMPAIGN DESK · LONG-FORM STRATEGY',
      title: 'Research, Supply, Fleets & Covert Ops',
      body: 'Use the 4 section pills above to manage Focused Research & Strategic Supply Chains (keep stockpiles ≥ 25!), Persistent Naval Taskforces & World Shocks, Geography Projects & Legacies, and Covert Ops.',
      tip: 'In Relay multiplayer, Covert Operations are sealed server-side with per-seat fog-of-war.'
    }
  ],
  'TABLE:VICTORY': [
    {
      selector: '#p1-body-VICTORY',
      side: 'left',
      kicker: 'VICTORY TRACKS · FOUR PATHS TO WIN',
      title: 'Hold Any Track at #1 for Two Turns',
      body: 'Reach the threshold AND lead all 12 capitals on Trade Leadership, Diplomatic Leadership, Maritime Security, or Coalition Influence — then hold it for 2 consecutive turns once eligibility opens.',
      tip: 'Ties break deterministically: Power → Credibility → Treasury → Bloc ID.'
    }
  ],
  RESOLUTION: [
    {
      selector: '.resolution-order',
      side: 'right',
      kicker: 'RESOLUTION · 1 OF 3 · CHAIN REACTION',
      title: 'Step Through Five Simultaneous Tiers',
      body: 'Every turn unfolds in order: Intelligence → Covert → Diplomacy → Military → Economy. Click any tier or press SPACE / NEXT TIER to inspect each ripple.',
      tip: 'Watch the Trade Cascade numbers beside the map to see how clashes shift lane volume.'
    },
    {
      selector: '.resolution-reports',
      side: 'top',
      kicker: 'RESOLUTION · 2 OF 3 · AFTERMATH LEDGER',
      title: 'Inspect Cabinet, Economy, Rivals & Causal Web',
      body: 'Switch tabs across CABINET, ECONOMY, RIVAL MOVES, and CAUSAL WEB to see minister actions, settled contracts, rival combos, and upcoming causal echoes.',
      tip: 'Red alert strips above the tabs warn you immediately if a minister was compromised.'
    },
    {
      selector: '.resolution-dispatch',
      side: 'left',
      kicker: 'RESOLUTION · 3 OF 3 · GLOBAL DISPATCH',
      title: 'World Press & Continue to Next Turn',
      body: 'The Global Dispatch summarizes headline crises and countdowns to the next Global Summit. Click CONTINUE TO NEXT TURN at bottom-right whenever you are ready.',
      tip: 'Every turn auto-saves cleanly to local storage.'
    }
  ],
  SUMMIT: [
    {
      selector: '.summit-shell > section',
      side: 'right',
      kicker: 'GLOBAL SUMMIT · BINDING VOTE',
      title: 'Cast Your Delegation’s Ballot',
      body: 'Every 5 turns, all 12 capitals vote AYE, NAY, or ABSTAIN on a binding global rule change. Compare the IF PASSED vs IF DEFEATED outcomes below before locking your vote.',
      tip: 'Vote weight scales with your Influence and Cabinet Summit bonuses.'
    },
    {
      selector: '.summit-shell > aside',
      side: 'left',
      kicker: 'GLOBAL SUMMIT · DELEGATIONS',
      title: 'Check Coalition Math & Confirm',
      body: 'Review each bloc’s Influence weight on the right rail, then click CONFIRM VOTE to enact or defeat the treaty.',
      tip: 'Vote Commitment treaties signed on the Table force partners to vote alongside you.'
    }
  ],
  DEBRIEF: [
    {
      selector: '.debrief-shell',
      side: 'bottom',
      kicker: 'CAMPAIGN DEBRIEF · POST-MORTEM',
      title: 'Replay the Map, Charts & Chronicle',
      body: 'Switch between MAP REPLAY (scrub turn-by-turn sea lanes), POWER & RADAR charts, and VICTORY & CHRONICLE to review every turning point and share your Seed.',
      tip: 'Export your compressed .json.gz campaign archive anytime from the top bar.'
    }
  ]
};

export function hasSeenTutorial() {
  try { return localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1'; }
  catch { return false; }
}

export function markTutorialSeen() {
  try { localStorage.setItem(TUTORIAL_STORAGE_KEY, '1'); } catch {}
}

export function getTourKeyForContext(state, tableTab, lobbyStep) {
  if (!state) return lobbyStep === 'CABINET' ? 'CABINET' : 'LOBBY';
  if (state.phase === 'CABLE') return 'CABLE';
  if (state.phase === 'TABLE') return `TABLE:${tableTab || 'ORDERS'}`;
  if (state.phase === 'RESOLUTION') return 'RESOLUTION';
  if (state.phase === 'SUMMIT') return 'SUMMIT';
  if (state.phase === 'DEBRIEF') return 'DEBRIEF';
  return 'LOBBY';
}

export function getSectionSteps(tourKey) {
  return SECTION_TOURS[tourKey] || SECTION_TOURS.LOBBY;
}

// Kept as a no-op export for lifecycle compatibility (no modal globe needed since spotlight highlights live globe!)
export function disposeTutorialGlobe() {}

export function renderTutorialModal(container, tutState) {
  const tourKey = tutState.tourKey || 'LOBBY';
  const steps = getSectionSteps(tourKey);
  const idx = Math.max(0, Math.min(steps.length - 1, tutState.step || 0));
  const step = steps[idx];
  const isFirst = idx === 0;
  const isLast = idx === steps.length - 1;
  const isLobby = tourKey === 'LOBBY';

  // Find live target element on the page to spotlight
  const targetEl = step.selector ? document.querySelector(step.selector) : null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let spotStyle = 'display:none';
  let rect = null;
  if (targetEl) {
    const r = targetEl.getBoundingClientRect();
    if (r.width > 12 && r.height > 12) {
      const pad = 6;
      const left = Math.max(4, r.left - pad);
      const top = Math.max(4, r.top - pad);
      const width = Math.min(vw - left - 4, r.width + pad * 2);
      const height = Math.min(vh - top - 4, r.height + pad * 2);
      rect = { left, top, right: left + width, bottom: top + height, width, height };
      spotStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;width:${Math.round(width)}px;height:${Math.round(height)}px`;
    }
  }

  // Compute smart non-overlapping anchored popover placement beside the spotlighted section
  const popW = Math.min(392, vw - 24);
  const popH = 268; // estimated height; refined right after mount!
  const gap = 14;
  let px = Math.round((vw - popW) / 2);
  let py = Math.round((vh - popH) / 2);
  let arrowSide = 'none';

  if (rect) {
    const fitsRight = vw - rect.right >= popW + gap + 12;
    const fitsLeft = rect.left >= popW + gap + 12;
    const fitsBottom = vh - rect.bottom >= popH + gap + 12;
    const fitsTop = rect.top >= popH + gap + 12;

    const preferred = [step.side, 'right', 'left', 'bottom', 'top'];
    let chosen = null;
    for (const s of preferred) {
      if (s === 'right' && fitsRight) { chosen = 'right'; break; }
      if (s === 'left' && fitsLeft) { chosen = 'left'; break; }
      if (s === 'bottom' && fitsBottom) { chosen = 'bottom'; break; }
      if (s === 'top' && fitsTop) { chosen = 'top'; break; }
    }

    if (chosen === 'right') {
      px = rect.right + gap;
      py = rect.top + (rect.height - popH) / 2;
      arrowSide = 'left';
    } else if (chosen === 'left') {
      px = rect.left - popW - gap;
      py = rect.top + (rect.height - popH) / 2;
      arrowSide = 'right';
    } else if (chosen === 'bottom') {
      px = rect.left + (rect.width - popW) / 2;
      py = rect.bottom + gap;
      arrowSide = 'top';
    } else if (chosen === 'top') {
      px = rect.left + (rect.width - popW) / 2;
      py = rect.top - popH - gap;
      arrowSide = 'bottom';
    } else {
      // Target occupies most of the viewport — float neatly at bottom-right corner inside the section
      px = Math.max(14, rect.right - popW - 16);
      py = Math.max(14, rect.bottom - popH - 16);
      arrowSide = 'none';
    }
    px = Math.max(12, Math.min(vw - popW - 12, Math.round(px)));
    py = Math.max(12, Math.min(vh - popH - 12, Math.round(py)));
  }

  container.innerHTML = `
    <div class="tut-anchor-layer" role="dialog" aria-modal="true" aria-label="Section Guide">
      <div class="tut-click-shield" data-act="close-tutorial"></div>
      <div class="tut-spotlight-ring" style="${spotStyle}"></div>
      <div id="tut-popover" class="tut-popover" data-arrow="${arrowSide}" style="left:${px}px;top:${py}px;width:${popW}px">
        <div class="tut-pop-head">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <span aria-hidden="true" style="width:10px;height:10px;flex:none;background:#ff925c;transform:rotate(45deg)"></span>
            <span class="mono" style="font-size:9.5px;font-weight:700;letter-spacing:0.12em;color:${AMBER};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${step.kicker}</span>
          </div>
          <button data-act="close-tutorial" class="mono" style="padding:2px 7px;border:1px solid #605449;font-size:10px;color:#e0d8c9;flex:none">ESC ×</button>
        </div>

        <div class="tut-pop-body">
          <h3 style="margin:0;font-size:18px;font-weight:900;line-height:1.12;color:#F2EFE6">${step.title}</h3>
          <p style="margin:0;font-size:12.5px;line-height:1.48;color:#e4dfd6">${step.body}</p>
          <div style="padding:7px 10px;background:#151717;border-left:3px solid #ff925c;font-size:11px;line-height:1.4;color:#d0c8bd">
            <span class="mono" style="color:#ff925c;font-weight:700;font-size:9.5px;letter-spacing:0.08em">TIP · </span>${step.tip}
          </div>
        </div>

        <div class="tut-pop-foot">
          <div class="tut-steps-bar" aria-label="Section guide progress">
            ${steps.length > 1 ? steps.map((_, i) => `
              <button data-tut-jump="${i}" title="Step ${i + 1}" class="tut-step-dot ${i < idx ? 'done' : i === idx ? 'active' : ''}"></button>`).join('') : `<span class="mono" style="font-size:9.5px;color:#9AA3B8">SECTION GUIDE</span>`}
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            ${steps.length > 1 && !isFirst ? `<button data-act="tut-prev" class="mono pill-btn" style="padding:6px 10px;border:1px solid #605449;font-size:10px;font-weight:600;color:#e0d8c9">← BACK</button>` : ''}
            ${isLast ? (isLobby ? `
              <button data-act="close-tutorial" class="mono pill-btn" style="padding:6px 10px;border:1px solid #605449;font-size:10px;color:#e0d8c9">STAY HERE</button>
              <button data-act="tut-guided-start" class="mono pill-btn" style="padding:7px 12px;background:#ff925c;color:#070A12;font-size:10.5px;font-weight:800;letter-spacing:0.05em">GUIDED TURN 1 →</button>
            ` : `
              <button data-act="close-tutorial" class="mono pill-btn" style="padding:7px 14px;background:#ff925c;color:#070A12;font-size:10.5px;font-weight:800;letter-spacing:0.06em">GOT IT ✓</button>
            `) : `
              <button data-act="tut-next" class="mono pill-btn" style="padding:7px 14px;background:#ff925c;color:#070A12;font-size:10.5px;font-weight:800;letter-spacing:0.06em">NEXT →</button>
            `}
          </div>
        </div>
      </div>
    </div>`;

  // Exact clamp after real height is measured so popover NEVER overflows bottom of viewport
  const popEl = container.querySelector('#tut-popover');
  if (popEl) {
    const actualH = popEl.getBoundingClientRect().height;
    let clampedTop = py;
    if (rect && arrowSide === 'bottom') clampedTop = rect.top - actualH - gap;
    clampedTop = Math.max(12, Math.min(vh - actualH - 12, Math.round(clampedTop)));
    popEl.style.top = clampedTop + 'px';
  }
}

export function renderLiveCoachBar(state, tableTab, mapViewMode) {
  if (!state || state.turn > 1) return '';
  let stepLabel = '', hint = '';
  if (state.phase === 'CABLE') {
    stepLabel = 'GUIDED TURN 1 · MORNING CABLE';
    hint = 'Pick response A, B, or C on the right (keys A/B/C), then click SEND AND GO TO THE TABLE.';
  } else if (state.phase === 'TABLE') {
    if (tableTab === 'ORDERS') {
      stepLabel = 'GUIDED TURN 1 · SITUATION TABLE';
      hint = mapViewMode === '3D'
        ? 'Drag the 3D Globe or click any glowing chokepoint beacon! Pick 2 cards below (dashed border = Doctrine Fusion), then SEAL AND TRANSMIT.'
        : 'Switch to 3D GLOBE ★, pick 2 cards below to fuse a Doctrine, explore the Operations Desk tabs, then SEAL AND TRANSMIT.';
    } else {
      stepLabel = `GUIDED TURN 1 · ${tableTab}`;
      hint = 'All deals staged here apply when you click SEAL AND TRANSMIT on the right. Click GUIDE THIS SECTION for a focused walkthrough.';
    }
  } else if (state.phase === 'RESOLUTION') {
    stepLabel = 'GUIDED TURN 1 · RESOLUTION';
    hint = 'Step through the 5 Chain Reaction tiers and check CABINET / ECONOMY / RIVAL MOVES below before continuing to Turn 2.';
  } else {
    return '';
  }
  return `
    <div class="coach-bar mono" role="status">
      <div style="display:flex;align-items:center;gap:10px;min-width:0">
        <span style="padding:2px 7px;background:#ff925c;color:#070A12;font-weight:800;font-size:9.5px;flex:none">${stepLabel}</span>
        <span style="color:#F2EFE6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span>
      </div>
      <div style="display:flex;gap:8px;flex:none">
        <button data-act="open-tutorial" style="padding:3px 9px;border:1px solid #2FD6B5;color:#2FD6B5;font-size:9.5px;font-weight:700">GUIDE THIS SECTION</button>
        <button data-act="dismiss-coach" style="padding:3px 8px;border:1px solid #605449;color:#9AA3B8;font-size:9.5px">GOT IT ×</button>
      </div>
    </div>`;
}
