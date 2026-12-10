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
const S = { ready: false, user: null, member: false, tab: lsGet('bp-tab') || 'home', items: new Map(), authMode: 'in', view: null };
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
  ['Living room AC (15,000 BTU)', 'Climate', 'built', { w: 1500, h: 16, duty: 55, v: 'ac', peak: true, note: 'Day while working + overnight. Cycles on and off, so about half the time it is drawing.' }],
  ['Bedroom AC (15,000 BTU)', 'Climate', 'built', { w: 1500, h: 4, duty: 50, v: 'ac', note: 'Evenings only. Running both ACs off-grid is rarely realistic.' }],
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

// ---------- rings (same style as 75 Hard) ----------
const RCOL = { energy: '#FFC83D', days: '#39FF88', inverter: '#00E5FF', budget: '#FF5FD2' };
const lite = (hex, a) => { const n = parseInt(hex.slice(1), 16), m = x => Math.round(x + (255 - x) * a); return `rgb(${m(n >> 16)},${m(n >> 8 & 255)},${m(n & 255)})`; };
function ringData(z) {
  const daysTxt = z.daysOff === Infinity ? 'as long as you want' : z.daysOff.toFixed(1) + ' days';
  return [
    ['energy', 'Sun keeps up', Math.min(1, z.harvestWh / z.useWh), `Sun refills ${kwh(z.harvestWh)} of the ${kwh(z.useWh)} you use a day`, 'kwh'],
    ['days', 'Days off-grid', z.daysOff === Infinity ? 1 : Math.min(1, z.daysOff / num(z.st.tripDays)), `Batteries last ${daysTxt} (goal ${num(z.st.tripDays)})`, 'battery'],
    ['inverter', 'Inverter can handle it', z.peakW ? Math.min(1, z.invW / z.peakW) : 1, `Handles ${watts(z.invW)}, you might use ${watts(z.peakW)} at once`, 'inverter'],
    ['budget', 'Bought', z.planned ? Math.min(1, z.spent / z.planned) : 0, z.parts ? `${money(z.spent)} spent of ${money(z.planned)} planned` : 'No parts added yet', ''],
  ];
}
function rings(z, size = 220) {
  const rows = ringData(z), stroke = Math.round(size / 13), step = stroke + 4, c0 = size / 2;
  const defs = rows.map(([k]) => `<linearGradient id="g-${k}-${size}" gradientUnits="userSpaceOnUse" x1="0" y1="${size}" x2="${size}" y2="0"><stop offset="0" stop-color="${RCOL[k]}"/><stop offset="1" stop-color="${lite(RCOL[k], .35)}"/></linearGradient>`).join('');
  const svg = rows.map(([k, , f], i) => {
    const r = (size - stroke) / 2 - i * step, c = 2 * Math.PI * r;
    return `<circle cx="${c0}" cy="${c0}" r="${r}" fill="none" stroke="${RCOL[k]}" stroke-opacity=".16" stroke-width="${stroke}"/>` +
      `<circle class="arc" style="filter:drop-shadow(0 0 3px ${RCOL[k]}) drop-shadow(0 0 8px ${RCOL[k]});transition-delay:${i * 120}ms" data-f="${Math.max(f, .001)}" data-c="${c}" cx="${c0}" cy="${c0}" r="${r}" fill="none" stroke="url(#g-${k}-${size})" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}"/>`;
  }).join('');
  const legend = rows.map(([k, name, f, txt, g]) => `<div class="lg"><i style="background:${RCOL[k]}"></i><div><b>${name}${g ? tip(g) : ''}</b><span>${txt}</span></div><em class="${f >= 1 ? 'ok' : k === 'budget' ? '' : 'warn'}">${Math.round(f * 100)}%</em></div>`).join('');
  return `<div class="ringrow"><span class="ringwrap" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" style="transform:rotate(-90deg)"><defs>${defs}</defs>${svg}</svg><span class="mid"><b>${rows.filter(r => r[2] >= 1).length}/4</b><span>closed</span></span></span><div class="lgcol">${legend}</div></div>`;
}
function animateArcs() { requestAnimationFrame(() => document.querySelectorAll('.arc').forEach(el => { el.style.strokeDashoffset = el.dataset.c * (1 - el.dataset.f); })); }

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
const DONE_STEPS = 2;

