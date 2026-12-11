/*
 * documents.js — Customers, customer orders, waybills and manifests,
 * including printable waybill/manifest documents.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * CUSTOMERS
   * =================================================================== */
  Views.customersList = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    Views.setHeader({
      title: 'Customers', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Customers' }],
      actions: Store.can('order.manage') ? [UI.button({ label: 'New customer', icon: 'plus', variant: 'primary', onClick: () => customerModal(null, () => Views.customersList(container, params, query)) })] : []
    });
    const q = UI.input({ type: 'search', value: query.q || '', placeholder: 'Customer name or code…' });
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);
    let term = query.q || '';
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { term = q.value.trim(); load(); }, 300); });

    async function load() {
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('Search', q)]));
      await Views.asyncRender(box, async () => {
        let rows = Store.list('customers');
        if (term) rows = rows.filter(c => (c.name + ' ' + c.code).toLowerCase().indexOf(term.toLowerCase()) !== -1);
        return rows;
      }, rows => {
        box.appendChild(UI.table({
          caption: 'Customers', rows, pageSize: 15, emptyTitle: 'No customers found',
          columns: [
            { key: 'code', label: 'Code', render: c => c.code },
            { key: 'name', label: 'Customer', render: c => Store.can('customer.view') ? h('a', { class: 'link', href: '#/customers/' + c.id, text: c.name }) : c.name },
            { key: 'contact', label: 'Contact', render: c => c.contact },
            { key: 'terms', label: 'Billing terms', sortValue: c => c.billing.terms, render: c => c.billing.terms || '—' },
            {
              key: 'orders', label: 'Orders', align: 'right',
              sortValue: c => Store.list('orders').filter(o => o.customerId === c.id).length,
              render: c => String(Store.list('orders').filter(o => o.customerId === c.id).length)
            },
            {
              key: 'outstanding', label: 'Outstanding', align: 'right',
              sortValue: c => customerOutstanding(c.id),
              render: c => UI.fmtMoney(customerOutstanding(c.id))
            },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: c => h('span', { class: 'row-actions' },
                UI.linkButton({ label: 'View', href: '#/customers/' + c.id, size: 'sm', variant: 'ghost' }),
                Store.can('order.manage') ? UI.button({ label: 'Edit', size: 'sm', variant: 'ghost', onClick: () => customerModal(c, () => load()) }) : null)
            }
          ]
        }));
      });
    }
    function customerOutstanding(id) {
      return Store.list('invoices').filter(i => i.customerId === id).reduce((s, i) => s + Money.outstandingKobo(i), 0);
    }
    await load();
  };

  function customerModal(existing, onSaved) {
    const c = existing || {};
    const b = h('div', { class: 'form' },
      h('div', { class: 'form__row' },
        UI.field('Name', UI.input({ name: 'name', value: c.name || '', required: true }), { required: true }),
        UI.field('Contact phone', UI.input({ name: 'contact', value: c.contact || '' }))),
      UI.field('Address', UI.input({ name: 'address', value: c.address || '' })),
      h('div', { class: 'form__row' },
        UI.field('Email', UI.input({ name: 'email', type: 'email', value: c.email || '' })),
        UI.field('Billing terms', UI.input({ name: 'terms', value: (c.billing && c.billing.terms) || '' })),
        UI.field('VAT number', UI.input({ name: 'vatNo', value: (c.billing && c.billing.vatNo) || '' }))),
      UI.field('Notes', UI.textarea({ name: 'notes', rows: 2, value: c.notes || '' })));
    UI.modal({
      title: existing ? 'Edit customer' : 'New customer', body: b,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: existing ? 'Save' : 'Create', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(b)) return false;
          try {
            await API.saveCustomer(Object.assign(existing ? { id: existing.id } : {}, {
              name: b.querySelector('[name=name]').value.trim(),
              contact: b.querySelector('[name=contact]').value.trim(),
              address: b.querySelector('[name=address]').value.trim(),
              email: b.querySelector('[name=email]').value.trim(),
              billing: { terms: b.querySelector('[name=terms]').value.trim(), vatNo: b.querySelector('[name=vatNo]').value.trim(), invoiceEmail: '' },
              notes: b.querySelector('[name=notes]').value.trim()
            }));
            UI.toast(existing ? 'Customer updated.' : 'Customer created.');
            close(); if (onSaved) onSaved();
          } catch (e) { b.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  Views.customerDetail = async function (container, params) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const c = Store.find('customers', params.id);
    if (!c) {
      Views.setHeader({ title: 'Customer', crumbs: [{ label: 'Customers', href: '#/customers' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Customer not found.', () => { location.hash = '#/customers'; }));
      return;
    }
    const orders = Store.list('orders').filter(o => o.customerId === c.id);
    const invoices = Store.list('invoices').filter(i => i.customerId === c.id);
    const trips = Store.list('trips').filter(t => t.customerId === c.id);
    Views.setHeader({
      title: c.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Customers', href: '#/customers' }, { label: c.name }],
      actions: [
        Store.can('order.manage') ? UI.button({ label: 'Edit', icon: 'edit', onClick: () => customerModal(c, () => Views.customerDetail(container, params)) }) : null,
        Store.can('order.manage') ? UI.button({ label: 'New order', icon: 'plus', variant: 'primary', onClick: () => orderModal(c, () => Views.customerDetail(container, params)) }) : null
      ].filter(Boolean)
    });
    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' }, UI.badge('Active'), UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: c.code + ' · ' + (c.address || '') })));

    container.appendChild(h('div', { class: 'grid grid--2' },
      UI.card({
        title: 'Contact & billing',
        body: h('dl', { class: 'kv-grid' },
          UI.kv('Phone', c.contact || '—'),
          UI.kv('Email', c.email || '—'),
          UI.kv('Billing terms', c.billing.terms || '—'),
          UI.kv('VAT number', c.billing.vatNo || '—'),
          UI.kv('Invoice email', c.billing.invoiceEmail || '—'),
          UI.kv('Notes', c.notes || '—'))
      }),
      UI.card({
        title: 'Account summary',
        body: h('div', {},
          UI.statRow([
            UI.statCard({ label: 'Orders', value: String(orders.length), href: '#/orders?customerId=' + c.id }),
            UI.statCard({ label: 'Trips', value: String(trips.length), href: '#/trips' }),
            UI.statCard({ label: 'Invoices', value: String(invoices.length), href: '#/invoices?customerId=' + c.id }),
            UI.statCard({ label: 'Outstanding', value: UI.fmtMoney(invoices.reduce((s, i) => s + Money.outstandingKobo(i), 0)), tone: 'amber' })
          ]))
      })));

    container.appendChild(UI.card({
      title: 'Customer orders',
      actions: Store.can('order.manage') ? UI.button({ label: 'New order', size: 'sm', icon: 'plus', onClick: () => orderModal(c, () => Views.customerDetail(container, params)) }) : null,
      body: orders.length ? UI.table({
        caption: 'Orders', rows: orders, pageSize: 8,
        columns: [
          { key: 'ref', label: 'Order ref', render: o => h('a', { class: 'link', href: '#/orders/' + o.id, text: o.ref }) },
          { key: 'cargo', label: 'Cargo', render: o => o.cargo },
          { key: 'dateSource', label: 'Date (as printed)', render: o => UI.fmtSource(o.dateSource) },
          { key: 'status', label: 'Status', render: o => UI.badge(o.status) },
          { key: 'trips', label: 'Trips', align: 'right', render: o => String(Store.list('trips').filter(t => t.orderId === o.id).length) }
        ]
      }) : UI.emptyState('No orders yet', 'Create a customer order to start dispatching trips.')
    }));
    container.appendChild(UI.card({
      title: 'Invoices',
      body: invoices.length ? UI.table({
        caption: 'Customer invoices', rows: invoices, pageSize: 8,
        columns: [
          { key: 'number', label: 'Invoice', render: i => h('a', { class: 'link', href: '#/invoices/' + i.id, text: i.number }) },
          { key: 'dateSource', label: 'Date (as printed)', render: i => UI.fmtSource(i.dateSource) },
          { key: 'status', label: 'Status', render: i => UI.badge(i.status) },
          { key: 'total', label: 'Total (incl. VAT)', align: 'right', render: i => UI.fmtMoney(Money.invoiceTotals(i.lines, i.vatRateBps).totalKobo) },
          { key: 'outstanding', label: 'Outstanding', align: 'right', render: i => UI.fmtMoney(Money.outstandingKobo(i)) }
        ]
      }) : UI.emptyState('No invoices', 'Invoices for this customer will appear here.')
    }));
  };

  /* =====================================================================
   * ORDERS
   * =================================================================== */
  Views.ordersList = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    Views.setHeader({
      title: 'Customer orders', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Orders' }],
      actions: Store.can('order.manage') ? [UI.button({ label: 'New order', icon: 'plus', variant: 'primary', onClick: () => orderModal(null, () => Views.ordersList(container, params, query)) })] : []
    });
    const filters = { q: query.q || '', customerId: query.customerId || '', status: '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    async function load() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Order reference…' });
      const cust = UI.select({ value: filters.customerId, options: [{ value: '', label: 'All customers' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name }))) });
      const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }, { value: 'Requested', label: 'Requested' }, { value: 'Confirmed', label: 'Confirmed' }, { value: 'Dispatched', label: 'Dispatched' }, { value: 'Completed', label: 'Completed' }, { value: 'Cancelled', label: 'Cancelled' }] });
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(); }, 300); });
      cust.addEventListener('change', () => { filters.customerId = cust.value; load(); });
      st.addEventListener('change', () => { filters.status = st.value; load(); });
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('Search', q), Views.filterField('Customer', cust), Views.filterField('Status', st)]));

      await Views.asyncRender(box, async () => {
        let rows = Store.list('orders');
        if (filters.q) rows = rows.filter(o => o.ref.toLowerCase().indexOf(filters.q.toLowerCase()) !== -1);
        if (filters.customerId) rows = rows.filter(o => o.customerId === filters.customerId);
        if (filters.status) rows = rows.filter(o => o.status === filters.status);
        return rows;
      }, rows => {
        box.appendChild(UI.table({
          caption: 'Customer orders', rows, pageSize: 15, emptyTitle: 'No orders match',
          columns: [
            { key: 'ref', label: 'Order ref', render: o => h('a', { class: 'link', href: '#/orders/' + o.id, text: o.ref }) },
            { key: 'customer', label: 'Customer', sortValue: o => Store.customerName(o.customerId), render: o => Store.customerName(o.customerId) },
            { key: 'cargo', label: 'Cargo', render: o => o.cargo },
            { key: 'dateSource', label: 'Date (as printed)', sortValue: o => o.requestedISO, render: o => h('span', {}, UI.fmtSource(o.dateSource), o.dateSource !== o.requestedISO ? h('span', { class: 'muted small', text: ' · iso ' + o.requestedISO }) : null) },
            { key: 'status', label: 'Status', render: o => UI.badge(o.status) },
            { key: 'trips', label: 'Trips', align: 'right', sortValue: o => Store.list('trips').filter(t => t.orderId === o.id).length, render: o => String(Store.list('trips').filter(t => t.orderId === o.id).length) },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: o => h('span', { class: 'row-actions' },
                UI.linkButton({ label: 'View', href: '#/orders/' + o.id, size: 'sm', variant: 'ghost' }),
                Store.can('order.manage') ? UI.button({ label: 'Edit', size: 'sm', variant: 'ghost', onClick: () => orderModal(Store.find('customers', o.customerId), () => load(), o) }) : null)
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('orders.csv',
          ['Order ref', 'Customer', 'Cargo', 'Date (source)', 'Status'],
          rows.map(o => [o.ref, Store.customerName(o.customerId), o.cargo, o.dateSource, o.status]))));
      });
    }
    await load();
    if (Views.consumeNewFlag(query)) orderModal(null, () => Views.ordersList(container, params, query));
  };

  function orderModal(customerPrefill, onSaved, existing) {
    const o = existing || {};
    const body = h('div', { class: 'form' },
      UI.field('Customer', UI.select({
        name: 'customerId', required: true, value: o.customerId || (customerPrefill && customerPrefill.id) || '',
        options: [{ value: '', label: 'Select customer…' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name })))
      }), { required: true }),
      h('div', { class: 'form__row' },
        UI.field('Order reference', UI.input({ name: 'ref', value: o.ref || '', required: true, placeholder: 'e.g. ORD-2026-016/10/12/2026' }), { required: true }),
        UI.field('Date as printed in source', UI.input({ name: 'dateSource', value: o.dateSource || '', placeholder: 'e.g. 10/12/2026' }), { help: 'Kept exactly as provided — format is not reinterpreted.' })),
      h('div', { class: 'form__row' },
        UI.field('Cargo', UI.input({ name: 'cargo', value: o.cargo || '' })),
        UI.field('Status', UI.select({
          name: 'status', value: o.status || 'Requested',
          options: ['Requested', 'Confirmed', 'Dispatched', 'Completed', 'Cancelled'].map(s => ({ value: s, label: s }))
        }))),
      UI.field('Notes', UI.textarea({ name: 'notes', rows: 2, value: o.notes || '' })));
    UI.modal({
      title: existing ? 'Edit order' : 'New customer order', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: existing ? 'Save' : 'Create order', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            const payload = {
              customerId: body.querySelector('[name=customerId]').value,
              ref: body.querySelector('[name=ref]').value.trim(),
              dateSource: body.querySelector('[name=dateSource]').value.trim(),
              requestedISO: o.requestedISO || Store.todayISO(),
              cargo: body.querySelector('[name=cargo]').value.trim(),
              status: body.querySelector('[name=status]').value,
              notes: body.querySelector('[name=notes]').value.trim()
            };
            const saved = existing ? await API.saveOrder(Object.assign({ id: existing.id }, payload)) : await API.saveOrder(payload);
            UI.toast(existing ? 'Order updated.' : 'Order ' + saved.ref + ' created.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  Views.orderDetail = async function (container, params) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const o = Store.find('orders', params.id);
    if (!o) {
      Views.setHeader({ title: 'Order', crumbs: [{ label: 'Orders', href: '#/orders' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Order not found.', () => { location.hash = '#/orders'; }));
      return;
    }
    const trips = Store.list('trips').filter(t => t.orderId === o.id);
    const waybills = Store.list('waybills').filter(w => w.orderId === o.id);
    Views.setHeader({
      title: o.ref,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Orders', href: '#/orders' }, { label: o.ref }],
      actions: [
        Store.can('order.manage') ? UI.button({ label: 'Edit', icon: 'edit', onClick: () => orderModal(Store.find('customers', o.customerId), () => Views.orderDetail(container, params), o) }) : null,
        Store.can('trip.create') ? UI.linkButton({ label: 'New trip for this order', href: '#/trips/new', variant: 'primary', icon: 'plus' }) : null
      ].filter(Boolean)
    });
    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' }, UI.badge(o.status), UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: Store.customerName(o.customerId) + ' · ' + (o.cargo || '—') + ' · date as printed: ' + UI.fmtSource(o.dateSource) })));
    container.appendChild(h('div', { class: 'grid grid--2' },
      UI.card({
        title: 'Order details',
        body: h('dl', { class: 'kv-grid' },
          UI.kv('Reference', o.ref),
          UI.kv('Customer', h('a', { class: 'link', href: '#/customers/' + o.customerId, text: Store.customerName(o.customerId) })),
          UI.kv('Cargo', o.cargo || '—'),
          UI.kv('Date as printed (source)', UI.fmtSource(o.dateSource)),
          UI.kv('Requested date (ISO)', UI.fmtDate(o.requestedISO)),
          UI.kv('Status', UI.badge(o.status)),
          UI.kv('Notes', o.notes || '—'))
      }),
      UI.card({
        title: 'Links',
        body: h('div', {},
          h('p', {}, UI.statCard({ label: 'Trips on this order', value: String(trips.length), href: '#/trips' })),
          h('p', {}, UI.statCard({ label: 'Waybills on this order', value: String(waybills.length), href: '#/waybills' })),
          h('p', { class: 'muted small', text: 'A customer order can be associated with multiple trips and waybills.' }))
      })));
    container.appendChild(UI.card({
      title: 'Trips',
      body: trips.length ? UI.table({
        caption: 'Order trips', rows: trips, pageSize: 10,
        columns: [
          { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
          { key: 'truck', label: 'Truck', render: t => Store.truckLabel(Store.find('trucks', t.truckId)) },
          { key: 'driver', label: 'Driver', render: t => Store.driverName(t.driverId) },
          { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
          { key: 'tonnes', label: 'Tonnes', align: 'right', render: t => UI.fmtWeight(t.plannedTonnesMt) }
        ]
      }) : UI.emptyState('No trips on this order', Store.can('trip.create') ? 'Create a trip from the Trips screen.' : 'Trips will appear here.')
    }));
    container.appendChild(UI.card({
      title: 'Waybills',
      body: waybills.length ? UI.table({
        caption: 'Order waybills', rows: waybills, pageSize: 10,
        columns: [
          { key: 'number', label: 'Waybill', render: w => h('span', { class: 'mono', text: w.number }) },
          { key: 'status', label: 'Status', render: w => UI.badge(w.status) },
          { key: 'weight', label: 'Weight', align: 'right', render: w => UI.fmtWeight(w.weightMt) },
          { key: 'invoiced', label: 'Invoiced', render: w => w.billedInvoiceId ? h('a', { class: 'link', href: '#/invoices/' + w.billedInvoiceId, text: 'Yes' }) : 'No' }
        ]
      }) : UI.emptyState('No waybills on this order')
    }));
  };

  /* =====================================================================
   * WAYBILLS
   * =================================================================== */
  Views.waybillsList = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    Views.setHeader({
      title: 'Waybills', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Waybills' }],
      actions: Store.can('waybill.create') ? [UI.button({ label: 'New waybill', icon: 'plus', variant: 'primary', onClick: () => Views.waybillModal({}, () => Views.waybillsList(container, params, query)) })] : []
    });
    const filters = { q: query.q || '', status: '', unbilled: query.unbilled === '1', customerId: '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    async function load() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Waybill number…' });
      const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }].concat(SEED.WAYBILL_STATUSES.map(s => ({ value: s, label: s }))) });
      const cust = UI.select({ value: filters.customerId, options: [{ value: '', label: 'All customers' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name }))) });
      const unbilled = UI.input({ type: 'checkbox' });
      unbilled.checked = filters.unbilled;
      unbilled.addEventListener('change', () => { filters.unbilled = unbilled.checked; load(); });
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(); }, 300); });
      st.addEventListener('change', () => { filters.status = st.value; load(); });
      cust.addEventListener('change', () => { filters.customerId = cust.value; load(); });
      UI.clear(bar);
      bar.appendChild(Views.filterBar([
        Views.filterField('Search number', q), Views.filterField('Status', st), Views.filterField('Customer', cust),
        h('div', { class: 'filter-field' }, h('span', { class: 'filter-field__label', text: 'Options' }),
          h('label', { class: 'check' }, unbilled, h('span', { text: 'Delivered but not invoiced' })))
      ]));

      await Views.asyncRender(box, async () => {
        const params2 = { q: filters.q || undefined, status: filters.status || undefined, customerId: filters.customerId || undefined };
        let rows = await API.listWaybills(params2);
        if (filters.unbilled) rows = rows.filter(w => w.status === 'Delivered' && !w.billedInvoiceId);
        return rows;
      }, rows => {
        const canVerify = Store.can('waybill.verify');
        const canCreate = Store.can('waybill.create');
        box.appendChild(UI.table({
          caption: 'Waybills', rows, pageSize: 15,
          emptyTitle: filters.unbilled ? 'No delivered-but-unbilled waybills' : 'No waybills match',
          emptyHint: filters.unbilled ? 'Every delivered waybill has been invoiced.' : 'Try different filters.',
          columns: [
            { key: 'number', label: 'Waybill no.', sortValue: w => w.number, render: w => h('span', { class: 'mono', text: w.number }) },
            { key: 'status', label: 'Status', render: w => h('span', { class: 'status-cell' }, UI.badge(w.status), w.status === 'Delivered' && !w.billedInvoiceId ? UI.flagBadge('Unbilled') : null) },
            { key: 'customer', label: 'Customer', sortValue: w => Store.customerName(w.customerId), render: w => Store.customerName(w.customerId) },
            { key: 'trip', label: 'Trip', render: w => w.tripId ? h('a', { class: 'link', href: '#/trips/' + w.tripId, text: w.tripId }) : '—' },
            { key: 'truck', label: 'Truck', render: w => Store.truckShort(Store.find('trucks', w.truckId)) },
            { key: 'weight', label: 'Weight', align: 'right', sortValue: w => w.weightMt, render: w => UI.fmtWeight(w.weightMt) },
            { key: 'amount', label: 'Amount (excl. VAT)', align: 'right', sortValue: w => Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne), render: w => UI.fmtMoney(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)) },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: w => h('span', { class: 'row-actions' },
                UI.linkButton({ label: 'Print', href: '#/waybills/' + w.id + '/print', size: 'sm', variant: 'ghost', title: 'Printable waybill' }),
                canVerify && ['Draft'].indexOf(w.status) !== -1 ? UI.button({ label: 'Verify', size: 'sm', onClick: () => act(() => API.verifyWaybill(w.id), 'Waybill verified.') }) : null,
                canVerify && w.status === 'Verified' ? UI.button({ label: 'Delivered', size: 'sm', onClick: () => act(() => API.markWaybillDelivered(w.id), 'Waybill marked delivered.') }) : null,
                canCreate && ['Draft'].indexOf(w.status) !== -1 ? UI.button({
                  label: 'Remove', size: 'sm', variant: 'danger', onClick: async () => {
                    const ok = await UI.confirmDialog({ title: 'Remove waybill ' + w.number + '?', danger: true, message: 'This draft waybill will be deleted.' });
                    if (ok) act(() => API.removeWaybill(w.id), 'Waybill removed.');
                  }
                }) : null)
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('waybills.csv',
          ['Waybill number', 'Status', 'Customer', 'Trip', 'Truck', 'Weight (t)', 'Rate/t (NGN)', 'Amount (NGN)', 'Invoiced'],
          rows.map(w => [w.number, w.status, Store.customerName(w.customerId), w.tripId || '', Store.truckShort(Store.find('trucks', w.truckId)),
            String(w.weightMt / 1000), String(w.rateNairaPerTonne), String(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne) / 100), w.billedInvoiceId || '']))));
      });
    }
    async function act(fn, msg) {
      try { await fn(); UI.toast(msg); load(); }
      catch (e) { UI.toast(e.message, 'error'); }
    }
    await load();
    if (Views.consumeNewFlag(query)) Views.waybillModal({}, () => Views.waybillsList(container, params, query));
  };

  /* Waybill create modal — shared with the trip detail screen. */
  Views.waybillModal = function (opts, onSaved) {
    opts = opts || {};
    const trips = Store.list('trips').filter(t => t.status !== 'Cancelled');
    const tripSel = UI.select({
      name: 'tripId', required: true, value: opts.tripId || '',
      options: [{ value: '', label: 'Select trip…' }].concat(trips.map(t => ({
        value: t.id, label: t.code + ' — ' + Store.driverName(t.driverId) + ' (' + Store.truckShort(Store.find('trucks', t.truckId)) + ')'
      })))
    });
    const number = UI.input({ name: 'number', required: true, placeholder: 'e.g. 0042 (leading zeros kept)' });
    const weight = UI.input({ name: 'weight', type: 'number', step: '0.001', min: '0', required: true, placeholder: 'tonnes e.g. 55.680' });
    const rate = UI.input({ name: 'rate', type: 'number', min: '0', placeholder: '₦ per tonne' });
    const desc = UI.input({ name: 'description', placeholder: 'e.g. Coal' });
    const preview = h('p', { class: 'field__help' });

    tripSel.addEventListener('change', () => {
      const t = Store.find('trips', tripSel.value);
      if (!t) return;
      if (!rate.value) rate.value = t.rateNairaPerTonne || '';
      if (!desc.value) desc.value = t.cargoDesc || '';
      update();
    });
    function update() {
      const mt = Math.round((parseFloat(weight.value) || 0) * 1000);
      const r = parseInt(rate.value, 10) || 0;
      preview.textContent = mt && r ? 'Line amount (excl. VAT): ' + UI.fmtMoney(Money.lineAmountKobo(mt, r)) : '';
    }
    weight.addEventListener('input', update);
    rate.addEventListener('input', update);

    const body = h('div', { class: 'form' },
      UI.formAlert('Waybill numbers are stored as TEXT so leading zeros such as 0014 and 0136 are preserved exactly.', 'warning'),
      UI.field('Waybill number', number, { required: true }),
      UI.field('Trip', tripSel, { required: true }),
      h('div', { class: 'form__row' },
        UI.field('Weight (tonnes)', weight, { required: true }),
        UI.field('Rate (₦ / tonne)', rate),
        UI.field('Description', desc)),
      preview);

    UI.modal({
      title: 'New waybill', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Create waybill', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            const saved = await API.createWaybill({
              number: number.value, tripId: tripSel.value,
              weightMt: Math.round((parseFloat(weight.value) || 0) * 1000),
              rateNairaPerTonne: parseInt(rate.value, 10) || 0,
              description: desc.value.trim()
            });
            UI.toast('Waybill ' + saved.number + ' created.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  };

  /* =====================================================================
   * MANIFESTS
   * =================================================================== */
  Views.manifestsList = async function (container, params, query) {
    Views.setHeader({
      title: 'Manifests', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Waybills & manifests' }, { label: 'Manifests' }],
      actions: Store.can('manifest.manage') ? [UI.button({ label: 'New manifest', icon: 'plus', variant: 'primary', onClick: () => createManifestModal() })] : []
    });
    await Views.asyncRender(container, async () => Store.list('manifests'), rows => {
      container.appendChild(UI.table({
        caption: 'Manifests', rows, pageSize: 15, emptyTitle: 'No manifests yet',
        columns: [
          { key: 'code', label: 'Code', render: m => m.code },
          { key: 'title', label: 'Title', render: m => h('a', { class: 'link', href: '#/manifests/' + m.id, text: m.title }) },
          { key: 'dateSource', label: 'Date (as printed)', render: m => UI.fmtSource(m.dateSource) },
          { key: 'route', label: 'Route', sortValue: m => Store.routeName(m.routeId), render: m => Store.routeName(m.routeId) },
          { key: 'customer', label: 'Customer', sortValue: m => Store.customerName(m.customerId), render: m => Store.customerName(m.customerId) },
          { key: 'status', label: 'Status', render: m => UI.badge(m.status) },
          { key: 'trips', label: 'Trips', align: 'right', sortValue: m => m.tripIds.length, render: m => String(m.tripIds.length) },
          { key: 'waybills', label: 'Waybills', align: 'right', sortValue: m => m.waybillIds.length, render: m => String(m.waybillIds.length) },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: m => h('span', { class: 'row-actions' },
              UI.linkButton({ label: 'View', href: '#/manifests/' + m.id, size: 'sm', variant: 'ghost' }),
              UI.linkButton({ label: 'Print', href: '#/manifests/' + m.id + '/print', size: 'sm', variant: 'ghost' }))
          }
        ]
      }));
    });
    if (Views.consumeNewFlag(query)) createManifestModal(() => Views.manifestsList(container, params));
  };

  function createManifestModal(onSaved) {
    const body = h('div', { class: 'form' },
      UI.field('Title', UI.input({ name: 'title', required: true, placeholder: 'e.g. Multi-route dispatch — 10 Dec 2026' }), { required: true }),
      h('div', { class: 'form__row' },
        UI.field('Date (as printed)', UI.input({ name: 'dateSource', value: Store.todayISO(), placeholder: 'e.g. 10/12/2026' })),
        UI.field('Route (optional)', UI.select({
          name: 'routeId', options: [{ value: '', label: 'No specific route' }].concat(Store.list('routes').map(r => ({ value: r.id, label: r.name })))
        })),
        UI.field('Customer (optional)', UI.select({
          name: 'customerId', options: [{ value: '', label: 'Any customer' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name })))
        }))),
      UI.field('Notes', UI.textarea({ name: 'notes', rows: 2 })));
    UI.modal({
      title: 'New manifest', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Create manifest', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            const saved = await API.createManifest({
              title: body.querySelector('[name=title]').value.trim(),
              dateSource: body.querySelector('[name=dateSource]').value.trim(),
              routeId: body.querySelector('[name=routeId]').value || null,
              customerId: body.querySelector('[name=customerId]').value || null,
              notes: body.querySelector('[name=notes]').value.trim()
            });
            UI.toast('Manifest ' + saved.code + ' created.');
            close(); location.hash = '#/manifests/' + saved.id;
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  Views.manifestDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const m = Store.find('manifests', params.id);
    if (!m) {
      Views.setHeader({ title: 'Manifest', crumbs: [{ label: 'Manifests', href: '#/manifests' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Manifest not found.', () => { location.hash = '#/manifests'; }));
      return;
    }
    const canManage = Store.can('manifest.manage') && m.status === 'Draft';
    Views.setHeader({
      title: m.code + ' — ' + m.title,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Manifests', href: '#/manifests' }, { label: m.code }],
      actions: [
        UI.linkButton({ label: 'Print', href: '#/manifests/' + m.id + '/print', icon: 'print' }),
        canManage ? UI.button({
          label: 'Add trip', icon: 'plus', variant: 'primary', onClick: () => addTripModal(m)
        }) : null
      ].filter(Boolean)
    });

    const trips = m.tripIds.map(id => Store.find('trips', id)).filter(Boolean);
    const waybills = m.waybillIds.map(id => Store.find('waybills', id)).filter(Boolean);

    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' },
        UI.badge(m.status),
        h('span', { class: 'badge badge--grey', text: 'Date as printed: ' + UI.fmtSource(m.dateSource) }),
        UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: Store.routeName(m.routeId) + ' · ' + Store.customerName(m.customerId) + ' · created ' + UI.fmtDateTime(m.createdAtISO) })));

    if (Store.can('manifest.manage')) {
      const st = UI.select({
        value: m.status, options: SEED.MANIFEST_STATUSES.map(s => ({ value: s, label: s })),
        attrs: { 'aria-label': 'Manifest status' }
      });
      const notes = UI.textarea({ value: m.notes, rows: 2, attrs: { 'aria-label': 'Manifest notes' } });
      st.addEventListener('change', async () => {
        try {
          await API.updateManifest(m.id, { status: st.value });
          UI.toast('Manifest status → ' + st.value);
          Views.manifestDetail(container, params, query);
        } catch (e) { UI.toast(e.message, 'error'); st.value = m.status; }
      });
      let t = null;
      notes.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { try { await API.updateManifest(m.id, { notes: notes.value }); UI.toast('Notes saved.'); } catch (e) { UI.toast(e.message, 'error'); } }, 800); });
      container.appendChild(h('div', { class: 'panel-edit' },
        Views.filterField('Status', st),
        Views.filterField('Notes', notes),
        h('p', { class: 'muted small', text: 'Status changes and notes save automatically. Trips can only be added/removed while the manifest is Draft.' })));
    }

    container.appendChild(UI.card({
      title: 'Trips on this manifest', subtitle: trips.length + ' trip(s)',
      body: trips.length ? UI.table({
        caption: 'Manifest trips', rows: trips, pageSize: 20,
        columns: [
          { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
          { key: 'truck', label: 'Truck', render: t => Store.truckLabel(Store.find('trucks', t.truckId)) },
          { key: 'driver', label: 'Driver', render: t => Store.driverName(t.driverId) },
          { key: 'location', label: 'Location', render: t => t.location || '—' },
          { key: 'status', label: 'Status', render: t => t.statusUnclear ? UI.flagBadge('Update required') : UI.badge(t.status) },
          { key: 'tonnes', label: 'Tonnes', align: 'right', render: t => UI.fmtWeight(t.plannedTonnesMt) },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: t => canManage ? UI.button({
              label: 'Remove', size: 'sm', variant: 'danger', onClick: async () => {
                const ok = await UI.confirmDialog({ title: 'Remove trip ' + t.code + '?', message: 'The trip stays in the system — it is only detached from this manifest.', danger: true, confirmLabel: 'Remove' });
                if (!ok) return;
                try { await API.manifestRemoveTrip(m.id, t.id); UI.toast('Trip removed from manifest.'); Views.manifestDetail(container, params, query); }
                catch (e) { UI.toast(e.message, 'error'); }
              }
            }) : h('span', { class: 'muted small', text: '—' })
          }
        ]
      }) : UI.emptyState('No trips on this manifest yet', canManage ? 'Use “Add trip” to attach trips while the manifest is a draft.' : 'Trips will appear here.')
    }));
    container.appendChild(UI.card({
      title: 'Waybills on this manifest',
      body: waybills.length ? UI.table({
        caption: 'Manifest waybills', rows: waybills, pageSize: 20,
        columns: [
          { key: 'number', label: 'Waybill', render: w => h('span', { class: 'mono', text: w.number }) },
          { key: 'status', label: 'Status', render: w => UI.badge(w.status) },
          { key: 'weight', label: 'Weight', align: 'right', render: w => UI.fmtWeight(w.weightMt) },
          { key: 'amount', label: 'Amount (excl. VAT)', align: 'right', render: w => UI.fmtMoney(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)) }
        ]
      }) : UI.emptyState('No waybills linked', 'Waybills created for these trips are linked automatically when added here.')
    }));

    function addTripModal(manifest) {
      const candidates = Store.list('trips').filter(t => manifest.tripIds.indexOf(t.id) === -1 && t.status !== 'Cancelled');
      Views.pickModal({
        title: 'Add trip to ' + manifest.code,
        hint: 'Only trips not already on this manifest are listed. The manifest must be a Draft.',
        rows: candidates.map(t => ({
          label: t.code + ' — ' + Store.driverName(t.driverId),
          sub: Store.routeName(t.routeId) + ' · ' + Store.truckShort(Store.find('trucks', t.truckId)) + ' · ' + t.status,
          search: t.code + ' ' + Store.driverName(t.driverId) + ' ' + Store.routeName(t.routeId),
          badge: t.statusUnclear ? UI.flagBadge('Update required') : UI.badge(t.status),
          onPick: async () => {
            try { await API.manifestAddTrip(manifest.id, t.id); UI.toast('Trip added to manifest.'); Views.manifestDetail(container, params, query); }
            catch (e) { UI.toast(e.message, 'error'); }
          }
        })),
        emptyHint: 'All current trips are already on this manifest.'
      });
    }
  };

  /* =====================================================================
   * PRINTABLE WAYBILL
   * =================================================================== */
  Views.waybillPrint = async function (container, params) {
    const w = Store.find('waybills', params.id);
    if (w && Store.isDriverRole()) {
      const wTrip = w.tripId ? Store.find('trips', w.tripId) : null;
      if (wTrip && wTrip.driverId !== Store.scopedDriverId()) {
        Views.setHeader({ title: 'Waybill', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Access restricted' }] });
        return Views.accessDenied(container, 'waybill.view (own waybills only)');
      }
    }
    if (!w) { container.appendChild(UI.errorState('Waybill not found.')); return; }
    const trip = Store.find('trips', w.tripId);
    const co = Store.get().company;
    Views.setHeader({
      title: 'Waybill ' + w.number,
      crumbs: [{ label: 'Waybills', href: '#/waybills' }, { label: w.number }],
      actions: [UI.backLink('#/waybills', 'Back to waybills'), UI.printButton()]
    });
    container.appendChild(h('article', { class: 'doc' },
      h('header', { class: 'doc__head' },
        h('div', {},
          h('h2', { class: 'doc__brand', text: co.name }),
          h('p', { class: 'doc__sub', text: co.address }),
          h('p', { class: 'doc__sub', text: co.contacts + ' · ' + co.email })),
        h('div', { class: 'doc__meta' },
          h('h3', { text: 'WAYBILL' }),
          h('p', {}, h('strong', { text: 'No: ' }), h('span', { class: 'mono', text: w.number })),
          h('p', {}, h('strong', { text: 'Date: ' }), UI.fmtDate(w.createdAtISO)),
          h('p', {}, h('strong', { text: 'Status: ' }), w.status))),
      h('section', { class: 'doc__party' },
        h('div', {},
          h('h4', { text: 'Consignor' }),
          h('p', { text: co.name }), h('p', { text: co.address })),
        h('div', {},
          h('h4', { text: 'Consignee' }),
          h('p', { text: Store.customerName(w.customerId) }),
          h('p', { text: (Store.find('customers', w.customerId) || {}).address || '' }),
          h('p', { text: 'Order: ' + ((Store.find('orders', w.orderId) || {}).ref || '—') }))),
      h('table', { class: 'table doc__table' },
        h('thead', {}, h('tr', {}, ['Description', 'Truck', 'Trip', 'Weight (t)', 'Rate / tonne (₦)', 'Amount excl. VAT (₦)'].map(t => h('th', { attrs: { scope: 'col' }, text: t })))),
        h('tbody', {}, h('tr', {},
          h('td', { text: w.description || (trip && trip.cargoDesc) || '—' }),
          h('td', { text: Store.truckLabel(Store.find('trucks', w.truckId)) }),
          h('td', { text: w.tripId || '—' }),
          h('td', { class: 'text-right mono', text: Money.weight(w.weightMt) }),
          h('td', { class: 'text-right mono', text: Money.plain(Money.fromNaira(w.rateNairaPerTonne)) }),
          h('td', { class: 'text-right mono', text: Money.plain(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)) })))),
      h('section', { class: 'doc__sign' },
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Loaded by' })),
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Driver — ' + (trip ? Store.driverName(trip.driverId) : '—') })),
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Received by' }))),
      h('p', { class: 'doc__footnote', text: 'Demo waybill — generated from sample data. Waybill numbers are stored as text so leading zeros are preserved.' })));
  };

  /* =====================================================================
   * PRINTABLE MANIFEST
   * =================================================================== */
  Views.manifestPrint = async function (container, params) {
    const m = Store.find('manifests', params.id);
    if (!m) { container.appendChild(UI.errorState('Manifest not found.')); return; }
    const co = Store.get().company;
    const trips = m.tripIds.map(id => Store.find('trips', id)).filter(Boolean);
    Views.setHeader({
      title: 'Manifest ' + m.code,
      crumbs: [{ label: 'Manifests', href: '#/manifests' }, { label: m.code }],
      actions: [UI.backLink('#/manifests/' + m.id, 'Back to manifest'), UI.printButton()]
    });
    container.appendChild(h('article', { class: 'doc' },
      h('header', { class: 'doc__head' },
        h('div', {},
          h('h2', { class: 'doc__brand', text: co.name }),
          h('p', { class: 'doc__sub', text: co.address })),
        h('div', { class: 'doc__meta' },
          h('h3', { text: 'DISPATCH MANIFEST' }),
          h('p', {}, h('strong', { text: 'Code: ' }), m.code),
          h('p', {}, h('strong', { text: 'Date (as printed): ' }), UI.fmtSource(m.dateSource)),
          h('p', {}, h('strong', { text: 'Status: ' }), m.status))),
      h('section', { class: 'doc__party' },
        h('div', {}, h('h4', { text: 'Title' }), h('p', { text: m.title })),
        h('div', {}, h('h4', { text: 'Route' }), h('p', { text: Store.routeName(m.routeId) })),
        h('div', {}, h('h4', { text: 'Customer' }), h('p', { text: Store.customerName(m.customerId) }))),
      h('table', { class: 'table doc__table' },
        h('thead', {}, h('tr', {},
          ['#', 'Trip', 'Truck code', 'Registration', 'Driver', 'Route', 'Location', 'Status', 'Tonnes'].map(t => h('th', { attrs: { scope: 'col' }, text: t })))),
      h('tbody', {}, trips.map((t, i) => {
        const tr = Store.find('trucks', t.truckId) || {};
        return h('tr', {},
          h('td', { text: String(i + 1) }),
          h('td', { text: t.code }),
          h('td', { text: tr.fleetCode || '—' }),
          h('td', { text: tr.regNo || '—' }),
          h('td', { text: Store.driverName(t.driverId) }),
          h('td', { text: Store.routeName(t.routeId) }),
          h('td', { text: t.location || '—' }),
          h('td', { text: t.statusUnclear ? 'UPDATE REQUIRED' : t.status }),
          h('td', { class: 'text-right mono', text: Money.weight(t.plannedTonnesMt) }));
      }))),
      h('section', { class: 'doc__totals' },
        h('p', {}, h('strong', { text: 'Trips: ' }), String(trips.length)),
        h('p', {}, h('strong', { text: 'Total planned tonnes: ' }),
          Money.weight(trips.reduce((s, t) => s + t.plannedTonnesMt, 0)))),
      h('section', { class: 'doc__sign' },
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Prepared by (Dispatcher)' })),
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Received by (Operations)' }))),
      h('p', { class: 'doc__footnote', text: 'Demo manifest — generated from sample data. Source report dates are printed exactly as supplied.' })));
  };

})(window.Views);
