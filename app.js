// Boondock Power: plan the off-grid electrical system for our fifth wheel
// (2015 Forest River Vengeance Touring Edition 39B12 toy hauler).
// One shared list of "items" (devices, settings, parts, wiring runs) synced through Supabase.
'use strict';
const BP = Object.assign({ env: 'test', backend: 'local', version: '' }, window.BP || {});
// ?demo opens the test app with sample data kept on this device only (for previews, no sign-in).
if (new URLSearchParams(location.search).has('demo') && BP.env === 'test') BP.backend = 'local';
const ENV = BP.env;
const SB_URL = 'https://zwvgmrutbussrpbjfwmj.supabase.co';
// Public "anon" key: safe to ship in the page. Row Level Security in the database does the protecting.
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp3dmdtcnV0YnVzc3JwYmpmd21qIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0MDY3NjYsImV4cCI6MjEwODk4Mjc2Nn0.VdMrWr_2wtSZCa54abM5jnmEWIZ3NB3hPuMqIYN0Pxc';
const sb = BP.backend === 'supabase' && window.supabase ? supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'bp-auth' } }) : null;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2));
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
const money = n => (n < 0 ? '−' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
const kwh = wh => (wh / 1000).toFixed(wh < 10000 ? 1 : 0) + ' kWh';
const watts = w => w >= 1000 ? (w / 1000).toFixed(w % 1000 ? 1 : 0) + ' kW' : Math.round(w) + ' W';
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { } };

// ---------- icons ----------
const I = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  rig: '<rect x="2" y="7" width="15" height="9" rx="2"/><path d="M17 12h4M6 16v2M13 16v2"/><circle cx="9.5" cy="17.5" r="1.5"/>',
  loads: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  system: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  wiring: '<path d="M4 6h6v6h6v6h4"/><circle cx="4" cy="6" r="2"/><circle cx="20" cy="18" r="2"/>',
  costs: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
const ic = (k, s = 22, w = 1.9) => `<svg class="icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${I[k] || ''}</svg>`;

// ---------- state + data ----------
const S = { ready: false, user: null, member: false, tab: lsGet('bp-tab') || 'home', items: new Map(), authMode: 'in', view: null, wz: 'full' };
const byKind = k => [...S.items.values()].filter(x => x.kind === k).sort((a, b) => a.position - b.position);
const LOCAL_KEY = 'bp-local-' + ENV;
const saveLocal = () => lsSet(LOCAL_KEY, [...S.items.values()]);

async function loadAll() {
  if (sb) {
    const { data, error } = await sb.from('bp_items').select('*').eq('env', ENV);
    if (error) toast('Could not load: ' + error.message);
    S.items = new Map((data || []).map(x => [x.id, x]));
    subscribe();
  } else S.items = new Map((lsGet(LOCAL_KEY) || []).map(x => [x.id, x]));
  if (!byKind('settings').length) await seed();
  S.ready = true; render();
}
async function addMany(rows) {
  const its = rows.map((r, i) => ({ id: uid(), env: ENV, kind: r.kind, title: r.title || '', data: r.data || {}, position: Date.now() + i }));
  its.forEach(it => S.items.set(it.id, it)); render();
  if (sb) { const { error } = await sb.from('bp_items').insert(its); if (error) toast('Not saved: ' + error.message); } else saveLocal();
  return its;
}
const add = async (kind, title, data = {}) => (await addMany([{ kind, title, data }]))[0];
async function upd(id, patch) {
  const it = S.items.get(id); if (!it) return;
  const next = { ...it, ...patch, data: { ...it.data, ...(patch.data || {}) } }; S.items.set(id, next); render();
  if (sb) { const { error } = await sb.from('bp_items').update({ title: next.title, data: next.data, position: next.position }).eq('id', id); if (error) toast('Not saved: ' + error.message); } else saveLocal();
}
async function delMany(ids) {
  ids.forEach(id => S.items.delete(id)); render();
  if (sb) { const { error } = await sb.from('bp_items').delete().in('id', ids); if (error) toast('Not deleted: ' + error.message); } else saveLocal();
}
let chan = null;
function subscribe() {
  if (!sb || chan) return;
  chan = sb.channel('bp-' + ENV).on('postgres_changes', { event: '*', schema: 'public', table: 'bp_items', filter: 'env=eq.' + ENV }, p => {
    if (p.eventType === 'DELETE') S.items.delete(p.old.id); else S.items.set(p.new.id, p.new);
    clearTimeout(subscribe._t); subscribe._t = setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('input,textarea,select')) render(); }, 250);
  }).subscribe();
}

// ---------- starting data ----------
// Built-in = came with the fifth wheel. Sample = typical gear for two people working remote; remove or edit freely.
// Fields: w = running watts each, qty, h = hours on per day (average over a week), duty = % of that time it actually draws
// (compressors cycle), v = 'ac' (120 V through the inverter) or 'dc' (12 V), peak = counts toward "running at the same time".
const DEFAULT_LOADS = [
  ['Living room AC (15,000 BTU)', 'Climate', 'built', { w: 1500, h: 8, duty: 55, v: 'ac', peak: true, note: 'Work hours on hot days (mostly afternoons). Fans at night; plug in at a campground in peak summer.' }],
  ['Bedroom AC (15,000 BTU)', 'Climate', 'built', { w: 1500, h: 0, duty: 50, v: 'ac', note: 'Off when boondocking. Use it when plugged in at a campground.' }],
  ['Residential fridge (20 cu ft)', 'Kitchen', 'built', { w: 150, h: 24, duty: 40, v: 'ac', peak: true }],
  ['Microwave', 'Kitchen', 'built', { w: 1500, h: 0.25, v: 'ac', peak: true }],
  ['Electric water heater element', 'Kitchen', 'built', { w: 1440, h: 0, v: 'ac', note: 'Left at 0 hours: use propane for hot water off-grid.' }],
  ['Furnace blower', 'Climate', 'built', { w: 100, h: 1, duty: 40, v: 'dc', note: 'Mostly a winter load. Propane heats; the fan uses battery.' }],
  ['LED lights', 'Lights and fans', 'built', { w: 60, h: 5, v: 'dc' }],
  ['Roof vent fans', 'Lights and fans', 'built', { w: 30, qty: 2, h: 6, v: 'dc' }],
  ['Water pump', 'Plumbing', 'built', { w: 60, h: 0.5, v: 'dc' }],
  ['Living room TV (42")', 'Entertainment', 'built', { w: 70, h: 3, v: 'ac' }],
  ['Bedroom TV (29")', 'Entertainment', 'built', { w: 40, h: 1, v: 'ac' }],
  ['Garage TV (29")', 'Entertainment', 'built', { w: 40, h: 0.5, v: 'ac' }],
  ['Garage electric bed lift', 'Garage', 'built', { w: 200, h: 0.05, v: 'dc' }],
  ['Hydraulic slides and leveling', 'Garage', 'built', { w: 400, h: 0.05, v: 'dc', note: 'Travel days only, a few minutes.' }],
  ['Always-on standby (detectors, boards, stereo)', 'Plumbing', 'built', { w: 15, h: 24, v: 'dc' }],
  ['Starlink Standard', 'Work', 'sample', { w: 75, h: 16, v: 'ac', note: 'Averages 75 to 100 W. Turned off overnight.' }],
  ['Laptops', 'Work', 'sample', { w: 65, qty: 2, h: 9, v: 'ac' }],
  ['External monitors', 'Work', 'sample', { w: 30, qty: 2, h: 8, v: 'ac' }],
  ['Phone and tablet charging', 'Work', 'sample', { w: 20, qty: 3, h: 2, v: 'dc' }],
  ['Coffee maker', 'Kitchen', 'sample', { w: 1000, h: 0.2, v: 'ac' }],
  ['Instant Pot', 'Kitchen', 'sample', { w: 1000, h: 0.5, duty: 60, v: 'ac' }],
  ['Hair dryer', 'Personal', 'sample', { w: 1500, h: 0.15, v: 'ac' }],
  ['CPAP', 'Personal', 'sample', { w: 40, h: 8, v: 'ac' }],
  ['Desk fan', 'Lights and fans', 'sample', { w: 40, h: 4, v: 'ac' }],
];
const DEFAULT_SETTINGS = { tripDays: 5, reserveDays: 1.5, season: 'summer', roofMaxW: 2400, panelW: 400 };
async function seed() {
  await addMany([{ kind: 'settings', title: 'Settings', data: DEFAULT_SETTINGS },
    ...DEFAULT_LOADS.map(([title, cat, src, d]) => ({ kind: 'load', title, data: { cat, src, qty: 1, duty: 100, ...d } }))]);
}

// ---------- sizing math ----------
// Sun hours are averages for Georgia / Arkansas / Virginia. Derate covers heat, dirt, wiring and charge losses.
const SEASONS = { summer: ['Summer', 5.0], shoulder: ['Spring / fall', 4.5], winter: ['Winter', 3.0] };
const INV_EFF = 0.9, SOLAR_DERATE = 0.75, BATT_DOD = 0.9, MODULE_KWH = 5.12, INV_IDLE_W = 40, INV_SIZES = [3000, 6000, 8000, 10000, 12000];
const settings = () => (byKind('settings')[0] || { data: DEFAULT_SETTINGS }).data;
const loadWh = l => num(l.data.w) * num(l.data.qty || 1) * num(l.data.h) * num(l.data.duty ?? 100) / 100;
function sizing() {
  const st = { ...DEFAULT_SETTINGS, ...settings() }; const loads = byKind('load');
  const acWh = loads.filter(l => l.data.v === 'ac').reduce((s, l) => s + loadWh(l), 0);
  const dcWh = loads.filter(l => l.data.v !== 'ac').reduce((s, l) => s + loadWh(l), 0);
  const useWh = dcWh + acWh / INV_EFF + INV_IDLE_W * 24; // what actually leaves the battery each day
  const sun = (SEASONS[st.season] || SEASONS.summer)[1];
  const needSolarW = useWh / (sun * SOLAR_DERATE);
  const panelW = num(st.panelW) || 400, roofMaxW = num(st.roofMaxW) || 2400;
  const panels = Math.max(1, Math.ceil(Math.min(needSolarW, roofMaxW) / panelW));
  const solarW = panels * panelW, harvestWh = solarW * sun * SOLAR_DERATE;
  const battModules = Math.max(2, Math.ceil(useWh * num(st.reserveDays) / BATT_DOD / (MODULE_KWH * 1000)));
  const battWh = battModules * MODULE_KWH * 1000, usableWh = battWh * BATT_DOD;
  const netWh = useWh - harvestWh; // positive = battery drains each day
  const daysOff = netWh <= 0 ? Infinity : usableWh / netWh;
  const peakW = loads.filter(l => l.data.v === 'ac' && l.data.peak).reduce((s, l) => s + num(l.data.w) * num(l.data.qty || 1), 0);
  const invW = INV_SIZES.find(x => x >= peakW * 1.25) || INV_SIZES[INV_SIZES.length - 1];
  const mpptA = Math.ceil(solarW / 48 * 1.25 / 10) * 10;
  const parts = byKind('part');
  const planned = parts.reduce((s, p) => s + num(p.data.price) * num(p.data.qty || 1), 0), spent = parts.reduce((s, p) => s + num(p.data.paid), 0);
  return { st, sun, acWh, dcWh, useWh, needSolarW, roofLimited: needSolarW > roofMaxW, panels, panelW, solarW, harvestWh, battModules, battWh, usableWh, netWh, daysOff, peakW, invW, mpptA, planned, spent, parts: parts.length };
}

// ---------- visuals: icons, power flow, trip chart, dials, bars ----------
const C = { cyan: '#00E5FF', sun: '#FFC83D', ok: '#39FF88', bad: '#FF4D5E', dim: '#4F7184', text: '#DDF6FF', pink: '#FF5FD2' };
const VI = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  batt: '<rect x="3" y="6" width="16" height="12" rx="2"/><path d="M21 10v4M7 10v4M11 10v4"/>',
  house: '<path d="M3 11l9-7 9 7v9H3z"/><path d="M10 20v-5h4v5"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v4"/>',
  truck: '<rect x="2" y="7" width="12" height="9" rx="1"/><path d="M14 10h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  ac: '<path d="M12 2v20M4 7l16 10M4 17L20 7"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>',
  fridge: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14M9 5v2M9 13v3"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1"/><path d="M2 19h20"/>',
  micro: '<rect x="2" y="5" width="20" height="14" rx="2"/><rect x="5" y="8" width="10" height="8" rx="1"/><path d="M18 9v.01M18 12v.01"/>',
  tv: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  garage: '<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8M7 16h10"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  ctrl: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/>',
  wave: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 12c1.5-4 3-4 4.5 0s3 4 4.5 0 3-4 3 0"/>',
  wire: '<path d="M4 4c8 0 8 16 16 16"/><circle cx="4" cy="4" r="2"/><circle cx="20" cy="20" r="2"/>',
  fuse: '<rect x="3" y="9" width="18" height="6" rx="3"/><path d="M1 12h2M21 12h2M8 12h8"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-5"/>',
};
const vi = (k, s = 24, col = 'currentColor') => `<svg class="vi" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${VI[k] || VI.bolt}</svg>`;
const viG = (k, x, y, s, col) => `<g transform="translate(${x - s / 2},${y - s / 2}) scale(${s / 24})" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 4px ${col})">${VI[k]}</g>`;
const CAT_ICON = { Climate: 'ac', Kitchen: 'fridge', Work: 'laptop', Entertainment: 'tv', 'Lights and fans': 'bulb', Plumbing: 'drop', Personal: 'person', Garage: 'garage', Other: 'bolt' };

