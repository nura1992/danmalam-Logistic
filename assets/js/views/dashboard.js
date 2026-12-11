/*
 * dashboard.js — role-specific dashboards (the #/dashboard route picks one
 * automatically from the demo role) + the Dispatch board screen.
 *   driver            → My dashboard (own trips, waybills, ledger, expenses)
 *   finance*          → Finance dashboard (money, VAT, advances, receivables)
 *   ops/dispatcher/fleet → Operations dashboard (dispatch focus)
 *   admin/auditor     → Overview dashboard (everything)
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* ---------------------- role → dashboard routing ---------------------- */
  Views.dashboard = async function (container, params, query) {
    const role = Store.getSession().roleId;
    if (role === 'driver') return Views.driverDashboard(container, params, query);
    if (['finance', 'finance-approver', 'accountant'].indexOf(role) !== -1) return Views.financeDashboard(container, params, query);
    if (['ops', 'dispatcher', 'fleet'].indexOf(role) !== -1) return Views.opsDashboard(container, params, query);
    return Views.overviewDashboard(container, params, query);
  };

  /* ------------------------- shared dashboard bits ---------------------- */
  function toneFor(s) {
    const t = Store.statusTone(s);
    return t === 'green' ? 'green' : t === 'amber' ? 'amber' : t === 'red' ? 'red' : t === 'blue' ? 'blue' : 'grey';
  }
  function compactNaira(kobo) {
    const n = kobo / 100;
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1) + 'm';
    if (Math.abs(n) >= 1e3) return Math.round(n / 1e3) + 'k';
    return String(Math.round(n));
  }
  function monthShort(iso) {
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  }
  function shiftDays(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function docName(k) {
    return k === 'insuranceExpiryISO' ? 'Insurance' : k === 'roadworthyExpiryISO' ? 'Roadworthiness' : 'Licence';
  }
  /* Loan book card — outstanding = principal − repayments (derived). */
  function loanBookCard(data, title) {
    return UI.card({
      title: title || 'Loan book',
      subtitle: 'Outstanding = principal − repayments',
      actions: UI.linkButton({ label: 'All loans', href: '#/loans', size: 'sm', variant: 'ghost' }),
      body: (data.loans || []).length ? UI.table({
        caption: title || 'Loan book', rows: data.loans,
        columns: [
          { key: 'id', label: 'Loan', render: l => h('a', { class: 'link', href: '#/loans/' + l.id, text: l.id }) },
          { key: 'driver', label: 'Driver', render: l => h('a', { class: 'link', href: '#/ledger/' + l.driverId, text: Store.driverName(l.driverId) }) },
          { key: 'purpose', label: 'Purpose', render: l => l.purpose || '—' },
          { key: 'principalKobo', label: 'Principal', align: 'right', render: l => UI.fmtMoney(l.principalKobo) },
          { key: 'outstandingKobo', label: 'Outstanding', align: 'right', render: l => UI.fmtMoney(l.outstandingKobo) },
          { key: 'status', label: 'Status', render: l => UI.badge(l.status) }
        ]
      }) : UI.emptyState('No loans booked', 'Driver loans booked from Loans & debts will appear here.')
    });
  }

  function statusChart(data) {
    const statusOrder = Store.tripStatusFlow().concat(Store.tripStatusExceptions()).filter(x => data.byStatus[x]);
    const items = statusOrder.map(x => ({ label: x, value: data.byStatus[x], tone: toneFor(x) }));
    return UI.card({
      title: 'Trips by status', subtitle: 'Counts update as demo data changes',
      body: h('div', { class: 'chart-box' }, UI.barChartH(items, { formatValue: v => String(v), padL: 160 }))
    });
  }

  /* Needs-attention list. `opts.kinds` limits item categories so dashboards
     never link to screens the current demo role cannot open. */
  function needsAttention(data, opts) {
    opts = opts || {};
    const kinds = opts.kinds || ['delayed', 'onHold', 'waiting', 'invoices', 'unbilled', 'docs', 'balances'];
    const has = k => kinds.indexOf(k) !== -1;
    const items = [];
    if (has('delayed')) data.delayed.forEach(t => items.push({ text: 'Delayed: ' + t.code + ' at ' + t.location, href: '#/trips/' + t.id, tone: 'red' }));
    if (has('onHold')) data.onHold.forEach(t => items.push({ text: 'On hold: ' + t.code, href: '#/trips/' + t.id, tone: 'amber' }));
    if (has('waiting')) data.waitingTooLong.slice(0, 4).forEach(t =>
      items.push({ text: 'Waiting beyond ' + Store.settings().alertThresholdHours + 'h: ' + t.code + ' (' + t.status + ')', href: '#/trips/' + t.id, tone: 'amber' }));
    if (has('invoices')) (Store.list('invoices') || []).filter(i => i.status === 'Overdue').forEach(i =>
      items.push({ text: 'Overdue invoice: ' + i.number, href: '#/invoices/' + i.id, tone: 'red' }));
    if (has('unbilled') && data.unbilledWaybills.length) {
      items.push({ text: data.unbilledWaybills.length + ' delivered waybill(s) not yet invoiced', href: '#/waybills?unbilled=1', tone: 'amber' });
    }
    if (has('docs')) {
      data.expiredDocs.slice(0, 3).forEach(x => {
        const label = x.truck ? Store.truckLabel(x.truck) + ' — ' + docName(x.doc) : (x.driver ? x.driver.name + ' — licence' : 'document');
        items.push({ text: 'Expired: ' + label + ' (' + x.expiry + ')', href: x.truck ? '#/trucks/' + x.truck.id : '#/drivers/' + x.driver.id, tone: 'red' });
      });
      data.expiringDocs.slice(0, 2).forEach(x =>
        items.push({ text: 'Expiring soon: ' + Store.truckLabel(x.truck) + ' — ' + docName(x.doc) + ' (' + x.expiry + ')', href: '#/trucks/' + x.truck.id, tone: 'amber' }));
    }
    if (has('balances')) data.driverAttention.slice(0, 4).forEach(a =>
      items.push({ text: 'Driver balance ' + UI.fmtMoney(a.balanceKobo) + ' — ' + a.driver.name, href: '#/ledger/' + a.driver.id, tone: a.balanceKobo < 0 ? 'red' : 'blue' }));

    return UI.card({
      title: 'Needs attention',
      subtitle: opts.subtitle || 'Delayed trips, overdue debts, expired documents, unbilled deliveries',
      body: items.length
        ? h('ul', { class: 'attention' }, items.slice(0, 12).map(it =>
            h('li', { class: 'attention__item attention__item--' + it.tone },
              h('a', { href: it.href, class: 'attention__link', text: it.text }))))
        : UI.emptyState('All clear', 'No items need attention right now.')
    });
  }

  /* =====================================================================
   * OVERVIEW DASHBOARD (admin / auditor / fallback)
   * =================================================================== */
  Views.overviewDashboard = async function (container, params, query) {
    Views.setHeader({ title: 'Dashboard', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }] });
    const role = Store.getSession().roleId;
    let range = query.range || 'all';

    const rangeSel = UI.select({
      name: 'range', value: range,
      options: [
        { value: 'all', label: 'All time' },
        { value: 'today', label: 'Today' },
        { value: '7d', label: 'Last 7 days' },
        { value: '30d', label: 'Last 30 days' }
      ]
    });
    rangeSel.addEventListener('change', () => { range = rangeSel.value; load(); });

    const header = h('div', { class: 'page-toolbar' },
      Views.filterBar([
        Views.filterField('Date range', rangeSel)
      ]),
      h('div', { class: 'page-toolbar__actions' },
        UI.button({ label: 'Refresh', icon: 'refresh', variant: 'secondary', onClick: () => load() })));
    container.appendChild(header);

    const content = h('div');
    container.appendChild(content);

    function rangeParams() {
      const today = Store.todayISO();
      if (range === 'today') return { from: today, to: today };
      if (range === '7d') return { from: shift(today, -6), to: today };
      if (range === '30d') return { from: shift(today, -29), to: today };
      return {};
    }
    function shift(iso, days) {
      const d = new Date(iso + 'T00:00:00');
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    }

    async function load() {
      await Views.asyncRender(content, () => API.dashboard(rangeParams()), render);
    }

    function render(data) {
      const isFinance = ['finance', 'finance-approver', 'accountant'].indexOf(role) !== -1;
      const isDispatchy = ['ops', 'dispatcher', 'fleet'].indexOf(role) !== -1;
      const isDriver = Store.isDriverRole();

      /* ---------- stat cards (order depends on role) ---------- */
      const opsCards = [
        UI.statCard({ label: isDriver ? 'My active trips' : 'Active trips', value: String(data.activeCount), href: '#/dispatch', hint: 'Open dispatch board' }),
        UI.statCard({ label: 'Trucks waiting for load', value: String(data.waitingCount), href: '#/dispatch?status=Waiting%20Load', tone: data.waitingCount ? 'amber' : undefined }),
        UI.statCard({ label: 'Loaded trucks', value: String(data.loadedCount), href: '#/dispatch?status=Loaded', tone: data.loadedCount ? 'green' : undefined }),
        UI.statCard({ label: 'Trucks in transit', value: String(data.inTransitCount), href: '#/dispatch?status=In%20Transit', tone: data.inTransitCount ? 'blue' : undefined }),
        UI.statCard({ label: 'Deliveries due today', value: String(data.dueTodayCount), href: '#/dispatch', tone: data.dueTodayCount ? 'amber' : undefined }),
        UI.statCard({ label: 'Tonnes transported', value: UI.fmtWeight(data.tonnesTransportedMt), href: '#/reports?r=waybill-tonnage' })
      ];
      const finCards = [
        UI.statCard({ label: 'Customer invoicing (excl. VAT)', value: UI.fmtMoney(data.invoicingExVatKobo), href: '#/invoices', hint: 'All non-void invoices' }),
        UI.statCard({ label: 'Outstanding customer invoices', value: UI.fmtMoney(data.outstandingInvoicesKobo), href: '#/invoices?status=Issued', tone: 'red', hint: data.outstandingInvoicesCount + ' invoice(s) unpaid' }),
        UI.statCard({ label: 'Expenses awaiting reconciliation', value: UI.fmtMoney(data.expensesAwaitingKobo), href: '#/expenses?tab=reconcile', tone: 'amber', hint: data.expensesAwaitingCount + ' item(s)' }),
        UI.statCard({
          label: 'Driver balances requiring attention', value: String(data.driverAttention.length),
          href: '#/ledger', tone: data.driverAttention.length ? 'red' : 'green',
          hint: data.driverAttention.length ? 'Balances ≥ ' + UI.fmtMoney(Store.settings().driverAttentionThresholdKobo) : 'None above threshold'
        }),
        UI.statCard({
          label: 'Loans outstanding', value: UI.fmtMoney(data.loansOutstandingKobo), href: '#/loans',
          tone: data.loansActiveCount ? 'red' : 'green',
          hint: data.loansActiveCount + ' active · ' + UI.fmtMoney(data.loansCollectedKobo) + ' collected'
        }),
        UI.statCard({ label: 'Delivered but unbilled', value: String(data.unbilledWaybills.length), href: '#/waybills?unbilled=1', tone: data.unbilledWaybills.length ? 'amber' : undefined }),
        UI.statCard({ label: 'Trips in range', value: String(data.tripCount), href: '#/trips' })
      ];
      const cards = isFinance ? finCards.concat(opsCards.slice(5))
        : isDispatchy ? opsCards.concat(finCards.slice(3, 5))
        : isDriver ? opsCards.slice(0, 5).concat([finCards[3]])
        : finCards.slice(0, 5).concat(opsCards);

      container.querySelectorAll('.dash-stats').forEach(n => n.remove());
      const stats = h('div', { class: 'dash-stats' }, UI.sectionTitle(isFinance ? 'Finance first' : isDriver ? 'My operations' : 'Operations'), UI.statRow(cards));

      /* ---------- charts ---------- */
      UI.clear(content);
      content.appendChild(stats);

      const statusOrder = Store.tripStatusFlow().concat(Store.tripStatusExceptions()).filter(s => data.byStatus[s]);
      const statusItems = statusOrder.map(s => ({ label: s, value: data.byStatus[s], tone: toneFor(s) }));
      const tonnageDays = Object.keys(data.tonnageByDay).sort().slice(-7).map(d => ({
        label: d.slice(8) + ' ' + monthShort(d), value: Math.round(data.tonnageByDay[d] / 1000 * 10) / 10
      }));
      const invoiceMonths = Object.keys(data.invoiceByMonth).sort().map(m => ({
        label: monthShort(m + '-01'), value: Math.round(data.invoiceByMonth[m] / 100)
      }));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Trips by status', subtitle: 'Counts update as demo data changes',
          body: h('div', { class: 'chart-box' },
            UI.barChartH(statusItems, { formatValue: v => String(v), padL: 160 }))
        }),
        UI.card({
          title: 'Tonnes transported (completed trips)', subtitle: 'Last 7 active days in range — tonnes',
          body: h('div', { class: 'chart-box' },
            UI.barChartV(tonnageDays, { formatValue: v => String(Math.round(v)), formatAxis: v => String(Math.round(v)) }))
        })
      ));
      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Invoice value by month (excl. VAT)', subtitle: 'Kobo-safe totals, VAT held separate',
          body: h('div', { class: 'chart-box' },
            UI.barChartV(invoiceMonths, { formatValue: v => compactNaira(v * 100), formatAxis: v => compactNaira(v * 100) }))
        }),
        needsAttention(data)
      ));

      /* ---------- loan book ---------- */
      if (Store.can('debt.view')) content.appendChild(loanBookCard(data));

      /* ---------- recent activity ---------- */
      content.appendChild(UI.card({
        title: 'Recent activity', subtitle: 'From the audit trail',
        actions: Store.can('audit.view') ? UI.linkButton({ label: 'Audit log', href: '#/audit', size: 'sm', variant: 'ghost' }) : null,
        body: data.activity.length
          ? h('ul', { class: 'activity' }, data.activity.map(a =>
              h('li', { class: 'activity__item' },
                h('span', { class: 'activity__dot', 'aria-hidden': 'true' }),
                h('div', { class: 'activity__body' },
                  h('p', { class: 'activity__text', text: a.summary }),
                  h('p', { class: 'activity__meta', text: Store.userName(a.userId) + ' · ' + UI.fmtDateTime(a.atISO) + (a.entityId ? ' · ' + a.entityId : '') }))))) 
          : UI.emptyState('No activity yet', 'Actions performed in the demo will appear here.')
      }));
      Views.setHeader({ title: 'Dashboard', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }] });
    }

    await load();
  };

  /* =====================================================================
   * DRIVER DASHBOARD — own trips, waybills, account and expenses only
   * =================================================================== */
  Views.driverDashboard = async function (container, params, query) {
    Views.setHeader({
      title: 'My dashboard',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'My dashboard' }],
      actions: [
        UI.linkButton({ label: 'My trips', href: '#/trips', icon: 'trip', variant: 'secondary' }),
        Store.can('expense.submit') ? UI.linkButton({ label: 'New expense', href: '#/expenses?new=1', icon: 'plus', variant: 'primary' }) : null
      ].filter(Boolean)
    });
    const content = h('div');
    container.appendChild(content);
    const me = Store.scopedDriverId();

    await Views.asyncRender(content, () => Promise.all([
      API.dashboard({}), API.listTrips({}), API.listWaybills({}), API.ledger(me), API.listExpenses({})
    ]), parts => renderDriver(parts[0], parts[1], parts[2], parts[3], parts[4]));

    function renderDriver(data, trips, waybills, lg, expenses) {
      UI.clear(content);
      const driver = Store.find('drivers', me) || {};
      const active = trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled')
        .sort((a, b) => String(b.lastUpdateISO || '').localeCompare(String(a.lastUpdateISO || '')));
      const advances = Store.list('advances').filter(a => a.driverId === me);
      const advAwaiting = advances.filter(a => a.status === 'Requested' || a.status === 'Approved');
      const expAwaiting = expenses.filter(e => !e.reconciled && ['Submitted', 'Approved', 'Disbursed'].indexOf(e.status) !== -1);
      const balance = lg.closingKobo;
      const today = Store.todayISO();
      const lic = driver.licenceExpiryISO;

      if (lic && lic < today) {
        content.appendChild(UI.banner('red', 'Your licence expired on ' + UI.fmtDate(lic) + ' — dispatch until it is renewed is suspended.'));
      } else if (lic && lic <= shiftDays(today, 30)) {
        content.appendChild(UI.banner('amber', 'Your licence expires on ' + UI.fmtDate(lic) + ' — schedule a renewal.'));
      }

      content.appendChild(h('div', { class: 'dash-stats' }, UI.sectionTitle('My operations'),
        UI.statRow([
          UI.statCard({ label: 'My active trips', value: String(active.length), href: '#/trips', tone: active.length ? 'blue' : undefined }),
          UI.statCard({ label: 'Deliveries due today', value: String(data.dueTodayCount), href: '#/trips', tone: data.dueTodayCount ? 'amber' : undefined }),
          UI.statCard({
            label: 'My ledger balance', value: UI.fmtMoney(balance), href: '#/ledger/' + me,
            tone: balance < 0 ? 'red' : 'green', hint: balance < 0 ? 'Owed to the company' : 'Credit position'
          }),
          UI.statCard({
            label: 'Advances awaiting reconciliation', value: String(advAwaiting.length), href: '#/expenses?tab=advances',
            tone: advAwaiting.length ? 'amber' : undefined, hint: UI.fmtMoney(advAwaiting.reduce((sum, a) => sum + (a.amountKobo || 0), 0))
          }),
          UI.statCard({ label: 'My expenses awaiting action', value: String(expAwaiting.length), href: '#/expenses?tab=expenses', tone: expAwaiting.length ? 'amber' : undefined }),
          UI.statCard({ label: 'Tonnes delivered', value: UI.fmtWeight(data.tonnesTransportedMt), href: '#/waybills' }),
          UI.statCard({
            label: 'My loans outstanding', value: UI.fmtMoney(data.loansOutstandingKobo), href: '#/loans',
            tone: data.loansActiveCount ? 'amber' : 'green',
            hint: data.loansActiveCount + ' active loan(s)'
          })
        ])));

      content.appendChild(needsAttention(data, {
        kinds: ['delayed', 'onHold', 'waiting', 'balances'],
        subtitle: 'My delayed or held trips, long waits and account-balance alerts'
      }));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'My active trips',
          actions: UI.linkButton({ label: 'All trips', href: '#/trips', size: 'sm', variant: 'ghost' }),
          body: active.length ? UI.table({
            caption: 'My active trips', rows: active.slice(0, 6),
            columns: [
              { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
              { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
              { key: 'truck', label: 'Truck', render: t => Store.truckShort(Store.find('trucks', t.truckId)) },
              { key: 'route', label: 'Route', render: t => Store.routeName(t.routeId) },
              { key: 'loc', label: 'Location', render: t => t.location || '—' },
              { key: 'upd', label: 'Last update', render: t => UI.fmtDateTime(t.lastUpdateISO) }
            ]
          }) : UI.emptyState('No active trips', 'New assignments from dispatch will appear here.')
        }),
        UI.card({
          title: 'My waybills',
          body: waybills.length ? UI.table({
            caption: 'My waybills', rows: waybills.slice(0, 6),
            columns: [
              { key: 'number', label: 'Number', render: w => h('span', { class: 'mono', text: w.number }) },
              { key: 'status', label: 'Status', render: w => UI.badge(w.status) },
              { key: 'weight', label: 'Weight (t)', align: 'right', render: w => Money.weight(w.weightMt) },
              { key: 'billed', label: 'Invoiced', render: w => w.billedInvoiceId ? 'Yes' : 'No' },
              { key: 'created', label: 'Created', render: w => UI.fmtDate(w.createdAtISO) }
            ]
          }) : UI.emptyState('No waybills yet', 'Waybills issued for your trips will appear here.')
        })
      ));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'My advances',
          actions: UI.linkButton({ label: 'All advances', href: '#/expenses?tab=advances', size: 'sm', variant: 'ghost' }),
          body: advances.length ? UI.table({
            caption: 'My advances', rows: advances.slice(0, 5),
            columns: [
              { key: 'amount', label: 'Amount', align: 'right', render: a => UI.fmtMoney(a.amountKobo) },
              { key: 'status', label: 'Status', render: a => UI.badge(a.status) },
              { key: 'trip', label: 'Trip', render: a => a.tripId ? h('a', { class: 'link', href: '#/trips/' + a.tripId, text: a.tripId }) : '—' },
              { key: 'asked', label: 'Requested', render: a => UI.fmtDate(a.requestedAtISO) }
            ]
          }) : UI.emptyState('No advances', 'Cash advances you request will appear here.')
        }),
        UI.card({
          title: 'My expense submissions',
          body: expenses.length ? UI.table({
            caption: 'My expenses', rows: expenses.slice(0, 5),
            columns: [
              { key: 'cat', label: 'Category', render: e => e.sourceLabel && e.sourceLabel !== e.category ? e.category + ' (' + e.sourceLabel + ')' : e.category },
              { key: 'amount', label: 'Amount', align: 'right', render: e => UI.fmtMoney(e.amountKobo) },
              { key: 'status', label: 'Status', render: e => UI.badge(e.status) },
              { key: 'date', label: 'Date', render: e => UI.fmtDate(e.dateISO) }
            ]
          }) : UI.emptyState('No expenses submitted', 'Submit fuel, meal and trip expenses from the expenses screen.')
        })
      ));

      content.appendChild(loanBookCard(data, 'My loans'));
    }
  };

  /* =====================================================================
   * FINANCE DASHBOARD — receivables, VAT, expenses, advances, cash
   * =================================================================== */
  Views.financeDashboard = async function (container, params, query) {
    Views.setHeader({
      title: 'Finance dashboard',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Finance dashboard' }],
      actions: [
        Store.can('invoice.create') ? UI.linkButton({ label: 'New invoice', href: '#/invoices/new', icon: 'plus', variant: 'primary' }) : null,
        UI.linkButton({ label: 'Expenses', href: '#/expenses', icon: 'money', variant: 'secondary' }),
        UI.linkButton({ label: 'Reports', href: '#/reports', icon: 'report', variant: 'secondary' })
      ].filter(Boolean)
    });
    const content = h('div');
    container.appendChild(content);

    await Views.asyncRender(content, () => Promise.all([
      API.dashboard({}), API.listInvoices({}), Promise.resolve(Store.expenseReport({}))
    ]), parts => renderFinance(parts[0], parts[1], parts[2]));

    function renderFinance(data, invoices, rep) {
      UI.clear(content);
      const unpaid = invoices.filter(i => ['Issued', 'Part Paid', 'Overdue'].indexOf(i.status) !== -1)
        .map(i => ({ inv: i, out: Money.outstandingKobo(i) }))
        .sort((a, b) => b.out - a.out);
      const advances = Store.list('advances').filter(a => a.status === 'Requested' || a.status === 'Approved');
      const invoiceMonths = Object.keys(data.invoiceByMonth).sort().map(m => ({
        label: monthShort(m + '-01'), value: Math.round(data.invoiceByMonth[m] / 100)
      }));
      const catItems = Object.keys(rep.byCategory).map(k => ({
        label: k, value: Math.round(rep.byCategory[k] / 100), tone: k === 'Fuel' ? 'blue' : 'navy'
      })).sort((a, b) => b.value - a.value);
      const roleId = Store.getSession().roleId;
      const attnKinds = roleId === 'accountant'
        ? ['delayed', 'onHold', 'waiting', 'invoices', 'unbilled', 'balances']
        : undefined;

      content.appendChild(h('div', { class: 'dash-stats' }, UI.sectionTitle('Money first'),
        UI.statRow([
          UI.statCard({ label: 'Outstanding customer invoices', value: UI.fmtMoney(data.outstandingInvoicesKobo), href: '#/invoices', tone: 'red', hint: data.outstandingInvoicesCount + ' invoice(s) unpaid' }),
          UI.statCard({ label: 'Customer invoicing (excl. VAT)', value: UI.fmtMoney(data.invoicingExVatKobo), href: '#/invoices' }),
          UI.statCard({ label: 'VAT held (separate from revenue)', value: UI.fmtMoney(data.vatCollectedKobo), href: '#/invoices', hint: 'Configurable rate — 7.5% sample' }),
          UI.statCard({ label: 'Expenses awaiting reconciliation', value: UI.fmtMoney(data.expensesAwaitingKobo), href: '#/expenses?tab=reconcile', tone: 'amber', hint: data.expensesAwaitingCount + ' item(s)' }),
          UI.statCard({ label: 'Advances awaiting action', value: UI.fmtMoney(data.advancesAwaitingKobo), href: '#/expenses?tab=advances', tone: 'amber', hint: data.advancesAwaitingCount + ' request(s)' }),
          UI.statCard({ label: 'Delivered but unbilled', value: String(data.unbilledWaybills.length), href: '#/waybills?unbilled=1', tone: data.unbilledWaybills.length ? 'amber' : undefined }),
          UI.statCard({
            label: 'Loans outstanding', value: UI.fmtMoney(data.loansOutstandingKobo), href: '#/loans',
            tone: data.loansActiveCount ? 'red' : 'green',
            hint: data.loansActiveCount + ' active · ' + UI.fmtMoney(data.loansCollectedKobo) + ' collected'
          })
        ])));

      content.appendChild(h('div', { class: 'grid grid--2' },
        needsAttention(data, {
          kinds: attnKinds,
          subtitle: 'Overdue invoices, unbilled deliveries, driver balances, delayed trips'
        }),
        UI.card({
          title: 'Unpaid invoices', subtitle: 'Highest outstanding first',
          actions: UI.linkButton({ label: 'All invoices', href: '#/invoices', size: 'sm', variant: 'ghost' }),
          body: unpaid.length ? UI.table({
            caption: 'Unpaid invoices', rows: unpaid.slice(0, 6),
            columns: [
              { key: 'num', label: 'Invoice', render: r => h('a', { class: 'link', href: '#/invoices/' + r.inv.id, text: r.inv.number }) },
              { key: 'cust', label: 'Customer', render: r => Store.customerName(r.inv.customerId) },
              { key: 'out', label: 'Outstanding', align: 'right', render: r => UI.fmtMoney(r.out) },
              { key: 'status', label: 'Status', render: r => UI.badge(r.inv.status) },
              { key: 'due', label: 'Due', render: r => UI.fmtDate(r.inv.dueDateISO) }
            ]
          }) : UI.emptyState('Nothing outstanding', 'All issued invoices are settled.')
        })
      ));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Advances awaiting action',
          actions: UI.linkButton({ label: 'Open advances', href: '#/expenses?tab=advances', size: 'sm', variant: 'ghost' }),
          body: advances.length ? UI.table({
            caption: 'Pending advances', rows: advances.slice(0, 5),
            columns: [
              { key: 'driver', label: 'Driver', render: a => h('a', { class: 'link', href: '#/drivers/' + a.driverId, text: Store.driverName(a.driverId) }) },
              { key: 'amount', label: 'Amount', align: 'right', render: a => UI.fmtMoney(a.amountKobo) },
              { key: 'status', label: 'Status', render: a => UI.badge(a.status) },
              { key: 'asked', label: 'Requested', render: a => UI.fmtDate(a.requestedAtISO) }
            ]
          }) : UI.emptyState('No pending advances', 'Requested and approved-but-undisbursed advances appear here.')
        }),
        UI.card({
          title: 'Delivered but unbilled',
          actions: UI.linkButton({ label: 'Waybills', href: '#/waybills?unbilled=1', size: 'sm', variant: 'ghost' }),
          body: data.unbilledWaybills.length ? UI.table({
            caption: 'Unbilled deliveries', rows: data.unbilledWaybills.slice(0, 5),
            columns: [
              { key: 'number', label: 'Waybill', render: w => h('a', { class: 'link', href: '#/waybills', text: w.number }) },
              { key: 'trip', label: 'Trip', render: w => w.tripId || '—' },
              { key: 'weight', label: 'Weight (t)', align: 'right', render: w => Money.weight(w.weightMt) },
              {
                key: 'act', label: '', align: 'right',
                render: w => Store.can('invoice.create') ? UI.linkButton({ label: 'Invoice', href: '#/invoices/new', size: 'sm', variant: 'ghost' }) : null
              }
            ]
          }) : UI.emptyState('Everything is billed', 'No delivered waybills are waiting for an invoice.')
        })
      ));

      content.appendChild(loanBookCard(data));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Invoice value by month (excl. VAT)', subtitle: 'Kobo-safe totals, VAT held separate',
          body: h('div', { class: 'chart-box' },
            UI.barChartV(invoiceMonths, { formatValue: v => compactNaira(v * 100), formatAxis: v => compactNaira(v * 100) }))
        }),
        UI.card({
          title: 'Operating expenses by category', subtitle: '₦ calculated from entries — Bashi excluded',
          body: h('div', { class: 'chart-box' },
            UI.barChartH(catItems, { formatValue: v => v.toLocaleString('en-NG'), padL: 160 }))
        })
      ));
    }
  };

  /* =====================================================================
   * OPERATIONS DASHBOARD — dispatch focus for ops/dispatcher/fleet
   * =================================================================== */
  Views.opsDashboard = async function (container, params, query) {
    Views.setHeader({
      title: 'Operations dashboard',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Operations dashboard' }],
      actions: [
        Store.can('trip.create') ? UI.linkButton({ label: 'New trip', href: '#/trips/new', icon: 'plus', variant: 'primary' }) : null,
        UI.linkButton({ label: 'Dispatch board', href: '#/dispatch', icon: 'dispatch', variant: 'secondary' })
      ].filter(Boolean)
    });
    const content = h('div');
    container.appendChild(content);

    await Views.asyncRender(content, () => API.dashboard({}), data => {
      UI.clear(content);
      const roleId = Store.getSession().roleId;
      const attnKinds = roleId === 'dispatcher'
        ? ['delayed', 'onHold', 'waiting', 'unbilled', 'docs']
        : roleId === 'fleet'
          ? ['delayed', 'onHold', 'waiting', 'docs']
          : undefined;

      content.appendChild(h('div', { class: 'dash-stats' }, UI.sectionTitle('Dispatch focus'),
        UI.statRow([
          UI.statCard({ label: 'Active trips', value: String(data.activeCount), href: '#/dispatch', hint: 'Open dispatch board' }),
          UI.statCard({ label: 'Trucks waiting for load', value: String(data.waitingCount), href: '#/dispatch?status=Waiting%20Load', tone: data.waitingCount ? 'amber' : undefined }),
          UI.statCard({ label: 'Loaded trucks', value: String(data.loadedCount), href: '#/dispatch?status=Loaded', tone: data.loadedCount ? 'green' : undefined }),
          UI.statCard({ label: 'Trucks in transit', value: String(data.inTransitCount), href: '#/dispatch?status=In%20Transit', tone: data.inTransitCount ? 'blue' : undefined }),
          UI.statCard({ label: 'Deliveries due today', value: String(data.dueTodayCount), href: '#/dispatch', tone: data.dueTodayCount ? 'amber' : undefined }),
          UI.statCard({ label: 'Tonnes transported', value: UI.fmtWeight(data.tonnesTransportedMt), href: '#/reports?r=waybill-tonnage' }),
          Store.can('debt.view') ? UI.statCard({
            label: 'Loans outstanding', value: UI.fmtMoney(data.loansOutstandingKobo), href: '#/loans',
            tone: data.loansActiveCount ? 'red' : 'green',
            hint: data.loansActiveCount + ' active · ' + UI.fmtMoney(data.loansCollectedKobo) + ' collected'
          }) : null
        ])));

      content.appendChild(needsAttention(data, {
        kinds: attnKinds,
        subtitle: 'Delayed trips, long waits, expired documents and unbilled deliveries'
      }));

      content.appendChild(h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Deliveries due today',
          actions: UI.linkButton({ label: 'Dispatch board', href: '#/dispatch', size: 'sm', variant: 'ghost' }),
          body: data.dueTodayTrips.length ? UI.table({
            caption: 'Due today', rows: data.dueTodayTrips,
            columns: [
              { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
              { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
              { key: 'route', label: 'Route', render: t => Store.routeName(t.routeId) },
              { key: 'loc', label: 'Location', render: t => t.location || '—' },
              { key: 'driver', label: 'Driver', render: t => Store.driverName(t.driverId) }
            ]
          }) : UI.emptyState('Nothing due today', 'No active trips have a planned delivery date of ' + Store.todayISO() + '.')
        }),
        statusChart(data)
      ));

      content.appendChild(UI.card({
        title: 'Source report snapshots',
        subtitle: 'Supplied reports are never merged or reordered',
        actions: UI.linkButton({ label: 'Open dispatch board', href: '#/dispatch', size: 'sm', variant: 'ghost' }),
        body: h('p', { class: 'muted', text: 'Two source reports live on the dispatch board as separate dated snapshots: the 10-truck fleet report (6 waiting / 4 loaded / 10 total) and the “Ankpa to Opella” report dated 08-12-26 whose missing statuses are flagged “Status update required”.'
        })
      }));
    });
  };

  /* =====================================================================
   * DISPATCH BOARD
   * =================================================================== */
  Views.dispatch = async function (container, params, query) {
    Views.setHeader({ title: 'Dispatch board', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Dispatch board' }] });

    const filters = {
      q: query.q || '', from: query.from || '', to: query.to || '',
      routeId: query.routeId || '', customerId: query.customerId || '',
      truckId: query.truckId || '', driverId: query.driverId || '',
      status: query.status || '', location: query.location || ''
    };

    const summary = h('div');
    const alertsBox = h('div');
    const tableBox = h('div');
    const snapshotsBox = h('div');
    container.appendChild(summary);
    container.appendChild(alertsBox);
    container.appendChild(filterUI());
    container.appendChild(tableBox);
    container.appendChild(snapshotsBox);

    function filterUI() {
      const routes = Store.list('routes');
      const customers = Store.list('customers');
      const trucks = Store.list('trucks');
      const drivers = Store.list('drivers');
      const statuses = SEED.TRIP_FLOW.concat(SEED.TRIP_EXCEPTIONS);

      const q = UI.input({ type: 'search', name: 'q', value: filters.q, placeholder: 'Trip, truck, driver…' });
      const from = UI.input({ type: 'date', name: 'from', value: filters.from });
      const to = UI.input({ type: 'date', name: 'to', value: filters.to });
      const route = UI.select({ name: 'routeId', value: filters.routeId, options: [{ value: '', label: 'All routes' }].concat(routes.map(r => ({ value: r.id, label: r.name }))) });
      const cust = UI.select({ name: 'customerId', value: filters.customerId, options: [{ value: '', label: 'All customers' }].concat(customers.map(c => ({ value: c.id, label: c.name }))) });
      const truck = UI.select({ name: 'truckId', value: filters.truckId, options: [{ value: '', label: 'All trucks' }].concat(trucks.map(t => ({ value: t.id, label: UI.fmtSource(Store.truckLabel(t)) }))) });
      const driver = UI.select({ name: 'driverId', value: filters.driverId, options: [{ value: '', label: 'All drivers' }].concat(drivers.map(d => ({ value: d.id, label: d.name }))) });
      const status = UI.select({ name: 'status', value: filters.status, options: [{ value: '', label: 'All statuses' }].concat(statuses.map(s => ({ value: s, label: s }))) });
      const loc = UI.input({ name: 'location', value: filters.location, placeholder: 'Location contains…' });

      const apply = () => {
        filters.q = q.value.trim(); filters.from = from.value; filters.to = to.value;
        filters.routeId = route.value; filters.customerId = cust.value;
        filters.truckId = truck.value; filters.driverId = driver.value;
        filters.status = status.value; filters.location = loc.value.trim();
        load();
      };
      [q, from, to, route, cust, truck, driver, status, loc].forEach(c =>
        c.addEventListener(c.tagName === 'INPUT' && c.type === 'search' ? 'input' : 'change', debounce(apply, c.tagName === 'INPUT' ? 350 : 0)));

      const reset = UI.button({
        label: 'Reset', variant: 'ghost', icon: 'refresh', onClick: () => {
          Object.keys(filters).forEach(k => { filters[k] = ''; });
          UI.clear(container);
          Views.dispatch(container, {}, {});
        }
      });
      return h('div', { class: 'filter-panel' },
        Views.filterBar([
          Views.filterField('Search', q),
          Views.filterField('From', from),
          Views.filterField('To', to),
          Views.filterField('Route', route),
          Views.filterField('Customer', cust),
          Views.filterField('Truck', truck),
          Views.filterField('Driver', driver),
          Views.filterField('Status', status),
          Views.filterField('Location', loc)
        ]),
        h('div', { class: 'filter-panel__foot' }, reset,
          Store.can('reports.export') ? UI.button({ label: 'Export CSV', icon: 'download', variant: 'secondary', disabled: false, onClick: exportRows }) : null));
    }

    function debounce(fn, ms) {
      let t = null;
      return function () { clearTimeout(t); t = setTimeout(fn, ms); };
    }

    let lastRows = [];
    async function load() {
      await Views.asyncRender(tableBox, async () => {
        const [trips, allTrucks, routes, customers, drivers] = await Promise.all([
          API.listTrips(filters), Promise.resolve(Store.list('trucks')),
          Promise.resolve(Store.list('routes')), Promise.resolve(Store.list('customers')),
          Promise.resolve(Store.list('drivers'))
        ]);
        return { trips, allTrucks, routes, customers, drivers };
      }, renderTable);
    }

    function renderTable(data) {
      const trips = data.trips;
      lastRows = trips;
      /* summary cards */
      const count = s => trips.filter(t => t.status === s).length;
      const active = trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled');
      UI.clear(summary);
      summary.appendChild(UI.statRow([
        UI.statCard({ label: 'In this view — active', value: String(active.length), href: '#/trips' }),
        UI.statCard({ label: 'Waiting load', value: String(count('Waiting Load')), tone: 'amber' }),
        UI.statCard({ label: 'Loaded', value: String(count('Loaded')), tone: 'green' }),
        UI.statCard({ label: 'In transit', value: String(count('In Transit')), tone: 'blue' }),
        UI.statCard({ label: 'Delayed', value: String(count('Delayed')), tone: count('Delayed') ? 'red' : undefined }),
        UI.statCard({ label: 'Completed (view)', value: String(count('Completed')), tone: 'green' })
      ]));

      /* alerts beyond threshold */
      const threshold = Store.settings().alertThresholdHours;
      const now = new Date(Store.nowISO()).getTime();
      const slow = active.filter(t =>
        ['Waiting Load', 'Loading', 'At Origin', 'Assigned', 'Delayed'].indexOf(t.status) !== -1 &&
        (now - new Date(t.lastUpdateISO).getTime()) / 3600000 > threshold);
      UI.clear(alertsBox);
      if (slow.length) {
        alertsBox.appendChild(Views.banner('amber',
          slow.length + ' trip(s) waiting or delayed beyond the ' + threshold + 'h threshold.',
          UI.linkButton({ label: 'Adjust threshold', href: '#/settings', size: 'sm', variant: 'ghost' })));
      }

      const canUpdate = Store.can('trip.status.update');
      const canView = Store.can('trip.view');
      const table = UI.table({
        caption: 'Trips on the dispatch board',
        rows: trips,
        pageSize: 12,
        emptyTitle: 'No trips match these filters',
        emptyHint: 'Reset the filters or create a new trip.',
        columns: [
          {
            key: 'code', label: 'Trip', render: t => canView
              ? h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code })
              : h('span', { text: t.code })
          },
          {
            key: 'truckCode', label: 'Truck code', sortValue: t => (Store.find('trucks', t.truckId) || {}).fleetCode || '',
            render: t => { const tr = Store.find('trucks', t.truckId); return h('span', { text: (tr && tr.fleetCode) || '—', title: tr && !tr.fleetCode ? 'No fleet code recorded' : undefined }); }
          },
          {
            key: 'reg', label: 'Registration', sortValue: t => (Store.find('trucks', t.truckId) || {}).regNo || '',
            render: t => { const tr = Store.find('trucks', t.truckId); return h('span', { text: (tr && tr.regNo) || '—', title: tr && !tr.regNo ? 'Not mapped — no registration in source' : undefined }); }
          },
          { key: 'driver', label: 'Driver', sortValue: t => Store.driverName(t.driverId), render: t => Store.driverName(t.driverId) },
          { key: 'route', label: 'Route', sortValue: t => Store.routeName(t.routeId), render: t => Store.routeName(t.routeId) },
          { key: 'location', label: 'Location', render: t => t.location || '—' },
          {
            key: 'status', label: 'Status', render: t => h('span', { class: 'status-cell' },
              t.statusUnclear ? UI.flagBadge('Status update required', 'amber') : UI.badge(t.status),
              t.statusUnclear && t.sourceText ? h('span', { class: 'muted small', text: ' source: “' + t.sourceText + '”' }) : null)
          },
          {
            key: 'lastUpdate', label: 'Last update', sortValue: t => t.lastUpdateISO,
            render: t => {
              const ageH = Math.round((now - new Date(t.lastUpdateISO).getTime()) / 3600000);
              const over = ageH > threshold && t.status !== 'Completed';
              return h('span', { class: 'upd' },
                h('span', { text: UI.fmtDateTime(t.lastUpdateISO) }),
                over ? h('span', { class: 'badge badge--amber', text: ageH + 'h ago' }) : null);
            }
          },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: t => h('span', { class: 'row-actions' },
              canView ? UI.linkButton({ label: 'View', href: '#/trips/' + t.id, size: 'sm', variant: 'ghost', title: 'Open trip detail' }) : null,
              canUpdate ? UI.button({
                label: 'Status', size: 'sm', variant: 'secondary', icon: 'refresh',
                onClick: () => Views.statusModal(t.id, () => load())
              }) : null,
              canUpdate ? null : h('span', { class: 'muted small', title: 'Requires trip.status.update', text: '' }))
          }
        ]
      });
      UI.clear(tableBox);
      tableBox.appendChild(table);

      /* source snapshots (kept separate, never merged) */
      renderSnapshots();
    }

    function exportRows() {
      UI.exportCSV('dispatch-board.csv',
        ['Trip', 'Truck code', 'Registration', 'Driver', 'Route', 'Location', 'Status', 'Last update'],
        lastRows.map(t => {
          const tr = Store.find('trucks', t.truckId) || {};
          return [t.code, tr.fleetCode || '', tr.regNo || '', Store.driverName(t.driverId), Store.routeName(t.routeId),
            t.location, t.statusUnclear ? 'UPDATE REQUIRED (source: ' + t.sourceText + ')' : t.status, t.lastUpdateISO];
        }));
    }

    function renderSnapshots() {
      UI.clear(snapshotsBox);
      const box = h('div', { class: 'snapshots' },
        h('div', { class: 'snapshots__head' },
          h('h2', { class: 'section-title', text: 'Source report snapshots' }),
          h('p', { class: 'muted small', text: 'Each supplied report is shown as its own dated snapshot. Reports with different (or missing) dates are never merged, and no report is assumed to be newer.' })));
      Store.list('sourceSnapshots').forEach(snap => {
        box.appendChild(snapshotCard(snap));
      });
      snapshotsBox.appendChild(box);
    }

    function snapshotCard(snap) {
      const waiting = snap.entries.filter(e => e.status === 'Waiting Load').length;
      const loaded = snap.entries.filter(e => e.status === 'Loaded').length;
      const unclear = snap.entries.filter(e => !e.status).length;
      const total = snap.entries.length;

      const summaryRow = h('div', { class: 'snap-summary' },
        snapBadge('Waiting', waiting), snapBadge('Loaded', loaded),
        snapBadge('Unclear', unclear, unclear ? 'amber' : 'grey'),
        snapBadge('Total', total, 'navy'));

      let compare = null;
      if (snap.sourceSummary) {
        const ok = snap.sourceSummary.waiting === waiting && snap.sourceSummary.loaded === loaded && snap.sourceSummary.total === total;
        compare = h('p', { class: 'snap-compare' + (ok ? ' is-ok' : ' is-bad') },
          UI.icon(ok ? 'check' : 'alert', 14),
          h('span', {
            text: 'Calculated from entries: ' + waiting + ' waiting, ' + loaded + ' loaded, ' + total + ' total · Source states: ' +
              snap.sourceSummary.waiting + ' / ' + snap.sourceSummary.loaded + ' / ' + snap.sourceSummary.total +
              (ok ? ' — matches.' : ' — MISMATCH.')
          }));
      }

      const rows = snap.entries.map(e => {
        const truck = Store.list('trucks').find(t => t.fleetCode === e.fleetCode);
        const trip = findSnapshotTrip(snap, e, truck);
        const statusCell = e.status
          ? UI.badge(e.status)
          : h('span', { class: 'status-cell' }, UI.flagBadge('Status update required', 'amber'),
              h('span', { class: 'muted small', text: ' (not stated in source)' }));
        return h('tr', {},
          h('td', { dataset: { label: 'Truck' }, text: e.fleetCode }),
          h('td', { dataset: { label: 'Source text' }, text: '“' + e.sourceText + '”' }),
          h('td', { dataset: { label: 'Location' }, text: e.location || '—' }),
          h('td', { dataset: { label: 'Status' } }, statusCell),
          h('td', { dataset: { label: 'Actions' }, class: 'text-right' },
            trip && Store.can('trip.view') ? UI.linkButton({ label: 'Trip', href: '#/trips/' + trip.id, size: 'sm', variant: 'ghost' }) : h('span', { class: 'muted small', text: '—' }),
            trip && Store.can('trip.status.update') ? UI.button({
              label: 'Update', size: 'sm', variant: 'secondary',
              onClick: () => Views.statusModal(trip.id, () => load())
            }) : null));
      });

      const tblWrap = h('div', { class: 'table-scroll' },
        h('table', { class: 'table table--dense' },
          h('thead', {}, h('tr', {},
            ['Truck', 'Source text', 'Location', 'Status', ''].map(th => h('th', { attrs: { scope: 'col' }, text: th })))),
          h('tbody', {}, rows)));

      return UI.card({
        title: snap.title,
        subtitle: 'Date as printed in source: ' + (snap.dateKnown ? '“' + snap.dateSource + '”' : 'not provided in source'),
        className: 'snapshot-card',
        body: h('div', {},
          h('p', { class: 'snap-note', text: snap.note }),
          summaryRow,
          compare,
          tblWrap,
          unclear ? h('p', { class: 'muted small', text: unclear + ' entry/entries have no status in the source. The original text is preserved and a dispatcher must confirm the status — none is invented.' }) : null)
      });
    }
    function snapBadge(label, value, tone) {
      return h('span', { class: 'snap-badge' + (tone ? ' snap-badge--' + tone : '') },
        h('span', { class: 'snap-badge__v', text: String(value) }),
        h('span', { class: 'snap-badge__l', text: label }));
    }
    function findSnapshotTrip(snap, e, truck) {
      if (!truck) return null;
      const all = Store.list('trips');
      if (snap.id === 'snap-fleet') {
        return all.find(t => t.truckId === truck.id && t.manifestId === 'man-003') ||
          all.find(t => t.truckId === truck.id && t.status !== 'Completed' && t.status !== 'Cancelled') || null;
      }
      return all.find(t => t.truckId === truck.id && t.routeId === 'rt-ankpa-opella') ||
        all.find(t => t.truckId === truck.id && t.status !== 'Completed' && t.status !== 'Cancelled') || null;
    }

    await load();
  };

})(window.Views);
