/*
 * tests/verify-seed.js — acceptance checks for the seeded demo data.
 * Run: node tests/verify-seed.js   (exit code 0 = all checks passed)
 *
 * Verifies the figures from the Master Build Prompt:
 *  - invoice sample: 847.860 t, ₦63,589,500.00 + 7.5% VAT ₦4,769,212.50
 *    = ₦68,358,712.50 (integer kobo, computed — never hard-coded)
 *  - expense source reconciliation (08/09-Dec totals, 980 L fuel, Bashi
 *    separate, ₦2,000,000 funds, −₦39,089 remaining)
 *  - dispatch snapshot: 6 waiting / 4 loaded / 10 total, kept separate from
 *    the "Ankpa to Opella" report dated 08-12-26
 *  - waybill leading zeros preserved (stored as text)
 *  - referential integrity across the demo dataset
 */
'use strict';
const path = require('path');

let failures = 0;
function ok(cond, label, extra) {
  if (cond) {
    console.log('  PASS  ' + label);
  } else {
    failures += 1;
    console.log('  FAIL  ' + label + (extra !== undefined ? '  → got: ' + JSON.stringify(extra) : ''));
  }
}
function eq(actual, expected, label) {
  ok(actual === expected, label + ' (expected ' + JSON.stringify(expected) + ')', actual);
}

const SEED = require(path.join(__dirname, '..', 'assets', 'js', 'seed-data.js'));
global.SEED = SEED; // store.js reads the browser globals SEED / DEFAULT_ROLES
global.DEFAULT_ROLES = require(path.join(__dirname, '..', 'assets', 'js', 'permissions.js')).DEFAULT_ROLES;
const { Money, Store } = require(path.join(__dirname, '..', 'assets', 'js', 'store.js'));

console.log('\n[1] Invoice sample totals (integer kobo, computed)');
const lines = SEED.INVOICE_SAMPLE_LINES;
eq(lines.length, 15, 'invoice sample has 15 lines');
const weightMt = lines.reduce((s, l) => s + Math.round(l[2] * 1000), 0);
eq(weightMt, 847860, 'total weight = 847.860 t (milli-tonnes)');
const RATE = 75000; // ₦75,000 / tonne — rate applied to every sample line
const subtotalKobo = lines.reduce((s, l) => s + Math.round((Math.round(l[2] * 1000) * RATE) / 10), 0);
eq(subtotalKobo, 6358950000, 'subtotal = ₦63,589,500.00');
const vatRateBps = SEED.settings.vatRateBps;
eq(vatRateBps, 750, 'VAT rate = 7.5% (750 bps)');
const vatKobo = Math.round((subtotalKobo * vatRateBps) / 10000);
eq(vatKobo, 476921250, 'VAT = ₦4,769,212.50');
eq(subtotalKobo + vatKobo, 6835871250, 'grand total = ₦68,358,712.50');
eq(Money.plain(subtotalKobo), '63,589,500.00', 'Money.plain formats subtotal');
eq(Money.format(subtotalKobo + vatKobo), '\u20A668,358,712.50', 'Money.format grand total');
eq(Money.weight(weightMt), '847.860', 'Money.weight keeps 3 decimals');
const inv1 = SEED.invoices.find(i => i.id === 'inv-001');
eq(inv1.lines.length, 15, 'inv-001 carries the 15 sample lines');
eq(inv1.lines.reduce((s, l) => s + l.weightMt, 0), 847860, 'inv-001 line weights sum to 847.860 t');
ok(inv1.lines.every(l => l.rateNairaPerTonne === RATE), 'inv-001 lines all use the ₦75,000/tonne rate');
ok(inv1.lines.every(l => {
  const src = lines.find(x => x[1] === l.waybillNumber);
  return src && l.weightMt === Math.round(src[2] * 1000);
}), 'inv-001 line weights match the source sample line-for-line');
ok(inv1.lines.every(l => SEED.waybills.some(w => w.id === l.waybillId)), 'inv-001 line waybillIds resolve');