// A. Power flow: where power comes from and goes each day. Line thickness follows the amount.
function flowSVG(z) {
  const node = (x, y, k, col, label, val, g) => `<g ${g ? `data-act="explain" data-k="${g}" style="cursor:pointer"` : ''}><circle cx="${x}" cy="${y}" r="27" fill="#07121C" stroke="${col}" stroke-width="2" style="filter:drop-shadow(0 0 6px ${col})"/>${viG(k, x, y, 26, col)}<text x="${x}" y="${y + 43}" text-anchor="middle" font-size="10" fill="${C.dim}" letter-spacing="1.5">${label}</text><text x="${x}" y="${y + 57}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${C.text}">${val}</text></g>`;
  const w = wh => Math.max(3, Math.min(16, wh / 2000));
  const line = (x1, y1, x2, y2, col, wd) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-opacity=".18" stroke-width="${wd}"/><line class="flow" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${Math.max(2, wd / 2.5)}" stroke-linecap="round"/>`;
  const net = z.useWh - z.harvestWh;
  return `<svg viewBox="0 0 340 250" width="100%" class="vis">` +
    line(170, 58, 170, 112, C.sun, w(z.harvestWh)) + line(73, 140, 142, 140, C.dim, 3) + line(198, 140, 274, 140, C.cyan, w(z.useWh)) +
    node(170, 32, 'sun', C.sun, 'SOLAR', kwh(z.harvestWh) + '/day', 'solar') + node(46, 140, 'truck', C.dim, 'TRUCK', 'driving', 'dcdc') +
    node(170, 140, 'batt', C.ok, 'BATTERY', kwh(z.battWh), 'battery') + node(300, 140, 'house', C.cyan, 'RV USES', kwh(z.useWh) + '/day', 'kwh') +
    `<rect x="118" y="216" width="104" height="24" rx="3" fill="${net > 0 ? 'rgba(255,77,94,.12)' : 'rgba(57,255,136,.12)'}" stroke="${net > 0 ? C.bad : C.ok}"/><text x="170" y="232" text-anchor="middle" font-size="11.5" font-weight="700" fill="${net > 0 ? C.bad : C.ok}">${net > 0 ? '−' : '+'}${kwh(Math.abs(net))} / day</text></svg>`;
}
// B. Battery over a trip: hour-by-hour simulation, starting full at midnight.
function tripSVG(z) {
  const days = Math.max(4, Math.min(7, Math.ceil(num(z.st.tripDays)))), H = days * 24, usable = z.usableWh;
  const loadShape = [0.8,0.8,0.8,0.8,0.8,0.8,0.9,1,1.1,1.2,1.2,1.25,1.3,1.3,1.3,1.25,1.2,1.1,1.1,1.1,1,0.95,0.9,0.85], lsum = loadShape.reduce((a, b) => a + b);
  const sunShape = h => { const t = h % 24; return t >= 6 && t <= 18 ? Math.sin((t - 6) / 12 * Math.PI) : 0; };
  let ssum = 0; for (let h = 0; h < 24; h++) ssum += sunShape(h);
  let soc = usable, empty = null; const pts = [];
  for (let h = 0; h <= H; h++) { pts.push(soc / usable); if (soc <= 0 && empty === null) empty = h; soc = Math.max(0, Math.min(usable, soc - z.useWh * loadShape[h % 24] / lsum + z.harvestWh * sunShape(h) / ssum)); }
  const X = h => 30 + h / H * 300, Y = f => 150 - f * 125;
  let svg = '';
  for (let d = 0; d < days; d++) svg += `<rect x="${X(d * 24 + 6)}" y="20" width="${X(18) - X(6)}" height="130" fill="${C.sun}" fill-opacity=".07"/><text x="${X(d * 24 + 12)}" y="168" text-anchor="middle" font-size="10" fill="${d + 1 > num(z.st.tripDays) ? C.dim : C.text}" fill-opacity=".8">DAY ${d + 1}</text>`;
  svg += `<rect x="30" y="${Y(0.1)}" width="300" height="${Y(0) - Y(0.1)}" fill="${C.bad}" fill-opacity=".18"/>`;
  [0, 50, 100].forEach(p => svg += `<text x="24" y="${Y(p / 100) + 3}" text-anchor="end" font-size="9" fill="${C.dim}">${p}%</text><line x1="30" x2="330" y1="${Y(p / 100)}" y2="${Y(p / 100)}" stroke="${C.dim}" stroke-opacity=".25"/>`);
  const goalX = X(Math.min(H, num(z.st.tripDays) * 24));
  svg += `<line x1="${goalX}" x2="${goalX}" y1="20" y2="150" stroke="${C.cyan}" stroke-opacity=".6" stroke-dasharray="2 4"/><text x="${goalX - 4}" y="16" text-anchor="end" font-size="9" fill="${C.cyan}">GOAL</text>`;
  const path = pts.map((f, h) => `${h ? 'L' : 'M'}${X(h).toFixed(1)},${Y(f).toFixed(1)}`).join('');
  svg += `<path d="${path} L${X(H)},150 L30,150Z" fill="${C.ok}" fill-opacity=".08"/><path d="${path}" fill="none" stroke="${C.ok}" stroke-width="2.5" style="filter:drop-shadow(0 0 4px ${C.ok})"/>`;
  if (empty !== null) svg += `<line x1="${X(empty)}" x2="${X(empty)}" y1="20" y2="150" stroke="${C.bad}" stroke-dasharray="3 3"/><text x="${X(empty) + (X(empty) > 240 ? -4 : 4)}" y="32" text-anchor="${X(empty) > 240 ? 'end' : 'start'}" font-size="11" font-weight="700" fill="${C.bad}">RECHARGE · DAY ${Math.floor(empty / 24) + 1}</text>`;
  else svg += `<text x="325" y="32" text-anchor="end" font-size="11" font-weight="700" fill="${C.ok}">SUN KEEPS UP</text>`;
  return `<svg viewBox="0 0 340 176" width="100%" class="vis">${svg}</svg>`;
}
// C. Dial gauge. zones = [[from, to, color]] on a 0..1 scale.
function dialSVG(frac, zones, big, sub) {
  const cx = 80, cy = 88, r = 62, a = f => Math.PI * (1 - f), pt = (f, rr) => [cx + rr * Math.cos(a(f)), cy - rr * Math.sin(a(f))];
  const arc = (f0, f1, col) => { const [x0, y0] = pt(f0, r), [x1, y1] = pt(f1, r); return `<path d="M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}" fill="none" stroke="${col}" stroke-width="10" stroke-opacity=".85"/>`; };
  let s = zones.map(([f0, f1, c]) => arc(f0, f1, c)).join('');
  for (let i = 0; i <= 10; i++) { const [x0, y0] = pt(i / 10, r - 9), [x1, y1] = pt(i / 10, r - (i % 5 ? 13 : 17)); s += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${C.dim}" stroke-width="1.2"/>`; }
  const [nx, ny] = pt(Math.max(0, Math.min(1, frac)), r - 12);
  s += `<line class="needle" x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${C.text}" stroke-width="3" stroke-linecap="round" style="filter:drop-shadow(0 0 4px ${C.cyan})"/><circle cx="${cx}" cy="${cy}" r="6" fill="${C.cyan}"/>`;
  s += `<text x="${cx}" y="${cy + 21}" text-anchor="middle" font-size="14" font-weight="700" fill="${C.text}">${big}</text><text x="${cx}" y="${cy + 35}" text-anchor="middle" font-size="9" fill="${C.dim}" letter-spacing="1">${sub}</text>`;
  return `<svg viewBox="0 0 160 128" width="100%" class="vis">${s}</svg>`;
}
const hogBar = (iconKey, name, wh, max, total, act = '') => `<div class="hog"${act}>${vi(iconKey, 28)}<div><div class="hogname">${esc(name)}</div><div class="bar"><i style="width:${max ? Math.max(1.5, wh / max * 100) : 0}%"></i></div></div><div class="hogval">${total ? Math.round(wh / total * 100) : 0}%<small>${wh >= 1000 ? kwh(wh) : Math.round(wh) + ' Wh'}</small></div></div>`;

// ---------- plain-English help ----------
// Every term the app uses, explained for someone who has never wired anything. Tap a (?) to read one.
const GLOSS = {
  watt: ['Watts (W)', 'How hard something is pulling power right now. A phone charger pulls about 20 watts. A microwave pulls about 1,500. 1,000 watts is 1 kilowatt (kW).', 'Bigger watts means it drains the battery faster while it is on.'],
  kwh: ['Kilowatt-hours (kWh)', 'How much power gets used over time. It is watts multiplied by hours. A 1,000 watt coffee maker running for 1 hour uses 1 kWh. Think of it like gallons of gas, where watts are how fast the engine burns it.', 'Your batteries hold a set number of kWh, and the sun refills some each day. This is the number that decides how long you can stay off-grid.'],
  volt: ['Volts (V)', 'The "pressure" of electricity. RVs have two kinds of power: 12 volt (like a car battery) and 120 volt (like the outlets in a house).', 'It tells you whether a device runs straight off the battery or needs the inverter.'],
  amp: ['Amps (A)', 'How much electricity flows through a wire. Watts = amps × volts. Device labels often show amps instead of watts.', 'Amps decide how thick the wires and how big the fuses need to be. More amps means thicker wire.'],
  v120: ['120 volt devices', 'Anything that plugs into a regular wall outlet: TV, microwave, laptop charger, coffee maker. Off-grid, these run through the inverter, which turns battery power into wall-outlet power.', 'The inverter wastes about 10% doing that, so the app adds that loss in.'],
  v12: ['12 volt devices', 'Things the RV runs straight off the battery: lights, water pump, vent fans, furnace fan, slide motors.', 'These are efficient because they skip the inverter.'],
  battery: ['Battery bank', 'A group of batteries wired together to store power. It is your energy "gas tank" for nights, cloudy days and mornings.', 'The bigger the bank, the longer you can go without sun. Batteries are also heavy and pricey, so we size it to what you need.'],
  lithium: ['Lithium (LiFePO4) batteries', 'The modern RV battery. "LiFePO4" is lithium iron phosphate, the safest lithium type. They are lighter than old lead-acid batteries, last 10+ years, and can use about 90% of their stored power.', 'This is what you want for boondocking. Old-style batteries should only use about half their power.'],
  v48: ['48 volt system', 'Wiring the batteries to 48 volts instead of 12. Same power, but a quarter of the amps.', 'Fewer amps means thinner, cheaper, safer wires. For a system this size, 48 volt is the standard choice.'],
  solar: ['Solar panels', 'Panels on the roof that turn sunlight into power to refill the batteries. They are rated in watts, for example 400 W per panel in full sun.', 'How much roof you can cover decides how much you can refill each day.'],
  sunhours: ['Sun hours', 'Not hours of daylight. It is how many hours of strong, full-power sun you effectively get. Georgia in summer gets about 5. Winter is closer to 3.', 'Panels make their rated watts only in full sun, so we multiply by sun hours, then subtract about 25% for heat, dust and wiring losses.'],
  controller: ['Charge controller (MPPT)', 'The box between the solar panels and the batteries. It safely turns panel power into the right voltage to charge the batteries. MPPT (maximum power point tracking) is the efficient type that squeezes the most from your panels.', 'Without one, panels would overcharge or damage the batteries. It is rated in amps.'],
  inverter: ['Inverter / charger', 'Two jobs in one box. Off-grid, it turns battery power (DC) into wall-outlet power (120 V AC) for your TV, fridge and microwave. Plugged in at a campground, it charges the batteries from shore power.', 'It must be big enough for everything running at the same moment, or it shuts off.'],
  shore: ['Shore power', 'Plugging the RV into a campground pedestal with its big power cord. Yours is a 50 amp hookup, the bigger kind.', 'When plugged in, everything runs from the campground and the batteries refill.'],
  converter: ['Converter', 'The RV’s factory charger. It turns shore power into 12 volt power to run lights and charge the old battery. Yours is 100 amp.', 'The new inverter/charger usually takes over this job.'],
  dcdc: ['DC-DC charger', 'A charger that uses your truck’s alternator to charge the RV batteries while you drive.', 'Driving days become charging days, which helps on cloudy stretches.'],
  peak: ['Running at the same time', 'The total watts of everything that could be on at once, such as the fridge, the microwave and the AC together.', 'The inverter has a maximum. Go over it and it shuts off, so we size the inverter for this number plus a 25% cushion.'],
  duty: ['% of time drawing', 'Some things switch themselves on and off. A fridge compressor might run 40% of the time it is plugged in. Lights and laptops are 100%.', 'This keeps us from overcounting the power used by fridges, ACs and other cycling appliances.'],
  reserve: ['No-sun reserve', 'How many days the batteries should carry you if the sun barely shows up.', 'More reserve means more batteries: more weight, more cost and more peace of mind.'],
  dc: ['AC vs DC', 'Two kinds of electricity. DC (direct current) is what batteries and solar panels make. AC (alternating current) is what wall outlets use. This is different from the air conditioner, which is also called AC.', 'The inverter turns DC into AC. Every conversion loses a little power.'],
};
const tip = k => GLOSS[k] ? `<button type="button" class="tip" data-act="explain" data-k="${k}" aria-label="What is ${esc(GLOSS[k][0])}?">?</button>` : '';
function openExplain(k) { const [t, what, why] = GLOSS[k]; openSheet(`<div class="sheethead"><b>${esc(t)}</b><button type="button" class="btn ghost sm" data-act="closesheet">Got it</button></div><p class="explain">${esc(what)}</p><h2>Why it matters</h2><p class="explain">${esc(why)}</p>`); }
function learnView() {
  return head('Plain English', 'Learn the lingo', `<button class="btn ghost sm" data-act="tab" data-v="home">Done</button>`) +
    `<p class="small muted" style="margin:10px 2px 14px">Every term in this app, explained. You'll also see a <span class="tip" style="pointer-events:none">?</span> next to these words anywhere they appear. Tap it to read the explanation.</p>` +
    Object.entries(GLOSS).map(([k, [t, what, why]]) => `<div class="card"><b class="gt">${esc(t)}</b><p class="explain">${esc(what)}</p><p class="explain dim"><b class="muted">Why it matters:</b> ${esc(why)}</p></div>`).join('');
}

// ---------- views ----------
const TABS = [['home', 'Home'], ['rig', 'Rig'], ['loads', 'Devices'], ['system', 'System'], ['wiring', 'Wiring'], ['costs', 'Costs']];
const head = (eyebrow, title, right = '') => `<div class="top"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div>${right}</div>`;
const soon = (title, body) => `<div class="soon"><b>${title}</b>${body}</div>`;
const STEPS = [
  ['App set up', 'Installed on iPhone and iPad, synced through Supabase.'],
  ['Rig and devices', 'The Vengeance 39B12 and every device with its daily power use.'],
  ['Size the system', 'Batteries, solar, charge controller, inverter, shore charger, DC-DC charger.'],
  ['Wiring diagram', 'Where each part lives in the fifth wheel, wire runs, gauges and fuses.'],
  ['Cost planner', 'Paste product links, compare planned against what we actually paid.'],
];
const DONE_STEPS = 2; const STEP_DONE = [1, 1, 0, 1, 0];

function homeView() {
  const z = sizing(); const st = z.st;
  const loadPct = z.peakW / z.invW, sunPct = z.harvestWh / z.useWh;
  const daysTxt = z.daysOff === Infinity ? '∞' : z.daysOff.toFixed(1);
  return head('Vengeance 39B12', `Boondock Power${ENV === 'test' ? '<span class="badge">Test</span>' : ''}`, `<button class="btn ghost sm" data-act="settings" aria-label="Settings">${ic('gear', 18)}</button>`) +
    `<h2>Power flow · a typical day ${tip('kwh')}</h2><div class="card">${flowSVG(z)}</div>
    <h2>Battery over a trip ${tip('battery')}</h2><div class="card">${tripSVG(z)}
      <div class="kpis"><div><b>${daysTxt}</b><span>days off-grid</span></div><div><b>${num(st.tripDays)}</b><span>day goal</span></div></div></div>
    <h2>Gauges</h2><div class="card dials">
      <div data-act="explain" data-k="inverter">${dialSVG(loadPct, [[0, .7, C.ok], [.7, .88, C.sun], [.88, 1, C.bad]], `${watts(z.peakW)}`, `OF ${watts(z.invW)} INVERTER`)}<div class="dlabel">Inverter load ${tip('inverter')}</div></div>
      <div data-act="explain" data-k="sunhours">${dialSVG(Math.min(1, sunPct), [[0, .6, C.bad], [.6, .9, C.sun], [.9, 1, C.ok]], `${Math.round(sunPct * 100)}%`, 'OF USE FROM SUN')}<div class="dlabel">Sun keeps up ${tip('sunhours')}</div></div>
    </div>
    <button class="btn ghost full" data-act="learn" style="margin:4px 0 12px">${vi('bulb', 16)} Learn the lingo</button>
    <h2>Build plan</h2>
    <div class="card steps">${STEPS.map(([t], i) => `<div class="step"><span class="dot ${STEP_DONE[i] ? 'on' : i === STEP_DONE.indexOf(0) ? 'now' : ''}">${STEP_DONE[i] ? '✓' : i + 1}</span><b>${t}</b></div>`).join('')}</div>`;
}

// Floor plan schematic, rear (ramp) on the left, front (pin box bedroom) on the right. 1 unit = 1 ft.
function floorPlan() {
  const room = (x, w, label, sub = '', fill = '#08141F') => `<rect x="${x}" y="0" width="${w}" height="8.5" fill="${fill}" stroke="#00E5FF" stroke-opacity=".55" stroke-width=".08"/><text x="${x + w / 2}" y="4.1" class="fl">${label}</text>${sub ? `<text x="${x + w / 2}" y="5.3" class="fs">${sub}</text>` : ''}`;
  const slide = (x, w, top, label) => `<rect x="${x}" y="${top ? -2 : 8.5}" width="${w}" height="2" fill="#0B1C2A" stroke="#00E5FF" stroke-opacity=".35" stroke-width=".08" stroke-dasharray=".3 .2"/><text x="${x + w / 2}" y="${top ? -0.75 : 9.75}" class="fs">${label}</text>`;
  const ac = (x, label) => `<circle cx="${x}" cy="1.6" r=".9" fill="none" stroke="#00E5FF" stroke-width=".12"/><text x="${x}" y="1.85" class="fs" style="fill:#00E5FF">${label}</text>`;
  return `<svg viewBox="-1.5 -3.2 46 16.2" class="floor" role="img" aria-label="Floor plan of the Vengeance 39B12">
    ${room(0, 12, 'Garage', '12 ft · bed lift', '#060F18')}${room(12, 3, 'Half', 'bath')}${room(15, 13, 'Living + kitchen', 'island')}${room(28, 5, 'Full bath', '48×30 shower')}${room(33, 9, 'Bedroom', 'king · W/D prep')}
    ${slide(17, 10, true, 'Theater seating slide')}${slide(17.5, 6, false, 'Kitchen slide')}${slide(35, 6, true, 'Bed slide')}
    ${ac(21, 'AC')}${ac(37.5, 'AC')}
    <rect x="-1" y="0" width="1" height="8.5" fill="#00E5FF" fill-opacity=".25"/><text x="-0.5" y="12.2" class="fs">Ramp</text>
    <rect x="33" y="10.8" width="9" height="1.4" rx=".3" fill="none" stroke="#FFC83D" stroke-width=".1" stroke-dasharray=".4 .3"/><text x="37.5" y="11.8" class="fs" style="fill:#FFC83D">Front storage (battery bay?)</text>
  </svg>`;
}
function rigView() {
  return head('Our fifth wheel', 'Rig') +
    `<div class="card"><b style="font-size:18px">2015 Forest River Vengeance Touring Edition 39B12</b><div class="small muted">Fifth wheel toy hauler · about 42 ft overall</div>
      <div class="planwrap">${floorPlan()}</div><p class="small dim" style="margin:6px 0 0">Not to scale. Rear ramp on the left, front bedroom on the right.</p></div>
    <h2>Specs that matter for power</h2>
    <div class="card flush">${[
      ['Shore power ' + tip('shore'), '50 amp plug (the big campground hookup)'], ['Factory charger ' + tip('converter'), '100 amp converter'], ['Solar ' + tip('solar'), 'Pre-wired for roof panels'], ['Power management', 'Built-in monitor that protects against overloads'],
      ['Air conditioners', '2 on the roof'], ['Fridge', 'House-style 20 cu ft (needs the inverter running)'], ['Generator', 'None planned (space goes to batteries)'],
      ['Furnace', '42,000 BTU propane'], ['Water heater', '10 gal gas/electric'], ['Tanks', '100 fresh · 80 gray · 80 black'],
      ['Slides', '3, hydraulic'], ['Cargo capacity', '3,171 lb you can add (batteries and panels count toward it)']
    ].map(([k, v]) => `<div class="row"><div class="ti">${k}</div><div class="small muted" style="text-align:right">${v}</div></div>`).join('')}</div>`;
}

const CATS = ['Climate', 'Kitchen', 'Work', 'Entertainment', 'Lights and fans', 'Plumbing', 'Personal', 'Garage', 'Other'];
function loadsView() {
  const loads = byKind('load'); const z = sizing(); const samples = loads.filter(l => l.data.src === 'sample');
  const total = loads.reduce((s, l) => s + loadWh(l), 0);
  const groups = CATS.map(c => [c, loads.filter(l => (CATS.includes(l.data.cat) ? l.data.cat : 'Other') === c)]).filter(g => g[1].length)
    .map(([c, ls]) => [c, ls, ls.reduce((s, l) => s + loadWh(l), 0)]).sort((a, b) => b[2] - a[2]);
  const gmax = Math.max(...groups.map(g => g[2]), 1);
  const open = S.openCat;
  const chips = l => { const q = num(l.data.qty || 1), d = num(l.data.duty ?? 100);
    return `<span class="mini">${vi('bolt', 12)}${q > 1 ? q + '×' : ''}${watts(num(l.data.w))}</span><span class="mini">⏱ ${num(l.data.h) < 1 && num(l.data.h) > 0 ? Math.round(num(l.data.h) * 60) + 'm' : num(l.data.h) + 'h'}</span>${d < 100 ? `<span class="mini">↻ ${d}%</span>` : ''}<span class="mini">${l.data.v === 'ac' ? vi('plug', 12) + '120V' : vi('batt', 12) + '12V'}</span>`; };
  return head('What uses power', 'Devices', `<button class="btn sm" data-act="loadform">+ Add</button>`) +
    `<div class="kpis big"><div><b>${kwh(z.useWh)}</b><span>per day ${tip('kwh')}</span></div><div><b>${loads.length}</b><span>devices</span></div></div>
    <h2>Power hogs · tap a group</h2>
    <div class="card hogs">${groups.map(([c, ls, wh]) => `<div>${hogBar(CAT_ICON[c] || 'bolt', c, wh, gmax, total, ` data-act="opencat" data-v="${esc(c)}" style="cursor:pointer"`)}
      ${open === c ? `<div class="devlist">${ls.slice().sort((a, b) => loadWh(b) - loadWh(a)).map(l => `<div class="dev" data-act="loadform" data-id="${l.id}"><div class="ti">${esc(l.title)}${l.data.src === 'sample' ? '<span class="tag">sample</span>' : ''}<div class="chips2">${chips(l)}</div></div><div class="num">${loadWh(l) >= 1000 ? kwh(loadWh(l)) : Math.round(loadWh(l)) + ' Wh'}</div></div>`).join('')}</div>` : ''}</div>`).join('')}</div>
    <div class="legend2"><span>${vi('bolt', 12)} watts ${tip('watt')}</span><span>⏱ hours on</span><span>↻ % running ${tip('duty')}</span><span>${vi('plug', 12)} outlet / ${vi('batt', 12)} 12V ${tip('volt')}</span></div>` +
    (samples.length ? `<button class="btn ghost full" style="margin-top:14px" data-act="clearsamples">Remove ${samples.length} sample items</button>` : '');
}

function systemView() {
  const z = sizing(); const st = z.st;
  const chip = (k, [label, h]) => `<button class="chip ${st.season === k ? 'on' : ''}" data-act="season" data-v="${k}">${vi('sun', 13)} ${label}</button>`;
  const part = (icon, col, name, val, qty, g) => `<div class="part" data-act="explain" data-k="${g}"><div class="picon" style="color:${col};border-color:${col};box-shadow:0 0 12px ${col}55">${vi(icon, 30)}</div><div class="pname">${name}</div><div class="pval">${val}</div><div class="pqty">${qty}</div><span class="tip" aria-hidden="true">?</span></div>`;
  return head('What to buy · draft', 'System') +
    `<div class="chips" style="margin-top:12px">${Object.entries(SEASONS).map(e => chip(...e)).join('')}</div>
    <div class="parts">
      ${part('batt', C.ok, 'Batteries', kwh(z.battWh), `${z.battModules} × 48V · ~${z.battModules * 95} lb`, 'battery')}
      ${part('sun', C.sun, 'Solar panels', watts(z.solarW), `${z.panels} × ${z.panelW}W`, 'solar')}
      ${part('ctrl', C.cyan, 'Charge controller', `${z.mpptA} A`, 'MPPT', 'controller')}
      ${part('wave', C.cyan, 'Inverter / charger', watts(z.invW), '120V + shore charging', 'inverter')}
      ${part('truck', C.dim, 'Truck charger', 'DC-DC', 'charges while driving', 'dcdc')}
      ${part('fuse', C.pink, 'Wires + fuses', 'Step 4', 'sized in wiring', 'amp')}
    </div>
    <h2>A typical day</h2>
    <div class="card">
      <div class="cmp"><span>${vi('house', 16, C.cyan)} Use</span><div class="bar"><i style="width:100%"></i></div><b>${kwh(z.useWh)}</b></div>
      <div class="cmp"><span>${vi('sun', 16, C.sun)} Sun</span><div class="bar sunbar"><i style="width:${Math.min(100, z.harvestWh / z.useWh * 100)}%"></i></div><b>${kwh(z.harvestWh)}</b></div>
      <div class="cmp"><span>${vi('batt', 16, C.ok)} Lasts</span><div class="bar okbar"><i style="width:${z.daysOff === Infinity ? 100 : Math.min(100, z.daysOff / num(st.tripDays) * 100)}%"></i></div><b>${z.daysOff === Infinity ? '∞' : z.daysOff.toFixed(1) + ' d'}</b></div>
    </div>
    <h2>Your settings</h2>
    <form id="setForm" class="card">
      <div class="two"><label>Days off-grid goal<input id="s_trip" inputmode="decimal" value="${esc(st.tripDays)}"></label><label>No-sun backup days ${tip('reserve')}<input id="s_res" inputmode="decimal" value="${esc(st.reserveDays)}"></label></div>
      <div class="two"><label>Roof solar max (W)<input id="s_roof" inputmode="numeric" value="${esc(st.roofMaxW)}"></label><label>Watts per panel<input id="s_panel" inputmode="numeric" value="${esc(st.panelW)}"></label></div>
      <button class="btn full">Save</button>
    </form>
    <p class="small dim" style="margin:8px 4px">Tap any part to learn what it does. Exact brands come next.</p>`;
}

function costsView() {
  const D = design(); const items = buyables(D); const z = D.z;
  const rows = items.map(it => ({ it, p: partFor(it.id) }));
  const bought = rows.filter(r => r.p && r.p.data.bought).length;
  return head('Money', 'Costs') +
    `<div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><b class="gt">Build budget</b><span class="num">${money(z.spent)} / ${z.planned ? money(z.planned) : '—'}</span></div>
      <div class="seg">${rows.map(({ it, p }) => `<i class="${p && p.data.bought ? 'on' : p && num(p.data.price) ? 'priced' : ''}" data-act="comp" data-id="${it.id}" title="${esc(it.name)}">${vi(it.icon, 18)}</i>`).join('')}</div>
      <div class="legend2"><span><i class="lgsq on"></i>bought</span><span><i class="lgsq priced"></i>priced</span><span><i class="lgsq"></i>not yet</span></div></div>
    <div class="kpis"><div><b>${bought}/${items.length}</b><span>parts bought</span></div><div><b>${z.planned ? money(z.planned - z.spent) : '—'}</b><span>left to spend</span></div></div>
    <h2>Every part</h2>
    <div class="card hogs">${rows.map(({ it, p }) => `<div class="mat" data-act="comp" data-id="${it.id}"><span class="micon" style="color:${LAYERS[it.layer][1]};border-color:${LAYERS[it.layer][1]}">${vi(it.icon, 20)}</span><div class="ti">${esc(it.name)}<div class="sub">${p && p.data.url ? '🔗 linked' : 'no link yet'}${p && num(p.data.price) ? ` · ${money(num(p.data.price))} × ${num(p.data.qty || 1)}` : ''}</div></div><div class="mval">${p && p.data.bought ? `<b class="okc">${money(num(p.data.paid) || num(p.data.price) * num(p.data.qty || 1))}</b>` : p && num(p.data.price) ? money(num(p.data.price) * num(p.data.qty || 1)) : '<span class="dim">+ link</span>'}</div></div>`).join('')}</div>
    <p class="small dim" style="margin:8px 4px">Tap any part to add a product link and price. The same parts appear on the Wiring diagram.</p>`;
}

// ---------- wiring: the full buildout drawn on the floor plan ----------
// Coordinates are in feet on the floor plan: x = 0 at the rear ramp to 42 at the front cap; y = 0 on the off-door side to 8.5 on the door side.
// The equipment bay is the front pass-through basement under the bedroom. Locations marked "confirm" need a look at the real coach.
const AWG = [['14', 2.525, 20], ['12', 1.588, 25], ['10', 0.999, 35], ['8', 0.628, 50], ['6', 0.395, 65], ['4', 0.249, 85], ['2', 0.156, 115], ['1', 0.124, 130], ['1/0', 0.0983, 150], ['2/0', 0.0779, 175], ['3/0', 0.0618, 200], ['4/0', 0.049, 230]];
// Smallest wire that carries 125% of the current and loses no more than dropPct of the voltage over the round trip.
function pickAwg(amps, oneWayFt, volts, dropPct = 3) {
  for (const [g, ohm, amp] of AWG) if (amp >= amps * 1.25 && (amps * 2 * oneWayFt * ohm / 1000) / volts * 100 <= dropPct) return g;
  return '4/0';
}
const STD_FUSE = [10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 175, 200, 225, 250, 300, 350, 400];
const fuseFor = a => STD_FUSE.find(f => f >= a * 1.25) || 400;
const LAYERS = { pv: ['Solar', '#FFC83D'], dc48: ['48 V battery', '#FF4D5E'], dc12: ['12 V house', '#FF9F43'], ac: ['120 V outlets', '#00E5FF'], data: ['Monitor', '#FF5FD2'] };

function design() {
  const z = sizing(); const panels = z.panels;
  const invA = Math.ceil(z.invW / 44 / 0.9);            // inverter's battery-side current at low battery voltage
  const battA = invA + z.mpptA * 0 + 30;                  // main battery cable: inverter plus 12 V converter and charger headroom
  const classT = fuseFor(battA);
  const strings = Math.ceil(panels / 2), pvA = strings * 11, pvV = 82; // two 400 W panels per series string (~82 V), ~11 A each
  const pvBreaker = fuseFor(pvA * 1.25);
  const mpptFuse = fuseFor(z.mpptA);
  // Panel layout: 5.6 ft × 3.7 ft panels, two across the roof, skipping the AC units (at 21 ft and 37.5 ft) and vents.
  const slots = [1, 6.9, 12.8, 24, 29.9, 0, 0].filter(Boolean);
  const panelRects = []; for (let i = 0; i < panels; i++) { const col = Math.floor(i / 2), row = i % 2; const x = slots[col] ?? (1 + col * 5.9); panelRects.push([x, row ? 4.55 : 0.6, 5.6, 3.6]); }
  const C2 = {
    panels: { name: 'Solar panels', icon: 'sun', layer: 'pv', x: panelRects[0] ? panelRects[0][0] + 2.8 : 4, y: 4.25, qty: panels, buy: true, where: 'Roof, over the garage and living area, clear of the AC units and vents.',
      what: `${panels} rigid panels, ${z.panelW} watts each (${watts(z.solarW)} total), mounted flat on the roof.`, does: 'Turn sunlight into electricity to refill the batteries.', why: 'This is your only free, quiet way to recharge while boondocking.', spec: `${z.panelW} W each · about 5.6 × 3.7 ft · wired in pairs (2 in series × ${strings} strings)`, tip: 'solar' },
    entry: { name: 'Roof entry box', icon: 'plug', layer: 'pv', x: 31.5, y: 0.9, qty: 1, buy: true, where: 'Roof, above the bathroom wardrobe wall. Factory solar prep usually lands near here (confirm).',
      what: 'A weatherproof box where the solar wires go through the roof.', does: 'Seals the roof hole and joins the panel wires into one pair heading down.', why: 'Keeps rain out and gives a single, tidy path into the coach.', spec: 'Cable entry gland + MC4 branch connectors', tip: 'solar' },
    pvbrk: { name: 'Solar breaker', icon: 'fuse', layer: 'pv', x: 34.6, y: 5.0, qty: 1, buy: true, where: 'Equipment bay, next to the charge controller.',
      what: `A ${pvBreaker} amp DC breaker on the solar wires.`, does: 'Lets you switch the panels off, and trips if something shorts.', why: 'Panels make power whenever the sun is out, so you need a safe off switch to work on the system.', spec: `${pvBreaker} A DC breaker, rated 150 V+`, tip: 'amp' },
    mppt: { name: 'Charge controller', icon: 'ctrl', layer: 'pv', x: 34.6, y: 3.5, qty: 1, buy: true, where: 'Equipment bay wall, with space around it for cooling.',
      what: `A ${z.mpptA} amp MPPT solar charge controller.`, does: 'Takes the high-voltage solar power and charges the 48 V batteries at the right rate.', why: 'Without it, panels could overcharge and ruin the batteries.', spec: `${z.mpptA} A output · 150 V solar input · 48 V battery`, tip: 'controller' },
    inverter: { name: 'Inverter / charger', icon: 'wave', layer: 'ac', x: 34.6, y: 1.9, qty: 1, buy: true, where: 'Equipment bay, close to the batteries (short, thick cables).',
      what: `A ${watts(z.invW)} split-phase inverter/charger that runs both sides of your 50 amp panel.`, does: 'Turns battery power into 120 V for outlets and the fridge. On shore power it passes campground power through and charges the batteries.', why: 'Your residential fridge, microwave and outlets all need 120 V.', spec: `${watts(z.invW)} · 48 V in · 120/240 V split-phase out · built-in transfer switch`, tip: 'inverter' },
    bus: { name: 'Bus bars', icon: 'bolt', layer: 'dc48', x: 36.0, y: 4.25, qty: 2, buy: true, where: 'Equipment bay, between the batteries and the other gear.',
      what: 'Two solid copper bars, one positive and one negative.', does: 'A central hub where every 48 V cable connects.', why: 'Stacking cables on battery posts is unsafe. Bus bars keep it neat and tight.', spec: '250 A+ rated, with cover', tip: 'amp' },
    fuse: { name: 'Main battery fuse', icon: 'fuse', layer: 'dc48', x: 37.4, y: 2.0, qty: 1, buy: true, where: 'Equipment bay, within inches of the battery positive.',
      what: `A ${classT} amp Class T fuse.`, does: 'Instantly cuts power if a cable shorts.', why: 'Lithium batteries can dump huge current into a short. This fuse is what prevents a fire.', spec: `${classT} A Class T fuse + holder`, tip: 'amp' },
    disc: { name: 'Battery shutoff', icon: 'gauge', layer: 'dc48', x: 37.4, y: 3.5, qty: 1, buy: true, where: 'Equipment bay, reachable from the open door.',
      what: 'A big red rotary switch.', does: 'Disconnects the batteries from everything with one turn.', why: 'For storage, emergencies, and working on the system safely.', spec: `${fuseFor(battA)} A+ continuous, 48 V rated`, tip: 'battery' },
    shunt: { name: 'Battery monitor shunt', icon: 'gauge', layer: 'data', x: 37.4, y: 5.0, qty: 1, buy: true, where: 'Equipment bay, on the battery negative cable.',
      what: 'A small sensor all negative current flows through.', does: 'Measures exactly how much power goes in and out of the batteries.', why: 'This is the "fuel gauge" that tells you your real battery percentage. Later it can feed this app live.', spec: '500 A shunt with display or Bluetooth', tip: 'battery' },
    batt: { name: 'Battery bank', icon: 'batt', layer: 'dc48', x: 39.8, y: 4.25, qty: z.battModules, buy: true, where: 'Front of the equipment bay, over the axles\' front edge. Strap it down. This is the heaviest part.',
      what: `${z.battModules} lithium (LiFePO4) batteries, 48 V 100 Ah each (${kwh(z.battWh)} total).`, does: 'Stores energy for nights, cloudy days and running the fridge.', why: 'Every other part either fills or drains this tank.', spec: `${z.battModules} × 48 V 100 Ah · ~${z.battModules * 95} lb total · rack-mount style`, tip: 'lithium' },
    conv: { name: '48→12 V converter', icon: 'ctrl', layer: 'dc12', x: 34.6, y: 6.5, qty: 1, buy: true, where: 'Equipment bay.',
      what: 'A DC-DC converter that turns 48 V into 12 V.', does: 'Feeds the RV’s factory 12 V system: lights, water pump, fans, slides and leveling.', why: 'Your RV was built for 12 V. This replaces the old converter’s job.', spec: '48 V in → 12 V out, 30 A+', tip: 'v12' },
    buf: { name: '12 V backup battery', icon: 'batt', layer: 'dc12', x: 37.4, y: 6.5, qty: 1, buy: true, where: 'Equipment bay.',
      what: 'One small 12 V lithium battery.', does: 'Supplies the big bursts the hydraulic slides and leveling jacks need.', why: 'Slides can pull 100+ amps for a few seconds. The converter alone can’t, so this battery covers the burst.', spec: '12 V 50–100 Ah lithium', tip: 'v12' },
    dcdc: { name: 'Truck charger', icon: 'truck', layer: 'dc12', x: 36.0, y: 6.9, qty: 1, buy: true, where: 'Equipment bay, wired to a plug at the pin box.',
      what: 'A DC-DC charger fed by the truck.', does: 'Charges the RV batteries from the truck’s alternator while you drive.', why: 'Travel days become charging days, which helps after cloudy stretches.', spec: '12 V in (40 A) → 48 V out', tip: 'dcdc' },
    truck: { name: 'Truck plug', icon: 'plug', layer: 'dc12', x: 42.6, y: 4.25, qty: 1, buy: true, where: 'Front cap / pin box, plus a matching plug run in the truck bed.',
      what: 'A heavy-duty plug (Anderson style) and cable from the truck battery.', does: 'Carries truck power back to the truck charger.', why: 'The standard 7-pin trailer plug wire is too thin for real charging.', spec: '175 A Anderson connector + 4 AWG in truck', tip: 'dcdc' },
    shore: { name: 'Shore power inlet', icon: 'plug', layer: 'ac', x: 33.2, y: 0, qty: 1, buy: false, where: 'Existing 50 A inlet / cord on the outside wall (confirm location).',
      what: 'Where the campground cord connects. You already have this.', does: 'Brings campground power in.', why: 'It now runs through the inverter/charger so campgrounds also charge the batteries.', spec: 'Existing 50 A', tip: 'shore' },
    panel: { name: 'Main breaker panel', icon: 'fuse', layer: 'ac', x: 30.0, y: 7.8, qty: 1, buy: false, where: 'Existing panel. Shown near the hallway; confirm where yours is.',
      what: 'The RV’s existing 120 V breaker box. You already have this.', does: 'Sends power to every outlet and appliance.', why: 'The inverter feeds this panel, so all your outlets work off-grid.', spec: 'Existing 50 A panel', tip: 'v120' },
    fuse12: { name: '12 V fuse panel', icon: 'fuse', layer: 'dc12', x: 31.4, y: 7.8, qty: 1, buy: false, where: 'Existing, usually beside the breaker panel (confirm).',
      what: 'The RV’s existing 12 V fuse block. You already have this.', does: 'Feeds lights, pump, fans and slides.', why: 'The new 48→12 V converter feeds it instead of the old converter.', spec: 'Existing', tip: 'v12' },
    display: { name: 'Monitor display', icon: 'gauge', layer: 'data', x: 26.0, y: 7.8, qty: 1, buy: true, where: 'Kitchen wall by the entry door, where you’ll see it every day.',
      what: 'A small screen showing battery %, solar coming in and power going out.', does: 'Your at-a-glance dashboard inside the RV.', why: 'So you know when to cut back before the batteries run low.', spec: 'Pairs with the shunt / system (or use your phone over Bluetooth)', tip: 'battery' },
  };
  // Wire runs. rise = feet of vertical run not visible from above (roof down into the bay, or up into the coach).
  const W = (id, layer, from, to, pts, amps, volts, rise, label, fixed) => {
    const all = [[C2[from].x, C2[from].y], ...pts, [C2[to].x, C2[to].y]];
    let run = rise; for (let i = 1; i < all.length; i++) run += Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]);
    // Round DC cable up to four stock sizes so you buy a few spools instead of many: 10, 6, 2 and 4/0 AWG.
    const ORDER = AWG.map(a => a[0]), STOCK = ['10', '6', '2', '4/0'];
    let awg = fixed || pickAwg(amps, run, volts);
    if (!fixed && layer !== 'pv') awg = STOCK.find(g => ORDER.indexOf(g) >= ORDER.indexOf(awg)) || '4/0';
    return { id, layer, from, to, pts: all, amps, volts, len: Math.ceil(run * 1.15), awg, label };
  };
  const firstPanel = panelRects[0] ? [panelRects[0][0], 4.25] : [4, 4.25];
  const wires = [
    W('w-pv-roof', 'pv', 'panels', 'entry', [[firstPanel[0] + 2.8, 4.25], [31.5, 4.25]], pvA, pvV, 0, 'Panel strings to roof box (PV wire, along the roof)', '10'),
    W('w-pv-down', 'pv', 'entry', 'pvbrk', [[33.6, 0.9], [33.6, 5.0]], pvA, pvV, 9, 'Roof box down the wardrobe wall to the solar breaker'),
    W('w-pv-mppt', 'pv', 'pvbrk', 'mppt', [], pvA, pvV, 0.5, 'Solar breaker to charge controller'),
    W('w-mppt-bus', 'dc48', 'mppt', 'bus', [[36.0, 3.5]], z.mpptA, 48, 0.5, `Charge controller to bus bars (${mpptFuse} A fuse)`),
    W('w-batt-fuse', 'dc48', 'batt', 'fuse', [[39.8, 2.0]], battA, 48, 0.5, 'Battery positive to main fuse'),
    W('w-fuse-disc', 'dc48', 'fuse', 'disc', [], battA, 48, 0.3, 'Main fuse to shutoff switch'),
    W('w-disc-bus', 'dc48', 'disc', 'bus', [[36.6, 3.5]], battA, 48, 0.3, 'Shutoff switch to positive bus'),
    W('w-batt-shunt', 'dc48', 'batt', 'shunt', [[38.6, 5.0]], battA, 48, 0.3, 'Battery negative through the monitor shunt'),
    W('w-shunt-bus', 'dc48', 'shunt', 'bus', [[36.6, 5.0]], battA, 48, 0.3, 'Shunt to negative bus'),
    W('w-bus-inv', 'dc48', 'bus', 'inverter', [[36.0, 1.9]], invA, 48, 0.5, 'Bus bars to inverter/charger'),
    W('w-bus-conv', 'dc48', 'bus', 'conv', [[35.3, 4.6], [35.3, 6.5]], 10, 48, 0.5, '48 V to the 12 V converter (fused)'),
    W('w-conv-buf', 'dc12', 'conv', 'buf', [[35.2, 7.4], [37.4, 7.4]], 30, 12, 0.3, 'Converter to 12 V backup battery'),
    W('w-buf-fuse12', 'dc12', 'buf', 'fuse12', [[37.4, 8.2], [31.4, 8.2]], 30, 12, 4, '12 V battery up to the RV’s 12 V fuse panel'),
    W('w-truck-dcdc', 'dc12', 'truck', 'dcdc', [[41.6, 7.6], [36.0, 7.6]], 40, 12, 2, 'Pin box plug to truck charger'),
    W('w-dcdc-bus', 'dc48', 'dcdc', 'bus', [], 12, 48, 0.3, 'Truck charger output to bus bars'),
    W('w-shore-inv', 'ac', 'shore', 'inverter', [[33.2, 1.9]], 50, 120, 2, 'Shore inlet to inverter AC-in (50 A, 4-wire)', '6'),
    W('w-inv-panel', 'ac', 'inverter', 'panel', [[33.8, 1.9], [33.8, 8.0], [30.0, 8.0]], 50, 120, 4, 'Inverter AC-out to main breaker panel (50 A, 4-wire)', '6'),
    W('w-data', 'data', 'shunt', 'display', [[37.4, 8.4], [26.0, 8.4]], 0, 12, 4, 'Monitor data cable to the display', 'Cat5'),
  ];
  // Shopping list for wire: totals per gauge and type, both colors (red + black, or 4-wire for AC).
  const wireBuy = {};
  wires.forEach(w => { const k = w.layer === 'ac' ? 'ac-6' : w.layer === 'pv' ? 'pv-' + w.awg : w.layer === 'data' ? 'data' : 'dc-' + w.awg; (wireBuy[k] = wireBuy[k] || { len: 0, runs: [] }).len += w.len; wireBuy[k].runs.push(w.id); });
  const wireItems = Object.entries(wireBuy).map(([k, v]) => {
    const [kind, g] = k.split('-');
    const name = kind === 'ac' ? '6 AWG 4-wire AC cable' : kind === 'pv' ? `${g} AWG solar (PV) wire` : kind === 'data' ? 'Monitor data cable' : `${g} AWG battery cable`;
    const buyLen = kind === 'ac' || kind === 'data' ? Math.ceil(v.len / 5) * 5 : Math.ceil(v.len / 5) * 5;
    return { id: 'wire-' + k, name, icon: 'wire', layer: kind === 'dc' ? 'dc48' : kind, buy: true, qty: 1, isWire: true,
      what: kind === 'data' ? `About ${buyLen} ft of network cable.` : kind === 'ac' ? `About ${buyLen} ft of 6/3 cable with ground.` : `About ${buyLen} ft each of red (+) and black (−)${kind === 'pv' ? ' outdoor-rated PV wire' : ' fine-strand welding/battery cable'}.`,
      does: kind === 'data' ? 'Connects the monitor to its display.' : 'Carries power between parts.', why: kind === 'dc' ? `Sized so it stays cool and loses under 3% of its power. Thinner wire would get hot. ${g === '2/0' || g === '1/0' || g === '4/0' || g === '3/0' ? `"${g}" is said "${g[0]} aught". Bigger aught = thicker.` : 'Smaller AWG number = thicker wire.'}` : kind === 'ac' ? 'Code-sized for a 50 A circuit.' : kind === 'pv' ? 'Sunlight-proof insulation, sized for the panel current.' : 'Data only, no power.',
      spec: `${buyLen} ft${kind === 'dc' || kind === 'pv' ? ' per color' : ''} · runs: ${v.runs.length}`, tip: kind === 'dc' ? 'amp' : kind === 'ac' ? 'v120' : 'solar', where: 'See highlighted runs on the diagram.', runs: v.runs };
  });
  return { z, comps: C2, wires, wireItems, panelRects, classT, pvBreaker, mpptFuse, invA, battA };
}
const buyables = D => [...Object.entries(D.comps).filter(([, c]) => c.buy).map(([id, c]) => ({ id, ...c })), ...D.wireItems];
const partFor = id => byKind('part').find(p => p.data.comp === id);

