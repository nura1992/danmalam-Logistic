/*
 * tests/smoke.js — end-to-end smoke test of the SPA inside jsdom.
 * Run: node tests/smoke.js   (exit code 0 = all checks passed)
 *
 * Loads index.html with every script, then exercises hash routing, the
 * dispatch snapshot (6 waiting / 4 loaded / 10 total), invoice totals,
 * the status-update flow (history append), the demo role switcher,
 * the access-restricted screen, top-bar dropdowns, CSV export and the
 * mobile drawer — while asserting a clean console.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, requestInterceptor } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let failures = 0;
function ok(cond, label, extra) {
  if (cond) console.log('  PASS  ' + label);
  else { failures += 1; console.log('  FAIL  ' + label + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

/* serve workspace files over http://localhost so localStorage has a real origin */
const MIME = p => p.endsWith('.css') ? 'text/css; charset=utf-8'
  : p.endsWith('.js') ? 'application/javascript; charset=utf-8'
  : p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
const localFiles = requestInterceptor(request => {
  try {
    const u = new URL(request.url);
    if (u.protocol === 'http:' && u.hostname === 'localhost') {
      const p = path.join(ROOT, decodeURIComponent(u.pathname).replace(/^\/+/, ''));
      const buf = fs.readFileSync(p);
      return new Response(buf, { headers: { 'Content-Type': MIME(p) } });
    }
  } catch (e) {
    return new Response('not found', { status: 404 });
  }
  return undefined;
});

const consoleErrors = [];   // console.error / console.warn / uncaught jsdom errors
const cssWarnings = [];     // jsdom's old CSS parser may not know :has() — non-fatal
const vc = new VirtualConsole();
vc.on('jsdomError', err => {
  const msg = (err && err.message) || String(err);
  if (/Could not parse CSS/i.test(msg)) cssWarnings.push(msg);
  else consoleErrors.push('jsdomError: ' + msg + (err && err.stack ? '\n' + err.stack.split('\n').slice(0, 4).join('\n') : ''));
});
vc.on('error', (...a) => consoleErrors.push('console.error: ' + a.join(' ')));
vc.on('warn', (...a) => consoleErrors.push('console.warn: ' + a.join(' ')));