console.log('\n[2] Expense source reconciliation');
ok(Store.load(), 'Store.load() ran');
const rep = Store.expenseReport({});
eq(rep.byDate['08-Dec-26'], 11500000, '08-Dec-26 operating = ₦115,000');
eq(rep.byDate['09-Dec-26'], 192339700, '09-Dec-26 operating = ₦1,923,397');
eq(rep.fuelLitres, 980, 'fuel = 980 L');
ok(rep.fuelCostKobo > 0, 'fuel cost calculated', rep.fuelCostKobo);
eq(rep.subtotalKobo, 203839700, 'operating subtotal = ₦2,038,397');
eq(rep.bashiTotalKobo, 3000000, 'Bashi = ₦30,000 (held separate)');
eq(rep.withBashiKobo, 206839700, 'total incl. Bashi = ₦2,068,397');
eq(rep.overspendKobo, 6839700, 'overspend vs ₦2,000,000 = ₦68,397');
eq(rep.remainingKobo, -3908900, 'remaining = -₦39,089');
eq(rep.previousBalanceKobo, 2930800, 'previous balance = ₦29,308');
eq(rep.fundsReceivedKobo, 200000000, 'funds received = ₦2,000,000');
eq(rep.bashiRows.length, 2, 'two Bashi entries held separately from operating rows');
eq(SEED.expenses.length, 18, '18 expense entries in total');
const src = Store.expenseSourceTotals();
eq(src.byDate['08-Dec-26'], 11500000, 'source totals: 08-Dec-26');
eq(src.byDate['09-Dec-26'], 192339700, 'source totals: 09-Dec-26');
eq(src.fuelLitres, 980, 'source totals: 980 L');
eq(src.bashi, 3000000, 'source totals: Bashi ₦30,000');
eq(src.remainingBalanceKobo, -3908900, 'source totals: remaining -₦39,089');
ok(SEED.expenses.filter(e => e.sourceDate === '08-Dec-26').length === 4, 'four entries dated 08-Dec-26');
ok(SEED.expenses.filter(e => e.sourceDate === '09-Dec-26' && e.bucket !== 'bashi').length === 12, 'twelve operating entries dated 09-Dec-26 (Bashi counted separately)');
ok(SEED.expenses.filter(e => e.bucket === 'bashi').length === 2, 'two Bashi entries');
ok(SEED.expenses.some(e => e.category === 'Meal Allowance' && e.sourceLabel === 'Kudin Abinci'),
  'Kudin Abinci mapped to Meal Allowance with source label kept');

console.log('\n[3] Dispatch source snapshots (kept separate)');
const snaps = SEED.sourceSnapshots;
eq(snaps.length, 2, 'two separate snapshots, not merged');
const fleetSnap = snaps.find(s => s.id === 'snap-fleet');
eq(fleetSnap.sourceSummary.waiting, 6, 'fleet snapshot: 6 waiting');
eq(fleetSnap.sourceSummary.loaded, 4, 'fleet snapshot: 4 loaded');
eq(fleetSnap.sourceSummary.total, 10, 'fleet snapshot: 10 total');
eq(fleetSnap.entries.length, 10, 'fleet snapshot has 10 entries');
const ankpaSnap = snaps.find(s => s.id === 'snap-ankpa');
eq(ankpaSnap.dateSource, '08-12-26', 'Ankpa date printed exactly as supplied');
eq(ankpaSnap.entries.length, 7, 'Ankpa snapshot has 7 trucks');
eq(ankpaSnap.entries.filter(e => e.status === null).length, 4, 'four Ankpa entries state no status');
ok(ankpaSnap.entries.every(e => e.sourceText), 'every Ankpa entry keeps its original source text');
const gB = SEED.trips.filter(t => (t.notes || '').includes('10-truck source snapshot'));
eq(gB.length, 10, 'group B has 10 trips');
eq(gB.filter(t => t.status === 'Waiting Load').length, 6, 'group B: 6 waiting');
eq(gB.filter(t => t.status === 'Loaded').length, 4, 'group B: 4 loaded');
const gC = SEED.trips.filter(t => (t.notes || '').includes('08-12-26'));
eq(gC.length, 7, 'Ankpa report → 7 trips');
eq(gC.filter(t => t.statusUnclear).length, 4, '4 trips flagged “status update required”');
ok(gC.every(t => t.sourceText), 'flagged trips preserve original source text');
ok(gC.filter(t => t.statusUnclear).every(t => t.status === 'Planned' && t.statusHistory.some(h => (h.note || '').includes('status update required'))),
  'unclear trips carry the explicit status-update note in history');