function planBase() {
  const room = (x, w, label, fill = '#08141F') => `<rect x="${x}" y="0" width="${w}" height="8.5" fill="${fill}" stroke="#00E5FF" stroke-opacity=".4" stroke-width=".06"/>${portrait() ? `<text x="${x + w / 2}" y="-2.5" class="fs" opacity=".7" style="text-anchor:start">${label}</text>` : `<text x="${x + w / 2}" y="9.9" class="fs" opacity=".7">${label}</text>`}`;
  const slide = (x, w, top) => `<rect x="${x}" y="${top ? -2 : 8.5}" width="${w}" height="2" fill="#0B1C2A" stroke="#00E5FF" stroke-opacity=".25" stroke-width=".06" stroke-dasharray=".3 .2"/>`;
  const ac = x => `<rect x="${x - 1.2}" y="1" width="2.4" height="2.4" rx=".2" fill="none" stroke="#7FA3B5" stroke-width=".08"/><text x="${x}" y="2.45" class="fs">AC</text>`;
  let ruler = ''; for (let f = 0; f <= 42; f += 6) ruler += `<line x1="${f}" x2="${f}" y1="12.6" y2="13" stroke="#4F7184" stroke-width=".06"/><text x="${f}" y="13.8" class="fs" style="font-size:.6px">${f} ft</text>`;
  return `${room(0, 12, 'GARAGE', '#060F18')}${room(12, 3, 'HALF BATH')}${room(15, 13, 'LIVING + KITCHEN')}${room(28, 5, 'BATH')}${room(33, 9, 'BEDROOM')}
    ${slide(17, 10, true)}${slide(17.5, 6, false)}${slide(35, 6, true)}${ac(21)}${ac(37.5)}
    <path d="M42 0 L43.4 1.2 L43.4 7.3 L42 8.5" fill="#08141F" stroke="#00E5FF" stroke-opacity=".4" stroke-width=".06"/>
    <rect x="-1" y="0" width="1" height="8.5" fill="#00E5FF" fill-opacity=".18"/>
    <line x1="0" x2="42" y1="12.8" y2="12.8" stroke="#4F7184" stroke-width=".06"/>${ruler}`;
}