async function main() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    resources: { interceptors: [localFiles] },
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.scrollTo = () => {};
      window.print = () => {};
      window.URL.createObjectURL = () => 'blob:smoke-test';
      window.URL.revokeObjectURL = () => {};
      /* CSV export clicks an <a download href=blob:…>; jsdom would log a
         navigation error, so intercept only blob anchors. */
      const origClick = window.HTMLAnchorElement.prototype.click;
      window.__downloads = [];
      window.HTMLAnchorElement.prototype.click = function () {
        if (String(this.getAttribute('href') || '').startsWith('blob:')) {
          window.__downloads.push(this.getAttribute('download'));
          return;
        }
        return origClick.call(this);
      };
    }
  });
  const { window } = dom;
  const doc = window.document;
  const q = sel => doc.querySelector(sel);
  const qa = sel => Array.from(doc.querySelectorAll(sel));
  const bodyText = () => doc.body.textContent;
  const evalIn = code => window.eval(code);

  await new Promise(res => window.addEventListener('load', res));
  await sleep(400); // boot + first render (demo API delay ~110ms)

  console.log('\n[1] Landing page, login & shell');
  /* fresh session boots logged out, onto the public landing page */
  ok(doc.body.classList.contains('is-public'), 'boots into public mode (logged out)');
  ok(!!q('.landing'), 'landing page rendered');
  ok(/Run your logistics operations/.test(bodyText()), 'hero headline present');
  ok(qa('.landing__chip').length >= 9, 'demo account chips listed', qa('.landing__chip').length);
  ok(/demo1234/.test(bodyText()), 'demo password shown on the landing page');

  q('#sign-in [name=email]').value = 'amina.yusuf@danlawan.demo';
  q('#sign-in [name=password]').value = 'wrong-password';
  q('#sign-in button[type=submit]').click();
  await sleep(300);
  ok(/Incorrect password/.test(q('#sign-in').textContent), 'wrong password rejected inline');
  ok(doc.body.classList.contains('is-public'), 'still on the landing after failed login');

  q('#sign-in [name=email]').value = 'ghost@nowhere.test';
  q('#sign-in [name=password]').value = 'demo1234';
  q('#sign-in button[type=submit]').click();
  await sleep(300);
  ok(/No demo account/.test(q('#sign-in').textContent), 'unknown email rejected');

  qa('.landing__chip')[0].click();
  await sleep(60);
  ok(q('#sign-in [name=email]').value.length > 0, 'account chip prefills the email');

  q('#sign-in [name=email]').value = 'amina.yusuf@danlawan.demo';
  q('#sign-in [name=password]').value = 'demo1234';
  q('#sign-in button[type=submit]').click();
  await sleep(700);
  ok(!doc.body.classList.contains('is-public'), 'signed in — public mode cleared');
  ok(window.location.hash === '#/dashboard', 'login lands on the dashboard', window.location.hash);

  ok(!q('#view-host').dataset.stale, 'view host is live');
  ok(q('#view-host .dash-stats') !== null, 'dashboard rendered after login');
  ok(/Danlawan/.test(doc.title), 'document.title set', doc.title);
  ok(qa('#sidebar-nav .nav-item').length >= 5, 'sidebar navigation rendered', qa('#sidebar-nav .nav-item').length);
  ok(q('#topbar #quick-create-btn') !== null, 'quick create button present');
  ok(q('#quick-create-btn').closest('#topbar') !== null, 'quick-create stayed inside the top bar (dropdown re-parent fix)');
  ok(q('#notifications-btn').closest('#topbar') !== null, 'notifications button stayed inside the top bar');
  ok(q('#user-menu-btn').closest('#topbar') !== null, 'user menu stayed inside the top bar');
  ok(qa('.dash-stats .stat').length >= 4, 'dashboard stat cards present', qa('.dash-stats .stat').length);

  /* sign out → landing → sign back in */
  q('#user-menu-btn').click();
  await sleep(80);
  const signOutItem = qa('#user-menu .dropdown__item').find(el => /Sign out/.test(el.textContent));
  ok(!!signOutItem, 'Sign out available in the user menu');
  if (signOutItem) { signOutItem.click(); await sleep(600); }
  ok(doc.body.classList.contains('is-public') && !!q('.landing'), 'sign out returns to the landing page');
  q('#sign-in [name=email]').value = 'amina.yusuf@danlawan.demo';
  q('#sign-in [name=password]').value = 'demo1234';
  q('#sign-in button[type=submit]').click();
  await sleep(700);
  ok(q('#view-host .dash-stats') !== null && !doc.body.classList.contains('is-public'),
    'signed back in for the remaining checks');

  console.log('\n[2] Top-bar dropdowns open & role switcher');
  q('#notifications-btn').click();
  await sleep(60);
  ok(q('#notifications .dropdown__panel') !== null, 'notifications panel opens');
  ok(bodyText().includes('Mark all as read') || bodyText().includes('unread'), 'notification items rendered');
  q('#notifications-btn').click(); // close
  await sleep(40);
  ok(q('#notifications .dropdown__panel') === null, 'notifications panel closes');
  q('#user-menu-btn').click();
  await sleep(60);
  const roleItems = qa('#user-menu .dropdown__item').map(el => el.textContent.replace(/^[✓\s]+/, '').trim());
  ok(roleItems.includes('Driver') && roleItems.includes('System Administrator'), 'demo role switcher lists roles', roleItems.slice(0, 4));
  q('#user-menu-btn').click(); // close
  await sleep(40);

  console.log('\n[3] Dispatch board — source snapshot 6 waiting / 4 loaded / 10 total');
  window.location.hash = '#/dispatch';
  await sleep(500);
  ok(qa('.snap-summary').length === 2, 'two separate snapshot cards (never merged)', qa('.snap-summary').length);
  const compares = qa('.snap-compare').map(el => el.textContent);
  ok(compares.some(t => /6 waiting, 4 loaded, 10 total/.test(t) && /Source states: 6 \/ 4 \/ 10 — matches/.test(t)),
    'fleet snapshot shows 6 / 4 / 10 and matches the source', compares.find(t => t && t.includes('waiting')));
  ok(compares.some(t => /08-12-26/.test(bodyText())) || bodyText().includes('08-12-26'), 'Ankpa snapshot date printed as supplied');
  ok((bodyText().match(/Status update required/g) || []).length >= 4, 'no invented statuses — “Status update required” flags present');
  ok(qa('#view-host table tbody tr').length >= 10, 'dispatch trip table populated', qa('#view-host table tbody tr').length);

  console.log('\n[4] Invoice totals (computed at runtime)');
  window.location.hash = '#/invoices/inv-001';
  await sleep(500);
  const invText = bodyText();
  ok(invText.includes('847.860'), 'invoice weight 847.860 t displayed');
  ok(invText.includes('\u20A663,589,500.00'), 'subtotal ₦63,589,500.00 displayed');
  ok(invText.includes('\u20A64,769,212.50'), 'VAT ₦4,769,212.50 displayed');
  ok(invText.includes('\u20A668,358,712.50'), 'grand total ₦68,358,712.50 displayed');

  console.log('\n[5] Printable waybill keeps leading zeros');
  window.location.hash = '#/waybills/wb-002/print';
  await sleep(400);
  ok(q('#view-host .doc') !== null, 'waybill document rendered');
  ok(q('#view-host .doc').textContent.includes('0014'), 'waybill number 0014 shown with leading zeros');

  console.log('\n[6] Expenses screen (source reconciliation figures)');
  window.location.hash = '#/expenses';
  await sleep(500);
  const expText = bodyText();
  ok(expText.includes('2,038,397'), 'operating subtotal ₦2,038,397 shown');
  ok(expText.includes('Bashi'), 'Bashi shown separately');
  ok(expText.includes('980'), 'fuel litres 980 shown');

  console.log('\n[7] Status update appends a history event');
  const unclearId = evalIn('Store.list("trips").find(t => t.statusUnclear).id');
  ok(!!unclearId, 'found a status-unclear trip', unclearId);
  const readTrip = code => evalIn('(function(){ const t = Store.find("trips", ' + JSON.stringify(unclearId) + '); return ' + code + '; })()');
  const before = readTrip('t.statusHistory.length');
  window.location.hash = '#/trips/' + unclearId;
  await sleep(500);
  const updateBtn = qa('#view-host button, #page-actions button').find(b => /Update status/.test(b.textContent));
  ok(!!updateBtn, 'Update status button present');
  updateBtn.click();
  await sleep(300); // modal + trip fetch
  const modal = q('#modal-root .modal, #modal-root [role=dialog], #modal-root .modal__panel');
  ok(!!modal, 'status modal opened');
  const statusSel = q('#modal-root [name=status]');
  const locInput = q('#modal-root [name=location]');
  const noteInput = q('#modal-root [name=note]');
  ok(!!statusSel && !!locInput && !!noteInput, 'modal fields present');
  statusSel.value = 'Loaded';
  locInput.value = 'Ankpa Yard';
  noteInput.value = 'Dispatcher confirmed the real status from the source report.';
  const saveBtn = qa('#modal-root button').find(b => /Save status/.test(b.textContent));
  ok(!!saveBtn, 'Save status button present');
  saveBtn.click();
  await sleep(600);
  const after = readTrip('t.statusHistory.length');
  const newStatus = readTrip('t.status');
  const stillUnclear = readTrip('t.statusUnclear');
  ok(after === before + 1, 'history event appended (never overwritten)', { before, after });
  ok(newStatus === 'Loaded', 'trip status updated to Loaded', newStatus);
  ok(stillUnclear === false, 'status-unclear flag cleared after confirmation');
  ok(qa('#view-host .badge').some(b => b.textContent.trim() === 'Loaded'), 'trip page shows the Loaded badge');
  ok(q('#modal-root').children.length === 0, 'modal closed after save');

  console.log('\n[8] Role switcher changes navigation + access-restricted screen');
  window.location.hash = '#/dashboard';
  await sleep(400);
  q('#user-menu-btn').click();
  await sleep(60);
  const driverItem = qa('#user-menu .dropdown__item').find(el => el.textContent.replace(/^[✓\s]+/, '').trim() === 'Driver');
  ok(!!driverItem, 'Driver role item found', qa('#user-menu .dropdown__item').length);
  if (driverItem) driverItem.click();
  await sleep(500);
  ok(q('#page-title').textContent === 'My dashboard', 'driver role gets the dedicated My dashboard screen', q('#page-title').textContent);
  ok(bodyText().includes('My active trips') && bodyText().includes('My ledger balance'), 'driver dashboard shows own-trips and own-account stats');
  ok(!bodyText().includes('Recent activity'), 'driver dashboard hides the global audit activity card');
  ok(/My loans outstanding/.test(bodyText()), 'driver dashboard shows own loan stat');
  ok(/loan-003/.test(bodyText()), 'driver dashboard lists their loan under My loans');
  const navAsDriver = q('#sidebar-nav').textContent;
  ok(!/Administration/.test(navAsDriver), 'Driver role does not see Administration', navAsDriver.slice(0, 120));
  ok(/Dashboard/.test(navAsDriver), 'Driver still sees Dashboard');
  const scoped = await evalIn('API.listTrips({}).then(r => ({ n: r.length, allOwn: r.every(t => t.driverId === "drv-01") }))');
  ok(scoped.n > 0 && scoped.allOwn, 'driver role only receives its own trips from the API', scoped);
  const otherTrip = evalIn('Store.list("trips").find(t => t.driverId !== "drv-01").id');
  const denied = await evalIn('API.getTrip(' + JSON.stringify(otherTrip) + ').then(() => "opened", e => e.message)');
  ok(/own trips/.test(denied), 'driver cannot open another driver’s trip', denied);
  /* driver: loans visible, scoped to own records, no create action */
  ok(/Loans & debts/.test(navAsDriver), 'driver sees the Loans & debts nav entry (debt.view)');
  ok(!/Payments/.test(navAsDriver), 'driver does not see the Payments section (no gateway.view)');
  window.location.hash = '#/loans';
  await sleep(500);
  const driverLoanText = bodyText();
  ok(/Medical emergency/.test(driverLoanText), 'driver sees their own loan');
  ok(!/School fees/.test(driverLoanText), 'driver does not see other drivers’ loans');
  const newLoanBtn = qa('#page-actions a, #page-actions button').find(b => /New loan/.test(b.textContent));
  ok(!newLoanBtn, 'driver has no New loan button (no debt.create)');
  window.location.hash = '#/users';
  await sleep(400);
  ok(/Access restricted/.test(q('#view-host').textContent), 'unauthorised route shows the access-restricted screen');
  ok(/users\.manage/.test(q('#view-host').textContent), 'restricted screen names the missing permission');
  /* finance role → finance dashboard */
  window.location.hash = '#/dashboard';
  await sleep(300);
  q('#user-menu-btn').click();
  await sleep(60);
  const finItem = qa('#user-menu .dropdown__item').find(el => el.textContent.replace(/^[✓\s]+/, '').trim() === 'Finance Officer');
  ok(!!finItem, 'Finance Officer role item found');
  if (finItem) finItem.click();
  await sleep(500);
  ok(q('#page-title').textContent === 'Finance dashboard', 'finance role gets the Finance dashboard', q('#page-title').textContent);
  ok(bodyText().includes('Outstanding customer invoices'), 'finance dashboard shows receivables');
  ok(bodyText().includes('VAT held'), 'finance dashboard keeps VAT separate from revenue');
  ok(/Loan book/.test(bodyText()), 'finance dashboard shows the loan book');
  ok(/loan-001/.test(bodyText()), 'finance loan book lists seeded loans');

  /* dispatcher role → operations dashboard */
  q('#user-menu-btn').click();
  await sleep(60);
  const dispItem = qa('#user-menu .dropdown__item').find(el => el.textContent.replace(/^[✓\s]+/, '').trim() === 'Dispatcher');
  ok(!!dispItem, 'Dispatcher role item found');
  if (dispItem) dispItem.click();
  await sleep(500);
  ok(q('#page-title').textContent === 'Operations dashboard', 'dispatcher role gets the Operations dashboard', q('#page-title').textContent);
  ok(bodyText().includes('Dispatch focus') && bodyText().includes('Deliveries due today'), 'operations dashboard shows dispatch stats');
  ok(!/Loan book/.test(bodyText()) && !/Loans outstanding/.test(bodyText()),
    'dispatcher dashboard hides loans (no debt.view)');

  /* switch back to admin */
  window.location.hash = '#/dashboard';
  await sleep(300);
  q('#user-menu-btn').click();
  await sleep(60);
  const adminItem = qa('#user-menu .dropdown__item').find(el => el.textContent.replace(/^[✓\s]+/, '').trim() === 'System Administrator');
  ok(!!adminItem, 'System Administrator role item found');
  if (adminItem) adminItem.click();
  await sleep(500);
  ok(/Administration/.test(q('#sidebar-nav').textContent), 'Administration returns for admin role');
  ok(q('#page-title').textContent === 'Dashboard' && q('#view-host .dash-stats') !== null, 'admin falls back to the overview dashboard');
  ok(/Loans outstanding/.test(bodyText()), 'overview dashboard shows the loans stat');
  ok(/Loan book/.test(bodyText()), 'overview dashboard shows the loan book panel');

  console.log('\n[9] CSV export (reports.export)');
  window.location.hash = '#/trips';
  await sleep(500);
  const exportBtn = qa('#view-host button, #page-actions button').find(b => /Export CSV/.test(b.textContent));
  ok(!!exportBtn, 'Export CSV button present');
  if (exportBtn) {
    exportBtn.click();
    await sleep(200);
    ok(window.__downloads.length === 1 && /\.csv$/.test(window.__downloads[0]), 'CSV download triggered', window.__downloads);
    ok(/Exported/.test(q('#toast-root').textContent), 'export toast shown');
  }

  console.log('\n[10] Sidebar collapse + mobile drawer');
  const collapsedBefore = doc.body.classList.contains('nav-collapsed');
  q('#sidebar-collapse').click();
  await sleep(80);
  ok(doc.body.classList.contains('nav-collapsed') !== collapsedBefore, 'desktop sidebar collapses/expands');
  q('#sidebar-collapse').click(); // restore
  await sleep(80);
  q('#nav-open').click();
  await sleep(80);
  ok(doc.body.classList.contains('nav-open'), 'mobile drawer opens');
  ok(q('#sidebar-overlay').hidden === false, 'drawer overlay shown');
  q('#nav-close').click();
  await sleep(80);
  ok(!doc.body.classList.contains('nav-open'), 'mobile drawer closes via #nav-close');
  ok(q('#sidebar-overlay').hidden === true, 'drawer overlay hidden');

  console.log('\n[11] Back/forward navigation');
  window.location.hash = '#/drivers';
  await sleep(400);
  ok(/Drivers/.test(q('#page-title').textContent), 'drivers screen title', q('#page-title').textContent);
  window.history.back();
  await sleep(500);
  ok(/Trips/.test(q('#page-title').textContent), 'browser back returns to the trips screen', q('#page-title').textContent);

  console.log('\n[12] Global search');
  const searchInput = q('#global-search');
  searchInput.value = 'Ankpa';
  searchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(500); // 250 ms debounce + demo delay
  ok(q('#search-results').hidden === false, 'search results panel opens');
  const searchHits = qa('#search-results .search-result');
  ok(searchHits.length >= 1, 'search finds matches for “Ankpa”', searchHits.length);
  if (searchHits.length) {
    const target = searchHits[0].getAttribute('href');
    searchHits[0].click();
    await sleep(500);
    ok(window.location.hash === target, 'clicking a result navigates', { clicked: target, now: window.location.hash });
    ok(q('#view-host').textContent.trim().length > 0, 'search result screen rendered');
  }
  searchInput.value = 'tyre';
  searchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await sleep(500);
  const loanHits = qa('#search-results .search-result').filter(el => /^#\/loans\//.test(el.getAttribute('href') || ''));
  ok(loanHits.length >= 1, 'search finds the driver loan for “tyre”', loanHits.length);
  if (loanHits.length) {
    loanHits[0].click();
    await sleep(500);
    ok(/^#\/loans\//.test(window.location.hash), 'loan search result navigates to the loan', window.location.hash);
  }

  console.log('\n[13] Quick-create ?new=1 hook + form validation');
  q('#quick-create-btn').click();
  await sleep(60);
  const quickItems = qa('#quick-create .dropdown__item');
  ok(quickItems.some(el => /New expense/.test(el.textContent)), 'quick-create lists New expense');
  const quickExpense = quickItems.find(el => /New expense/.test(el.textContent));
  if (quickExpense) quickExpense.click();
  await sleep(600);
  ok(window.location.hash.indexOf('#/expenses') === 0, 'quick-create navigates to expenses', window.location.hash);
  ok(window.location.hash.indexOf('new=1') === -1, 'the ?new=1 flag is consumed from the URL', window.location.hash);
  ok(!!q('#modal-root .modal'), 'expense modal auto-opened by the ?new=1 hook');
  const submitExp = qa('#modal-root button').find(b => /Submit expense/.test(b.textContent));
  ok(!!submitExp, 'Submit expense button present');
  if (submitExp) {
    submitExp.click(); // empty required fields
    await sleep(200);
    ok(qa('#modal-root .field.is-invalid').length >= 2, 'empty required fields are flagged inline',
      qa('#modal-root .field.is-invalid').length);
    ok(!!q('#modal-root .modal'), 'modal stays open on validation failure');
  }
  const cancelExp = qa('#modal-root button').find(b => /Cancel/.test(b.textContent));
  if (cancelExp) cancelExp.click();
  await sleep(150);
  ok(q('#modal-root').children.length === 0, 'modal closed via Cancel');

  window.location.hash = '#/settings?tab=demo';
  await sleep(500);
  ok(bodyText().includes('Reset demo data'), 'Reset demo data control present');
  ok(bodyText().includes('danlawan.db.v1'), 'storage key documented correctly');

  /* confirmation dialog (delete flow, cancelled) */
  const plannedId = evalIn('Store.list("trips").find(t => t.status === "Planned").id');
  window.location.hash = '#/trips/' + plannedId;
  await sleep(500);
  const delBtn = qa('#view-host button, #page-actions button').find(b => /^Delete$/.test(b.textContent.trim()));
  ok(!!delBtn && !delBtn.disabled, 'Delete button enabled for a Planned trip');
  if (delBtn) {
    delBtn.click();
    await sleep(250);
    ok(!!q('#modal-root .modal') && /Delete trip/.test(q('#modal-root').textContent), 'confirmation dialog opens');
    const cancelBtn = qa('#modal-root button').find(b => /^Cancel$/.test(b.textContent.trim()));
    if (cancelBtn) cancelBtn.click();
    await sleep(200);
    ok(q('#modal-root').children.length === 0, 'confirm dialog cancels cleanly');
    ok(!!evalIn('Store.find("trips", ' + JSON.stringify(plannedId) + ')'), 'trip still exists after cancel');
  }

  console.log('\n[14] Debt & loan management');
  window.location.hash = '#/loans';
  await sleep(500);
  ok(q('#page-title').textContent === 'Loans & debts', 'loans screen renders', q('#page-title').textContent);
  const bookRows = qa('#view-host a[href^="#/loans/loan-"]');
  ok(bookRows.length >= 5, 'loan book lists the seeded loans', bookRows.length);
  ok(/Principal outstanding/.test(bodyText()) && /Driver debt positions/.test(bodyText()),
    'overview stats and ledger debt positions present');

  window.location.hash = '#/loans/loan-001';
  await sleep(500);
  ok(/₦450,000\.00/.test(bodyText()), 'loan principal shown');
  ok(/₦200,000\.00/.test(bodyText()), 'derived outstanding shown (principal − repayments)');
  ok(qa('#view-host tbody tr').length === 2, 'two seeded repayments listed', qa('#view-host tbody tr').length);

  /* repayment: overpayment rejected, valid payment reduces outstanding */
  const outstandingBefore = evalIn('Store.loanMath(Store.find("loans", "loan-001")).outstandingKobo');
  const repayBtn = qa('#page-actions button').find(b => /Record repayment/.test(b.textContent));
  ok(!!repayBtn, 'Record repayment action present (debt.settle)');
  if (repayBtn) {
    repayBtn.click();
    await sleep(200);
    ok(!!q('#modal-root .modal'), 'repayment modal opens');
    const amtInput = q('#modal-root [name=amount]');
    amtInput.value = ((outstandingBefore / 100) + 500).toFixed(2);
    let modalSubmit = qa('#modal-root button').find(b => /Record repayment/.test(b.textContent));
    if (modalSubmit) modalSubmit.click();
    await sleep(450);
    ok(/exceeds the outstanding balance/.test(q('#modal-root').textContent), 'overpayment is rejected by validation');
    ok(!!q('#modal-root .modal'), 'modal stays open after rejection');
    q('#modal-root [name=amount]').value = '10';
    modalSubmit = qa('#modal-root button').find(b => /Record repayment/.test(b.textContent));
    if (modalSubmit) modalSubmit.click();
    await sleep(550);
    ok(q('#modal-root').children.length === 0, 'modal closes after valid repayment');
    const outstandingAfter = evalIn('Store.loanMath(Store.find("loans", "loan-001")).outstandingKobo');
    ok(outstandingAfter === outstandingBefore - 1000, 'outstanding reduced by ₦10.00', [outstandingBefore, outstandingAfter]);
    ok(qa('#view-host tbody tr').length === 3, 'repayment appended to the loan history', qa('#view-host tbody tr').length);
  }

  /* create a loan */
  window.location.hash = '#/loans/new';
  await sleep(500);
  const createBtn = () => qa('#view-host button, #page-actions button').find(b => /Create loan/.test(b.textContent));
  ok(!!createBtn(), 'New loan form renders');
  if (createBtn()) {
    createBtn().click();
    await sleep(200);
    ok(qa('#view-host .field.is-invalid').length >= 2, 'empty loan form flags required fields',
      qa('#view-host .field.is-invalid').length);
    q('#view-host select[name=driverId]').value = 'drv-03';
    q('#view-host [name=principal]').value = '150000';
    q('#view-host [name=purpose]').value = 'Smoke test loan';
    createBtn().click();
    await sleep(750);
    ok(window.location.hash === '#/loans/loan-006', 'created loan opens its detail page', window.location.hash);
    ok(/Smoke test loan/.test(bodyText()), 'new loan purpose shown on detail');
    ok(!!evalIn('Store.find("loans", "loan-006")'), 'loan-006 persisted to the store');
  }

  console.log('\n[15] Payment hosts, domains & payment history');
  window.location.hash = '#/hosts';
  await sleep(550);
  ok(q('#page-title').textContent === 'Payment hosts', 'hosts screen renders', q('#page-title').textContent);
  ok(qa('#view-host tbody tr').length >= 3, 'host list shows the seeded hosts', qa('#view-host tbody tr').length);
  ok(/Successful volume/.test(bodyText()), 'host overview stats present');

  const newHostBtn = qa('#page-actions button').find(b => /New host/.test(b.textContent));
  ok(!!newHostBtn, 'New host action present (gateway.manage)');
  if (newHostBtn) {
    newHostBtn.click();
    await sleep(200);
    ok(!!q('#modal-root .modal'), 'host modal opens');
    qa('#modal-root button').find(b => /Create host/.test(b.textContent)).click();
    await sleep(250);
    ok(qa('#modal-root .field.is-invalid').length >= 2, 'empty host form flags required fields',
      qa('#modal-root .field.is-invalid').length);
    q('#modal-root [name=name]').value = 'Monnify';
    q('#modal-root [name=code]').value = 'MONNIFY';
    qa('#modal-root button').find(b => /Create host/.test(b.textContent)).click();
    await sleep(650);
    ok(q('#modal-root').children.length === 0, 'host created, modal closed');
    ok(/Monnify/.test(q('#view-host').textContent), 'new host appears in the list');
    ok(!!evalIn('Store.list("paymentHosts").find(h => h.code === "MONNIFY")'), 'host persisted to the store');
  }

  window.location.hash = '#/hosts/phost-001';
  await sleep(550);
  ok(/Paystack/.test(bodyText()), 'host detail renders');
  ok(/Registered domains/.test(bodyText()) && /Recent payments/.test(bodyText()),
    'host detail shows its domains and payment history');

  window.location.hash = '#/domains';
  await sleep(550);
  const newDomBtn = qa('#page-actions button').find(b => /New domain/.test(b.textContent));
  ok(!!newDomBtn, 'New domain action present');
  if (newDomBtn) {
    newDomBtn.click();
    await sleep(200);
    q('#modal-root [name=domain]').value = 'not_a_domain';
    qa('#modal-root button').find(b => /Add domain/.test(b.textContent)).click();
    await sleep(450);
    ok(/valid domain/.test(q('#modal-root').textContent), 'invalid domain rejected');
    q('#modal-root [name=domain]').value = 'pay.test-site.ng';
    qa('#modal-root button').find(b => /Add domain/.test(b.textContent)).click();
    await sleep(650);
    ok(q('#modal-root').children.length === 0, 'domain added, modal closed');
    ok(/pay\.test-site\.ng/.test(q('#view-host').textContent), 'new domain appears in the list');
  }
  const verifyBtn = qa('#view-host button').find(b => /^Verify$/.test(b.textContent.trim()));
  ok(!!verifyBtn, 'Verify action offered on pending domains');
  if (verifyBtn) {
    verifyBtn.click();
    await sleep(650);
    ok(evalIn('Store.list("paymentDomains").filter(d => d.status === "Verified").length') === 5,
      'one pending domain marked verified');
  }

  window.location.hash = '#/payments';
  await sleep(550);
  ok(qa('#view-host tbody tr').length >= 15, 'payment history lists the seeded payments', qa('#view-host tbody tr').length);
  ok(/Successful volume/.test(bodyText()) && /Net settled/.test(bodyText()), 'payment stats present');

  const recBtn = qa('#page-actions button').find(b => /Record payment/.test(b.textContent));
  ok(!!recBtn, 'Record payment action present (payment.record)');
  if (recBtn) {
    recBtn.click();
    await sleep(200);
    qa('#modal-root button').find(b => /Record payment/.test(b.textContent)).click();
    await sleep(250);
    ok(qa('#modal-root .field.is-invalid').length >= 3, 'empty payment form flags required fields',
      qa('#modal-root .field.is-invalid').length);
    q('#modal-root [name=reference]').value = 'SMOKE-REF-900';
    q('#modal-root [name=payerName]').value = 'Smoke Test Payer';
    q('#modal-root [name=amount]').value = '1000';
    q('#modal-root [name=fee]').value = '1000';
    qa('#modal-root button').find(b => /Record payment/.test(b.textContent)).click();
    await sleep(450);
    ok(/less than the amount/.test(q('#modal-root').textContent), 'fee ≥ amount rejected');
    q('#modal-root [name=fee]').value = '15';
    qa('#modal-root button').find(b => /Record payment/.test(b.textContent)).click();
    await sleep(700);
    ok(q('#modal-root').children.length === 0, 'payment recorded, modal closed');
    ok(evalIn('Store.list("gatewayPayments").find(p => p.reference === "SMOKE-REF-900") !== undefined'),
      'payment persisted to the store');
    ok(evalIn('Store.list("gatewayPayments").length') === 16, 'payment count is 16');
  }

  console.log('\n[16] Route sweep — every screen renders without errors');
  const sweep = [
    '#/dashboard', '#/dispatch',
    '#/trips', '#/trips/new', '#/trips/TRP-001', '#/trips/TRP-001/edit',
    '#/trips/TRP-001?tab=timeline', '#/trips/TRP-001?tab=waybills',
    '#/trips/TRP-001?tab=expenses', '#/trips/TRP-001?tab=reconciliation',
    '#/drivers', '#/drivers/drv-01', '#/drivers/drv-01/statement',
    '#/trucks', '#/trucks/trk-t015b',
    '#/routes', '#/routes/new', '#/routes/rt-ankpa-opella', '#/routes/rt-ankpa-opella/edit',
    '#/customers', '#/customers/cus-bua', '#/orders', '#/orders/ord-011',
    '#/waybills', '#/waybills/wb-002/print',
    '#/manifests', '#/manifests/man-001', '#/manifests/man-001/print',
    '#/expenses', '#/expenses?tab=expenses', '#/expenses?tab=advances',
    '#/expenses?tab=reconcile', '#/expenses?tab=source',
    '#/ledger', '#/ledger/drv-01',
    '#/loans', '#/loans/new', '#/loans/loan-001',
    '#/hosts', '#/hosts/phost-001', '#/domains', '#/payments',
    '#/invoices', '#/invoices/new', '#/invoices/inv-001', '#/invoices/inv-001/print',
    '#/reports', '#/users', '#/admin/roles', '#/settings', '#/audit'
  ];
  const sweepFailures = [];
  const errBefore = consoleErrors.length;
  for (const hash of sweep) {
    window.location.hash = hash;
    await sleep(360);
    const title = q('#page-title').textContent;
    const host = q('#view-host').textContent;
    if (/Page not found/.test(title)) sweepFailures.push(hash + ' → page not found');
    else if (/state--error/.test(q('#view-host').innerHTML)) sweepFailures.push(hash + ' → error state: ' + host.slice(0, 120));
    else if (/Failed to load|Screen failed to load/.test(host)) sweepFailures.push(hash + ' → load failure: ' + host.slice(0, 120));
    else if (!host.trim()) sweepFailures.push(hash + ' → empty view');
  }
  ok(sweepFailures.length === 0, 'all ' + sweep.length + ' routes rendered cleanly', sweepFailures.slice(0, 5));
  ok(consoleErrors.length === errBefore, 'no console errors raised during the sweep',
    consoleErrors.slice(errBefore, errBefore + 4));

  console.log('\n[17] Console cleanliness');
  ok(cssWarnings.length >= 0, 'css parser warnings (non-fatal) recorded: ' + cssWarnings.length);
  ok(consoleErrors.length === 0, 'no console errors / uncaught exceptions', consoleErrors.slice(0, 6));

  window.close();
  console.log('');
  if (failures) { console.log(failures + ' smoke check(s) FAILED'); process.exit(1); }
  console.log('All smoke checks passed.');
  process.exit(0);
}

main().catch(e => {
  console.error('SMOKE TEST CRASHED:', e);
  process.exit(1);
});