eq(gC.filter(t => !t.statusUnclear).map(t => t.status).sort().join(','), 'Loaded,Waiting Load,Waiting Load',
  'stated statuses used verbatim — none invented for the rest');
const trucksById = Object.fromEntries(SEED.trucks.map(t => [t.id, t]));
const conflictTrucks = SEED.trucks.filter(t => t.assignmentConflict);
ok(conflictTrucks.length >= 1, 'truck shared by both source reports flagged as assignment conflict (not resolved by assumption)',
  conflictTrucks.map(t => t.fleetCode));

console.log('\n[4] Waybills — leading zeros stored as text');
const wb = SEED.waybills;
eq(wb.length, 18, '18 waybills');
ok(wb.every(w => typeof w.number === 'string'), 'all waybill numbers are strings');
ok(wb.some(w => w.number === '0014'), 'waybill 0014 exists with leading zeros');
ok(wb.some(w => w.number === '0136'), 'waybill 0136 exists');
ok(wb.some(w => /^0\d{3}$/.test(w.number)), 'leading-zero numbers survive (e.g. 0014, 0136, 0210, 0007)');
const wbNums = new Set(wb.map(w => w.number));
eq(wbNums.size, wb.length, 'waybill numbers unique');
eq(wb.filter(w => w.status === 'Delivered' && !w.billedInvoiceId).length, 2, 'two delivered-but-unbilled waybills');
eq(wb.filter(w => w.billedInvoiceId === 'inv-001').length, 15, 'fifteen waybills billed on inv-001');

console.log('\n[5] Referential integrity');
const truckIds = new Set(SEED.trucks.map(t => t.id));
const driverIds = new Set(SEED.drivers.map(d => d.id));
const routeIds = new Set(SEED.routes.map(r => r.id));
const tripIds = new Set(SEED.trips.map(t => t.id));
ok(SEED.trips.every(t => truckIds.has(t.truckId)), 'every trip truckId resolves');
ok(SEED.trips.every(t => driverIds.has(t.driverId)), 'every trip driverId resolves');
ok(SEED.trips.every(t => routeIds.has(t.routeId)), 'every trip routeId resolves');
ok(SEED.waybills.every(w => tripIds.has(w.tripId)), 'every waybill tripId resolves');
ok(SEED.advances.every(a => !a.tripId || tripIds.has(a.tripId)), 'every advance tripId resolves (trip link is optional by design)');
ok(SEED.ledgerTxns.every(l => driverIds.has(l.driverId)), 'every ledger entry driverId resolves');
ok(SEED.expenses.every(e => !e.driverId || driverIds.has(e.driverId)), 'expense driverIds resolve');
ok(SEED.manifests.every(m => m.tripIds.every(id => tripIds.has(id))), 'manifest tripIds resolve');
const codes = new Set(SEED.drivers.map(d => d.code));
eq(codes.size, SEED.drivers.length, 'driver codes unique');
const usedTruckIds = new Set(SEED.trips.map(t => t.truckId));
ok(SEED.trucks.length - usedTruckIds.size <= 4, 'almost every seeded truck is on a trip (a few spares are fine)',
  SEED.trucks.length - usedTruckIds.size);