// Equipment bay close-up: same parts and wires, spread out on a grid so it reads like a wiring schematic (not to scale).
const BAY_POS = { entry: [2.2, 0], shore: [0, 1.0], panel: [0, 2.0], pvbrk: [2.2, 3.4], inverter: [3.8, 1.5], mppt: [3.8, 3.4], conv: [3.8, 5.4], dcdc: [3.8, 7.2], buf: [2.2, 6.3],
  bus: [6.2, 4.4], fuse: [8.4, 1.5], disc: [8.4, 3.0], shunt: [8.4, 6.0], batt: [11.1, 4.2], truck: [13.5, 4.2], fuse12: [0, 6.9], display: [0, 5.4] };
const BAY_SHORT = { pvbrk: 'PV breaker', mppt: 'Charge ctrl', conv: '48→12 V', buf: '12 V battery', dcdc: 'Truck charger', shore: 'Shore inlet', panel: 'Breaker panel', fuse12: '12 V fuses', display: 'Display', entry: 'From roof', disc: 'Shutoff', fuse: 'Main fuse', shunt: 'Shunt', bus: 'Bus bars', batt: 'Batteries', inverter: 'Inverter', truck: 'Truck plug' };
const BAY_WIRES = { 'w-pv-down': [[2.2, 0], [2.2, 3.4]], 'w-pv-mppt': [[2.2, 3.4], [3.8, 3.4]], 'w-mppt-bus': [[3.8, 3.4], [6.2, 3.4]], 'w-batt-fuse': [[9.8, 1.5], [8.4, 1.5]],
  'w-fuse-disc': [[8.4, 1.5], [8.4, 3.0]], 'w-disc-bus': [[8.4, 3.0], [6.2, 3.0]], 'w-batt-shunt': [[9.8, 6.0], [8.4, 6.0]], 'w-shunt-bus': [[8.4, 6.0], [6.2, 6.0]],
  'w-bus-inv': [[6.2, 1.5], [3.8, 1.5]], 'w-bus-conv': [[6.2, 5.4], [3.8, 5.4]], 'w-conv-buf': [[3.8, 5.4], [2.2, 5.4], [2.2, 6.3]], 'w-buf-fuse12': [[2.2, 6.3], [2.2, 6.9], [0, 6.9]],
  'w-truck-dcdc': [[13.5, 4.2], [13.5, 8.3], [3.8, 8.3], [3.8, 7.2]], 'w-dcdc-bus': [[3.8, 7.2], [6.2, 7.2]], 'w-shore-inv': [[0, 1.0], [3.8, 1.0], [3.8, 1.5]],
  'w-inv-panel': [[3.8, 1.5], [3.0, 1.5], [3.0, 2.0], [0, 2.0]], 'w-data': [[8.4, 6.0], [8.9, 6.0], [8.9, 8.8], [0.8, 8.8], [0.8, 5.4], [0, 5.4]] };
