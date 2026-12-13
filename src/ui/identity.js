// These visual tokens are local to the presentation layer. Changing a crest
// must never change a saved game or a relay rules hash.
export const identities = {
  NAU:['#84c6ff','#143555', 'M5 34l19-26 19 26-19-9zM8 40l16-7 16 7M24 8v17'],
  EUF:['#c0adff','#382c65', 'M6 35V19Q24-6 42 19v16M4 39h40M13 35V20h22v15M21 35V20m6 15V20M24 10v4'],
  ERF:['#acebee','#214451', 'M24 4v40M7 14l34 20M7 34l34-20M24 14l-6-5m6 5 6-5M24 34l6 5m-6-5-6 5M14 18l-7 3m27 9 7-3M14 30l-7-3m27-9 7 3'],
  GEB:['#ffd271','#583716', 'M24 4l6 13 13 7-13 6-6 14-6-14-13-6 13-7zM24 17l6 7-6 6-6-6zM9 9l3 3m24 24 3 3M9 39l3-3m24-24 3-3'],
  EAR:['#ff8681','#5b2228', 'M5 29h38M9 35h30M15 41h18M13 29a11 11 0 0 1 22 0M24 6v7M9 11l5 5m20 0 5-5M4 20l4 2m32 0 4-2'],
  SAU:['#ffad63','#55301b', 'M24 40Q5 38 4 19q16 0 20 21Q28 19 44 19 43 38 24 40ZM16 21q0-9 8-16 8 7 8 16M24 17v22'],
  PRC:['#4ce2c5','#10483e', 'M24 5v25H8zM29 12l11 18H29zM4 35q5-4 10 0t10 0 10 0 10 0M9 41q5-4 10 0t10 0 10 0'],
  LVM:['#f6a8cf','#51243b', 'M5 40h38M9 40V15l5-6 5 6v25m10 0V15l5-6 5 6v25M19 20h10m-10 8q5-8 10 0M5 16h17m4 0h17'],
  SAP:['#b6df7d','#2d4520', 'M3 37l13-22 6 9 8-16 15 29zM16 37l6-13M24 20l6 4 5-5M8 42h32'],
  ACB:['#ffae94','#612f21', 'M24 6l17 9v18l-17 9-17-9V15zM7 15l17 9 17-9M24 24v18M15 11l18 9v17M33 11l-18 9v17'],
  NAC:['#e2db83','#474022', 'M6 35l18-29 18 29zM15 20h18M24 21v14M16 35l8-14 8 14M4 41q5-4 10 0t10 0 10 0 10 0'],
  IPC:['#81ddff','#183e61', 'M24 5l4 14 14 5-14 4-4 15-4-15-14-4 14-5zM12 13a16 16 0 0 0-4 6m28-6a16 16 0 0 1 4 6M8 29q2 6 10 10m12 0q8-4 10-10']
};

export function colors(id) {
  const [accent,field] = identities[id] || ['#ff995f','#43291b'];
  return `--nation:${accent};--field:${field}`;
}

export function crest(id) {
  const path = identities[id]?.[2] || 'M5 5h38L5 43h38Z';
  return `<svg class="crest" aria-hidden="true" viewBox="0 0 48 48" style="${colors(id)}" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.5"><path d="${path}"/></svg>`;
}

// Small route diagrams distinguish the six passages independently of the
// open/escorted/contested/blockaded colors used for live conditions.
export const passages = {
  hormuz:['#ffc16c','M1 10Q23 32 30 11T63 23'],
  malacca:['#54dfbc','M1 4L34 26Q39 30 46 22L63 17'],
  suez:['#f6dc90','M18 31L31 19L32 10L44 1'],
  panama:['#a8dc72','M5 2L22 16H33L38 11L59 30'],
  taiwan:['#ff9691','M11 31Q39 29 48 1'],
  natl:['#8acfff','M1 28Q30 -12 63 15']
};
export function passage(id) {
  const data=passages[id];
  if(!data)return '';
  return `<svg class="passage" aria-hidden="true" viewBox="0 0 64 32" fill="none" stroke="${data[0]}" stroke-width="2" stroke-linecap="round"><path d="${data[1]}" stroke-width="10" opacity=".15"/><path d="${data[1]}" stroke-dasharray="3 4"/></svg>`;
}