ok(SEED.trucks.filter(t => t.fleetCode && t.regNo).length === 0, 'no assumed fleet-code ↔ registration mapping');
// one driver may appear on several *source* trips only where flagged; check live assignments
const activeByDriver = {};
SEED.trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled').forEach(t => {
  activeByDriver[t.driverId] = (activeByDriver[t.driverId] || 0) + 1;
});
const multiDriver = Object.entries(activeByDriver).filter(([, n]) => n > 1);
ok(multiDriver.length === 0 || multiDriver.every(([id]) => SEED.trips.some(t => t.driverId === id && t.statusUnclear)),
  'no driver has two active trips unless one comes from the conflicting source report', multiDriver);

console.log('\n[6] Advances are funds awaiting reconciliation');
ok(SEED.advances.every(a => a.bucket !== 'expense'), 'advances never bucketed as expenses');
ok(SEED.advances.every(a => !('debtKobo' in a)), 'advances carry no driver-debt field');
eq(SEED.settings.fundsReceivedKobo, 200000000, 'funds received = ₦2,000,000');
eq(SEED.settings.driverAttentionThresholdKobo, 5000000, 'driver attention threshold = ₦50,000');
eq(SEED.settings.alertThresholdHours, 12, '12-hour status alert threshold');

console.log('\n[7] Company / settings / roles');
eq(SEED.company.name, 'DANLAWAN NIGERIA LIMITED', 'company name');
eq(SEED.company.bank.accountNo, '0018415108', 'Jaiz Bank account number');
eq(SEED.settings.todayISO, '2026-12-10', "today = '2026-12-10'");
eq(SEED.settings.dbVersion, 1, 'db version 1');
eq(SEED.users.length, 9, 'nine demo users');
eq(new Set(SEED.users.map(u => u.role)).size, 9, 'nine distinct roles in use');
const driverUser = SEED.users.find(u => u.role === 'driver');
eq(driverUser.driverId, 'drv-01', 'driver user linked to demo driver');
ok(SEED.trips.filter(t => t.driverId === 'drv-01').length > 0, 'demo driver has trips');
ok(SEED.routes.every(r => Array.isArray(r.versions) && r.versions.length >= 1), 'route policies are versioned');
ok(SEED.audit.length > 0 && SEED.audit.every(a => a.atISO), 'audit rows present with timestamps');
ok(SEED.notifications.length > 0, 'notifications seeded');

console.log('\n[8] Status vocabularies');
ok(SEED.TRIP_FLOW.length >= 10, 'trip workflow has 10+ statuses', SEED.TRIP_FLOW.length);
const allTripStatuses = new Set(SEED.trips.map(t => t.status));
ok([...allTripStatuses].every(s => SEED.TRIP_FLOW.includes(s) || SEED.TRIP_EXCEPTIONS.includes(s)),
  'every seeded trip status is in the vocabulary', [...allTripStatuses]);
ok(SEED.TRIP_EXCEPTIONS.includes('Delayed') && SEED.TRIP_EXCEPTIONS.includes('On Hold'), 'exception statuses seeded');

console.log('\n[9] Loans (debt & loan management)');
eq(SEED.loans.length, 5, 'five demo loans');
ok(SEED.loans.every(l => l.driverId && SEED.drivers.some(d => d.id === l.driverId)), 'every loan driver resolves');
ok(SEED.loans.every(l => l.principalKobo > 0), 'every principal greater than zero');
const loanPaid = l => (l.repayments || []).reduce((sum, r) => sum + r.amountKobo, 0);
ok(SEED.loans.every(l => loanPaid(l) <= l.principalKobo), 'repayments never exceed principal');
const l1 = SEED.loans.find(l => l.id === 'loan-001');
eq(l1.principalKobo - loanPaid(l1), 20000000, 'loan-001 outstanding = ₦200,000.00 (derived)');
eq(SEED.loans.filter(l => l.principalKobo - loanPaid(l) <= 0).length, 2, 'two loans fully repaid');
eq(SEED.loans.filter(l => l.principalKobo - loanPaid(l) > 0).length, 3, 'three loans still active');
ok(SEED.loans.every(l => l.demo === true), 'loan records marked as demo');
ok(SEED.loans.every(l => l.status === undefined), 'loan status is derived, never stored');
ok(SEED.loans.every(l => l.amountKobo === undefined && l.bucket === undefined),
  'loans are not expenses and carry no advance amount field');
