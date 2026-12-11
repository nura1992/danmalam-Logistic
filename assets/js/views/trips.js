/*
 * trips.js — Trips list, trip create/edit form, trip detail (tabs).
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * TRIPS LIST
   * =================================================================== */
  Views.tripsList = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    Views.setHeader({
      title: 'Trips', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Trips' }],
      actions: Store.can('trip.create') ? [UI.linkButton({ label: 'New trip', href: '#/trips/new', variant: 'primary', icon: 'plus' })] : []
    });

    const filters = { q: query.q || '', status: query.status || '', routeId: '', customerId: '', driverId: '', truckId: '' };
    let lastRows = [];

    const bar = h('div');
    const box = h('div');
    container.appendChild(bar);
    container.appendChild(box);

    function buildFilters() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Code, truck, driver, location…' });
      const status = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }].concat(SEED.TRIP_FLOW.concat(SEED.TRIP_EXCEPTIONS).map(s => ({ value: s, label: s }))) });
      const route = UI.select({ value: filters.routeId, options: [{ value: '', label: 'All routes' }].concat(Store.list('routes').map(r => ({ value: r.id, label: r.name }))) });
      const cust = UI.select({ value: filters.customerId, options: [{ value: '', label: 'All customers' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name }))) });
      const driver = UI.select({ value: filters.driverId, options: [{ value: '', label: 'All drivers' }].concat(Store.list('drivers').map(d => ({ value: d.id, label: d.name }))) });
      const truck = UI.select({ value: filters.truckId, options: [{ value: '', label: 'All trucks' }].concat(Store.list('trucks').map(t => ({ value: t.id, label: Store.truckLabel(t) }))) });
      const apply = () => {
        filters.q = q.value.trim(); filters.status = status.value; filters.routeId = route.value;
        filters.customerId = cust.value; filters.driverId = driver.value; filters.truckId = truck.value;
        load();
      };
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 350); });
      [status, route, cust, driver, truck].forEach(c => c.addEventListener('change', apply));
      UI.clear(bar);
      bar.appendChild(Views.filterBar([
        Views.filterField('Search', q), Views.filterField('Status', status),
        Views.filterField('Route', route), Views.filterField('Customer', cust),
        Views.filterField('Driver', driver), Views.filterField('Truck', truck)
      ]));
    }

    async function load() {
      buildFilters();
      await Views.asyncRender(box, () => API.listTrips(filters), rows => {
        lastRows = rows;
        const canView = Store.can('trip.view');
        const canEdit = Store.can('trip.edit');
        box.appendChild(UI.table({
          caption: 'Trips list',
          rows,
          pageSize: 15,
          emptyTitle: 'No trips match these filters',
          emptyHint: Store.isDriverRole() ? 'You will only ever see your own trips in the demo.' : 'Try resetting the filters, or create a new trip.',
          columns: [
            { key: 'code', label: 'Trip', render: t => canView ? h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) : t.code },
            { key: 'order', label: 'Order ref', sortValue: t => (Store.find('orders', t.orderId) || {}).ref || '', render: t => (Store.find('orders', t.orderId) || {}).ref || '—' },
            { key: 'customer', label: 'Customer', sortValue: t => Store.customerName(t.customerId), render: t => Store.customerName(t.customerId) },
            { key: 'route', label: 'Route', sortValue: t => Store.routeName(t.routeId), render: t => Store.routeName(t.routeId) },
            { key: 'truck', label: 'Truck', sortValue: t => Store.truckLabel(Store.find('trucks', t.truckId)), render: t => Store.truckLabel(Store.find('trucks', t.truckId)) },
            { key: 'driver', label: 'Driver', sortValue: t => Store.driverName(t.driverId), render: t => Store.driverName(t.driverId) },
            { key: 'status', label: 'Status', render: t => t.statusUnclear ? UI.flagBadge('Update required') : UI.badge(t.status) },
            { key: 'delivery', label: 'Planned delivery', sortValue: t => t.plannedDeliveryISO, render: t => UI.fmtDate(t.plannedDeliveryISO) },
            { key: 'tonnes', label: 'Tonnes', align: 'right', sortValue: t => t.plannedTonnesMt, render: t => UI.fmtWeight(t.plannedTonnesMt) },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: t => h('span', { class: 'row-actions' },
                canView ? UI.linkButton({ label: 'View', href: '#/trips/' + t.id, size: 'sm', variant: 'ghost' }) : null,
                canEdit ? UI.linkButton({ label: 'Edit', href: '#/trips/' + t.id + '/edit', size: 'sm', variant: 'ghost' }) : null)
            }
          ]
        }));
        const exportBtn = UI.exportButton('trips.csv',
          ['Trip', 'Order', 'Customer', 'Route', 'Truck', 'Driver', 'Status', 'Planned pickup', 'Planned delivery', 'Tonnes', 'Rate/t (NGN)'],
          rows.map(t => [t.code, (Store.find('orders', t.orderId) || {}).ref || '', Store.customerName(t.customerId), Store.routeName(t.routeId),
            Store.truckLabel(Store.find('trucks', t.truckId)), Store.driverName(t.driverId), t.status, t.plannedPickupISO, t.plannedDeliveryISO,
            String(t.plannedTonnesMt / 1000), String(t.rateNairaPerTonne)]));
        box.appendChild(h('div', { class: 'table-foot' }, exportBtn));
      });
    }

    await load();
  };

  /* =====================================================================
   * TRIP CREATE / EDIT FORM
   * =================================================================== */
  Views.tripForm = async function (container, params) {
    const editing = !!params.id;
    Views.setHeader({
      title: editing ? 'Edit trip' : 'New trip',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Trips', href: '#/trips' }, { label: editing ? 'Edit' : 'New' }],
      actions: [UI.backLink(editing ? '#/trips/' + params.id : '#/trips', 'Back to trips')]
    });
    if (!editing && !Store.can('trip.create')) return Views.accessDenied(container, 'trip.create');
    if (editing && !Store.can('trip.edit')) return Views.accessDenied(container, 'trip.edit');

    const form = h('form', { class: 'form form--panel', attrs: { novalidate: 'novalidate' } });
    const alertBox = h('div');
    container.appendChild(alertBox);
    container.appendChild(form);

    let trip = null;
    if (editing) {
      try { trip = await API.getTrip(params.id); }
      catch (e) { container.appendChild(UI.errorState(e.message)); return; }
    }

    const orders = Store.list('orders');
    const routes = Store.list('routes');
    const trucks = Store.list('trucks');
    const drivers = Store.list('drivers');

    const orderSel = UI.select({
      name: 'orderId', required: true,
      options: [{ value: '', label: 'Select customer order…' }].concat(orders.map(o => ({
        value: o.id, label: o.ref + ' — ' + Store.customerName(o.customerId)
      }))),
      value: trip ? trip.orderId : ''
    });
    const routeSel = UI.select({
      name: 'routeId', required: true,
      options: [{ value: '', label: 'Select route…' }].concat(routes.map(r => ({ value: r.id, label: r.name }))),
      value: trip ? trip.routeId : ''
    });
    const truckSel = UI.select({
      name: 'truckId', required: true,
      options: [{ value: '', label: 'Select truck…' }].concat(trucks.map(t => ({
        value: t.id, label: Store.truckLabel(t) + (t.assignmentConflict ? ' (assignment unconfirmed)' : '')
      }))),
      value: trip ? trip.truckId : ''
    });
    const driverSel = UI.select({
      name: 'driverId', required: true,
      options: [{ value: '', label: 'Select driver…' }].concat(drivers.map(d => ({ value: d.id, label: d.name + ' (' + d.code + ')' }))),
      value: trip ? trip.driverId : ''
    });
    const pickup = UI.input({ name: 'plannedPickupISO', type: 'date', value: trip ? trip.plannedPickupISO : Store.todayISO(), required: true });
    const delivery = UI.input({ name: 'plannedDeliveryISO', type: 'date', value: trip ? trip.plannedDeliveryISO : Store.todayISO(), required: true });
    const cargo = UI.input({ name: 'cargoDesc', value: trip ? trip.cargoDesc : '', placeholder: 'e.g. Coal' });
    const tonnes = UI.input({ name: 'plannedTonnes', type: 'number', step: '0.001', min: '0', value: trip ? (trip.plannedTonnesMt / 1000) : '', placeholder: 'e.g. 55.680' });
    const rate = UI.input({ name: 'rateNairaPerTonne', type: 'number', step: '1', min: '0', value: trip ? trip.rateNairaPerTonne : '', placeholder: 'e.g. 75000' });
    const notes = UI.textarea({ name: 'notes', rows: 3, value: trip ? trip.notes : '' });

    /* prefill rate from the selected route's current policy version */
    routeSel.addEventListener('change', () => {
      const r = Store.find('routes', routeSel.value);
      if (r && r.versions.length && !rate.value) {
        const v = r.versions[r.versions.length - 1];
        if (v.rateNairaPerTonne) rate.value = v.rateNairaPerTonne;
      }
      if (r && !cargo.value) cargo.value = '';
    });
    orderSel.addEventListener('change', () => {
      const o = Store.find('orders', orderSel.value);
      if (o && o.cargo && !cargo.value) cargo.value = o.cargo;
    });

    const valuePreview = h('p', { class: 'field__help' });
    function updatePreview() {
      const t = Math.round((parseFloat(tonnes.value) || 0) * 1000);
      const r = parseInt(rate.value, 10) || 0;
      valuePreview.textContent = t && r ? 'Planned line value: ' + UI.fmtMoney(Money.lineAmountKobo(t, r)) + ' (weight × rate)' : '';
    }
    tonnes.addEventListener('input', updatePreview);
    rate.addEventListener('input', updatePreview);

    form.appendChild(UI.card({
      title: editing ? 'Edit trip ' + trip.code : 'Create trip',
      subtitle: 'A trip connects the customer order, truck, driver, route, manifest and financial records.',
      body: h('div', { class: 'form' },
        h('div', { class: 'form__row' },
          UI.field('Customer order', orderSel, { required: true, help: 'A customer order can be associated with multiple trips and waybills.' }),
          UI.field('Route', routeSel, { required: true, help: 'Rate/policy changes create new versions — completed trips keep theirs.' })),
        h('div', { class: 'form__row' },
          UI.field('Truck', truckSel, { required: true, help: 'Fleet code and registration are separate fields; unmapped trucks show only what is known.' }),
          UI.field('Driver', driverSel, { required: true })),
        h('div', { class: 'form__row form__row--3' },
          UI.field('Planned pickup', pickup, { required: true }),
          UI.field('Planned delivery', delivery, { required: true }),
          UI.field('Cargo description', cargo)),
        h('div', { class: 'form__row form__row--3' },
          UI.field('Planned tonnes', tonnes, { help: 'e.g. 55.680' }),
          UI.field('Rate (₦ per tonne)', rate, { help: 'e.g. 75000' }),
          h('div', { class: 'field' }, h('span', { class: 'field__label', text: 'Line value' }), valuePreview)),
        UI.field('Notes & instructions', notes),
        h('div', { class: 'form__actions' },
          UI.button({
            label: editing ? 'Save changes' : 'Create trip', variant: 'primary', icon: 'check', type: 'submit',
            onClick: submit
          }),
          UI.linkButton({ label: 'Cancel', href: editing ? '#/trips/' + trip.id : '#/trips', variant: 'ghost' })))
    }));

    async function submit(ev) {
      ev.preventDefault();
      UI.clearErrors(form);
      alertBox.innerHTML = '';
      if (!UI.validate(form)) return;
      const payload = {
        orderId: orderSel.value, routeId: routeSel.value, truckId: truckSel.value, driverId: driverSel.value,
        plannedPickupISO: pickup.value, plannedDeliveryISO: delivery.value,
        cargoDesc: cargo.value.trim(),
        plannedTonnesMt: Math.round((parseFloat(tonnes.value) || 0) * 1000),
        rateNairaPerTonne: parseInt(rate.value, 10) || 0,
        notes: notes.value.trim()
      };
      if (payload.plannedDeliveryISO < payload.plannedPickupISO) {
        alertBox.appendChild(UI.formAlert('Planned delivery cannot be before the planned pickup date.'));
        return;
      }
      try {
        const saved = editing ? await API.updateTrip(trip.id, payload) : await API.createTrip(payload);
        UI.toast(editing ? 'Trip updated.' : 'Trip ' + saved.code + ' created.');
        location.hash = '#/trips/' + saved.id;
      } catch (e) {
        alertBox.appendChild(UI.formAlert(e.message));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  /* =====================================================================
   * TRIP DETAIL
   * =================================================================== */
  Views.tripDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const tab = query.tab || 'overview';
    let trip;
    try { trip = await API.getTrip(params.id); }
    catch (e) {
      Views.setHeader({ title: 'Trip', crumbs: [{ label: 'Trips', href: '#/trips' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState(e.message, () => { location.hash = '#/trips'; }));
      return;
    }
    const canEdit = Store.can('trip.edit');
    const canStatus = Store.can('trip.status.update');
    Views.setHeader({
      title: 'Trip ' + trip.code,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Trips', href: '#/trips' }, { label: trip.code }],
      actions: [
        canStatus ? UI.button({ label: 'Update status', icon: 'refresh', variant: 'primary', onClick: () => Views.statusModal(trip.id, () => Views.tripDetail(container, params, query)) }) : null,
        canEdit ? UI.linkButton({ label: 'Edit', href: '#/trips/' + trip.id + '/edit', icon: 'edit' }) : null,
        canEdit ? UI.button({
          label: 'Delete', variant: 'danger', icon: 'trash',
          disabled: ['Planned', 'Cancelled'].indexOf(trip.status) === -1,
          disabledReason: 'Only Planned or Cancelled trips can be deleted.',
          onClick: async () => {
            const ok = await UI.confirmDialog({
              title: 'Delete trip ' + trip.code + '?', danger: true, confirmLabel: 'Delete trip',
              message: 'This removes the trip record. Its status history will be lost.',
              detail: 'Completed trips cannot be deleted — cancel them instead.'
            });
            if (!ok) return;
            try { await API.removeTrip(trip.id); UI.toast('Trip deleted.', 'success'); location.hash = '#/trips'; }
            catch (e) { UI.toast(e.message, 'error'); }
          }
        }) : null
      ].filter(Boolean)
    });

    const head = h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' },
        trip.statusUnclear ? UI.flagBadge('Status update required') : UI.badge(trip.status),
        trip.reconciled ? UI.badge('Reconciled') : h('span', { class: 'badge badge--grey', text: 'Not reconciled' }),
        trip.manifestId ? h('a', { class: 'badge badge--blue', href: '#/manifests/' + trip.manifestId, text: 'Manifest linked' }) : null,
        UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: Store.customerName(trip.customerId) + ' · ' + Store.routeName(trip.routeId) + ' · planned delivery ' + UI.fmtDate(trip.plannedDeliveryISO) }));
    container.appendChild(head);

    const tabBox = h('div');
    const items = [
      { key: 'overview', label: 'Overview' },
      { key: 'timeline', label: 'Status timeline', count: trip.statusHistory.length },
      { key: 'waybills', label: 'Waybills' },
      { key: 'expenses', label: 'Expenses' },
      { key: 'allowances', label: 'Allowances' },
      { key: 'reconciliation', label: 'Reconciliation' },
      { key: 'documents', label: 'Documents' }
    ];
    container.appendChild(UI.tabs({
      items, active: tab, label: 'Trip sections',
      onChange: (key) => { location.hash = '#/trips/' + trip.id + '?tab=' + key; }
    }));
    container.appendChild(tabBox);

    await Views.asyncRender(tabBox, async () => {
      const waybills = Store.list('waybills').filter(w => w.tripId === trip.id);
      const expenses = Store.list('expenses').filter(e => e.tripId === trip.id);
      const advances = Store.list('advances').filter(a => a.tripId === trip.id);
      const recs = Store.list('reconciliations').filter(r => r.tripId === trip.id);
      return { waybills, expenses, advances, recs };
    }, data => renderTab(tab, data));

    function renderTab(key, data) {
      UI.clear(tabBox);
      if (key === 'overview') tabBox.appendChild(renderOverview());
      else if (key === 'timeline') tabBox.appendChild(renderTimeline());
      else if (key === 'waybills') tabBox.appendChild(renderWaybills(data.waybills));
      else if (key === 'expenses') tabBox.appendChild(renderExpenses(data));
      else if (key === 'allowances') tabBox.appendChild(renderAllowances(data));
      else if (key === 'reconciliation') tabBox.appendChild(renderReconciliation(data));
      else if (key === 'documents') tabBox.appendChild(renderDocuments(data));
    }

    function renderOverview() {
      const truck = Store.find('trucks', trip.truckId);
      const route = Store.find('routes', trip.routeId);
      const order = Store.find('orders', trip.orderId);
      const version = route ? (route.versions.find(v => v.v === trip.routeVersion) || route.versions[route.versions.length - 1]) : null;
      const valueKobo = Money.lineAmountKobo(trip.plannedTonnesMt, trip.rateNairaPerTonne);
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Operational details',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Trip code', trip.code),
            UI.kv('Order reference', order ? h('a', { class: 'link', href: '#/orders/' + order.id, text: order.ref }) : '—'),
            UI.kv('Order date (as printed)', order ? UI.fmtSource(order.dateSource) : '—'),
            UI.kv('Customer', Store.customerName(trip.customerId)),
            UI.kv('Route', route ? h('a', { class: 'link', href: '#/routes/' + route.id, text: route.name + ' (v' + trip.routeVersion + ')' }) : '—'),
            UI.kv('Planned pickup', UI.fmtDate(trip.plannedPickupISO)),
            UI.kv('Planned delivery', UI.fmtDate(trip.plannedDeliveryISO)),
            UI.kv('Current location', trip.location || '—'),
            UI.kv('Last update', UI.fmtDateTime(trip.lastUpdateISO))
          )
        }),
        UI.card({
          title: 'Assignment & cargo',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Truck', truck ? h('a', { class: 'link', href: '#/trucks/' + truck.id, text: Store.truckLabel(truck) }) : '—'),
            UI.kv('Fleet code', truck && truck.fleetCode ? truck.fleetCode : '— (not mapped)'),
            UI.kv('Registration', truck && truck.regNo ? truck.regNo : '— (not mapped)'),
            UI.kv('Driver', trip.driverId ? h('a', { class: 'link', href: '#/drivers/' + trip.driverId, text: Store.driverName(trip.driverId) }) : '—'),
            UI.kv('Cargo', trip.cargoDesc || '—'),
            UI.kv('Planned weight', UI.fmtWeight(trip.plannedTonnesMt)),
            UI.kv('Rate', trip.rateNairaPerTonne ? UI.fmtMoney(Money.fromNaira(trip.rateNairaPerTonne)) + ' / tonne' : '—'),
            UI.kv('Planned line value (excl. VAT)', UI.fmtMoney(valueKobo)),
            UI.kv('Manifest', trip.manifestId ? h('a', { class: 'link', href: '#/manifests/' + trip.manifestId, text: trip.manifestId }) : '— none')
          )
        }),
        UI.card({
          title: 'Notes', className: 'span-2',
          body: h('div', {},
            h('p', { class: 'prewrap', text: trip.notes || 'No notes recorded.' }),
            trip.sourceText ? h('p', { class: 'muted small', text: 'Source text preserved from report: “' + trip.sourceText + '”' }) : null)
        })
      );
    }

    function renderTimeline() {
      const events = trip.statusHistory.slice().reverse();
      return UI.card({
        title: 'Status timeline', subtitle: 'Every status update is kept as a history event — previous statuses are never overwritten.',
        body: events.length ? h('ol', { class: 'timeline' }, events.map(ev =>
          h('li', { class: 'timeline__item' },
            h('div', { class: 'timeline__marker', 'aria-hidden': 'true' }),
            h('div', { class: 'timeline__content' },
              h('div', { class: 'timeline__head' },
                UI.badge(ev.status),
                h('span', { class: 'timeline__time', text: UI.fmtDateTime(ev.atISO) })),
              h('p', { class: 'timeline__loc', text: 'Location: ' + ev.location }),
              h('p', { class: 'timeline__note', text: ev.note || '—' }),
              h('p', { class: 'timeline__by', text: 'By ' + Store.userName(ev.userId) + (ev.attachment ? ' · attachment: ' + ev.attachment : '') }))))
        ) : UI.emptyState('No status events', 'Use “Update status” to record the first event.')
      });
    }

    function renderWaybills(waybills) {
      const canCreate = Store.can('waybill.create');
      return UI.card({
        title: 'Waybills for this trip',
        actions: canCreate ? UI.button({
          label: 'New waybill', icon: 'plus', size: 'sm', variant: 'primary',
          onClick: () => Views.waybillModal({ tripId: trip.id }, () => Views.tripDetail(container, params, query))
        }) : null,
        body: waybills.length ? UI.table({
          caption: 'Trip waybills', rows: waybills, pageSize: 10,
          columns: [
            { key: 'number', label: 'Waybill no.', render: w => h('span', { class: 'mono', text: w.number }) },
            { key: 'status', label: 'Status', render: w => UI.badge(w.status) },
            { key: 'weight', label: 'Weight', align: 'right', render: w => UI.fmtWeight(w.weightMt) },
            { key: 'amount', label: 'Amount (excl. VAT)', align: 'right', render: w => UI.fmtMoney(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)) },
            { key: 'invoiced', label: 'Invoiced', render: w => w.billedInvoiceId ? h('a', { class: 'link', href: '#/invoices/' + w.billedInvoiceId, text: 'Yes' }) : 'No' }
          ]
        }) : UI.emptyState('No waybills yet', canCreate ? 'Create a waybill to represent the load/consignment for this trip.' : 'Waybills for this trip will appear here.')
      });
    }

    function renderExpenses(data) {
      const expTotal = data.expenses.filter(e => e.bucket === 'operating').reduce((s, e) => s + e.amountKobo, 0);
      const advTotal = data.advances.reduce((s, a) => s + a.amountKobo, 0);
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Expenses on this trip', subtitle: 'Total (excl. Bashi): ' + UI.fmtMoney(expTotal),
          actions: Store.can('expense.view') ? UI.linkButton({ label: 'Open workspace', href: '#/expenses', size: 'sm', variant: 'ghost' }) : null,
          body: data.expenses.length ? UI.table({
            caption: 'Trip expenses', rows: data.expenses, pageSize: 8,
            columns: [
              { key: 'date', label: 'Date', sortValue: e => e.dateISO, render: e => h('span', {}, UI.fmtDate(e.dateISO), e.sourceDate ? h('span', { class: 'muted small', text: ' (' + e.sourceDate + ')' }) : null) },
              { key: 'category', label: 'Category', render: e => e.category },
              { key: 'source', label: 'Source label', render: e => e.sourceLabel !== e.category ? h('span', { class: 'mono small', text: e.sourceLabel }) : '—' },
              { key: 'amount', label: 'Amount', align: 'right', render: e => UI.fmtMoney(e.amountKobo) },
              { key: 'status', label: 'Status', render: e => UI.badge(e.status) }
            ]
          }) : UI.emptyState('No expenses on this trip', 'Expenses submitted against this trip will appear here.')
        }),
        UI.card({
          title: 'Advances on this trip', subtitle: 'Advances are funds awaiting reconciliation — not expenses and not driver debt.',
          body: data.advances.length ? UI.table({
            caption: 'Trip advances', rows: data.advances, pageSize: 8,
            columns: [
              { key: 'id', label: 'Ref', render: a => a.id },
              { key: 'amount', label: 'Amount', align: 'right', render: a => UI.fmtMoney(a.amountKobo) },
              { key: 'status', label: 'Status', render: a => UI.badge(a.status) },
              { key: 'requested', label: 'Requested', render: a => UI.fmtDateTime(a.requestedAtISO) }
            ]
          }) : UI.emptyState('No advances on this trip', 'Cash advances requested for this trip will appear here.')
        })
      );
    }

    function renderAllowances(data) {
      const route = Store.find('routes', trip.routeId);
      const version = route ? (route.versions.find(v => v.v === trip.routeVersion) || route.versions[route.versions.length - 1]) : null;
      const allowanceRows = Store.ledgerFor(trip.driverId).rows.filter(r => r.ref === trip.id && r.type.indexOf('allowance') === 0);
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Allowance policy applied',
          subtitle: 'Versioned — a later policy change will not alter this trip.',
          body: route && version ? h('dl', { class: 'kv-grid' },
            UI.kv('Route', route.name),
            UI.kv('Policy version', 'v' + version.v + ' (effective ' + UI.fmtDate(version.effectiveFromISO) + ')'),
            UI.kv('Trip allowance', UI.fmtMoney(Money.fromNaira(version.tripAllowanceNaira || 0))),
            UI.kv('Meal allowance', UI.fmtMoney(Money.fromNaira(version.mealAllowanceNaira || 0))),
            UI.kv('Notes', version.notes || '—')
          ) : UI.emptyState('No route policy', 'This trip has no route attached.'),
          }),
        UI.card({
          title: 'Allowance transactions',
          body: allowanceRows.length ? h('ul', { class: 'ledger-mini' }, allowanceRows.map(r =>
            h('li', {}, UI.fmtDate(r.dateISO), ' — ', r.description, ' — ', h('strong', { text: UI.fmtMoney(r.crKobo - r.drKobo) }))))
            : UI.emptyState('No allowance entries yet', 'Allowance credits posted to ' + Store.driverName(trip.driverId) + '’s ledger will appear here.')
        })
      );
    }

    function renderReconciliation(data) {
      const rec = data.recs[data.recs.length - 1];
      if (rec) {
        return UI.card({
          title: 'Reconciliation', subtitle: 'Completed ' + UI.fmtDateTime(rec.atISO) + ' by ' + Store.userName(rec.userId),
          body: h('div', {},
            h('dl', { class: 'kv-grid' },
              UI.kv('Advance received', UI.fmtMoney(rec.advanceKobo)),
              UI.kv('Supported business expenses', UI.fmtMoney(rec.supportedExpensesKobo)),
              UI.kv('Returned funds', UI.fmtMoney(rec.returnedFundsKobo)),
              UI.kv('Allowances owed', UI.fmtMoney(rec.allowancesOwedKobo)),
              UI.kv('Amount owed BY driver', UI.fmtMoney(rec.owedByDriverKobo)),
              UI.kv('Amount owed TO driver', UI.fmtMoney(rec.owedToDriverKobo))),
            h('p', { class: 'prewrap muted', text: rec.notes || '' }),
            h('p', { class: 'muted small', text: 'Reconciliation separates supported expenses, returned funds, allowances and driver amounts — an advance is never double-counted as an expense.' }))
        });
      }
      const canRec = Store.can('expense.reconcile');
      return UI.card({
        title: 'Reconciliation',
        body: h('div', {},
          UI.emptyState('Not reconciled yet', canRec
            ? 'Reconcile this trip to settle advances against supported expenses, returned funds and allowances.'
            : 'Reconciliation is carried out by Finance (expense.reconcile permission).'),
          canRec ? h('div', { class: 'form__actions' }, UI.button({
            label: 'Reconcile trip', variant: 'primary', icon: 'check',
            onClick: () => reconcileModal(data)
          })) : null)
      });
    }

    function reconcileModal(data) {
      const advances = data.advances.filter(a => a.status === 'Disbursed' || a.status === 'Approved');
      const advanceTotal = advances.reduce((s, a) => s + a.amountKobo, 0);
      const expRows = data.expenses.filter(e => e.bucket === 'operating' && ['Approved', 'Disbursed', 'Submitted'].indexOf(e.status) !== -1);
      const route = Store.find('routes', trip.routeId);
      const version = route ? (route.versions.find(v => v.v === trip.routeVersion) || route.versions[route.versions.length - 1]) : null;
      const defaultAllowance = Money.fromNaira((version && version.tripAllowanceNaira) || 0) + Money.fromNaira((version && version.mealAllowanceNaira) || 0);

      const body = h('div', { class: 'form' });
      const advInput = UI.input({ name: 'advance', type: 'number', step: '0.01', min: '0', value: (advanceTotal / 100) || '' });
      const retInput = UI.input({ name: 'returned', type: 'number', step: '0.01', min: '0', value: '0' });
      const allowInput = UI.input({ name: 'allowances', type: 'number', step: '0.01', min: '0', value: ((defaultAllowance || 0) / 100) });
      const byInput = UI.input({ name: 'owedBy', type: 'number', step: '0.01', min: '0', value: '0' });
      const toInput = UI.input({ name: 'owedTo', type: 'number', step: '0.01', min: '0', value: '0' });
      const notes = UI.textarea({ name: 'notes', rows: 2, placeholder: 'Optional reconciliation notes' });

      const checks = h('div', { class: 'recon-checks' });
      const checkRows = expRows.map(e => {
        const cb = UI.input({ type: 'checkbox', name: 'exp', value: e.id });
        cb.checked = true;
        cb.dataset.kobo = String(e.amountKobo);
        return { e, cb };
      });

      function naira(input) { return Math.round((parseFloat(input.value) || 0) * 100); }
      function supportedTotal() { return checkRows.filter(r => r.cb.checked).reduce((s, r) => s + r.e.amountKobo, 0); }
      function equation() {
        const adv = naira(advInput), sup = supportedTotal(), ret = naira(retInput), by = naira(byInput);
        const ok = adv === sup + ret + by;
        UI.clear(checks);
        checks.appendChild(h('p', { class: 'recon-eq' + (ok ? ' is-ok' : ' is-bad') },
          UI.icon(ok ? 'check' : 'alert', 15),
          h('span', {
            text: 'Advance ' + UI.fmtMoney(adv) + ' = supported ' + UI.fmtMoney(sup) + ' + returned ' +
              UI.fmtMoney(ret) + ' + owed by driver ' + UI.fmtMoney(by) + (ok ? '  ✓ balanced' : '  ✗ must balance')
          })));
        if (!ok) checks.appendChild(h('p', { class: 'muted small', text: 'Any unsupported remainder must be recorded as owed by the driver (or return more cash).' }));
      }
      [advInput, retInput, byInput].forEach(i => i.addEventListener('input', equation));
      checkRows.forEach(r => r.cb.addEventListener('change', equation));

      body.appendChild(UI.formAlert('An advance is funds awaiting reconciliation — it is recorded here as supported expense, returned cash, or a driver amount. It is never counted twice.', 'warning'));
      body.appendChild(UI.field('Advance received by driver (₦)', advInput, { help: advances.length ? 'Prefilled from ' + advances.length + ' advance(s) on this trip.' : 'No advance recorded — enter 0 if none.' }));
      body.appendChild(h('div', { class: 'field' },
        h('span', { class: 'field__label', text: 'Supported business expenses (with evidence)' }),
        h('div', { class: 'recon-list' }, checkRows.length ? checkRows.map(r =>
          h('label', { class: 'recon-item' }, r.cb,
            h('span', { class: 'recon-item__label', text: r.e.category + (r.e.sourceLabel && r.e.sourceLabel !== r.e.category ? ' (' + r.e.sourceLabel + ')' : '') }),
            h('span', { class: 'recon-item__meta', text: UI.fmtDate(r.e.dateISO) + ' · ' + Store.truckShort(Store.find('trucks', r.e.truckId)) }),
            h('span', { class: 'recon-item__amt', text: UI.fmtMoney(r.e.amountKobo) }))) 
          : h('p', { class: 'muted small', text: 'No unreconciled operating expenses are linked to this trip.' }))));
      body.appendChild(h('div', { class: 'form__row' },
        UI.field('Returned funds (₦)', retInput),
        UI.field('Allowances owed (₦)', allowInput)));
      body.appendChild(h('div', { class: 'form__row' },
        UI.field('Owed BY driver (₦)', byInput, { help: 'Unsupported advance remainder — becomes recoverable debt.' }),
        UI.field('Owed TO driver (₦)', toInput, { help: 'Approved out-of-pocket amounts reimbursable to the driver.' })));
      body.appendChild(checks);
      body.appendChild(UI.field('Notes', notes));

      const m = UI.modal({
        title: 'Reconcile trip ' + trip.code, body,
        actions: [
          { label: 'Cancel', variant: 'ghost' },
          {
            label: 'Save reconciliation', variant: 'primary', keepOpen: true,
            onClick: async ({ close }) => {
              try {
                await API.reconcileTrip(trip.id, {
                  advanceKobo: naira(advInput), supportedExpensesKobo: supportedTotal(),
                  returnedFundsKobo: naira(retInput), allowancesOwedKobo: naira(allowInput),
                  owedByDriverKobo: naira(byInput), owedToDriverKobo: naira(toInput),
                  notes: notes.value.trim()
                });
                UI.toast('Trip reconciled — ledger entries posted.');
                close();
                Views.tripDetail(container, params, Object.assign({}, query, { tab: 'reconciliation' }));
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
    }

    function renderDocuments(data) {
      const truck = Store.find('trucks', trip.truckId);
      const driver = Store.find('drivers', trip.driverId);
      const attachments = [];
      trip.statusHistory.forEach(ev => { if (ev.attachment) attachments.push({ name: ev.attachment, at: ev.atISO, by: ev.userId, kind: 'Status event attachment' }); });
      (trip.attachments || []).forEach(a => attachments.push(a));
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Trip attachments',
          body: attachments.length
            ? h('ul', { class: 'doc-list' }, attachments.map(a =>
                h('li', {}, UI.icon('waybill', 15), h('span', { text: a.name + ' — ' + a.kind + ' · ' + UI.fmtDateTime(a.at) }))))
            : UI.emptyState('No attachments', 'Attachments added to status updates (file name only in this demo) appear here.')
        }),
        UI.card({
          title: 'Linked documents & expiries',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Truck insurance expiry', truck ? expiryCell(truck.docs.insuranceExpiryISO) : '—'),
            UI.kv('Truck roadworthiness expiry', truck ? expiryCell(truck.docs.roadworthyExpiryISO) : '—'),
            UI.kv('Driver licence expiry', driver ? expiryCell(driver.licenceExpiryISO) : '—'),
            UI.kv('Driver licence no.', driver ? driver.licenceNo + ' (' + driver.licenceClass + ')' : '—'))
        })
      );
    }
    function expiryCell(iso) {
      if (!iso) return '—';
      const today = Store.todayISO();
      const tone = iso < today ? 'red' : iso < shiftDays(today, 30) ? 'amber' : 'green';
      return h('span', {}, UI.fmtDate(iso), ' ', h('span', { class: 'badge badge--' + tone, text: iso < today ? 'Expired' : iso < shiftDays(today, 30) ? 'Expiring soon' : 'Valid' }));
    }
    function shiftDays(iso, n) {
      const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n);
      return d.toISOString().slice(0, 10);
    }
  };

})(window.Views);