// On a phone held upright the bay drawing is turned on its side (rear at top, front cap at bottom) so it fills the tall tile.
const portrait = () => innerWidth < innerHeight && innerWidth < 760;
function baySVG(D) {
  const on = S.layers; const sel = S.selWire; const P = portrait(); let svg = '';
  const T = (x, y) => P ? [y, x] : [x, y];
  const R = (x, y, w, h, attrs) => { const [X, Y] = T(x, y); return `<rect x="${X}" y="${Y}" width="${P ? h : w}" height="${P ? w : h}" ${attrs}/>`; };
  svg += R(-1.5, -0.7, 16, 10.2, 'rx=".2" fill="rgba(255,200,61,.03)" stroke="#FFC83D" stroke-opacity=".5" stroke-width=".03" stroke-dasharray=".2 .15"');
  { const [tx, ty] = P ? [4.3, 15.0] : [6.75, 9.3]; svg += `<text x="${tx}" y="${ty}" class="bl" style="fill:#FFC83D">${P ? 'BAY CLOSE-UP · NOT TO SCALE · REAR ↑  FRONT ↓' : 'EQUIPMENT BAY CLOSE-UP · NOT TO SCALE · ← REAR OF RV   FRONT CAP →'}</text>`; }
  if (on.has('dc48')) svg += R(9.8, 0.7, 2.6, 7, 'rx=".15" fill="rgba(57,255,136,.05)" stroke="#39FF88" stroke-opacity=".6" stroke-width=".04"') +
    Array.from({ length: Math.min(D.z.battModules, 12) }, (_, i) => R(9.95 + (i % 2) * 1.2, 0.85 + Math.floor(i / 2) * 1.1, 1.05, .9, 'rx=".08" fill="rgba(57,255,136,.08)" stroke="#39FF88" stroke-opacity=".35" stroke-width=".03"')).join('') +
    R(6.08, 1.3, .24, 6.1, 'rx=".05" fill="#FF4D5E" fill-opacity=".35" stroke="#FF4D5E" stroke-width=".03"');
  D.wires.filter(w => BAY_WIRES[w.id] && on.has(w.layer)).forEach(w => {
    const col = LAYERS[w.layer][1], pts = BAY_WIRES[w.id].map(([x, y]) => T(x, y)), d = 'M' + pts.map(p => p.join(' ')).join(' L');
    const hi = sel && (D.wireItems.find(i => i.id === sel) || {}).runs?.includes(w.id);
    svg += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${sel && !hi ? .1 : .25}" stroke-width="${hi ? .28 : .18}"/><path class="flow" d="${d}" fill="none" stroke="${col}" stroke-opacity="${sel && !hi ? .25 : 1}" stroke-width="${hi ? .1 : .06}" style="stroke-dasharray:.22 .18"/><path d="${d}" fill="none" stroke="transparent" stroke-width=".6" data-act="wire" data-id="${w.id}" style="cursor:pointer"/>`;
    let best = 0, bi = 1; for (let i = 1; i < pts.length; i++) { const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (L > best) { best = L; bi = i; } }
    const mx = (pts[bi][0] + pts[bi - 1][0]) / 2, my = (pts[bi][1] + pts[bi - 1][1]) / 2, txt = `${w.awg}${/^\d|\//.test(w.awg) ? 'ga' : ''} · ${w.len}′`;
    svg += `<g class="sp wlab" data-x="${mx}" data-y="${my}"><g data-act="wire" data-id="${w.id}" style="cursor:pointer"><rect x="${mx - .55}" y="${my - .17}" width="1.1" height=".34" rx=".06" fill="#05080D" stroke="${col}" stroke-width=".02"/><text x="${mx}" y="${my + .09}" class="bw" style="fill:${col}">${txt}</text></g></g>`;
  });
  Object.entries(BAY_POS).forEach(([id, pos]) => {
    const c = D.comps[id]; if (!c || !on.has(c.layer)) return; const [x, y] = T(...pos);
    const col = LAYERS[c.layer][1], edge = !c.buy || id === 'entry' || id === 'truck' || id === 'display', p = partFor(id), bought = p && p.data.bought, r = .42;
    svg += `<g class="sp" data-x="${x}" data-y="${y}"><g data-act="comp" data-id="${id}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${r}" fill="#07121C" stroke="${col}" stroke-width=".05" ${edge ? 'stroke-dasharray=".12 .08"' : ''} style="filter:drop-shadow(0 0 .12px ${col})"/>${viG(c.icon, x, y, .48, col)}${bought ? `<circle cx="${x + .32}" cy="${y - .32}" r=".11" fill="#39FF88"/>` : ''}<text x="${x}" y="${y + r + .3}" class="bn">${esc(BAY_SHORT[id] || c.name)}</text><text x="${x}" y="${y + r + .58}" class="bd det">${esc(String(c.spec).split(' · ')[0])}</text></g></g>`;
  });
  return `<svg viewBox="${mapVB()}" data-def="${MAP_DEF[mapMode()]}" class="wiremap bay" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Equipment bay wiring">${svg}</svg>`;
}
function wiringSVG(D) {
  if (S.wz !== 'full') return baySVG(D);
  const on = S.layers || (S.layers = new Set(Object.keys(LAYERS)));
  const sel = S.selWire; const bay = S.wz !== 'full';
  // On a phone held upright the whole RV is turned on its side (rear at top, front cap at bottom); labels and icons are turned back upright.
  const P = portrait(), U = (x, y) => P ? ` transform="rotate(-90 ${x} ${y})"` : '';
  const upright = t => P ? t.replace(/<text x="([-\d.]+)" y="([-\d.]+)"/g, (m, x, y) => `${m}${U(x, y)}`) : t;
  let svg = upright(planBase());
  // equipment bay (below the bedroom floor)
  svg += upright(`<rect x="33.4" y="0.9" width="8.3" height="7" rx=".2" fill="rgba(255,200,61,.05)" stroke="#FFC83D" stroke-width=".08" stroke-dasharray=".35 .25"/><text x="${P ? 37.55 : 37.55}" y="0.7" class="fs" style="fill:#FFC83D;font-size:.55px">${P ? 'EQUIP. BAY' : 'EQUIPMENT BAY · FRONT BASEMENT (BELOW FLOOR)'}</text>`);
  if (on.has('pv')) svg += D.panelRects.map(([x, y, w, h], i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".12" fill="rgba(255,200,61,.12)" stroke="#FFC83D" stroke-width=".08" data-act="comp" data-id="panels" style="cursor:pointer"/><path d="M${x + w / 3} ${y}v${h}M${x + 2 * w / 3} ${y}v${h}M${x} ${y + h / 2}h${w}" stroke="#FFC83D" stroke-opacity=".35" stroke-width=".04"/>`).join('');
  D.wires.filter(w => on.has(w.layer)).forEach(w => {
    const col = LAYERS[w.layer][1], d = 'M' + w.pts.map(p => p.join(' ')).join(' L'), hi = sel && (sel === w.id || (D.wireItems.find(i => i.id === sel) || {}).runs?.includes(w.id));
    svg += `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${sel && !hi ? .15 : .25}" stroke-width="${hi ? .5 : .3}"/><path class="flow" d="${d}" fill="none" stroke="${col}" stroke-opacity="${sel && !hi ? .3 : 1}" stroke-width="${hi ? .2 : .1}" style="stroke-dasharray:.35 .3;filter:drop-shadow(0 0 .15px ${col})"/>`;
    svg += `<path d="${d}" fill="none" stroke="transparent" stroke-width="1" data-act="wire" data-id="${w.id}" style="cursor:pointer"/>`;
    if (!bay || w.pts.every(p => p[0] > 32)) { const m = w.pts[Math.floor(w.pts.length / 2)], p0 = w.pts[Math.max(0, Math.floor(w.pts.length / 2) - 1)]; const mx = (m[0] + p0[0]) / 2, my = (m[1] + p0[1]) / 2;
      if (w.len > 6 || bay) svg += `<g class="sp wlab" data-x="${mx}" data-y="${my}"><g data-act="wire" data-id="${w.id}"${U(mx, my)} style="cursor:pointer"><rect x="${mx - 1.1}" y="${my - .32}" width="2.2" height=".64" rx=".12" fill="#05080D" stroke="${col}" stroke-width=".04"/><text x="${mx}" y="${my + .17}" class="wl" style="fill:${col}">${w.awg}${/^\d|\//.test(w.awg) ? 'ga' : ''} · ${w.len}′</text></g></g>`; }
  });
  Object.entries(D.comps).filter(([, c]) => on.has(c.layer) || c.layer === 'dc48' && on.has('dc48')).forEach(([id, c]) => {
    if (id === 'panels') return;
    const col = LAYERS[c.layer][1], r = bay ? .5 : .62, owned = !c.buy, p = partFor(id), bought = p && p.data.bought;
    svg += `<g class="sp" data-x="${c.x}" data-y="${c.y}"><g data-act="comp" data-id="${id}"${U(c.x, c.y)} style="cursor:pointer"><circle cx="${c.x}" cy="${c.y}" r="${r}" fill="#07121C" stroke="${col}" stroke-width=".08" ${owned ? 'stroke-dasharray=".18 .12"' : ''} style="filter:drop-shadow(0 0 .2px ${col})"/>${viG(c.icon, c.x, c.y, r * 1.1, col)}${bought ? `<circle cx="${c.x + r * .75}" cy="${c.y - r * .75}" r=".2" fill="#39FF88"/>` : ''}<text x="${c.x}" y="${c.y + r + .45}" class="cl">${esc(BAY_SHORT[id] || c.name)}</text><text x="${c.x}" y="${c.y + r + .9}" class="cd det">${esc(String(c.spec).split(' · ')[0])}</text></g></g>`;
  });
  if (on.has('dc48')) svg += `<rect x="38.5" y="1.4" width="2.6" height="5.7" rx=".15" fill="none" stroke="#39FF88" stroke-opacity=".6" stroke-width=".06"/>` + Array.from({ length: Math.min(D.z.battModules, 10) }, (_, i) => `<rect x="${38.65 + (i % 2) * 1.25}" y="${1.55 + Math.floor(i / 2) * 1.1}" width="1.1" height=".9" rx=".08" fill="rgba(57,255,136,.08)" stroke="#39FF88" stroke-opacity=".35" stroke-width=".04" pointer-events="none"/>`).join('');
  return `<svg viewBox="${mapVB()}" data-def="${MAP_DEF[mapMode()]}" class="wiremap" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Wiring diagram">${P ? `<g transform="rotate(90)">${svg}</g>` : svg}</svg>`;
}