function homeView() {
  const z = sizing();
  return head('Vengeance 39B12', `Boondock Power${ENV === 'test' ? '<span class="badge">Test</span>' : ''}`, `<button class="btn ghost sm" data-act="settings" aria-label="Settings">${ic('gear', 18)}</button>`) +
    `<div class="card" style="margin-top:14px">${rings(z, innerWidth < 420 ? 150 : 200)}
      <p class="small muted" style="margin:14px 0 0">The goal is to close all four rings. That means the sun refills what you use, the batteries last your whole trip, the inverter can handle everything at once, and every part is bought. For now these are planning numbers. Once the system is installed, we can hook up real battery readings.</p></div>
    <button class="btn ghost full" data-act="learn" style="margin-bottom:12px">New to electrical? Learn the lingo</button>
    <h2>Build plan</h2>
    <div class="card" style="display:flex;flex-direction:column;gap:14px">${STEPS.map(([t, d], i) => `<div class="step"><span class="dot ${i < DONE_STEPS ? 'on' : i === DONE_STEPS ? 'now' : ''}">${i < DONE_STEPS ? '✓' : i + 1}</span><div><b>${t}</b><div class="small muted">${d}</div></div></div>`).join('')}</div>`;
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
  const groups = CATS.map(c => [c, loads.filter(l => (CATS.includes(l.data.cat) ? l.data.cat : 'Other') === c)]).filter(g => g[1].length);
  const hrs = h => h === 0 ? 'off' : h < 1 ? Math.round(h * 60) + ' min a day' : `${num(h)} hr${h === 1 ? '' : 's'} a day`;
  const row = l => { const wh = loadWh(l); const q = num(l.data.qty || 1); const duty = num(l.data.duty ?? 100);
    return `<div class="row" data-act="loadform" data-id="${l.id}"><div class="ti">${esc(l.title)}${l.data.src === 'sample' ? '<span class="tag">sample</span>' : ''}<div class="sub">${q > 1 ? q + ' of them · ' : ''}pulls ${watts(num(l.data.w))} · on ${hrs(num(l.data.h))}${duty < 100 ? ` · runs ${duty}% of that` : ''} · ${l.data.v === 'ac' ? 'wall outlet' : '12 volt'}</div></div><div class="num ${wh ? '' : 'dim'}">${wh >= 1000 ? kwh(wh) : Math.round(wh) + ' Wh'}</div></div>`; };
  return head('What uses power', 'Devices', `<button class="btn sm" data-act="loadform">+ Add</button>`) +
    `<div class="stats" style="margin-top:14px"><div class="stat"><b>${kwh(z.useWh)}</b><span>used per day ${tip('kwh')}</span></div><div class="stat"><b>${kwh(z.acWh)}</b><span>wall-outlet things ${tip('v120')}</span></div><div class="stat"><b>${kwh(z.dcWh)}</b><span>12 volt things ${tip('v12')}</span></div><div class="stat"><b>${watts(z.peakW)}</b><span>on at the same time ${tip('peak')}</span></div></div>
    <p class="small muted" style="margin:12px 2px 0">This is everything that uses electricity and how much it adds up to in a day. The number on the right of each item is its daily use. Tap any item to change it.</p>` +
    groups.map(([c, ls]) => `<h2>${c} <span class="dim">${kwh(ls.reduce((s, l) => s + loadWh(l), 0))}</span></h2><div class="card flush">${ls.map(row).join('')}</div>`).join('') +
    `<p class="small muted" style="margin:16px 4px">Daily numbers are a weekly average. They include the ${INV_IDLE_W} watts the inverter uses just by being on, plus about 10% lost turning battery power into wall-outlet power. Items tagged "sample" are typical gear we guessed at. Edit or remove them.</p>` +
    (samples.length ? `<button class="btn ghost full" data-act="clearsamples">Remove all ${samples.length} sample items</button>` : '');
}

