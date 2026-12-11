/*
 * finance.js — Expense workspace (overview, expenses, advances, reconciliation,
 * source comparison) and the driver debt/credit ledger.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * EXPENSE WORKSPACE
   * =================================================================== */
  Views.expenses = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const tab = query.tab || 'overview';
    Views.setHeader({
      title: 'Allowances, advances & expenses',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Expenses & advances' }],
      actions: [
        Store.can('expense.submit') ? UI.button({ label: 'New expense', icon: 'plus', variant: 'primary', onClick: () => expenseModal(() => Views.expenses(container, params, query)) }) : null,
        Store.can('expense.submit') ? UI.button({ label: 'Request advance', icon: 'money', onClick: () => advanceModal(() => Views.expenses(container, params, query)) }) : null
      ].filter(Boolean)
    });

    container.appendChild(UI.tabs({
      items: [
        { key: 'overview', label: 'Overview' },
        { key: 'expenses', label: 'Expenses' },
        { key: 'advances', label: 'Advances' },
        { key: 'reconcile', label: 'Reconciliation' },
        { key: 'source', label: 'Source comparison' }
      ],
      active: tab, label: 'Expense sections',
      onChange: k => { location.hash = '#/expenses?tab=' + k; }
    }));
    const body = h('div');
    container.appendChild(body);

    if (tab === 'overview') await renderOverview();
    else if (tab === 'expenses') await renderExpensesTab();
    else if (tab === 'advances') await renderAdvancesTab();
    else if (tab === 'reconcile') await renderReconcileTab();
    else if (tab === 'source') await renderSourceTab();

    /* quick-create links land here with ?new=1 — open the matching modal once */
    if (Views.consumeNewFlag(query)) {
      if (tab === 'advances') advanceModal(() => Views.expenses(container, params, query));
      else expenseModal(() => Views.expenses(container, params, query));
    }

    async function renderOverview() {
      await Views.asyncRender(body, async () => Store.expenseReport({}), rep => {
        UI.clear(body);
        body.appendChild(h('p', { class: 'perm-note' }, UI.icon('alert', 15),
          h('span', { text: 'An advance is funds awaiting reconciliation — it is never counted as an expense or as driver debt until reconciled. “Bashi” is held separate until its accounting meaning is confirmed.' })));
        body.appendChild(UI.statRow([
          UI.statCard({ label: 'Funds received', value: UI.fmtMoney(rep.fundsReceivedKobo), hint: 'Source: expense report header' }),
          UI.statCard({ label: '08–09 Dec operating subtotal', value: UI.fmtMoney(rep.subtotalKobo), tone: 'amber' }),
          UI.statCard({ label: 'Total incl. Bashi', value: UI.fmtMoney(rep.withBashiKobo) }),
          UI.statCard({ label: 'Overspend vs funds received', value: UI.fmtMoney(rep.overspendKobo), tone: rep.overspendKobo > 0 ? 'red' : 'green' }),
          UI.statCard({ label: 'Remaining balance', value: UI.fmtMoney(rep.remainingKobo), tone: rep.remainingKobo < 0 ? 'red' : 'green', hint: 'Previous balance ' + UI.fmtMoney(rep.previousBalanceKobo) }),
          UI.statCard({ label: 'Bashi (held separate)', value: UI.fmtMoney(rep.bashiTotalKobo), hint: 'Not treated as an operating expense' })
        ]));

        const catItems = Object.keys(rep.byCategory).map(k => ({ label: k, value: Math.round(rep.byCategory[k] / 100), tone: k === 'Fuel' ? 'blue' : 'navy' }))
          .sort((a, b) => b.value - a.value);
        body.appendChild(h('div', { class: 'grid grid--2' },
          UI.card({
            title: 'Operating expenses by category', subtitle: '₦ values calculated from entries',
            body: h('div', { class: 'chart-box' }, UI.barChartH(catItems, { formatValue: v => v.toLocaleString('en-NG'), padL: 190 }))
          }),
          UI.card({
            title: 'Fuel summary',
            body: h('dl', { class: 'kv-grid' },
              UI.kv('Fuel litres (source period)', String(rep.fuelLitres) + ' L'),
              UI.kv('Fuel cost', UI.fmtMoney(rep.fuelCostKobo)),
              UI.kv('Average price / litre', rep.fuelLitres ? UI.fmtMoney(Math.round(rep.fuelCostKobo / rep.fuelLitres)) : '—'),
              UI.kv('Entries awaiting reconciliation', String(rep.rows.filter(e => !e.reconciled && e.status !== 'Rejected').length)),
              UI.kv('Bashi entries (separate)', String(rep.bashiRows.length) + ' · ' + UI.fmtMoney(rep.bashiTotalKobo)))
          })));

        body.appendChild(UI.card({
          title: 'Totals by date (calculated)',
          subtitle: 'Calculated from the entries themselves — the source-stated totals are shown on the Source comparison tab for checking.',
          body: UI.table({
            caption: 'Totals by source date', rows: Object.keys(rep.byDate).sort().map(d => ({ d, v: rep.byDate[d] })), pageSize: 10,
            columns: [
              { key: 'd', label: 'Source date', render: r => h('span', { class: 'mono', text: r.d }) },
              { key: 'v', label: 'Calculated total', align: 'right', render: r => UI.fmtMoney(r.v) },
              {
                key: 'src', label: 'Source-stated total', align: 'right',
                render: r => UI.fmtMoney((rep.source.byDate[r.d] !== undefined ? rep.source.byDate[r.d] : r.v))
              },
              {
                key: 'match', label: 'Match',
                render: r => {
                  const src = rep.source.byDate[r.d];
                  if (src === undefined) return h('span', { class: 'muted small', text: 'no source figure' });
                  return src === r.v ? h('span', { class: 'badge badge--green', text: 'Matches ✓' }) : h('span', { class: 'badge badge--red', text: 'Differs ✗' });
                }
              }
            ]
          })
        }));
      });
    }

    async function renderExpensesTab() {
      const filters = { category: '', status: '', truckId: '', from: '', to: '', bucket: 'operating', q: '' };
      const bar = h('div');
      body.appendChild(bar);
      const box = h('div');
      body.appendChild(box);

      async function load() {
        const cat = UI.select({ value: filters.category, options: [{ value: '', label: 'All categories' }].concat(Store.expenseCategories().map(c => ({ value: c, label: c }))) });
        const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }].concat(SEED.EXPENSE_STATUSES.map(s => ({ value: s, label: s }))) });
        const truck = UI.select({ value: filters.truckId, options: [{ value: '', label: 'All trucks' }].concat(Store.list('trucks').map(t => ({ value: t.id, label: Store.truckLabel(t) }))) });
        const bucket = UI.select({ value: filters.bucket, options: [{ value: 'operating', label: 'Operating expenses' }, { value: 'bashi', label: 'Bashi (separate)' }] });
        const from = UI.input({ type: 'date', value: filters.from });
        const to = UI.input({ type: 'date', value: filters.to });
        const apply = () => {
          filters.category = cat.value; filters.status = st.value; filters.truckId = truck.value;
          filters.bucket = bucket.value; filters.from = from.value; filters.to = to.value;
          load();
        };
        [cat, st, truck, bucket, from, to].forEach(c => c.addEventListener('change', apply));
        UI.clear(bar);
        bar.appendChild(Views.filterBar([
          Views.filterField('Category', cat), Views.filterField('Status', st), Views.filterField('Truck', truck),
          Views.filterField('Bucket', bucket), Views.filterField('From', from), Views.filterField('To', to)
        ]));

        await Views.asyncRender(box, async () => API.listExpenses({
          category: filters.category || undefined, status: filters.status || undefined,
          truckId: filters.truckId || undefined, from: filters.from || undefined, to: filters.to || undefined,
          bucket: filters.bucket
        }), rows => {
          UI.clear(box);
          const total = rows.reduce((s, e) => s + e.amountKobo, 0);
          box.appendChild(UI.statRow([
            UI.statCard({ label: rows.length + ' expense(s) in view', value: UI.fmtMoney(total) }),
            UI.statCard({ label: 'Fuel litres', value: String(rows.filter(e => e.category === 'Fuel').reduce((s, e) => s + (e.litres || 0), 0)) + ' L' }),
            UI.statCard({ label: 'Awaiting reconciliation', value: UI.fmtMoney(rows.filter(e => !e.reconciled && e.status !== 'Rejected').reduce((s, e) => s + e.amountKobo, 0)), tone: 'amber' })
          ]));
          const canApprove = Store.can('expense.approve');
          const canDisburse = Store.can('expense.disburse');
          box.appendChild(UI.table({
            caption: 'Expenses', rows, pageSize: 12,
            emptyTitle: 'No expenses match',
            columns: [
              { key: 'dateISO', label: 'Date', sortValue: e => e.dateISO, render: e => h('span', {}, UI.fmtDate(e.dateISO), e.sourceDate ? h('span', { class: 'muted small', text: ' (' + e.sourceDate + ')' }) : null) },
              { key: 'category', label: 'Category', render: e => e.bucket === 'bashi' ? h('span', { class: 'status-cell' }, UI.flagBadge('Bashi', 'amber'), h('span', { class: 'muted small', text: ' ' + e.category })) : e.category },
              { key: 'sourceLabel', label: 'Source label', render: e => e.sourceLabel && e.sourceLabel !== e.category ? h('span', { class: 'mono small', text: e.sourceLabel }) : '—' },
              { key: 'truck', label: 'Truck', sortValue: e => Store.truckShort(Store.find('trucks', e.truckId)), render: e => Store.truckShort(Store.find('trucks', e.truckId)) },
              { key: 'trip', label: 'Trip', render: e => e.tripId ? h('a', { class: 'link', href: '#/trips/' + e.tripId, text: e.tripId }) : '—' },
              {
                key: 'amount', label: 'Amount', align: 'right', sortValue: e => e.amountKobo,
                render: e => h('span', {}, UI.fmtMoney(e.amountKobo), e.litres ? h('span', { class: 'muted small', text: ' · ' + e.litres + ' L @ ' + UI.fmtMoney(e.unitPriceKobo) + '/L' }) : null)
              },
              { key: 'status', label: 'Status', render: e => h('span', { class: 'status-cell' }, UI.badge(e.status), e.reconciled ? h('span', { class: 'badge badge--green', text: 'Reconciled' }) : null) },
              {
                key: 'actions', label: 'Actions', align: 'right', sortable: false,
                render: e => h('span', { class: 'row-actions' },
                  canApprove && e.status === 'Submitted' ? UI.button({
                    label: 'Approve', size: 'sm', variant: 'primary',
                    onClick: () => decideExpense(e, 'approve')
                  }) : null,
                  canApprove && e.status === 'Submitted' ? UI.button({
                    label: 'Reject', size: 'sm', variant: 'danger',
                    onClick: () => decideExpense(e, 'reject')
                  }) : null,
                  canDisburse && e.status === 'Approved' ? UI.button({
                    label: 'Disburse', size: 'sm',
                    onClick: () => act(() => API.disburseExpense(e.id), 'Expense marked disbursed.')
                  }) : null)
              }
            ]
          }));
          box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('expenses.csv',
            ['Date', 'Source date', 'Category', 'Source label', 'Bucket', 'Truck', 'Trip', 'Amount (NGN)', 'Litres', 'Status', 'Reconciled'],
            rows.map(e => [e.dateISO, e.sourceDate || '', e.category, e.sourceLabel || '', e.bucket, Store.truckShort(Store.find('trucks', e.truckId)),
              e.tripId || '', String(e.amountKobo / 100), String(e.litres || ''), e.status, e.reconciled ? 'Yes' : 'No']))));
        });
      }
      function decideExpense(e, decision) {
        if (decision === 'reject') {
          const body = h('div', { class: 'form' }, UI.field('Rejection reason', UI.textarea({ name: 'reason', rows: 3, required: true }), { required: true, help: 'At least 5 characters — the reason is stored on the record.' }));
          UI.modal({
            title: 'Reject ' + e.category, body,
            actions: [{ label: 'Cancel', variant: 'ghost' }, {
              label: 'Reject expense', variant: 'danger', keepOpen: true,
              onClick: async ({ close }) => {
                const reason = body.querySelector('[name=reason]').value.trim();
                if (reason.length < 5) { body.querySelector('.field').setError('A reason of at least 5 characters is required.'); return false; }
                try { await API.decideExpense(e.id, 'reject', reason); UI.toast('Expense rejected.', 'success'); close(); load(); }
                catch (err) { body.prepend(UI.formAlert(err.message)); return false; }
              }
            }]
          });
        } else {
          act(() => API.decideExpense(e.id, 'approve'), 'Expense approved.');
        }
      }
      async function act(fn, msg) {
        try { await fn(); UI.toast(msg); load(); }
        catch (e) { UI.toast(e.message, 'error'); }
      }
      await load();
    }

    async function renderAdvancesTab() {
      const box = h('div');
      const advanceLoader = async () => {
        let adv = Store.list('advances');
        if (Store.isDriverRole()) adv = adv.filter(a => a.driverId === Store.scopedDriverId());
        return adv;
      };
      body.appendChild(box);
      await Views.asyncRender(box, advanceLoader, rows => {
        UI.clear(box);
        const byStatus = {};
        rows.forEach(a => { byStatus[a.status] = (byStatus[a.status] || 0) + a.amountKobo; });
        box.appendChild(UI.statRow(
          ['Requested', 'Approved', 'Disbursed', 'Settled'].map(s =>
            UI.statCard({ label: s + ' advances', value: UI.fmtMoney(byStatus[s] || 0), tone: s === 'Requested' ? 'amber' : undefined }))
        ));
        const canApprove = Store.can('expense.approve');
        const canDisburse = Store.can('expense.disburse');
        box.appendChild(UI.table({
          caption: 'Cash advances', rows: rows.slice().sort((a, b) => b.requestedAtISO.localeCompare(a.requestedAtISO)), pageSize: 12,
          emptyTitle: 'No advances yet',
          columns: [
            { key: 'id', label: 'Ref', render: a => a.id },
            { key: 'driver', label: 'Driver', sortValue: a => Store.driverName(a.driverId), render: a => h('a', { class: 'link', href: '#/drivers/' + a.driverId, text: Store.driverName(a.driverId) }) },
            { key: 'trip', label: 'Trip', render: a => a.tripId ? h('a', { class: 'link', href: '#/trips/' + a.tripId, text: a.tripId }) : '—' },
            { key: 'amount', label: 'Amount', align: 'right', sortValue: a => a.amountKobo, render: a => UI.fmtMoney(a.amountKobo) },
            { key: 'requestedAtISO', label: 'Requested', sortValue: a => a.requestedAtISO, render: a => UI.fmtDateTime(a.requestedAtISO) },
            { key: 'status', label: 'Status', render: a => UI.badge(a.status) },
            { key: 'notes', label: 'Notes', render: a => a.notes || '—' },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: a => h('span', { class: 'row-actions' },
                canApprove && a.status === 'Requested' ? UI.button({ label: 'Approve', size: 'sm', variant: 'primary', onClick: () => act(() => API.decideAdvance(a.id, 'approve'), 'Advance approved.') }) : null,
                canApprove && a.status === 'Requested' ? UI.button({ label: 'Reject', size: 'sm', variant: 'danger', onClick: () => rejectAdvance(a) }) : null,
                canDisburse && a.status === 'Approved' ? UI.button({ label: 'Disburse', size: 'sm', onClick: () => act(() => API.decideAdvance(a.id, 'disburse'), 'Advance disbursed — funds awaiting reconciliation.') }) : null)
            }
          ]
        }));
        box.appendChild(h('p', { class: 'muted small', text: 'Disbursing an advance does NOT create an expense or a driver debt — the money stays “awaiting reconciliation” until the trip is reconciled.' }));
      });
      function rejectAdvance(a) {
        const body = h('div', { class: 'form' }, UI.field('Rejection reason', UI.textarea({ name: 'reason', rows: 3, required: true }), { required: true }));
        UI.modal({
          title: 'Reject advance ' + a.id, body,
          actions: [{ label: 'Cancel', variant: 'ghost' }, {
            label: 'Reject', variant: 'danger', keepOpen: true,
            onClick: async ({ close }) => {
              const reason = body.querySelector('[name=reason]').value.trim();
              if (reason.length < 5) { body.querySelector('.field').setError('A reason of at least 5 characters is required.'); return false; }
              try { await API.decideAdvance(a.id, 'reject', reason); UI.toast('Advance rejected.'); close(); Views.expenses(container, params, query); }
              catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
            }
          }]
        });
      }
      async function act(fn, msg) {
        try { await fn(); UI.toast(msg); Views.expenses(container, params, query); }
        catch (e) { UI.toast(e.message, 'error'); }
      }
    }

    async function renderReconcileTab() {
      const box = h('div');
      body.appendChild(box);
      await Views.asyncRender(box, async () => {
        const trips = Store.list('trips').filter(t => t.status !== 'Cancelled');
        return trips.map(t => ({
          trip: t,
          expenses: Store.list('expenses').filter(e => e.tripId === t.id && e.bucket === 'operating' && e.status !== 'Rejected'),
          advances: Store.list('advances').filter(a => a.tripId === t.id),
          rec: Store.list('reconciliations').filter(r => r.tripId === t.id).pop() || null
        }));
      }, rows => {
        UI.clear(box);
        const canRec = Store.can('expense.reconcile');
        box.appendChild(h('p', { class: 'perm-note' }, UI.icon('roles', 15),
          h('span', { text: canRec ? 'Reconciliation distinguishes supported business expenses, returned funds, allowances owed and approved amounts owed by/to a driver.' : 'Your demo role can view reconciliation status but not perform reconciliations (expense.reconcile).' })));
        box.appendChild(UI.table({
          caption: 'Trip reconciliations', rows, pageSize: 12,
          emptyTitle: 'No trips',
          columns: [
            { key: 'code', label: 'Trip', render: r => h('a', { class: 'link', href: '#/trips/' + r.trip.id, text: r.trip.code }) },
            { key: 'driver', label: 'Driver', sortValue: r => Store.driverName(r.trip.driverId), render: r => Store.driverName(r.trip.driverId) },
            { key: 'status', label: 'Trip status', render: r => UI.badge(r.trip.status) },
            { key: 'adv', label: 'Advances', align: 'right', sortValue: r => r.advances.reduce((s, a) => s + a.amountKobo, 0), render: r => UI.fmtMoney(r.advances.reduce((s, a) => s + a.amountKobo, 0)) },
            { key: 'exp', label: 'Expenses', align: 'right', sortValue: r => r.expenses.reduce((s, e) => s + e.amountKobo, 0), render: r => UI.fmtMoney(r.expenses.reduce((s, e) => s + e.amountKobo, 0)) },
            { key: 'state', label: 'State', render: r => r.rec ? h('span', { class: 'status-cell' }, UI.badge('Reconciled'), h('span', { class: 'muted small', text: ' ' + UI.fmtDateTime(r.rec.atISO) })) : h('span', { class: 'status-cell' }, UI.badge('Pending')) },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: r => canRec && !r.rec ? UI.button({
                label: 'Reconcile', variant: 'primary', size: 'sm',
                onClick: () => Views.reconcileModal(r.trip.id, () => Views.expenses(container, params, query))
              }) : h('span', { class: 'muted small', text: r.rec ? 'Done' : '—' })
            }
          ]
        }));
      });
    }

    async function renderSourceTab() {
      await Views.asyncRender(body, async () => Store.expenseReport({}), rep => {
        UI.clear(body);
        const src = rep.source;
        body.appendChild(Views.banner('amber',
          'Source figures are shown exactly as supplied. Calculated figures are derived from the seeded entries — compare them below. “Bashi” is excluded from operating expenses.'));
        body.appendChild(UI.card({
          title: 'Source vs calculated',
          body: UI.table({
            caption: 'Source comparison', rows: [
              { item: 'Funds received', src: src.fundsReceivedKobo, calc: rep.fundsReceivedKobo, setting: true },
              { item: '08-Dec-26 total', src: src.byDate['08-Dec-26'], calc: rep.byDate['08-Dec-26'] || 0 },
              { item: '09-Dec-26 total', src: src.byDate['09-Dec-26'], calc: rep.byDate['09-Dec-26'] || 0 },
              { item: '08–09 Dec subtotal', src: src.subtotal0809Kobo, calc: rep.subtotalKobo },
              { item: 'Bashi total', src: src.bashi, calc: rep.bashiTotalKobo },
              { item: 'Total incl. Bashi', src: src.totalWithBashiKobo, calc: rep.withBashiKobo },
              { item: 'Overspend vs funds received', src: src.overspendKobo, calc: rep.overspendKobo },
              { item: 'Previous balance', src: src.previousBalanceKobo, calc: rep.previousBalanceKobo, setting: true },
              { item: 'Remaining balance', src: src.remainingBalanceKobo, calc: rep.remainingKobo }
            ],
            columns: [
              { key: 'item', label: 'Figure' },
              { key: 'src', label: 'Source-stated (₦)', align: 'right', render: r => UI.fmtMoney(r.src) },
              { key: 'calc', label: 'Calculated (₦)', align: 'right', render: r => UI.fmtMoney(r.calc) },
              {
                key: 'match', label: 'Check',
                render: r => r.src === r.calc
                  ? h('span', { class: 'badge badge--green', text: 'Matches ✓' })
                  : h('span', { class: 'badge badge--red', text: 'Differs ✗ (' + UI.fmtMoney(r.calc - r.src) + ')' })
              }
            ]
          })
        }));
        body.appendChild(UI.card({
          title: 'Fuel check',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Source fuel total', String(src.fuelLitres) + ' L'),
            UI.kv('Calculated fuel total', String(rep.fuelLitres) + ' L'),
            UI.kv('Result', rep.fuelLitres === src.fuelLitres ? 'Matches ✓' : 'Differs ✗'))
        }));
        body.appendChild(UI.card({
          title: 'Bashi entries (kept separate)',
          subtitle: '“Bashi” is displayed separately until the company confirms its accounting meaning — it is not an operating expense.',
          body: rep.bashiRows.length ? UI.table({
            caption: 'Bashi entries', rows: rep.bashiRows, pageSize: 10,
            columns: [
              { key: 'dateISO', label: 'Date', render: e => UI.fmtDate(e.dateISO) },
              { key: 'sourceDate', label: 'Source date', render: e => h('span', { class: 'mono', text: e.sourceDate || '—' }) },
              { key: 'truck', label: 'Truck', render: e => Store.truckShort(Store.find('trucks', e.truckId)) },
              { key: 'sourceLabel', label: 'Source label', render: e => h('span', { class: 'mono', text: e.sourceLabel }) },
              { key: 'amount', label: 'Amount', align: 'right', render: e => UI.fmtMoney(e.amountKobo) },
              { key: 'status', label: 'Status', render: e => UI.badge(e.status) }
            ]
          }) : UI.emptyState('No Bashi entries')
        }));
      });
    }
  };

  /* ---------- expense / advance creation modals ---------- */
  function expenseModal(onSaved) {
    const trucks = Store.list('trucks');
    const trips = Store.list('trips').filter(t => t.status !== 'Cancelled');
    const category = UI.select({
      name: 'category', required: true,
      options: [{ value: '', label: 'Select category…' }].concat(Store.expenseCategories().map(c => ({ value: c, label: c })))
    });
    const sourceLabel = UI.input({ name: 'sourceLabel', placeholder: 'e.g. Kudin Abinci (kept as source)' });
    const truckSel = UI.select({
      name: 'truckId', options: [{ value: '', label: 'No truck' }].concat(trucks.map(t => ({ value: t.id, label: Store.truckLabel(t) })))
    });
    const tripSel = UI.select({
      name: 'tripId', options: [{ value: '', label: 'No trip link' }].concat(trips.map(t => ({ value: t.id, label: t.code + ' — ' + Store.driverName(t.driverId) })))
    });
    const date = UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true });
    const amount = UI.input({ name: 'amount', type: 'number', min: '0', step: '0.01', required: true, placeholder: '₦ amount' });
    const litres = UI.input({ name: 'litres', type: 'number', min: '0', placeholder: 'Litres (fuel only)' });
    const bucket = UI.select({ name: 'bucket', options: [{ value: 'operating', label: 'Operating expense' }, { value: 'bashi', label: 'Bashi (held separate)' }] });
    const evidence = UI.input({ name: 'evidence', type: 'file' });
    const notes = UI.textarea({ name: 'notes', rows: 2 });
    const pricePreview = h('p', { class: 'field__help' });

    category.addEventListener('change', () => {
      const isFuel = category.value === 'Fuel';
      litres.closest('.field').style.display = isFuel ? '' : 'none';
      if (category.value === 'Meal Allowance' && !sourceLabel.value) sourceLabel.placeholder = 'Source label e.g. Kudin Abinci (auto-mapped to Meal Allowance)';
    });
    litres.addEventListener('input', () => {
      const a = Math.round((parseFloat(amount.value) || 0) * 100), l = parseFloat(litres.value);
      pricePreview.textContent = a && l ? 'Implied price: ' + UI.fmtMoney(Math.round(a / l)) + ' / litre' : '';
    });
    amount.addEventListener('input', () => litres.dispatchEvent(new Event('input')));

    const body = h('div', { class: 'form' },
      UI.formAlert('Advances are requested separately and are NOT recorded as expenses here.', 'warning'),
      h('div', { class: 'form__row' },
        UI.field('Category', category, { required: true, help: '“Kudin Abinci” maps to Meal Allowance — keep the original text in the source label field.' }),
        UI.field('Source label (original)', sourceLabel, { help: 'Retains the original wording from the source report.' })),
      h('div', { class: 'form__row' },
        UI.field('Truck', truckSel),
        UI.field('Trip (optional)', tripSel)),
      h('div', { class: 'form__row' },
        UI.field('Date', date, { required: true }),
        UI.field('Amount (₦)', amount, { required: true }),
        UI.field('Litres (fuel)', litres)),
      pricePreview,
      h('div', { class: 'form__row' },
        UI.field('Bucket', bucket, { help: 'Bashi stays separate from operating expenses.' }),
        UI.field('Evidence / receipt', evidence, { help: 'Demo stores the file name only — no upload happens.' })),
      UI.field('Notes', notes));

    UI.modal({
      title: 'New expense', size: 'lg', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Submit expense', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.createExpense({
              category: category.value,
              sourceLabel: sourceLabel.value.trim() || category.value,
              truckId: truckSel.value || null, tripId: tripSel.value || null,
              dateISO: date.value,
              amountKobo: Math.round((parseFloat(amount.value) || 0) * 100),
              litres: category.value === 'Fuel' ? (parseFloat(litres.value) || null) : null,
              bucket: bucket.value,
              evidenceName: evidence.files[0] ? evidence.files[0].name : null,
              notes: notes.value.trim()
            });
            UI.toast('Expense submitted.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
    setTimeout(() => { const f = body.querySelector('[name=litres]'); if (f) f.closest('.field').style.display = 'none'; }, 0);
  }

  function advanceModal(onSaved) {
    const drivers = Store.list('drivers');
    const trips = Store.list('trips').filter(t => t.status !== 'Completed' && t.status !== 'Cancelled');
    const body = h('div', { class: 'form' },
      UI.formAlert('A cash advance is funds awaiting reconciliation — it is not an expense and not driver debt until the trip is reconciled.', 'warning'),
      UI.field('Driver', UI.select({
        name: 'driverId', required: true,
        options: [{ value: '', label: 'Select driver…' }].concat(drivers.map(d => ({ value: d.id, label: d.name + ' (' + d.code + ')' })))
      }), { required: true }),
      UI.field('Trip (optional)', UI.select({
        name: 'tripId',
        options: [{ value: '', label: 'No trip link' }].concat(trips.map(t => ({ value: t.id, label: t.code + ' — ' + Store.driverName(t.driverId) })))
      })),
      h('div', { class: 'form__row' },
        UI.field('Amount (₦)', UI.input({ name: 'amount', type: 'number', min: '0', step: '0.01', required: true }), { required: true }),
        UI.field('Notes', UI.input({ name: 'notes', placeholder: 'e.g. fuel and tolls' }))));
    UI.modal({
      title: 'Request cash advance', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Submit request', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.createAdvance({
              driverId: body.querySelector('[name=driverId]').value,
              tripId: body.querySelector('[name=tripId]').value || null,
              amountKobo: Math.round((parseFloat(body.querySelector('[name=amount]').value) || 0) * 100),
              notes: body.querySelector('[name=notes]').value.trim()
            });
            UI.toast('Advance requested — pending approval.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  /* ---------- shared reconciliation modal (also used from trip detail) ---------- */
  Views.reconcileModal = function (tripId, onSaved) {
    const trip = Store.find('trips', tripId);
    if (!trip) return;
    const advances = Store.list('advances').filter(a => a.tripId === tripId && (a.status === 'Disbursed' || a.status === 'Approved'));
    const advanceTotal = advances.reduce((s, a) => s + a.amountKobo, 0);
    const expRows = Store.list('expenses').filter(e => e.tripId === tripId && e.bucket === 'operating' && ['Approved', 'Disbursed', 'Submitted'].indexOf(e.status) !== -1);
    const route = Store.find('routes', trip.routeId);
    const version = route ? (route.versions.find(v => v.v === trip.routeVersion) || route.versions[route.versions.length - 1]) : null;
    const defaultAllowance = Money.fromNaira((version && version.tripAllowanceNaira) || 0) + Money.fromNaira((version && version.mealAllowanceNaira) || 0);

    const body = h('div', { class: 'form' });
    const advInput = UI.input({ name: 'advance', type: 'number', step: '0.01', min: '0', value: advanceTotal ? (advanceTotal / 100) : '0' });
    const retInput = UI.input({ name: 'returned', type: 'number', step: '0.01', min: '0', value: '0' });
    const allowInput = UI.input({ name: 'allowances', type: 'number', step: '0.01', min: '0', value: String((defaultAllowance || 0) / 100) });
    const byInput = UI.input({ name: 'owedBy', type: 'number', step: '0.01', min: '0', value: '0' });
    const toInput = UI.input({ name: 'owedTo', type: 'number', step: '0.01', min: '0', value: '0' });
    const notes = UI.textarea({ name: 'notes', rows: 2, placeholder: 'Optional reconciliation notes' });
    const checks = h('div', { class: 'recon-checks' });

    const checkRows = expRows.map(e => {
      const cb = UI.input({ type: 'checkbox', name: 'exp', value: e.id });
      cb.checked = true;
      return { e, cb };
    });
    const naira = i => Math.round((parseFloat(i.value) || 0) * 100);
    const supportedTotal = () => checkRows.filter(r => r.cb.checked).reduce((s, r) => s + r.e.amountKobo, 0);
    function equation() {
      const adv = naira(advInput), sup = supportedTotal(), ret = naira(retInput), by = naira(byInput);
      const ok = adv === sup + ret + by;
      UI.clear(checks);
      checks.appendChild(h('p', { class: 'recon-eq ' + (ok ? 'is-ok' : 'is-bad') },
        UI.icon(ok ? 'check' : 'alert', 15),
        h('span', { text: 'Advance ' + UI.fmtMoney(adv) + ' = supported ' + UI.fmtMoney(sup) + ' + returned ' + UI.fmtMoney(ret) + ' + owed by driver ' + UI.fmtMoney(by) + (ok ? ' ✓ balanced' : ' ✗ must balance') })));
    }
    [advInput, retInput, byInput].forEach(i => i.addEventListener('input', equation));
    checkRows.forEach(r => r.cb.addEventListener('change', equation));

    body.appendChild(UI.formAlert('Reconciliation separates supported expenses, returned funds, allowances and driver amounts. An advance is never double-counted as an expense.', 'warning'));
    body.appendChild(UI.field('Advance received by driver (₦)', advInput, { help: advances.length ? 'Prefilled from ' + advances.length + ' advance(s) linked to this trip.' : 'No advance linked — enter the amount if one was given off-system.' }));
    body.appendChild(h('div', { class: 'field' },
      h('span', { class: 'field__label', text: 'Supported business expenses (with evidence)' }),
      h('div', { class: 'recon-list' }, checkRows.length
        ? checkRows.map(r => h('label', { class: 'recon-item' }, r.cb,
          h('span', { class: 'recon-item__label', text: r.e.category + (r.e.sourceLabel && r.e.sourceLabel !== r.e.category ? ' (' + r.e.sourceLabel + ')' : '') }),
          h('span', { class: 'recon-item__meta', text: UI.fmtDate(r.e.dateISO) + ' · ' + Store.truckShort(Store.find('trucks', r.e.truckId)) }),
          h('span', { class: 'recon-item__amt', text: UI.fmtMoney(r.e.amountKobo) })))
        : h('p', { class: 'muted small', text: 'No unreconciled operating expenses are linked to this trip.' }))));
    body.appendChild(h('div', { class: 'form__row' },
      UI.field('Returned funds (₦)', retInput),
      UI.field('Allowances owed (₦)', allowInput)));
    body.appendChild(h('div', { class: 'form__row' },
      UI.field('Owed BY driver (₦)', byInput, { help: 'Unsupported advance remainder → recoverable debt.' }),
      UI.field('Owed TO driver (₦)', toInput, { help: 'Approved out-of-pocket amounts payable to the driver.' })));
    body.appendChild(checks);
    body.appendChild(UI.field('Notes', notes));

    const m = UI.modal({
      title: 'Reconcile trip ' + trip.code, size: 'lg', body,
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        {
          label: 'Save reconciliation', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            try {
              await API.reconcileTrip(tripId, {
                advanceKobo: naira(advInput), supportedExpensesKobo: supportedTotal(),
                returnedFundsKobo: naira(retInput), allowancesOwedKobo: naira(allowInput),
                owedByDriverKobo: naira(byInput), owedToDriverKobo: naira(toInput),
                notes: notes.value.trim()
              });
              UI.toast('Trip reconciled — ledger entries posted.');
              close(); if (onSaved) onSaved();
            } catch (e) {
              const old = body.querySelector('.form-alert');
              if (old) old.remove();
              body.prepend(UI.formAlert(e.message));
              return false;
            }
          }
        }
      ]
    });
    equation();
    return m;
  };

  /* =====================================================================
   * DRIVER LEDGER
   * =================================================================== */
  Views.ledgerList = async function (container, params, query) {
    Views.setHeader({
      title: 'Driver debt & credit ledger',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Driver ledger' }],
      actions: [UI.backLink('#/expenses', 'Expense workspace')]
    });
    if (!Store.can('debt.view')) return Views.accessDenied(container, 'debt.view');
    const q = UI.input({ type: 'search', value: query.q || '', placeholder: 'Driver name…' });
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);
    let term = query.q || '';
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { term = q.value.trim(); load(); }, 300); });

    async function load() {
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('Search driver', q)]));
      await Views.asyncRender(box, async () => {
        let drivers = Store.list('drivers');
        if (Store.isDriverRole()) drivers = drivers.filter(d => d.id === Store.scopedDriverId());
        if (term) drivers = drivers.filter(d => d.name.toLowerCase().indexOf(term.toLowerCase()) !== -1);
        return drivers.map(d => ({ d, lg: Store.ledgerFor(d.id) }));
      }, rows => {
        const threshold = Store.settings().driverAttentionThresholdKobo;
        box.appendChild(UI.statRow([
          UI.statCard({ label: 'Drivers with balances owed BY them', value: String(rows.filter(r => r.lg.closingKobo < 0).length), tone: 'red' }),
          UI.statCard({ label: 'Drivers with balances owed TO them', value: String(rows.filter(r => r.lg.closingKobo > 0).length), tone: 'blue' }),
          UI.statCard({ label: 'Above attention threshold (±' + UI.fmtMoney(threshold) + ')', value: String(rows.filter(r => Math.abs(r.lg.closingKobo) >= threshold).length), tone: 'amber' })
        ]));
        box.appendChild(UI.table({
          caption: 'Driver ledger balances', rows, pageSize: 15,
          emptyTitle: 'No drivers found',
          columns: [
            { key: 'code', label: 'Code', sortValue: r => r.d.code, render: r => r.d.code },
            { key: 'name', label: 'Driver', sortValue: r => r.d.name, render: r => h('a', { class: 'link', href: '#/ledger/' + r.d.id, text: r.d.name }) },
            { key: 'opening', label: 'Opening', align: 'right', sortValue: r => r.lg.openingKobo, render: r => UI.fmtMoney(r.lg.openingKobo) },
            { key: 'debits', label: 'Debits', align: 'right', sortValue: r => r.lg.debitsKobo, render: r => UI.fmtMoney(r.lg.debitsKobo) },
            { key: 'credits', label: 'Credits', align: 'right', sortValue: r => r.lg.creditsKobo, render: r => UI.fmtMoney(r.lg.creditsKobo) },
            {
              key: 'closing', label: 'Closing balance', align: 'right', sortValue: r => r.lg.closingKobo,
              render: r => h('span', { class: 'badge badge--' + (Math.abs(r.lg.closingKobo) >= threshold ? (r.lg.closingKobo < 0 ? 'red' : 'amber') : 'grey'), text: UI.fmtMoney(r.lg.closingKobo) })
            },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: r => h('span', { class: 'row-actions' },
                UI.linkButton({ label: 'Open ledger', href: '#/ledger/' + r.d.id, size: 'sm', variant: 'ghost' }),
                Store.can('debt.view') ? UI.linkButton({ label: 'Statement', href: '#/drivers/' + r.d.id + '/statement', size: 'sm', variant: 'ghost' }) : null)
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('driver-ledgers.csv',
          ['Code', 'Driver', 'Opening (NGN)', 'Debits (NGN)', 'Credits (NGN)', 'Closing (NGN)'],
          rows.map(r => [r.d.code, r.d.name, Money.plain(r.lg.openingKobo), Money.plain(r.lg.debitsKobo), Money.plain(r.lg.creditsKobo), Money.plain(r.lg.closingKobo)]))));
      });
    }
    await load();
  };

  Views.ledgerDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const driver = Store.find('drivers', params.id);
    if (!driver) { container.appendChild(UI.errorState('Driver not found.')); return; }
    if (Store.isDriverRole() && driver.id !== Store.scopedDriverId()) return Views.accessDenied(container, 'debt.view (own ledger only)');
    if (!Store.can('debt.view')) return Views.accessDenied(container, 'debt.view');

    Views.setHeader({
      title: 'Ledger — ' + driver.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Driver ledger', href: '#/ledger' }, { label: driver.name }],
      actions: [
        UI.backLink('#/ledger', 'All ledgers'),
        UI.linkButton({ label: 'Statement', href: '#/drivers/' + driver.id + '/statement', icon: 'print' }),
        UI.linkButton({ label: 'Loans', href: '#/loans?driver=' + driver.id, icon: 'loan' }),
        Store.can('debt.create') ? UI.button({
          label: 'Post adjustment', icon: 'plus', variant: 'primary', onClick: () => adjustmentModal(driver, () => Views.ledgerDetail(container, params, query))
        }) : null,
        Store.can('debt.settle') ? UI.button({
          label: 'Record settlement', icon: 'money', onClick: () => settlementModal(driver, () => Views.ledgerDetail(container, params, query))
        }) : null
      ].filter(Boolean)
    });

    await Views.asyncRender(container, () => API.ledger(driver.id), lg => {
      container.appendChild(h('p', { class: 'perm-note' }, UI.icon('roles', 15),
        h('span', { text: 'Balances are calculated from these transactions — there is no editable balance field. Adjustments require an explanation.' })));
      container.appendChild(UI.statRow([
        UI.statCard({ label: 'Opening balance', value: UI.fmtMoney(lg.openingKobo) }),
        UI.statCard({ label: 'Total debits', value: UI.fmtMoney(lg.debitsKobo), tone: 'red' }),
        UI.statCard({ label: 'Total credits', value: UI.fmtMoney(lg.creditsKobo), tone: 'green' }),
        UI.statCard({ label: 'Closing balance', value: UI.fmtMoney(lg.closingKobo), tone: lg.closingKobo < 0 ? 'red' : 'green', hint: lg.closingKobo < 0 ? 'Owed BY driver' : lg.closingKobo > 0 ? 'Owed TO driver' : 'Settled' })
      ]));
      container.appendChild(UI.table({
        caption: 'Ledger transactions for ' + driver.name, rows: lg.rows, pageSize: 20,
        emptyTitle: 'No transactions yet',
        rowAttrs: r => ({ class: r.pendingApproval ? 'is-pending' : '' }),
        columns: [
          { key: 'dateISO', label: 'Date', sortValue: r => r.dateISO, render: r => UI.fmtDate(r.dateISO) },
          { key: 'typeLabel', label: 'Type', sortValue: r => r.typeLabel, render: r => h('span', {}, r.typeLabel, r.pendingApproval ? h('span', { class: 'badge badge--amber', text: 'Pending approval' }) : null) },
          { key: 'description', label: 'Description', render: r => h('span', {}, r.description, r.explanation ? h('span', { class: 'muted small', text: ' — ' + r.explanation }) : null) },
          { key: 'ref', label: 'Ref', render: r => h('span', { class: 'mono small', text: r.ref }) },
          { key: 'drKobo', label: 'Debit', align: 'right', sortValue: r => r.drKobo, render: r => r.drKobo ? UI.fmtMoney(r.drKobo) : '—' },
          { key: 'crKobo', label: 'Credit', align: 'right', sortValue: r => r.crKobo, render: r => r.crKobo ? UI.fmtMoney(r.crKobo) : '—' },
          {
            key: 'balanceKobo', label: 'Running balance', align: 'right', sortValue: r => r.balanceKobo,
            render: r => h('strong', { text: UI.fmtMoney(r.balanceKobo) })
          },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: r => (r.pendingApproval && Store.can('debt.approve'))
              ? UI.button({
                label: 'Approve', size: 'sm', variant: 'primary',
                onClick: async () => {
                  try {
                    Store.save(d => { const rec = d.ledgerTxns.find(x => x.id === r.id); if (rec) rec.pendingApproval = false; });
                    Store.audit('ledger.approve', 'ledger', r.id, 'Ledger adjustment approved for ' + driver.name);
                    UI.toast('Adjustment approved.');
                    Views.ledgerDetail(container, params, query);
                  } catch (e) { UI.toast(e.message, 'error'); }
                }
              })
              : h('span', { class: 'muted small', text: '' })
          }
        ]
      }));
      container.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('ledger-' + driver.code + '.csv',
        ['Date', 'Type', 'Description', 'Reference', 'Debit (NGN)', 'Credit (NGN)', 'Balance (NGN)'],
        lg.rows.map(r => [r.dateISO, r.typeLabel, r.description, r.ref, Money.plain(r.drKobo), Money.plain(r.crKobo), Money.plain(r.balanceKobo)]))));
    });

    function adjustmentModal(dr, onSaved) {
      const body = h('div', { class: 'form' },
        UI.formAlert('Adjustments are auditable: an explanation is required and the entry is stored with your user, date and reference.', 'warning'),
        UI.field('Transaction type', UI.select({
          name: 'type', required: true, value: 'adjustment',
          options: [
            { value: 'adjustment', label: 'Manual adjustment' },
            { value: 'owed.by.driver', label: 'Amount owed BY driver' },
            { value: 'owed.to.driver', label: 'Amount owed TO driver' },
            { value: 'allowance.earned', label: 'Allowance earned (credit)' },
            { value: 'allowance.paid', label: 'Allowance paid (debit)' },
            { value: 'disputed', label: 'Disputed item' }
          ]
        }), { required: true }),
        h('div', { class: 'form__row' },
          UI.field('Date', UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true }), { required: true }),
          UI.field('Debit (₦) — amount owed BY driver', UI.input({ name: 'dr', type: 'number', min: '0', step: '0.01', value: '0' })),
          UI.field('Credit (₦) — amount owed TO driver', UI.input({ name: 'cr', type: 'number', min: '0', step: '0.01', value: '0' }))),
        UI.field('Description', UI.input({ name: 'description', required: true, placeholder: 'What is this entry for?' }), { required: true }),
        UI.field('Explanation (required for adjustments)', UI.textarea({ name: 'explanation', rows: 2, required: true }), { required: true }),
        UI.field('Reference', UI.input({ name: 'ref', placeholder: 'e.g. receipt or approval number' })));
      UI.modal({
        title: 'Post ledger entry — ' + dr.name, body,
        actions: [{ label: 'Cancel', variant: 'ghost' }, {
          label: 'Post entry', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            if (!UI.validate(body)) return false;
            try {
              await API.postLedgerEntry({
                driverId: dr.id,
                type: body.querySelector('[name=type]').value,
                dateISO: body.querySelector('[name=dateISO]').value,
                drKobo: Math.round((parseFloat(body.querySelector('[name=dr]').value) || 0) * 100),
                crKobo: Math.round((parseFloat(body.querySelector('[name=cr]').value) || 0) * 100),
                description: body.querySelector('[name=description]').value.trim(),
                explanation: body.querySelector('[name=explanation]').value.trim(),
                ref: body.querySelector('[name=ref]').value.trim() || undefined
              });
              UI.toast('Ledger entry posted.');
              close(); if (onSaved) onSaved();
            } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
          }
        }]
      });
    }

    function settlementModal(dr, onSaved) {
      const lg = Store.ledgerFor(dr.id);
      const suggested = lg.closingKobo < 0 ? Math.abs(lg.closingKobo) : 0;
      const body = h('div', { class: 'form' },
        UI.formAlert('A settlement records an approved repayment/deduction that reduces what the driver owes (credit to the ledger).', 'warning'),
        h('div', { class: 'form__row' },
          UI.field('Amount (₦)', UI.input({ name: 'amount', type: 'number', min: '0', step: '0.01', required: true, value: suggested ? suggested / 100 : '' }), { required: true, help: 'Current balance: ' + UI.fmtMoney(lg.closingKobo) }),
          UI.field('Date', UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true }), { required: true })),
        UI.field('Reference', UI.input({ name: 'ref', placeholder: 'e.g. PAY-1210' })),
        UI.field('Explanation', UI.textarea({ name: 'explanation', rows: 2, required: true, placeholder: 'How was the settlement made?' }), { required: true }));
      UI.modal({
        title: 'Record settlement — ' + dr.name, body,
        actions: [{ label: 'Cancel', variant: 'ghost' }, {
          label: 'Record settlement', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            if (!UI.validate(body)) return false;
            try {
              await API.postLedgerEntry({
                driverId: dr.id, type: 'repayment',
                dateISO: body.querySelector('[name=dateISO]').value,
                crKobo: Math.round((parseFloat(body.querySelector('[name=amount]').value) || 0) * 100),
                drKobo: 0,
                description: 'Settlement / repayment recorded',
                explanation: body.querySelector('[name=explanation]').value.trim(),
                ref: body.querySelector('[name=ref]').value.trim() || undefined
              });
              UI.toast('Settlement recorded.');
              close(); if (onSaved) onSaved();
            } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
          }
        }]
      });
    }
  };

  Views.expenseModal = expenseModal;
  Views.advanceModal = advanceModal;

})(window.Views);
