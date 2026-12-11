/*
 * store.js — demo database: seed loading, localStorage persistence, session
 * (demo role), audit trail, money/weight math and derived calculations.
 *
 * Money is integer kobo everywhere. Weights are integer milli-tonnes.
 * Demo mode only — the future PHP API will own persistence instead.
 */
const Money = (function () {
  'use strict';
  function kobo(n) { return Math.round(Number(n) || 0); }
  function fromNaira(n) { return Math.round((Number(n) || 0) * 100); }
  function toNairaNumber(k) { return (kobo(k)) / 100; }
  /* Plain fixed-point string, no symbol: 6358950000 -> "63,589,500.00" */
  function plain(k) {
    const v = kobo(k);
    const neg = v < 0;
    const abs = Math.abs(v);
    const naira = Math.floor(abs / 100);
    const cents = String(abs % 100).padStart(2, '0');
    return (neg ? '-' : '') + naira.toLocaleString('en-NG') + '.' + cents;
  }
  function format(k) { const s = plain(k); return (s.startsWith('-') ? '-₦' : '₦') + s.replace('-', ''); }
  /* Weight: milli-tonnes -> "847.860" tonnes (3 dp, trailing zeros kept) */
  function weight(mt) {
    const v = Math.round(Number(mt) || 0);
    const neg = v < 0; const abs = Math.abs(v);
    const whole = Math.floor(abs / 1000);
    const frac = String(abs % 1000).padStart(3, '0');
    return (neg ? '-' : '') + whole.toLocaleString('en-NG') + '.' + frac;
  }
  function tonnesToMt(t) { return Math.round((Number(t) || 0) * 1000); }
  /* Line amount: weightMt × rateNaira/tonne, in kobo (integer, rounded per line) */
  function lineAmountKobo(weightMt, rateNairaPerTonne) {
    return Math.round((Math.round(weightMt) * Number(rateNairaPerTonne)) / 10);
  }
  /* Invoice totals — decimal-safe integer math */
  function invoiceTotals(lines, vatRateBps) {
    let weightMt = 0, subtotalKobo = 0;
    (lines || []).forEach(l => {
      weightMt += Math.round(l.weightMt || 0);
      subtotalKobo += lineAmountKobo(l.weightMt || 0, l.rateNairaPerTonne || 0);
    });
    const rate = Math.round(vatRateBps || 0);
    const vatKobo = Math.round((subtotalKobo * rate) / 10000);
    return { weightMt, subtotalKobo, vatKobo, totalKobo: subtotalKobo + vatKobo, vatRateBps: rate };
  }
  function sumPayments(invoice) {
    return (invoice.payments || []).reduce((s, p) => s + (p.amountKobo || 0), 0);
  }
  function outstandingKobo(invoice) {
    if (invoice.status === 'Void' || invoice.status === 'Draft') return 0;
    const t = invoiceTotals(invoice.lines, invoice.vatRateBps);
    return Math.max(0, t.totalKobo - sumPayments(invoice));
  }
  return { kobo, fromNaira, toNairaNumber, plain, format, weight, tonnesToMt, lineAmountKobo, invoiceTotals, sumPayments, outstandingKobo };
})();