function systemView() {
  const z = sizing(); const st = z.st;
  const chip = (k, [label, h]) => `<button class="chip ${st.season === k ? 'on' : ''}" data-act="season" data-v="${k}">${label} · ${h} sun hrs</button>`;
  const line = (k, v, sub = '', g = '') => `<div class="row"><div class="ti">${k}${g ? tip(g) : ''}${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="num" style="text-align:right">${v}</div></div>`;
  return head('What to buy (first draft)', 'System') +
    `<p class="small muted" style="margin:10px 2px 12px">Based on your devices, this is roughly the gear you need. Pick a season, because winter has less sun, so it needs more. Tap any <span class="tip" style="pointer-events:none">?</span> to learn what a part does.</p>
    <div class="chips">${Object.entries(SEASONS).map(e => chip(...e)).join('')}</div>
    <div class="card flush">
      ${line('Batteries', kwh(z.battWh), `Stores power for night and cloudy days. ${z.battModules} lithium batteries on a 48 volt system, about ${z.battModules * 95} lb total. Enough for ${st.reserveDays} days with no sun.`, 'battery')}
      ${line('Solar panels', watts(z.solarW), `Refills the batteries from the sun. ${z.panels} roof panels at ${z.panelW} watts each${z.roofLimited ? ', which is as many as the roof fits' : ''}.`, 'solar')}
      ${line('Charge controller', `${z.mpptA} amp`, 'Sits between the panels and the batteries and charges them safely.', 'controller')}
      ${line('Inverter / charger', watts(z.invW), `Turns battery power into wall-outlet power. Sized for the ${watts(z.peakW)} you might run at once, plus a cushion. It also charges the batteries at campgrounds.`, 'inverter')}
      ${line('Truck charger', 'DC-DC', 'Charges the RV batteries from the truck while you drive.', 'dcdc')}
    </div>
    <h2>A typical day</h2>
    <div class="card flush">
      ${line('You use', kwh(z.useWh), 'Everything on the Devices tab added up', 'kwh')}
      ${line('The sun puts back', kwh(z.harvestWh), `${z.sun} hours of strong sun, minus about 25% real-world losses`, 'sunhours')}
      ${line(z.netWh > 0 ? 'Batteries go down by' : 'Extra the sun makes', kwh(Math.abs(z.netWh)), z.netWh > 0 ? 'Each day the sun can’t fully keep up' : 'The sun more than keeps up')}
      ${line('Days before you need to recharge', z.daysOff === Infinity ? 'No limit' : z.daysOff.toFixed(1), `Your goal: ${num(st.tripDays)} days. Using less power, driving, or a campground night all buy more days.`)}
    </div>
    <h2>Your settings</h2>
    <form id="setForm" class="card">
      <div class="two"><label>Days you want to stay off-grid<input id="s_trip" inputmode="decimal" value="${esc(st.tripDays)}"></label><label>Days of no-sun backup ${tip('reserve')}<input id="s_res" inputmode="decimal" value="${esc(st.reserveDays)}"></label></div>
      <div class="two"><label>Max solar the roof fits (watts)<input id="s_roof" inputmode="numeric" value="${esc(st.roofMaxW)}"></label><label>Watts per panel<input id="s_panel" inputmode="numeric" value="${esc(st.panelW)}"></label></div>
      <button class="btn full">Save</button>
    </form>
    <p class="small muted" style="margin:10px 4px">For reference, most families boondock 3 to 7 days at a time. Fresh water and full tanks usually end the trip before power does. Exact brands, wires and fuses come in the next steps.</p>`;
}

const VIEWS = {
  home: homeView, rig: rigView, loads: loadsView, system: systemView, learn: learnView,
  wiring: () => head('How it connects', 'Wiring') + soon('Coming in step 4', 'The full buildout drawn on your floor plan: equipment locations, wire runs, gauges, fuses and breakers.'),
  costs: () => head('Money', 'Costs') + soon('Coming in step 5', 'Paste a product link to plan a purchase, then log what you paid.'),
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
  animateArcs();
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
    case 'learn': S.view = 'learn'; render(); $('app').scrollTop = 0; break;
    case 'explain': e.stopPropagation(); openExplain(d.k); return;
    case 'closesheet': closeSheet(); break;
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