const BUILD = [
  ['batt', 'Mount the battery bank', 'Strap the batteries in the front of the equipment bay. Leave a few inches of air around them.', ['batt']],
  ['fuse', 'Build the safety chain', 'Battery positive to the main fuse, then the shutoff switch, then the positive bus bar. Battery negative goes through the shunt to the negative bus. Leave the shutoff OFF.', ['fuse', 'disc', 'shunt', 'bus']],
  ['wave', 'Install the inverter/charger', 'Mount it close to the batteries. Connect short, thick cables to the bus bars.', ['inverter']],
  ['plug', 'Re-route shore power', 'Have a licensed electrician run the 50 A inlet into the inverter and the inverter out to your breaker panel.', ['shore', 'panel']],
  ['ctrl', 'Feed the 12 V side', 'Install the 48→12 V converter and the small 12 V battery, then connect to the RV’s 12 V fuse panel. Unplug the old converter.', ['conv', 'buf', 'fuse12']],
  ['sun', 'Mount the panels', 'Mount the panels on the roof, then wire them in pairs. Seal every screw with self-leveling lap sealant.', ['panels']],
  ['wire', 'Bring solar down', 'Use the roof entry box, run the wire down the wardrobe wall to the solar breaker, then on to the charge controller.', ['entry', 'pvbrk', 'mppt']],
  ['truck', 'Add truck charging', 'Run a heavy cable from the truck battery to a plug at the pin box, then to the truck charger.', ['truck', 'dcdc']],
  ['gauge', 'Monitor and test', 'Mount the display. Turn on the shutoff and check every connection for heat after an hour of load.', ['display']],
];