const Store = (function () {
  'use strict';
  const DB_KEY = 'danlawan.db.v1';
  const SESSION_KEY = 'danlawan.session.v1';
  const listeners = [];
  let db = null;
  let session = { roleId: 'admin', userId: null }; /* logged out until Sign in */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function freshDb() {
    const base = clone(SEED);
    base.roles = clone(DEFAULT_ROLES);
    base.meta = { createdISO: new Date().toISOString(), seededFrom: 'brief-demo', version: SEED.settings.dbVersion };
    return base;
  }

  function ls() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
  }

  function load() {
    const s = ls();
    if (s) {
      try {
        const raw = s.getItem(DB_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.meta && parsed.meta.version === SEED.settings.dbVersion) { db = parsed; }
        }
        const sraw = s.getItem(SESSION_KEY);
        if (sraw) session = Object.assign(session, JSON.parse(sraw));
      } catch (e) { /* corrupt storage — fall through to reseed */ }
    }
    if (db) {
      /* additive backfill: collections added after this storage key first
         shipped (e.g. loans) are filled in without touching existing data */
      Object.keys(SEED).forEach(k => { if (db[k] === undefined) db[k] = clone(SEED[k]); });
    }
    if (!db) { db = freshDb(); persist(); }
    return db;
  }

  function persist() {
    const s = ls();
    if (!s) return;
    try { s.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { /* quota — ignore in demo */ }
  }

  function persistSession() {
    const s = ls();
    if (!s) return;
    try { s.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
  }

  function notify() { listeners.forEach(fn => { try { fn(db); } catch (e) { console.error(e); } }); }

  function get() { return db || load(); }

  function save(mutator, opts) {
    const d = get();
    mutator(d);
    persist();
    if (!opts || opts.broadcast !== false) notify();
    return d;
  }

  function reset() {
    db = freshDb();
    persist();
    notify();
    return db;
  }

  function subscribe(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; }

  /* ---------- session (demo role switcher) ---------- */
  function getSession() { return session; }
  function setRole(roleKey) {
    const roles = get().roles || DEFAULT_ROLES;
    const role = roles.find(r => r.key === roleKey) || roles[0];
    const user = (get().users || []).find(u => u.role === role.key) || (get().users || [])[0];
    session = { roleId: role.key, userId: user ? user.id : null };
    persistSession();
    notify();
    return session;
  }
  function currentUser() {
    const d = get();
    return (d.users || []).find(u => u.id === session.userId) || null;
  }
  function isLoggedIn() {
    const u = currentUser();
    return !!(u && u.status === 'Active');
  }
  /* Demo sign-in: matches the seeded users and the shared demo password.
     Frontend only — the PHP backend must enforce real authentication. */
  function login(email, password) {
    const u = (get().users || []).find(x =>
      String(x.email || '').toLowerCase() === String(email || '').trim().toLowerCase());
    if (!u) throw new Error('No demo account found for that email address.');
    if (u.status !== 'Active') throw new Error('This account is disabled.');
    if (String(password || '') !== SEED.DEMO_PASSWORD) throw new Error('Incorrect password.');
    session = { roleId: u.role, userId: u.id };
    persistSession();
    save(d => {
      const t = (d.users || []).find(x => x.id === u.id);
      if (t) t.lastLoginISO = nowISO();
    });
    notify();
    return session;
  }
  function signOut() {
    session = { roleId: session.roleId, userId: null };
    persistSession();
    notify();
    return session;
  }
  function currentRole() {
    const d = get();
    const roles = d.roles || DEFAULT_ROLES;
    return roles.find(r => r.key === session.roleId) || roles[0];
  }
  function can(code) {
    const role = currentRole();
    if (!role) return false;
    return (role.permissions || []).indexOf(code) !== -1;
  }
  /* Driver scoping: drivers only see their own records in the demo. */
  function isDriverRole() { return session.roleId === 'driver'; }
  function scopedDriverId() {
    const u = currentUser();
    return (u && u.driverId) || SEED.DEMO_DRIVER_ID;
  }

  /* ---------- clock ---------- */
  function settings() { return get().settings; }
  function todayISO() { return settings().todayISO; }
  function nowISO() { return settings().demoNowISO; }

  /* ---------- configured vocabularies (Settings → Statuses / Categories) ---------- */
  function tripStatusFlow() { const s = settings().tripStatuses; return (s && s.flow) || SEED.TRIP_FLOW; }
  function tripStatusExceptions() { const s = settings().tripStatuses; return (s && s.exceptions) || SEED.TRIP_EXCEPTIONS; }
  function expenseCategories() { return settings().expenseCategories || SEED.EXPENSE_CATEGORIES; }

  /* ---------- generic collection helpers (demo) ---------- */
  function list(name) { return get()[name] || []; }
  function find(name, id) { return list(name).find(r => r.id === id) || null; }
  function insert(name, record) {
    save(d => { if (!d[name]) d[name] = []; d[name].push(record); });
    return record;
  }
  function update(name, id, patch) {
    let updated = null;
    save(d => {
      const arr = d[name] || [];
      const rec = arr.find(r => r.id === id);
      if (rec) { Object.assign(rec, patch); updated = rec; }
    });
    return updated;
  }
  function remove(name, id) {
    save(d => { const arr = d[name] || []; const i = arr.findIndex(r => r.id === id); if (i >= 0) arr.splice(i, 1); });
  }
  function nextId(name, prefix) {
    const arr = list(name);
    let max = 0;
    arr.forEach(r => {
      const m = String(r.id).match(/(\d+)$/);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + String(max + 1).padStart(3, '0');
  }

  /* ---------- audit ---------- */
  function audit(action, entity, entityId, summary) {
    const u = currentUser();
    const rec = {
      id: 'aud-' + String(Date.now()) + '-' + Math.floor(Math.random() * 1000),
      atISO: new Date().toISOString().slice(0, 16),
      userId: u ? u.id : session.roleId,
      action, entity, entityId: entityId || '', summary, demo: true, live: true
    };
    insert('audit', rec);
    return rec;
  }

  function addNotification(title, body, href) {
    const rec = {
      id: 'ntf-' + Date.now(), title, body,
      atISO: new Date().toISOString().slice(0, 16), read: false, href: href || '#/dashboard', demo: true
    };
    insert('notifications', rec);
    return rec;
  }

  /* ---------- display helpers ---------- */
  function truckLabel(t) {
    if (!t) return '—';
    if (t.fleetCode && t.regNo) return t.fleetCode + ' / ' + t.regNo;
    return t.fleetCode || t.regNo || '—';
  }
  function truckShort(t) {
    if (!t) return '—';
    return t.fleetCode || t.regNo || '—';
  }
  function driverName(id) { const d = find('drivers', id); return d ? d.name : '—'; }
  function routeName(id) { const r = find('routes', id); return r ? r.name : '—'; }
  function customerName(id) { const c = find('customers', id); return c ? c.name : '—'; }
  function paymentHostName(id) { const h = find('paymentHosts', id); return h ? h.name : '—'; }
  function gatewayVocab() {
    return {
      statuses: SEED.GATEWAY_PAYMENT_STATUSES,
      methods: SEED.GATEWAY_METHODS,
      purposes: SEED.DOMAIN_PURPOSES,
      modes: SEED.HOST_MODES
    };
  }
  function userName(id) {
    const u = find('users', id);
    if (u) return u.name;
    const role = (get().roles || []).find(r => r.key === id);
    return role ? role.name : (id || '—');
  }

  /* ---------- driver ledger ---------- */
  const LEDGER_TYPES = {
    'opening':            { label: 'Opening balance',        dr: false, cr: true },
    'advance.disbursed':  { label: 'Advance disbursed',      dr: true,  cr: false },
    'advance.supported':  { label: 'Advance supported by expenses', dr: false, cr: true },
    'advance.returned':   { label: 'Advance funds returned', dr: false, cr: true },
    'expense.unreconciled': { label: 'Unreconciled expense', dr: false, cr: true },
    'repayment':          { label: 'Repayment / deduction',  dr: false, cr: true },
    'owed.to.driver':     { label: 'Amount owed to driver',  dr: false, cr: true },
    'owed.by.driver':     { label: 'Amount owed by driver',  dr: true,  cr: false },
    'allowance.earned':   { label: 'Allowance earned',       dr: false, cr: true },
    'allowance.paid':     { label: 'Allowance paid',         dr: true,  cr: false },
    'disputed':           { label: 'Disputed item',          dr: true,  cr: false },
    'adjustment':         { label: 'Adjustment',             dr: true,  cr: false }
  };
  /* Balance convention: positive = owed TO the driver (company owes driver). */
  function ledgerFor(driverId) {
    const rows = list('ledgerTxns').filter(t => t.driverId === driverId)
      .slice().sort((a, b) => (a.dateISO + a.id).localeCompare(b.dateISO + b.id));
    let opening = 0, debits = 0, credits = 0;
    const out = [];
    let running = 0;
    rows.forEach(t => {
      const dr = t.drKobo || 0, cr = t.crKobo || 0;
      if (t.type === 'opening') { opening += (cr - dr); }
      debits += dr; credits += cr;
      running += (cr - dr);
      out.push(Object.assign({}, t, { balanceKobo: running, typeLabel: (LEDGER_TYPES[t.type] || {}).label || t.type }));
    });
    return { rows: out, openingKobo: opening, debitsKobo: debits, creditsKobo: credits, closingKobo: running };
  }
  function driverBalanceKobo(driverId) { return ledgerFor(driverId).closingKobo; }

  /* ---------- loans (debt & loan management) ----------
   * Outstanding = principal − repayments. Derived, never an editable field. */
  function loanMath(loan) {
    const paidKobo = (loan.repayments || []).reduce((sum, r) => sum + (r.amountKobo || 0), 0);
    const outstandingKobo = (loan.principalKobo || 0) - paidKobo;
    return { paidKobo, outstandingKobo, status: outstandingKobo <= 0 ? 'Repaid' : 'Active' };
  }

  /* ---------- expense workspace calculations ---------- */
  function expenseReport(filters) {
    const f = filters || {};
    let rows = list('expenses');
    if (f.bucket) rows = rows.filter(e => e.bucket === f.bucket);
    else rows = rows.filter(e => e.bucket === 'operating');
    if (f.from) rows = rows.filter(e => e.dateISO >= f.from);
    if (f.to) rows = rows.filter(e => e.dateISO <= f.to);
    if (f.category) rows = rows.filter(e => e.category === f.category);
    if (f.truckId) rows = rows.filter(e => e.truckId === f.truckId);
    if (f.status) rows = rows.filter(e => e.status === f.status);

    const operating = rows;
    const byDate = {};
    const byCategory = {};
    let total = 0, fuelLitres = 0, fuelCost = 0;
    operating.forEach(e => {
      total += e.amountKobo || 0;
      byDate[e.sourceDate || e.dateISO] = (byDate[e.sourceDate || e.dateISO] || 0) + (e.amountKobo || 0);
      byCategory[e.category] = (byCategory[e.category] || 0) + (e.amountKobo || 0);
      if (e.category === 'Fuel') { fuelLitres += e.litres || 0; fuelCost += e.amountKobo || 0; }
    });
    const bashiRows = list('expenses').filter(e => e.bucket === 'bashi' &&
      (!f.from || e.dateISO >= f.from) && (!f.to || e.dateISO <= f.to));
    const bashiTotal = bashiRows.reduce((s, e) => s + (e.amountKobo || 0), 0);
    const st = expenseSourceTotals();
    const subtotal = Object.keys(byDate).reduce((s, k) => s + byDate[k], 0);
    return {
      rows: operating, byDate, byCategory, totalKobo: total, fuelLitres, fuelCostKobo: fuelCost,
      bashiRows, bashiTotalKobo: bashiTotal, subtotalKobo: subtotal,
      fundsReceivedKobo: settings().fundsReceivedKobo,
      previousBalanceKobo: settings().previousBalanceKobo,
      withBashiKobo: subtotal + bashiTotal,
      overspendKobo: (subtotal + bashiTotal) - settings().fundsReceivedKobo,
      remainingKobo: settings().previousBalanceKobo - ((subtotal + bashiTotal) - settings().fundsReceivedKobo),
      source: st
    };
  }
  function expenseSourceTotals() { return get().expenseSourceTotals || SEED.expenseSourceTotals; }

  /* ---------- status styling metadata (single source of truth) ---------- */
  function statusTone(status) {
    const green = ['Loaded', 'Delivered/Offloaded', 'Returned', 'Completed', 'Approved', 'Disbursed', 'Paid', 'Verified', 'Billed', 'Active', 'Available', 'Settled', 'Closed', 'Repaid', 'Success'];
    const amber = ['Planned', 'Waiting Load', 'Loading', 'At Origin', 'At Destination', 'Requested', 'Submitted', 'Draft', 'On Hold', 'Part Paid', 'Dispatched', 'Pending'];
    const red = ['Delayed', 'Rejected', 'Overdue', 'Cancelled', 'Deficit', 'Failed'];
    const blue = ['Assigned', 'In Transit', 'Refunded'];
    const grey = ['Void', 'Retired', 'Inactive', 'Maintenance'];
    if (green.indexOf(status) !== -1) return 'green';
    if (amber.indexOf(status) !== -1) return 'amber';
    if (red.indexOf(status) !== -1) return 'red';
    if (blue.indexOf(status) !== -1) return 'blue';
    if (grey.indexOf(status) !== -1) return 'grey';
    return 'grey';
  }

  return {
    load, get, save, reset, subscribe, freshDb,
    getSession, setRole, currentUser, currentRole, can, isDriverRole, scopedDriverId,
    isLoggedIn, login, signOut,
    settings, todayISO, nowISO, tripStatusFlow, tripStatusExceptions, expenseCategories,
    list, find, insert, update, remove, nextId,
    paymentHostName, gatewayVocab,
    audit, addNotification,
    truckLabel, truckShort, driverName, routeName, customerName, userName,
    ledgerFor, driverBalanceKobo, LEDGER_TYPES, loanMath,
    expenseReport, expenseSourceTotals, statusTone, Money
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Money, Store };
