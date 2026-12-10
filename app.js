// Boondock Power: plan the off-grid electrical system for our fifth wheel.
// One shared list of "items" (rig, devices, system settings, parts, wiring runs) synced through Supabase.
'use strict';
const BP = Object.assign({ env: 'test', backend: 'local', version: '' }, window.BP || {});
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
  S.ready = true; render();
}
async function add(kind, title, data = {}) {
  const it = { id: uid(), env: ENV, kind, title, data, position: Date.now() };
  S.items.set(it.id, it); render();
  if (sb) { const { error } = await sb.from('bp_items').insert(it); if (error) toast('Not saved: ' + error.message); } else saveLocal();
  return it;
}
async function upd(id, patch) {
  const it = S.items.get(id); if (!it) return;
  const next = { ...it, ...patch, data: { ...it.data, ...(patch.data || {}) } }; S.items.set(id, next); render();
  if (sb) { const { error } = await sb.from('bp_items').update({ title: next.title, data: next.data, position: next.position }).eq('id', id); if (error) toast('Not saved: ' + error.message); } else saveLocal();
}
async function del(id) {
  S.items.delete(id); render();
  if (sb) { const { error } = await sb.from('bp_items').delete().eq('id', id); if (error) toast('Not deleted: ' + error.message); } else saveLocal();
}
let chan = null;
function subscribe() {
  if (!sb || chan) return;
  chan = sb.channel('bp-' + ENV).on('postgres_changes', { event: '*', schema: 'public', table: 'bp_items', filter: 'env=eq.' + ENV }, p => {
    if (p.eventType === 'DELETE') S.items.delete(p.old.id); else S.items.set(p.new.id, p.new);
    clearTimeout(subscribe._t); subscribe._t = setTimeout(() => { if (!document.activeElement || !document.activeElement.matches('input,textarea,select')) render(); }, 250);
  }).subscribe();
}

// ---------- the build plan ----------
const STEPS = [
  ['App set up', 'Installed on iPhone and iPad, synced through Supabase.'],
  ['Rig and devices', 'Floor plan, specs, and every device with its watts and hours per day.'],
  ['Size the system', 'Batteries, solar, charge controller, inverter, shore charger, DC-DC charger.'],
  ['Wiring diagram', 'Where each part lives in the fifth wheel, wire runs, gauges and fuses.'],
  ['Cost planner', 'Paste product links, compare planned against what we actually paid.'],
];
const DONE_STEPS = 1;

// ---------- views ----------
const TABS = [['home', 'Home'], ['rig', 'Rig'], ['loads', 'Devices'], ['system', 'System'], ['wiring', 'Wiring'], ['costs', 'Costs']];
const head = (eyebrow, title, right = '') => `<div class="top"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div>${right}</div>`;
const soon = (title, body) => `<div class="soon"><b>${title}</b>${body}</div>`;

function homeView() {
  const loads = byKind('load'); const parts = byKind('part');
  const wh = loads.reduce((s, l) => s + num(l.data.watts) * num(l.data.qty || 1) * num(l.data.hours), 0);
  const planned = parts.reduce((s, p) => s + num(p.data.price) * num(p.data.qty || 1), 0);
  const spent = parts.reduce((s, p) => s + num(p.data.paid), 0);
  return head('Off-grid build', `Boondock Power${ENV === 'test' ? '<span class="badge">Test</span>' : ''}`, `<button class="btn ghost sm" data-act="settings" aria-label="Settings">${ic('gear', 18)}</button>`) +
    `<div class="stats" style="margin-top:14px">
      <div class="stat"><b>${loads.length}</b><span>devices</span></div>
      <div class="stat"><b>${(wh / 1000).toFixed(1)} kWh</b><span>per day</span></div>
      <div class="stat"><b>${money(planned)}</b><span>planned</span></div>
      <div class="stat"><b>${money(spent)}</b><span>spent</span></div>
    </div>
    <h2>Build plan</h2>
    <div class="card" style="display:flex;flex-direction:column;gap:14px">${STEPS.map(([t, d], i) => `<div class="step"><span class="dot ${i < DONE_STEPS ? 'on' : i === DONE_STEPS ? 'now' : ''}">${i < DONE_STEPS ? '✓' : i + 1}</span><div><b>${t}</b><div class="small muted">${d}</div></div></div>`).join('')}</div>`;
}
const VIEWS = {
  home: homeView,
  rig: () => head('Your fifth wheel', 'Rig') + soon('Coming in step 2', 'Upload the floor plan and spec sheet, and record compartment sizes and where the stock converter and breaker panel sit.'),
  loads: () => head('What uses power', 'Devices') + soon('Coming in step 2', 'Every device with its watts, volts or amps and hours per day, prefilled with typical values for you to correct.'),
  system: () => head('What to buy', 'System') + soon('Coming in step 3', 'Battery bank, solar watts, charge controller, inverter, shore charger and DC-DC charger, sized from your devices.'),
  wiring: () => head('How it connects', 'Wiring') + soon('Coming in step 4', 'The full buildout drawn on your floor plan: equipment locations, wire runs, gauges, fuses and breakers.'),
  costs: () => head('Money', 'Costs') + soon('Coming in step 5', 'Paste a product link to plan a purchase, then log what you paid.'),
  settings: () => head('Settings', 'Account', `<button class="btn ghost sm" data-act="tab" data-v="home">Done</button>`) +
    `<div class="card flush"><div class="row"><div class="ti">Signed in as<div class="sub">${esc(S.user ? S.user.email : 'This device only')}</div></div>${sb ? '<button class="btn ghost sm" data-act="signout">Sign out</button>' : ''}</div>
     <div class="row"><div class="ti">Version<div class="sub">${esc(BP.version)} · ${ENV === 'test' ? 'test data' : 'live data'}</div></div></div></div>`,
};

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
  const gated = sb && (!S.user || !S.member);
  $('tabs').classList.toggle('hide', !!gated);
  if (sb && (!S.user || S.authMode === 'newpass')) { app.innerHTML = `<div class="wrap">${loginView()}</div>`; return; }
  if (gated) { app.innerHTML = `<div class="wrap">${notMemberView()}</div>`; return; }
  const v = S.view || S.tab;
  app.innerHTML = `<div class="wrap">${(VIEWS[v] || VIEWS.home)()}</div>`;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === S.tab && !S.view));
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
    case 'signout': if (sb) sb.auth.signOut(); break;
    case 'authmode': S.authMode = d.v; render(); break;
    case 'forgot': { const em = ($('lemail') || {}).value; if (!em || !em.includes('@')) return toast('Type your email first'); sb.auth.resetPasswordForEmail(em.trim(), { redirectTo: location.origin + location.pathname }).then(({ error }) => toast(error ? error.message : 'Check your email for a reset link')); break; }
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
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