// ---------- pinch / drag / wheel zoom for the wiring diagram ----------
const MAP_DEF = { bay: '-1.6 -0.8 16.2 10.4', bayP: '-0.8 -1.6 10.4 16.9', full: '-1.6 -2.6 45.6 17', fullP: '-14.4 -1.6 23 45.6' };
const mapMode = () => S.wz === 'full' ? (portrait() ? 'fullP' : 'full') : portrait() ? 'bayP' : 'bay';
const mapVB = () => (S.vb && S.vb[mapMode()]) || MAP_DEF[mapMode()];
let MAPDRAG = false;
function setVB(svg, vb) {
  const d = svg.dataset.def.split(' ').map(Number), minW = d[2] / 8, maxW = d[2] * 1.05;
  let [x, y, w, h] = vb; const k = Math.min(maxW, Math.max(minW, w)) / w; const cx = x + w / 2, cy = y + h / 2; w *= k; h *= k; x = cx - w / 2; y = cy - h / 2;
  // keep some of the drawing on screen
  x = Math.min(d[0] + d[2] - w * .2, Math.max(d[0] - w * .8, x)); y = Math.min(d[1] + d[3] - h * .2, Math.max(d[1] - h * .8, y));
  const out = [x, y, w, h].map(n => +n.toFixed(3)).join(' ');
  svg.setAttribute('viewBox', out); (S.vb = S.vb || {})[mapMode()] = out;
  const lvl = $('zoomlvl'); if (lvl) lvl.textContent = Math.round(d[2] / w * 100) + '%';
  spread(svg, d[2] / w);
}
// Zooming in moves parts apart faster than it enlarges them: each icon and label shrinks back toward its own center,
// so on screen they grow only gently (k^0.5) while the gaps between them grow fully (k). Result: things spread out and stay readable.
function spread(svg, k) { svg.classList.toggle('z2', k >= 1.5); svg.classList.toggle('z3', k >= 2.3); const sc = Math.pow(Math.max(1, k), -0.5); svg.querySelectorAll('.sp').forEach(g => { const x = g.dataset.x, y = g.dataset.y; g.setAttribute('transform', `translate(${x} ${y}) scale(${sc.toFixed(3)}) translate(${-x} ${-y})`); }); }
// Zoom around a screen point by factor f (>1 = zoom in).
function zoomAt(svg, f, clientX, clientY) {
  const r = svg.getBoundingClientRect(), [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  const s = Math.min(r.width / w, r.height / h), ox = (r.width - w * s) / 2, oy = (r.height - h * s) / 2;
  const px = x + (clientX - r.left - ox) / s, py = y + (clientY - r.top - oy) / s, nw = w / f, nh = h / f;
  setVB(svg, [px - (px - x) / f, py - (py - y) / f, nw, nh]);
}
function bindMap() {
  const svg = document.querySelector('.wiremap'); if (!svg || svg._bound) return; svg._bound = true;
  const pts = new Map(); let start = null;
  const snap = () => { const a = [...pts.values()]; const vb = svg.getAttribute('viewBox').split(' ').map(Number);
    return { vb, a: a.map(p => ({ ...p })), dist: a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0, mid: a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } : a[0] }; };
  svg.addEventListener('pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); start = snap(); MAPDRAG = false; if (pts.size > 1) svg.setPointerCapture?.(e.pointerId); });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !start) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = snap(), r = svg.getBoundingClientRect(), [x, y, w, h] = start.vb, s = Math.min(r.width / w, r.height / h);
    if (pts.size > 1 && start.dist) {
      const f = now.dist / start.dist; MAPDRAG = true;
      const ox = (r.width - w * s) / 2, oy = (r.height - h * s) / 2;
      const px = x + (start.mid.x - r.left - ox) / s, py = y + (start.mid.y - r.top - oy) / s;
      const nw = w / f, nh = h / f, dx = (now.mid.x - start.mid.x) / (s * f), dy = (now.mid.y - start.mid.y) / (s * f);
      setVB(svg, [px - (px - x) / f - dx, py - (py - y) / f - dy, nw, nh]);
    } else if (pts.size === 1) {
      const dx = now.mid.x - start.mid.x, dy = now.mid.y - start.mid.y;
      if (Math.hypot(dx, dy) > 6) MAPDRAG = true;
      if (MAPDRAG) setVB(svg, [x - dx / s, y - dy / s, w, h]);
    }
  });
  const end = e => { pts.delete(e.pointerId); start = pts.size ? snap() : null; };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(svg, e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener('dblclick', e => { zoomAt(svg, 1.8, e.clientX, e.clientY); });
  // a drag or pinch should not count as a tap on whatever is under the finger
  svg.addEventListener('click', e => { if (MAPDRAG) { e.stopPropagation(); e.preventDefault(); MAPDRAG = false; } }, true);
  const [, , w0] = MAP_DEF[mapMode()].split(' ').map(Number), [, , w1] = svg.getAttribute('viewBox').split(' ').map(Number);
  const lvl = $('zoomlvl'); if (lvl) lvl.textContent = Math.round(w0 / w1 * 100) + '%';
  spread(svg, w0 / w1);
}

function wiringView() {
  const D = design(); const on = S.layers || (S.layers = new Set(Object.keys(LAYERS)));
  const items = buyables(D);
  const planned = items.reduce((s, it) => { const p = partFor(it.id); return s + (p ? num(p.data.price) * num(p.data.qty || 1) : 0); }, 0);
  const priced = items.filter(it => { const p = partFor(it.id); return p && num(p.data.price); }).length;
  return head('How it connects', 'Wiring', `<button class="btn ghost sm" data-act="wz">${S.wz !== 'full' ? 'Whole RV' : 'Equipment bay'}</button>`) +
    `<div class="chips" style="margin-top:12px">${Object.entries(LAYERS).map(([k, [n, col]]) => `<button class="chip lay ${on.has(k) ? 'on' : ''}" data-act="layer" data-v="${k}" style="--lc:${col}"><i></i>${n}</button>`).join('')}</div>
    <div class="card mapcard${S.mapFS ? ' fs' : ''}"><div class="mapwrap">${wiringSVG(D)}<div class="zoombar"><button class="zb" data-act="zoom" data-v="in" aria-label="Zoom in">+</button><span id="zoomlvl" class="zl">100%</span><button class="zb" data-act="zoom" data-v="out" aria-label="Zoom out">−</button><button class="zb" data-act="zoom" data-v="reset" aria-label="Reset zoom">⟲</button><button class="zb" data-act="mapfs" aria-label="Full screen">${S.mapFS ? '✕' : '⛶'}</button></div></div>
      <div class="legend2" style="margin:8px 2px 0"><span>Pinch to zoom · drag to move · tap a part or wire</span><span>◌ dashed = already in your RV</span><span>Labels: wire size · length</span>${S.wz !== 'full' ? '<span>Tap “Whole RV” to see the roof solar run</span>' : ''}</div></div>
    <h2>Materials · ${items.length} items</h2>
    <div class="kpis"><div><b>${priced}/${items.length}</b><span>priced</span></div><div><b>${planned ? money(planned) : '—'}</b><span>planned cost</span></div></div>
    <div class="card hogs" style="margin-top:10px">${items.map(it => { const p = partFor(it.id); const col = LAYERS[it.layer][1];
      return `<div class="mat" data-act="comp" data-id="${it.id}"><span class="micon" style="color:${col};border-color:${col}">${vi(it.icon, 20)}</span><div class="ti">${esc(it.name)}<div class="sub">${esc(it.spec)}</div></div><div class="mval">${p && p.data.bought ? '<b class="okc">✓ bought</b>' : p && num(p.data.price) ? money(num(p.data.price) * num(p.data.qty || 1)) : p && p.data.url ? '<span class="dim">linked</span>' : '<span class="dim">+ link</span>'}</div></div>`; }).join('')}</div>
    <h2>Build steps</h2>
    <div class="card">${BUILD.map(([icon, t, d, ids], i) => `<div class="bstep"><span class="bnum">${i + 1}</span><div><b>${vi(icon, 16)} ${t}</b><p>${d}</p><div class="chips2">${ids.map(id => `<span class="mini" data-act="comp" data-id="${id}">${esc(D.comps[id].name)}</span>`).join('')}</div></div></div>`).join('')}</div>
    <div class="card warnbox"><b>Safety first.</b> 48 V and lithium are safe when fused correctly and dangerous when they're not. Have an RV electrician check your work before you turn on the shutoff, and hire one for the 120 V shore power wiring.</div>`;
}

function openComp(id) {
  const D = design(); const it = buyables(D).find(x => x.id === id) || (D.comps[id] && { id, ...D.comps[id] }); if (!it) return;
  const col = LAYERS[it.layer][1]; const p = partFor(id); const pd = p ? p.data : {};
  const wires = D.wires.filter(w => w.from === id || w.to === id || (it.runs || []).includes(w.id));
  S.selWire = it.isWire ? id : null;
  openSheet(`<div class="sheethead"><span style="display:flex;align-items:center;gap:10px"><span class="micon" style="color:${col};border-color:${col}">${vi(it.icon, 22)}</span><b>${esc(it.name)}</b></span><button type="button" class="btn ghost sm" data-act="closecomp">Back to diagram</button></div>
    <div class="qa"><div><span>${vi('bulb', 14)} What it is</span><p>${esc(it.what)}</p></div><div><span>${vi('bolt', 14)} What it does</span><p>${esc(it.does)}</p></div><div><span>${vi('gauge', 14)} Why you need it</span><p>${esc(it.why)}</p></div><div><span>${vi('house', 14)} Where it goes</span><p>${esc(it.where)}</p></div></div>
    <div class="chips2" style="margin:10px 0"><span class="mini">${esc(it.spec)}</span>${it.tip ? `<span class="mini" data-act="explain" data-k="${it.tip}">? ${esc(GLOSS[it.tip][0])}</span>` : ''}</div>
    ${wires.length ? `<h2>Connections</h2><div class="card flush">${wires.map(w => `<div class="row"><span style="width:10px;height:10px;border-radius:2px;background:${LAYERS[w.layer][1]};flex:none"></span><div class="ti" style="font-size:14px">${esc(w.label)}</div><div class="num">${w.awg}${/^\d|\//.test(w.awg) ? ' AWG' : ''} · ${w.len} ft</div></div>`).join('')}</div>` : ''}
    ${it.buy ? `<h2>Track this part</h2><form id="partForm" data-id="${id}">
      <label>Product link<input id="p_url" type="url" inputmode="url" placeholder="Paste a link from Amazon, a store, etc." value="${esc(pd.url)}"></label>
      ${pd.url ? `<p class="small" style="margin:-6px 0 12px"><a href="${esc(pd.url)}" target="_blank" rel="noopener">Open link ↗</a></p>` : ''}
      <div class="two"><label>Price each ($)<input id="p_price" inputmode="decimal" value="${esc(pd.price)}"></label><label>How many<input id="p_qty" inputmode="numeric" value="${esc(pd.qty || it.qty || 1)}"></label></div>
      <label class="toggle"><input type="checkbox" id="p_bought"${pd.bought ? ' checked' : ''}> Bought it</label>
      <label>What I actually paid ($, total)<input id="p_paid" inputmode="decimal" value="${esc(pd.paid)}"></label>
      <button class="btn full">Save</button></form>
      <p class="small dim" style="margin:8px 2px 0">For now, type the price from the listing. Pulling it in automatically from the link comes with the Costs step.</p>` : `<p class="small muted">You already have this. Nothing to buy.</p>`}`);
  render(); // highlight wires behind the sheet
}
function savePart(form) {
  const id = form.dataset.id; const v = k => $(k).value.trim(); const p = partFor(id);
  const data = { comp: id, url: v('p_url'), price: num(v('p_price')), qty: num(v('p_qty')) || 1, bought: $('p_bought').checked, paid: num(v('p_paid')) };
  const D = design(); const it = buyables(D).find(x => x.id === id);
  if (p) upd(p.id, { title: it ? it.name : p.title, data }); else add('part', it ? it.name : id, data);
  toast('Saved'); S.selWire = null; closeSheet(); render();
}