ok(SEED.advances.every(a => a.principalKobo === undefined), 'advances carry no loan principal');
eq(SEED.advances.length, 5, 'advances untouched by the loans collection');
eq(SEED.expenses.length, 18, 'expenses untouched by the loans collection');
ok(SEED.loans.some(l => l.driverId === 'drv-01'), 'demo driver user has a loan to view');

console.log('\n[10] Payment hosts, domains & gateway payments');
eq(SEED.paymentHosts.length, 3, 'three payment hosts');
eq(SEED.paymentDomains.length, 6, 'six registered domains');
eq(SEED.gatewayPayments.length, 15, 'fifteen gateway payments');
ok(SEED.paymentHosts.every(h => h.name && h.code && SEED.HOST_MODES.indexOf(h.mode) !== -1),
  'host records complete with valid modes');
ok(SEED.paymentDomains.every(d => SEED.paymentHosts.some(h => h.id === d.hostId)), 'every domain resolves its host');
ok(SEED.paymentDomains.every(d => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d.domain)),
  'domains look like domains');
const domKeys = SEED.paymentDomains.map(d => d.hostId + '|' + d.domain);
eq(new Set(domKeys).size, domKeys.length, 'no duplicate domain registered per host');
ok(SEED.gatewayPayments.every(p => SEED.paymentHosts.some(h => h.id === p.hostId)), 'every payment resolves its host');
ok(SEED.gatewayPayments.every(p => !p.domainId || SEED.paymentDomains.some(d => d.id === p.domainId)),
  'payment domain links resolve');
const gwRefs = SEED.gatewayPayments.map(p => p.reference);
eq(new Set(gwRefs).size, gwRefs.length, 'gateway references unique');
ok(SEED.gatewayPayments.every(p => p.amountKobo > 0 && p.feeKobo >= 0 && p.feeKobo < p.amountKobo),
  'fees are non-negative and below the amount (net positive)');
ok(SEED.gatewayPayments.every(p => SEED.GATEWAY_PAYMENT_STATUSES.indexOf(p.status) !== -1 &&
  SEED.GATEWAY_METHODS.indexOf(p.method) !== -1), 'statuses and methods in the vocabularies');
ok(SEED.gatewayPayments.filter(p => p.invoiceId).every(p => SEED.invoices.some(i => i.id === p.invoiceId)),
  'invoice links on payments resolve');
eq(SEED.gatewayPayments.filter(p => p.status === 'Success').length, 10, 'ten successful payments');
ok(SEED.gatewayPayments.every(p => p.demo === true), 'gateway records marked demo');
ok(SEED.invoices.length === 6, 'gateway history kept separate from invoices (invoice count unchanged)');

console.log('\n[11] Landing & demo credentials');
ok(SEED.users.every(u => u.email && u.email.indexOf('@') !== -1), 'every demo user has an email');
eq(new Set(SEED.users.map(u => u.email)).size, SEED.users.length, 'demo emails are unique');
ok(SEED.users.every(u => u.status === 'Active'), 'all demo accounts are active');
ok(typeof SEED.DEMO_PASSWORD === 'string' && SEED.DEMO_PASSWORD.length >= 8, 'demo password seeded (8+ characters)');
ok(SEED.users.every(u => u.role), 'every demo user maps to a role');

console.log('');
if (failures) {
  console.log(failures + ' check(s) FAILED');
  process.exit(1);
}
console.log('All checks passed.');