const VIEWS = {
  home: homeView, rig: rigView, loads: loadsView, system: systemView, learn: learnView,
  wiring: wiringView,
  costs: costsView,
  settings: () => head('Settings', 'Account', `<button class="btn ghost sm" data-act="tab" data-v="home">Done</button>`) +
    `<div class="card flush"><div class="row"><div class="ti">Signed in as<div class="sub">${esc(S.user ? S.user.email : 'This device only')}</div></div>${sb ? '<button class="btn ghost sm" data-act="signout">Sign out</button>' : ''}</div>
     <div class="row"><div class="ti">Version<div class="sub">${esc(BP.version)} · ${ENV === 'test' ? 'test data' : 'live data'}</div></div></div></div>`,
};

// ---------- device form ----------
function openSheet(html) { const sh = $('sheet'); sh.innerHTML = `<div class="scrim" data-act="closesheet"></div><div class="panel">${html}</div>`; sh.hidden = false; }
function closeSheet() { const sh = $('sheet'); sh.hidden = true; sh.innerHTML = ''; }
function openLoadForm(id) {
  const l = id ? S.items.get(id) : null; const d = l ? l.data : { qty: 1, duty: 100, v: 'ac', cat: 'Other' };
  openSheet(`<form id="loadForm" data-id="${l ? l.id : ''}">
    <div class="sheethead"><b>${l ? 'Edit device' : 'Add a device'}</b><button type="button" class="btn ghost sm" data-act="closesheet">Cancel</button></div>
    <label>Name<input id="l_name" value="${esc(l ? l.title : '')}" placeholder="e.g. Air fryer" required></label>
    <div class="two"><label>Group<select id="l_cat">${CATS.map(c => `<option${c === d.cat ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>Plugs into<select id="l_v"><option value="ac"${d.v === 'ac' ? ' selected' : ''}>A wall outlet (120 volt)</option><option value="dc"${d.v !== 'ac' ? ' selected' : ''}>The RV’s 12 volt system</option></select></label></div>
    <div class="two"><label>Watts (from the label) ${tip('watt')}<input id="l_w" inputmode="decimal" value="${esc(d.w)}" placeholder="On the label"></label><label>How many<input id="l_qty" inputmode="numeric" value="${esc(d.qty || 1)}"></label></div>
    <div class="two"><label>Hours on per day<input id="l_h" inputmode="decimal" value="${esc(d.h)}"></label><label>% of time actually running ${tip('duty')}<input id="l_duty" inputmode="decimal" value="${esc(d.duty ?? 100)}"></label></div>
    <p class="small dim" style="margin:-4px 0 12px">Label only shows amps? Multiply amps by 120 for wall-outlet items, or by 12 for 12 volt items. Not sure? Search the model name plus \"watts\". Fridges and ACs switch on and off by themselves, so use 40 to 60%. Everything else is 100%.</p>
    <label class="toggle"><input type="checkbox" id="l_peak"${d.peak ? ' checked' : ''}> Often on at the same time as other big things, like the fridge or AC (helps size the inverter)</label>
    <label>Notes<textarea id="l_note" rows="2">${esc(d.note)}</textarea></label>
    <button class="btn full">${l ? 'Save' : 'Add device'}</button>
    ${l ? `<button type="button" class="btn ghost full" style="margin-top:10px;color:var(--bad)" data-act="loaddel" data-id="${l.id}">Remove this device</button>` : ''}
  </form>`);
}
function saveLoad(form) {
  const v = k => $(k).value.trim(); const id = form.dataset.id;
  const data = { cat: v('l_cat'), v: v('l_v'), w: num(v('l_w')), qty: num(v('l_qty')) || 1, h: num(v('l_h')), duty: Math.min(100, num(v('l_duty')) || 100), peak: $('l_peak').checked, note: v('l_note') };
  closeSheet();
  if (id) upd(id, { title: v('l_name'), data }); else add('load', v('l_name'), { ...data, src: 'mine' });
}

function loginView() {
  const up = S.authMode === 'up', np = S.authMode === 'newpass';
  if (np) return `<div class="login">${head('Boondock Power', 'New password')}<form id="newPassForm" class="card" style="margin-top:16px"><label>New password<input id="npass" type="password" autocomplete="new-password" minlength="6" required></label><button class="btn full">Save password</button></form></div>`;
  return `<div class="login">${head('Boondock Power', up ? 'Create account' : 'Sign in')}
    <p class="muted small">Use the same email and password as Road Ready.</p>
    <form id="loginForm" class="card"><label>Email<input id="lemail" type="email" autocomplete="email" required></label>
    <label>Password<input id="lpass" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="6" required></label>
    <button class="btn full">${up ? 'Create account' : 'Sign in'}</button></form>
    <p class="small muted" style="text-align:center">${up ? '<a href="#" data-act="authmode" data-v="in">I already have an account</a>' : '<a href="#" data-act="authmode" data-v="up">Create an account</a> · <a href="#" data-act="forgot">Forgot password</a>'}</p></div>`;
}
const notMemberView = () => `<div class="login">${head('Boondock Power', 'Almost there')}<div class="card"><p>You're signed in as ${esc(S.user.email)}, but this account hasn't joined your household yet.</p><p class="muted small">Open Road Ready, join with your household code, then come back here and reload.</p><button class="btn ghost full" data-act="signout">Sign out</button></div></div>`;

function render() {
  const app = $('app');
  if (!S.ready) { app.innerHTML = '<div class="wrap muted" style="padding-top:30vh;text-align:center">Loading…</div>'; return; }
  const gated = sb && (!S.user || !S.member || S.authMode === 'newpass');
  $('tabs').classList.toggle('hide', !!gated);
  if (sb && (!S.user || S.authMode === 'newpass')) { app.innerHTML = `<div class="wrap">${loginView()}</div>`; return; }
  if (gated) { app.innerHTML = `<div class="wrap">${notMemberView()}</div>`; return; }
  const v = S.view || S.tab;
  app.innerHTML = `<div class="wrap">${(VIEWS[v] || VIEWS.home)()}</div>`;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === S.tab && !S.view));
  bindMap();
}

let toastT;
function toast(msg) { let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return; const d = t.dataset;
  if (t.tagName === 'A') e.preventDefault();
  switch (d.act) {
    case 'tab': S.tab = d.v; S.view = null; lsSet('bp-tab', d.v); render(); $('app').scrollTop = 0; break;
    case 'settings': S.view = 'settings'; render(); break;
    case 'comp': openComp(d.id); return;
    case 'wire': { const D = design(); const w = D.wires.find(x => x.id === d.id); if (!w) return; const gi = D.wireItems.find(i => i.runs.includes(w.id)); if (gi) openComp(gi.id); return; }
    case 'closecomp': S.selWire = null; closeSheet(); render(); break;
    case 'layer': { const L = S.layers || (S.layers = new Set(Object.keys(LAYERS))); L.has(d.v) ? L.delete(d.v) : L.add(d.v); render(); break; }
    case 'wz': S.wz = S.wz !== 'full' ? 'full' : 'bay'; render(); break;
    case 'mapfs': S.mapFS = !S.mapFS; if (S.vb) delete S.vb[mapMode()]; render(); break;
    case 'zoom': { const svg = document.querySelector('.wiremap'); if (!svg) break; if (d.v === 'reset') { if (S.vb) delete S.vb[mapMode()]; render(); break; } const r = svg.getBoundingClientRect(); zoomAt(svg, d.v === 'in' ? 1.5 : 1 / 1.5, r.left + r.width / 2, r.top + r.height / 2); break; }
    case 'opencat': S.openCat = S.openCat === d.v ? null : d.v; render(); break;
    case 'learn': S.view = 'learn'; render(); $('app').scrollTop = 0; break;
    case 'explain': e.stopPropagation(); openExplain(d.k); return;
    case 'closesheet': S.selWire = null; closeSheet(); render(); break;
    case 'loadform': openLoadForm(d.id); break;
    case 'loaddel': { const l = S.items.get(d.id); closeSheet(); if (l) { delMany([l.id]); toast(`${l.title} removed`); } break; }
    case 'clearsamples': { const ids = byKind('load').filter(l => l.data.src === 'sample').map(l => l.id); if (confirm(`Remove all ${ids.length} sample devices?`)) delMany(ids); break; }
    case 'season': { const s = byKind('settings')[0]; if (s) upd(s.id, { data: { season: d.v } }); break; }
    case 'signout': if (sb) sb.auth.signOut(); break;
    case 'authmode': S.authMode = d.v; render(); break;
    case 'forgot': { const em = ($('lemail') || {}).value; if (!em || !em.includes('@')) return toast('Type your email first'); sb.auth.resetPasswordForEmail(em.trim(), { redirectTo: location.origin + location.pathname }).then(({ error }) => toast(error ? error.message : 'Check your email for a reset link')); break; }
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'loadForm') return saveLoad(e.target);
  if (e.target.id === 'partForm') return savePart(e.target);
  if (e.target.id === 'setForm') { const s = byKind('settings')[0]; const v = k => num($(k).value); if (s) upd(s.id, { data: { tripDays: v('s_trip') || 5, reserveDays: v('s_res') || 1.5, roofMaxW: v('s_roof') || 2400, panelW: v('s_panel') || 400 } }); toast('Settings saved'); return; }
  if (e.target.id === 'loginForm') {
    const email = $('lemail').value.trim(), password = $('lpass').value;
    if (S.authMode === 'up') {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) return toast(error.message);
      if (!data.session) { S.authMode = 'in'; render(); return toast('Check your email to confirm, then sign in here.'); }
      return afterLogin(data.session);
    }
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return toast(error.message); await afterLogin(data.session);
  }
  if (e.target.id === 'newPassForm') {
    const { error } = await sb.auth.updateUser({ password: $('npass').value });
    if (error) return toast(error.message);
    S.authMode = 'in'; toast('Password saved'); const { data } = await sb.auth.getSession(); if (data.session) await afterLogin(data.session); else render();
  }
});
async function afterLogin(session) {
  S.user = session.user;
  const { data } = await sb.rpc('bp_is_member'); S.member = !!data;
  if (S.member) await loadAll(); else { S.ready = true; render(); }
}
function fitTop() {
  const pr = document.createElement('div'); pr.style.cssText = 'position:fixed;top:0;left:0;padding-top:env(safe-area-inset-top)'; document.body.appendChild(pr);
  const envTop = pr.getBoundingClientRect().height; pr.remove();
  document.documentElement.style.setProperty('--top', envTop + 'px');
}

// ---------- boot ----------
if (ENV === 'test') document.body.classList.add('test');
fitTop(); addEventListener('resize', fitTop);
$('tabs').innerHTML = TABS.map(([k, l]) => `<button data-act="tab" data-v="${k}">${ic(k, 22)}${l}</button>`).join('');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
render();
(async () => {
  if (sb) {
    sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'PASSWORD_RECOVERY') { S.user = session && session.user; S.member = false; S.authMode = 'newpass'; S.ready = true; render(); return; }
      if (ev === 'SIGNED_OUT') { S.user = null; S.member = false; S.items.clear(); if (chan) { sb.removeChannel(chan); chan = null; } S.ready = true; render(); }
    });
    const { data } = await sb.auth.getSession();
    if (data.session) await afterLogin(data.session); else { S.ready = true; render(); }
  } else await loadAll();
})();
