/*
 * fleet.js — Drivers (list, profile, statement), Trucks (list, detail),
 * Routes (list, detail, create/edit with versioned policies).
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  function expiryBadge(iso) {
    if (!iso) return h('span', { text: '—' });
    const today = Store.todayISO();
    const soon = shiftDays(today, 30);
    const tone = iso < today ? 'red' : iso < soon ? 'amber' : 'green';
    const label = iso < today ? 'Expired' : iso < soon ? 'Expiring soon' : 'Valid';
    return h('span', { class: 'expiry' }, h('span', { text: UI.fmtDate(iso) }), h('span', { class: 'badge badge--' + tone, text: label }));
  }
  function shiftDays(iso, n) {
    const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }

  /* =====================================================================
   * DRIVERS LIST
   * =================================================================== */
  Views.driversList = async function (container, params, query) {
    Views.setHeader({
      title: 'Drivers', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Drivers' }],
      actions: Store.can('driver.manage') ? [UI.button({ label: 'New driver', icon: 'plus', variant: 'primary', onClick: () => driverFormModal(null, () => Views.driversList(container, params, query)) })] : []
    });
    const filters = { q: query.q || '', status: '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    function buildBar() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Name, code, licence…' });
      const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }, { value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }] });
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(); }, 300); });
      st.addEventListener('change', () => { filters.status = st.value; load(); });
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('Search', q), Views.filterField('Status', st)]));
    }

    async function load() {
      buildBar();
      await Views.asyncRender(box, async () => {
        let rows = Store.list('drivers');
        if (Store.isDriverRole()) rows = rows.filter(d => d.id === Store.scopedDriverId());
        if (filters.q) {
          const s = filters.q.toLowerCase();
          rows = rows.filter(d => (d.name + ' ' + d.code + ' ' + d.licenceNo + ' ' + d.phone).toLowerCase().indexOf(s) !== -1);
        }
        if (filters.status) rows = rows.filter(d => d.status === filters.status);
        return rows;
      }, rows => {
        const canView = Store.can('driver.view');
        box.appendChild(UI.table({
          caption: 'Drivers list', rows, pageSize: 15,
          emptyTitle: 'No drivers match',
          columns: [
            { key: 'code', label: 'Code', render: d => d.code },
            { key: 'name', label: 'Name', render: d => canView ? h('a', { class: 'link', href: '#/drivers/' + d.id, text: d.name }) : d.name },
            { key: 'phone', label: 'Phone', render: d => d.phone },
            { key: 'licence', label: 'Licence', render: d => d.licenceNo + ' (' + d.licenceClass + ')' },
            { key: 'expiry', label: 'Licence expiry', sortValue: d => d.licenceExpiryISO, render: d => expiryBadge(d.licenceExpiryISO) },
            {
              key: 'truck', label: 'Assigned truck / trip', sortValue: d => d.code,
              render: d => {
                const trip = Store.list('trips').find(t => t.driverId === d.id && t.status !== 'Completed' && t.status !== 'Cancelled');
                if (trip) return h('span', {}, Store.truckShort(Store.find('trucks', trip.truckId)), h('span', { class: 'muted small', text: ' · ' + trip.code }));
                const t = Store.list('trucks').find(x => x.driverId === d.id);
                return t ? Store.truckLabel(t) : '—';
              }
            },
            {
              key: 'balance', label: 'Ledger balance', align: 'right', sortValue: d => Store.driverBalanceKobo(d.id),
              render: d => {
                const bal = Store.driverBalanceKobo(d.id);
                const tone = bal < -Store.settings().driverAttentionThresholdKobo ? 'red' : Math.abs(bal) >= Store.settings().driverAttentionThresholdKobo ? 'amber' : 'grey';
                return h('span', { class: 'badge badge--' + tone, text: UI.fmtMoney(bal) });
              }
            },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: d => h('span', { class: 'row-actions' },
                canView ? UI.linkButton({ label: 'Profile', href: '#/drivers/' + d.id, size: 'sm', variant: 'ghost' }) : null,
                Store.can('debt.view') ? UI.linkButton({ label: 'Statement', href: '#/drivers/' + d.id + '/statement', size: 'sm', variant: 'ghost' }) : null)
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('drivers.csv',
          ['Code', 'Name', 'Phone', 'Licence', 'Class', 'Expiry', 'Status'],
          rows.map(d => [d.code, d.name, d.phone, d.licenceNo, d.licenceClass, d.licenceExpiryISO, d.status]))));
      });
    }
    await load();
    if (Views.consumeNewFlag(query)) driverFormModal(null, () => Views.driversList(container, params, query));
  };

  function driverFormModal(existing, onSaved) {
    const d = existing || {};
    const body = h('div', { class: 'form' },
      h('div', { class: 'form__row' },
        UI.field('Full name', UI.input({ name: 'name', value: d.name || '', required: true }), { required: true }),
        UI.field('Phone', UI.input({ name: 'phone', value: d.phone || '', required: true }), { required: true })),
      h('div', { class: 'form__row' },
        UI.field('Address', UI.input({ name: 'address', value: d.address || '' })),
        UI.field('Emergency contact', UI.input({ name: 'emergencyContact', value: d.emergencyContact || '' }))),
      h('div', { class: 'form__row' },
        UI.field('Licence number', UI.input({ name: 'licenceNo', value: d.licenceNo || '', required: true }), { required: true }),
        UI.field('Licence class', UI.input({ name: 'licenceClass', value: d.licenceClass || 'CMRV' })),
        UI.field('Licence expiry', UI.input({ name: 'licenceExpiryISO', type: 'date', value: d.licenceExpiryISO || '' }))),
      UI.field('Notes', UI.textarea({ name: 'notes', rows: 2, value: d.notes || '' })));
    UI.modal({
      title: existing ? 'Edit driver' : 'New driver', body,
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        {
          label: existing ? 'Save' : 'Create driver', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            if (!UI.validate(body)) return false;
            try {
              await API.saveDriver(Object.assign(existing ? { id: existing.id } : {}, {
                name: body.querySelector('[name=name]').value.trim(),
                phone: body.querySelector('[name=phone]').value.trim(),
                address: body.querySelector('[name=address]').value.trim(),
                emergencyContact: body.querySelector('[name=emergencyContact]').value.trim(),
                licenceNo: body.querySelector('[name=licenceNo]').value.trim(),
                licenceClass: body.querySelector('[name=licenceClass]').value.trim(),
                licenceExpiryISO: body.querySelector('[name=licenceExpiryISO]').value,
                notes: body.querySelector('[name=notes]').value.trim()
              }));
              UI.toast(existing ? 'Driver updated.' : 'Driver created.');
              close();
              if (onSaved) onSaved();
            } catch (e) {
              body.prepend(UI.formAlert(e.message));
              return false;
            }
          }
        }
      ]
    });
  }

  /* =====================================================================
   * DRIVER PROFILE
   * =================================================================== */
  Views.driverDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const tab = query.tab || 'details';
    const driver = Store.find('drivers', params.id);
    if (!driver) {
      Views.setHeader({ title: 'Driver', crumbs: [{ label: 'Drivers', href: '#/drivers' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Driver not found.', () => { location.hash = '#/drivers'; }));
      return;
    }
    if (Store.isDriverRole() && driver.id !== Store.scopedDriverId()) return Views.accessDenied(container, 'driver.view (own record only)');

    Views.setHeader({
      title: driver.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Drivers', href: '#/drivers' }, { label: driver.name }],
      actions: [
        Store.can('driver.manage') ? UI.button({ label: 'Edit', icon: 'edit', onClick: () => driverFormModal(driver, () => Views.driverDetail(container, params, query)) }) : null,
        Store.can('debt.view') ? UI.linkButton({ label: 'Statement', href: '#/drivers/' + driver.id + '/statement', icon: 'ledger' }) : null
      ].filter(Boolean)
    });

    const lg = Store.ledgerFor(driver.id);
    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' },
        UI.badge(driver.status),
        h('span', { class: 'badge badge--' + (driver.licenceExpiryISO < Store.todayISO() ? 'red' : driver.licenceExpiryISO < shiftDays(Store.todayISO(), 30) ? 'amber' : 'green'),
          text: 'Licence ' + (driver.licenceExpiryISO < Store.todayISO() ? 'expired' : driver.licenceExpiryISO < shiftDays(Store.todayISO(), 30) ? 'expiring' : 'valid') }),
        h('span', { class: 'badge badge--' + (Math.abs(lg.closingKobo) >= Store.settings().driverAttentionThresholdKobo ? 'amber' : 'grey'),
          text: 'Balance ' + UI.fmtMoney(lg.closingKobo) }),
        UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: driver.code + ' · ' + driver.phone + ' · Licence ' + driver.licenceNo + ' (' + driver.licenceClass + ')' })));

    const tabBox = h('div');
    container.appendChild(UI.tabs({
      items: [
        { key: 'details', label: 'Details' },
        { key: 'trips', label: 'Trips' },
        { key: 'ledger', label: 'Ledger' },
        { key: 'documents', label: 'Documents' }
      ],
      active: tab, label: 'Driver sections',
      onChange: k => { location.hash = '#/drivers/' + driver.id + '?tab=' + k; }
    }));
    container.appendChild(tabBox);

    await Views.asyncRender(tabBox, async () => {
      const trips = Store.list('trips').filter(t => t.driverId === driver.id);
      const advances = Store.list('advances').filter(a => a.driverId === driver.id);
      const expenses = Store.list('expenses').filter(e => e.driverId === driver.id);
      return { trips, advances, expenses, lg };
    }, data => {
      UI.clear(tabBox);
      if (tab === 'details') tabBox.appendChild(renderDetails(data));
      else if (tab === 'trips') tabBox.appendChild(renderTrips(data.trips));
      else if (tab === 'ledger') tabBox.appendChild(renderLedger(data.lg));
      else if (tab === 'documents') tabBox.appendChild(renderDocuments());
    });

    function renderDetails(data) {
      const activeTrip = data.trips.find(t => t.status !== 'Completed' && t.status !== 'Cancelled');
      const truck = activeTrip ? Store.find('trucks', activeTrip.truckId) : Store.list('trucks').find(t => t.driverId === driver.id);
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Contact & employment',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Driver code', driver.code),
            UI.kv('Phone', driver.phone),
            UI.kv('Address', driver.address || '—'),
            UI.kv('Emergency contact', driver.emergencyContact || '—'),
            UI.kv('Hired', UI.fmtDate(driver.hiredISO)),
            UI.kv('Status', driver.status),
            UI.kv('Notes', driver.notes || '—'))
        }),
        UI.card({
          title: 'Current assignment',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Current trip', activeTrip ? h('a', { class: 'link', href: '#/trips/' + activeTrip.id, text: activeTrip.code + ' — ' + activeTrip.status }) : 'No active trip'),
            UI.kv('Truck', truck ? h('a', { class: 'link', href: '#/trucks/' + truck.id, text: Store.truckLabel(truck) }) : '—'),
            UI.kv('Trips (all time)', String(data.trips.length)),
            UI.kv('Completed trips', String(data.trips.filter(t => t.status === 'Completed').length)),
            UI.kv('Ledger balance', UI.fmtMoney(data.lg.closingKobo)),
            UI.kv('Advances', data.advances.length ? data.advances.length + ' (' + UI.fmtMoney(data.advances.reduce((s, a) => s + a.amountKobo, 0)) + ')' : '—'))
          })
        );
    }
    function renderTrips(trips) {
      return UI.card({
        title: 'Trip history',
        body: trips.length ? UI.table({
          caption: 'Driver trips', rows: trips, pageSize: 10,
          columns: [
            { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
            { key: 'route', label: 'Route', sortValue: t => Store.routeName(t.routeId), render: t => Store.routeName(t.routeId) },
            { key: 'truck', label: 'Truck', render: t => Store.truckShort(Store.find('trucks', t.truckId)) },
            { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
            { key: 'delivery', label: 'Planned delivery', sortValue: t => t.plannedDeliveryISO, render: t => UI.fmtDate(t.plannedDeliveryISO) },
            { key: 'tonnes', label: 'Tonnes', align: 'right', render: t => UI.fmtWeight(t.plannedTonnesMt) }
          ]
        }) : UI.emptyState('No trips', 'This driver has no trips in the demo.')
      });
    }
    function renderLedger(lg) {
      return UI.card({
        title: 'Ledger balance',
        subtitle: 'Positive = owed TO the driver · Negative = owed BY the driver. Balances are calculated from transactions only.',
        actions: UI.linkButton({ label: 'Open ledger', href: '#/ledger/' + driver.id, size: 'sm', variant: 'ghost' }),
        body: h('div', {},
          UI.statRow([
            UI.statCard({ label: 'Opening', value: UI.fmtMoney(lg.openingKobo) }),
            UI.statCard({ label: 'Debits', value: UI.fmtMoney(lg.debitsKobo), tone: 'red' }),
            UI.statCard({ label: 'Credits', value: UI.fmtMoney(lg.creditsKobo), tone: 'green' }),
            UI.statCard({ label: 'Closing', value: UI.fmtMoney(lg.closingKobo), tone: lg.closingKobo < 0 ? 'red' : 'green' })
          ]),
          lg.rows.length ? UI.table({
            caption: 'Ledger transactions', rows: lg.rows, pageSize: 10,
            columns: [
              { key: 'dateISO', label: 'Date', render: r => UI.fmtDate(r.dateISO) },
              { key: 'description', label: 'Description', render: r => h('span', {}, r.description, r.explanation ? h('span', { class: 'muted small', text: ' — ' + r.explanation }) : null) },
              { key: 'ref', label: 'Ref', render: r => h('span', { class: 'mono small', text: r.ref }) },
              { key: 'drKobo', label: 'Debit', align: 'right', render: r => r.drKobo ? UI.fmtMoney(r.drKobo) : '—' },
              { key: 'crKobo', label: 'Credit', align: 'right', render: r => r.crKobo ? UI.fmtMoney(r.crKobo) : '—' },
              { key: 'balanceKobo', label: 'Balance', align: 'right', render: r => h('strong', { text: UI.fmtMoney(r.balanceKobo) }) }
            ]
          }) : UI.emptyState('No transactions', 'Ledger entries for this driver will appear here.'))
      });
    }
    function renderDocuments() {
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Licence',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Licence number', driver.licenceNo),
            UI.kv('Class', driver.licenceClass),
            UI.kv('Expiry', expiryBadge(driver.licenceExpiryISO)))
        }),
        UI.card({
          title: 'Document alerts',
          body: driver.licenceExpiryISO < Store.todayISO()
            ? UI.banner('red', 'Licence expired on ' + UI.fmtDate(driver.licenceExpiryISO) + ' — suspend dispatch until renewed.')
            : driver.licenceExpiryISO < shiftDays(Store.todayISO(), 30)
              ? UI.banner('amber', 'Licence expires on ' + UI.fmtDate(driver.licenceExpiryISO) + ' — schedule renewal.')
              : UI.banner('green', 'No document alerts for this driver.')
        }));
    }
  };

  /* =====================================================================
   * DRIVER STATEMENT (printable)
   * =================================================================== */
  Views.driverStatement = async function (container, params) {
    const driver = Store.find('drivers', params.id);
    if (!driver) { container.appendChild(UI.errorState('Driver not found.')); return; }
    if (Store.isDriverRole() && driver.id !== Store.scopedDriverId()) return Views.accessDenied(container, 'debt.view (own statement only)');
    if (!Store.can('debt.view')) return Views.accessDenied(container, 'debt.view');

    Views.setHeader({
      title: 'Statement — ' + driver.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Drivers', href: '#/drivers' }, { label: driver.name, href: '#/drivers/' + driver.id }, { label: 'Statement' }],
      actions: [UI.backLink('#/drivers/' + driver.id, 'Back to profile'), UI.printButton('Print statement'),
        UI.exportButton('statement-' + driver.code + '.csv',
          ['Date', 'Description', 'Reference', 'Debit', 'Credit', 'Balance'], [])]
    });

    await Views.asyncRender(container, () => API.ledger(driver.id), lg => {
      const rows = lg.rows.map(r => [r.dateISO, r.description, r.ref, Money.plain(r.drKobo), Money.plain(r.crKobo), Money.plain(r.balanceKobo)]);
      /* replace the export button bound to empty rows with the real one */
      const realExport = UI.exportButton('statement-' + driver.code + '.csv',
        ['Date', 'Description', 'Reference', 'Debit (NGN)', 'Credit (NGN)', 'Balance (NGN)'], rows);
      const head = Views._actionsHost;
      if (head) {
        const old = head.querySelector('.btn--secondary.is-export');
        if (old) old.replaceWith(realExport); else head.appendChild(realExport);
      }

      container.appendChild(h('article', { class: 'doc doc--statement' },
        h('header', { class: 'doc__head' },
          h('div', {},
            h('h2', { class: 'doc__brand', text: Store.get().company.name }),
            h('p', { class: 'doc__sub', text: Store.get().company.address })),
          h('div', { class: 'doc__meta' },
            h('h3', { text: 'DRIVER STATEMENT' }),
            h('p', { text: 'Statement date: ' + UI.fmtDate(Store.todayISO()) }),
            h('p', { text: 'Reference: ' + driver.code + '/' + Store.todayISO() }))),
        h('section', { class: 'doc__party' },
          h('h4', { text: 'Driver' }),
          h('p', { text: driver.name + ' (' + driver.code + ')' }),
          h('p', { text: driver.address || '' }),
          h('p', { text: 'Licence: ' + driver.licenceNo + ' (' + driver.licenceClass + ') — expires ' + UI.fmtDate(driver.licenceExpiryISO) })),
        h('table', { class: 'table doc__table' },
          h('thead', {}, h('tr', {},
            ['Date', 'Description', 'Reference', 'Debit (₦)', 'Credit (₦)', 'Balance (₦)'].map(t => h('th', { attrs: { scope: 'col' }, text: t })))),
          h('tbody', {},
            h('tr', { class: 'is-total' },
              h('td', { colspan: '3', text: 'Opening balance' }),
              h('td', { text: '' }), h('td', { text: '' }),
              h('td', { text: Money.plain(lg.openingKobo) })),
            lg.rows.filter(r => r.type !== 'opening').map(r => h('tr', {},
              h('td', { text: UI.fmtDate(r.dateISO) }),
              h('td', {}, r.description, r.explanation ? h('span', { class: 'muted small', text: ' — ' + r.explanation }) : null),
              h('td', { class: 'mono', text: r.ref }),
              h('td', { class: 'text-right', text: r.drKobo ? Money.plain(r.drKobo) : '—' }),
              h('td', { class: 'text-right', text: r.crKobo ? Money.plain(r.crKobo) : '—' }),
              h('td', { class: 'text-right', text: Money.plain(r.balanceKobo) })))),
          h('tfoot', {},
            h('tr', { class: 'is-total' },
              h('td', { colspan: '3', text: 'Totals / closing balance' }),
              h('td', { class: 'text-right', text: Money.plain(lg.debitsKobo) }),
              h('td', { class: 'text-right', text: Money.plain(lg.creditsKobo) }),
              h('td', { class: 'text-right', text: Money.plain(lg.closingKobo) })))),
        h('section', { class: 'doc__sign' },
          h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Driver signature' })),
          h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Finance Officer' }))),
        h('p', { class: 'doc__footnote', text: 'Demo statement generated from sample data. Balance convention: positive = amount owed to the driver; negative = amount owed by the driver.' })));
    });
  };

  /* =====================================================================
   * TRUCKS LIST
   * =================================================================== */
  Views.trucksList = async function (container, params, query) {
    Views.setHeader({
      title: 'Trucks / fleet', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Trucks' }],
      actions: Store.can('truck.manage') ? [UI.button({ label: 'New truck', icon: 'plus', variant: 'primary', onClick: () => truckFormModal(null, () => Views.trucksList(container, params, query)) })] : []
    });
    const filters = { q: query.q || '', status: '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    function buildBar() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Fleet code or registration…' });
      const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }, { value: 'In Use', label: 'In Use' }, { value: 'Available', label: 'Available' }, { value: 'Maintenance', label: 'Maintenance' }, { value: 'Retired', label: 'Retired' }] });
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(); }, 300); });
      st.addEventListener('change', () => { filters.status = st.value; load(); });
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('Search', q), Views.filterField('Status', st)]));
    }

    async function load() {
      buildBar();
      await Views.asyncRender(box, () => {
        let rows = Store.list('trucks');
        if (filters.q) {
          const s = filters.q.toLowerCase();
          rows = rows.filter(t => ((t.fleetCode || '') + ' ' + (t.regNo || '') + ' ' + t.make).toLowerCase().indexOf(s) !== -1);
        }
        if (filters.status) rows = rows.filter(t => t.status === filters.status);
        return rows;
      }, rows => {
        const today = Store.todayISO();
        box.appendChild(UI.table({
          caption: 'Trucks', rows, pageSize: 15,
          emptyTitle: 'No trucks match',
          columns: [
            { key: 'fleetCode', label: 'Fleet code', sortValue: t => t.fleetCode || 'zzz', render: t => t.fleetCode || h('span', { class: 'muted', text: '—' }) },
            { key: 'regNo', label: 'Registration', sortValue: t => t.regNo || 'zzz', render: t => t.regNo || h('span', { class: 'muted', text: '— not mapped' }) },
            { key: 'make', label: 'Make', render: t => t.make },
            { key: 'capacity', label: 'Capacity', align: 'right', sortValue: t => t.capacityTonnes, render: t => t.capacityTonnes + ' t' },
            { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
            { key: 'location', label: 'Location', render: t => t.assignmentConflict ? h('span', { class: 'status-cell' }, UI.flagBadge('Assignment unconfirmed'), h('span', { class: 'muted small', text: ' ' + t.location })) : (t.location || '—') },
            { key: 'driver', label: 'Driver', sortValue: t => Store.driverName(t.driverId), render: t => Store.driverName(t.driverId) },
            {
              key: 'docs', label: 'Documents', sortValue: t => t.docs.insuranceExpiryISO,
              render: t => {
                const exp = docExpired(t, today);
                return exp.length ? UI.flagBadge(exp + ' expired/soon', exp ? 'red' : 'grey') : h('span', { class: 'badge badge--green', text: 'OK' });
              }
            },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: t => h('span', { class: 'row-actions' },
                Store.can('truck.view') ? UI.linkButton({ label: 'View', href: '#/trucks/' + t.id, size: 'sm', variant: 'ghost' }) : null,
                Store.can('truck.manage') ? UI.button({ label: 'Edit', size: 'sm', variant: 'ghost', onClick: () => truckFormModal(t) }) : null)
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' },
          h('p', { class: 'muted small', text: 'Fleet codes and registration numbers are stored separately — no mapping is assumed unless one has been recorded.' }),
          UI.exportButton('trucks.csv', ['Fleet code', 'Registration', 'Make', 'Capacity (t)', 'Status', 'Location', 'Driver', 'Insurance expiry', 'Roadworthy expiry'],
            rows.map(t => [t.fleetCode || '', t.regNo || '', t.make, String(t.capacityTonnes), t.status, t.location, Store.driverName(t.driverId), t.docs.insuranceExpiryISO || '', t.docs.roadworthyExpiryISO || '']))));
      });
    }
    function docExpired(t, today) {
      let n = 0;
      ['insuranceExpiryISO', 'roadworthyExpiryISO', 'licenceExpiryISO'].forEach(k => {
        if (t.docs[k] && t.docs[k] < shiftDays(today, 30)) n++;
      });
      return n;
    }
    await load();
  };

  function truckFormModal(existing, onSaved) {
    const t = existing || {};
    const body = h('div', { class: 'form' },
      UI.formAlert('An internal fleet code (e.g. T-07A) and a registration number (e.g. AAA824YN) identify different things. Record a mapping only when both are confirmed for the same physical truck.', 'warning'),
      h('div', { class: 'form__row' },
        UI.field('Internal fleet code', UI.input({ name: 'fleetCode', value: t.fleetCode || '', placeholder: 'e.g. T-07A' }), { help: 'Leave empty if unknown.' }),
        UI.field('Registration number', UI.input({ name: 'regNo', value: t.regNo || '', placeholder: 'e.g. AAA824YN' }), { help: 'Leave empty if unknown.' })),
      h('div', { class: 'form__row' },
        UI.field('Make / model', UI.input({ name: 'make', value: t.make || '' })),
        UI.field('Capacity (tonnes)', UI.input({ name: 'capacityTonnes', type: 'number', min: '0', value: t.capacityTonnes || '' })),
        UI.field('Status', UI.select({
          name: 'status', value: t.status || 'Available',
          options: ['Available', 'In Use', 'Maintenance', 'Retired'].map(s => ({ value: s, label: s }))
        }))),
      h('div', { class: 'form__row' },
        UI.field('Current location', UI.input({ name: 'location', value: t.location && t.location !== '—' ? t.location : '' })),
        UI.field('Assigned driver', UI.select({
          name: 'driverId', value: t.driverId || '',
          options: [{ value: '', label: 'Unassigned' }].concat(Store.list('drivers').map(d => ({ value: d.id, label: d.name })))
        }))),
      h('div', { class: 'form__row form__row--3' },
        UI.field('Insurance expiry', UI.input({ name: 'insuranceExpiryISO', type: 'date', value: (t.docs && t.docs.insuranceExpiryISO) || '' })),
        UI.field('Roadworthiness expiry', UI.input({ name: 'roadworthyExpiryISO', type: 'date', value: (t.docs && t.docs.roadworthyExpiryISO) || '' })),
        UI.field('Licence expiry', UI.input({ name: 'licenceExpiryISO', type: 'date', value: (t.docs && t.docs.licenceExpiryISO) || '' }))));

    UI.modal({
      title: existing ? 'Edit truck' : 'New truck', size: 'lg', body,
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        {
          label: existing ? 'Save' : 'Create truck', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            if (!UI.validate(body)) return false;
            const q = n => body.querySelector('[name=' + n + ']').value.trim();
            try {
              await API.saveTruck(Object.assign(existing ? { id: existing.id } : {}, {
                fleetCode: q('fleetCode') || null, regNo: q('regNo') || null,
                make: q('make'), capacityTonnes: parseInt(q('capacityTonnes'), 10) || 0,
                status: q('status'), location: q('location') || '—', driverId: q('driverId') || null,
                docs: { insuranceExpiryISO: q('insuranceExpiryISO'), roadworthyExpiryISO: q('roadworthyExpiryISO'), licenceExpiryISO: q('licenceExpiryISO') }
              }));
              UI.toast(existing ? 'Truck updated.' : 'Truck created.');
              close();
              if (onSaved) onSaved();
            } catch (e) {
              body.prepend(UI.formAlert(e.message));
              return false;
            }
          }
        }
      ]
    });
  }

  /* =====================================================================
   * TRUCK DETAIL
   * =================================================================== */
  Views.truckDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    const tab = query.tab || 'details';
    const truck = Store.find('trucks', params.id);
    if (!truck) {
      Views.setHeader({ title: 'Truck', crumbs: [{ label: 'Trucks', href: '#/trucks' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Truck not found.', () => { location.hash = '#/trucks'; }));
      return;
    }
    Views.setHeader({
      title: Store.truckLabel(truck),
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Trucks', href: '#/trucks' }, { label: Store.truckLabel(truck) }],
      actions: Store.can('truck.manage') ? [UI.button({ label: 'Edit truck', icon: 'edit', onClick: () => truckFormModal(truck, () => Views.truckDetail(container, params, query)) })] : []
    });

    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' },
        UI.badge(truck.status),
        truck.fleetCode && truck.regNo ? UI.badge('Mapped') : h('span', { class: 'badge badge--amber', text: 'No code↔reg mapping' }),
        truck.assignmentConflict ? UI.flagBadge('Assignment unconfirmed') : null,
        UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: (truck.fleetCode || 'No fleet code') + ' · ' + (truck.regNo || 'No registration') + ' · ' + truck.make + ' · ' + truck.capacityTonnes + 't' })));

    const tabBox = h('div');
    container.appendChild(UI.tabs({
      items: [
        { key: 'details', label: 'Details' },
        { key: 'trips', label: 'Trips' },
        { key: 'maintenance', label: 'Maintenance', count: truck.maintenance.length },
        { key: 'documents', label: 'Documents' }
      ],
      active: tab, label: 'Truck sections',
      onChange: k => { location.hash = '#/trucks/' + truck.id + '?tab=' + k; }
    }));
    container.appendChild(tabBox);

    await Views.asyncRender(tabBox, async () => Store.list('trips').filter(t => t.truckId === truck.id), trips => {
      UI.clear(tabBox);
      if (tab === 'details') tabBox.appendChild(renderDetails(trips));
      else if (tab === 'trips') tabBox.appendChild(renderTrips(trips));
      else if (tab === 'maintenance') tabBox.appendChild(renderMaintenance());
      else if (tab === 'documents') tabBox.appendChild(renderDocuments());
    });

    function renderDetails(trips) {
      const active = truck.assignmentConflict
        ? null
        : (truck.currentTripId ? Store.find('trips', truck.currentTripId) : trips.find(t => t.status !== 'Completed' && t.status !== 'Cancelled'));
      return h('div', { class: 'grid grid--2' },
        UI.card({
          title: 'Identity & mapping',
          body: h('div', {},
            h('dl', { class: 'kv-grid' },
              UI.kv('Internal fleet code', truck.fleetCode || '— not recorded'),
              UI.kv('Registration number', truck.regNo || '— not recorded'),
              UI.kv('Make / model', truck.make),
              UI.kv('Capacity', truck.capacityTonnes + ' tonnes'),
              UI.kv('Mapping note', truck.mappingNote || '—')),
            h('p', { class: 'muted small', text: 'No source document maps a fleet code to a registration number. Edit the truck to record an explicit mapping once confirmed.' }))
        }),
        UI.card({
          title: 'Operations',
          body: h('dl', { class: 'kv-grid' },
            UI.kv('Status', UI.badge(truck.status)),
            UI.kv('Current location', truck.location || '—'),
            UI.kv('Assigned driver', Store.driverName(truck.driverId)),
            UI.kv('Current trip', active ? h('a', { class: 'link', href: '#/trips/' + active.id, text: active.code + ' — ' + active.status }) : (truck.assignmentConflict ? 'Unconfirmed — truck appears in two source reports' : 'None')),
            UI.kv('Trips (all time)', String(trips.length)),
            UI.kv('Open trips', String(trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled').length)))
        }));
    }
    function renderTrips(trips) {
      return UI.card({
        title: 'Trips for this truck',
        body: trips.length ? UI.table({
          caption: 'Truck trips', rows: trips, pageSize: 10,
          columns: [
            { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
            { key: 'driver', label: 'Driver', render: t => Store.driverName(t.driverId) },
            { key: 'route', label: 'Route', render: t => Store.routeName(t.routeId) },
            { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
            { key: 'updated', label: 'Last update', sortValue: t => t.lastUpdateISO, render: t => UI.fmtDateTime(t.lastUpdateISO) }
          ]
        }) : UI.emptyState('No trips', 'This truck has no trips yet.')
      });
    }
    function renderMaintenance() {
      const canManage = Store.can('truck.manage');
      return UI.card({
        title: 'Maintenance & repair history',
        actions: canManage ? UI.button({
          label: 'Add record', icon: 'plus', size: 'sm',
          onClick: () => {
            const body = h('div', { class: 'form' },
              h('div', { class: 'form__row' },
                UI.field('Date', UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true }), { required: true }),
                UI.field('Type', UI.input({ name: 'type', placeholder: 'e.g. Routine service', required: true }), { required: true })),
              h('div', { class: 'form__row' },
                UI.field('Cost (₦)', UI.input({ name: 'cost', type: 'number', min: '0', step: '0.01', value: '' })),
                UI.field('Vendor', UI.input({ name: 'vendor', placeholder: 'Workshop' }))),
              UI.field('Notes', UI.textarea({ name: 'notes', rows: 2 })));
            UI.modal({
              title: 'Add maintenance record', body,
              actions: [{ label: 'Cancel', variant: 'ghost' }, {
                label: 'Save', variant: 'primary', keepOpen: true,
                onClick: async ({ close }) => {
                  if (!UI.validate(body)) return false;
                  const rec = {
                    id: 'mnt-' + Date.now(),
                    dateISO: body.querySelector('[name=dateISO]').value,
                    type: body.querySelector('[name=type]').value.trim(),
                    costKobo: Math.round((parseFloat(body.querySelector('[name=cost]').value) || 0) * 100),
                    vendor: body.querySelector('[name=vendor]').value.trim(),
                    notes: body.querySelector('[name=notes]').value.trim()
                  };
                  Store.save(d => { d.trucks.find(x => x.id === truck.id).maintenance.push(rec); });
                  Store.audit('truck.maintenance', 'truck', truck.id, 'Maintenance added: ' + rec.type);
                  UI.toast('Maintenance record saved.');
                  close();
                  Views.truckDetail(container, params, query);
                }
              }]
            });
          }
        }) : null,
        body: truck.maintenance.length ? UI.table({
          caption: 'Maintenance history', rows: truck.maintenance.slice().sort((a, b) => b.dateISO.localeCompare(a.dateISO)), pageSize: 10,
          columns: [
            { key: 'dateISO', label: 'Date', render: m => UI.fmtDate(m.dateISO) },
            { key: 'type', label: 'Type', render: m => m.type },
            { key: 'vendor', label: 'Vendor', render: m => m.vendor || '—' },
            { key: 'cost', label: 'Cost', align: 'right', render: m => UI.fmtMoney(m.costKobo) },
            { key: 'notes', label: 'Notes', render: m => m.notes || '—' }
          ]
        }) : UI.emptyState('No maintenance recorded', canManage ? 'Add service and repair records to track this truck.' : 'Maintenance records will appear here.')
      });
    }
    function renderDocuments() {
      const today = Store.todayISO();
      const docs = [
        ['Insurance', truck.docs.insuranceExpiryISO],
        ['Roadworthiness', truck.docs.roadworthyExpiryISO],
        ['Vehicle licence', truck.docs.licenceExpiryISO]
      ];
      return UI.card({
        title: 'Documents & expiries',
        body: h('dl', { class: 'kv-grid' },
          docs.map(([label, iso]) => UI.kv(label + ' expiry',
            iso ? h('span', {}, UI.fmtDate(iso), ' ',
              h('span', { class: 'badge badge--' + (iso < today ? 'red' : iso < shiftDays(today, 30) ? 'amber' : 'green'), text: iso < today ? 'Expired' : iso < shiftDays(today, 30) ? 'Expiring soon' : 'Valid' }))
              : '—')),
          UI.kv('Mapping note', truck.mappingNote || '—'))
      });
    }
  };

  /* =====================================================================
   * ROUTES LIST / DETAIL / FORM
   * =================================================================== */
  Views.routesList = async function (container, params) {
    Views.setHeader({
      title: 'Routes', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Routes' }],
      actions: Store.can('route.manage') ? [UI.linkButton({ label: 'New route', href: '#/routes/new', variant: 'primary', icon: 'plus' })] : []
    });
    await Views.asyncRender(container, async () => Store.list('routes'), routes => {
      container.appendChild(UI.table({
        caption: 'Routes', rows: routes, pageSize: 15,
        emptyTitle: 'No routes yet',
        columns: [
          { key: 'code', label: 'Code', render: r => r.code },
          { key: 'name', label: 'Route', render: r => Store.can('route.view') ? h('a', { class: 'link', href: '#/routes/' + r.id, text: r.name }) : r.name },
          { key: 'od', label: 'Origin → destination', sortValue: r => r.origin, render: r => r.origin + ' → ' + r.destination },
          { key: 'distance', label: 'Distance', align: 'right', sortValue: r => r.distanceKm, render: r => r.distanceKm + ' km' },
          { key: 'duration', label: 'Duration', align: 'right', sortValue: r => r.durationHrs, render: r => r.durationHrs + ' h' },
          {
            key: 'policy', label: 'Current policy', sortValue: r => r.versions.length,
            render: r => { const v = r.versions[r.versions.length - 1]; return h('span', { class: 'small' }, 'v' + v.v + ' · allowance ' + UI.fmtMoney(Money.fromNaira(v.tripAllowanceNaira || 0)) + ' · rate ' + (v.rateNairaPerTonne ? UI.fmtMoney(Money.fromNaira(v.rateNairaPerTonne)) + '/t' : 'n/a')); }
          },
          { key: 'trips', label: 'Trips', align: 'right', sortValue: r => Store.list('trips').filter(t => t.routeId === r.id).length, render: r => String(Store.list('trips').filter(t => t.routeId === r.id).length) },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: r => h('span', { class: 'row-actions' },
              UI.linkButton({ label: 'View', href: '#/routes/' + r.id, size: 'sm', variant: 'ghost' }),
              Store.can('route.manage') ? UI.linkButton({ label: 'Edit', href: '#/routes/' + r.id + '/edit', size: 'sm', variant: 'ghost' }) : null)
          }
        ]
      }));
      container.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('routes.csv',
        ['Code', 'Route', 'Origin', 'Destination', 'Distance (km)', 'Duration (h)', 'Policy version', 'Trip allowance (NGN)', 'Rate/t (NGN)'],
        routes.map(r => { const v = r.versions[r.versions.length - 1]; return [r.code, r.name, r.origin, r.destination, String(r.distanceKm), String(r.durationHrs), 'v' + v.v, String(v.tripAllowanceNaira || ''), String(v.rateNairaPerTonne || '')]; }))));
    });
  };

  Views.routeDetail = async function (container, params, query) {
    const route = Store.find('routes', params.id);
    if (!route) {
      Views.setHeader({ title: 'Route', crumbs: [{ label: 'Routes', href: '#/routes' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState('Route not found.', () => { location.hash = '#/routes'; }));
      return;
    }
    const trips = Store.list('trips').filter(t => t.routeId === route.id);
    Views.setHeader({
      title: route.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Routes', href: '#/routes' }, { label: route.name }],
      actions: [
        Store.can('route.manage') ? UI.linkButton({ label: 'Edit', href: '#/routes/' + route.id + '/edit', icon: 'edit', variant: 'primary' }) : null
      ].filter(Boolean)
    });
    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' }, UI.badge('Active'), UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: route.code + ' · ' + route.origin + ' → ' + route.destination + ' · ' + route.distanceKm + ' km · ' + route.durationHrs + ' h' })));

    container.appendChild(h('div', { class: 'grid grid--2' },
      UI.card({
        title: 'Route details',
        body: h('div', {},
          h('dl', { class: 'kv-grid' },
            UI.kv('Stops', route.stops.length ? route.stops.join(' · ') : 'None'),
            UI.kv('Fuel expectation', route.fuelExpectation && route.fuelExpectation.litresPer100km ? route.fuelExpectation.litresPer100km + ' L/100km' : '—'),
            UI.kv('Notes', route.notes || '—'),
            UI.kv('Known risks', route.risks && route.risks.length ? route.risks.join('; ') : '—')),
          h('p', { class: 'muted small', text: 'Rates and allowance policies are versioned — changing them creates a new version and never alters completed trips.' }))
      }),
      UI.card({
        title: 'Policy versions',
        body: UI.table({
          caption: 'Route policy versions', rows: route.versions, pageSize: 10,
          columns: [
            { key: 'v', label: 'Version', render: v => h('strong', { text: 'v' + v.v }) },
            { key: 'effectiveFromISO', label: 'Effective from', render: v => UI.fmtDate(v.effectiveFromISO) },
            { key: 'tripAllowanceNaira', label: 'Trip allowance', align: 'right', render: v => UI.fmtMoney(Money.fromNaira(v.tripAllowanceNaira || 0)) },
            { key: 'mealAllowanceNaira', label: 'Meal allowance', align: 'right', render: v => UI.fmtMoney(Money.fromNaira(v.mealAllowanceNaira || 0)) },
            { key: 'rateNairaPerTonne', label: 'Rate/tonne', align: 'right', render: v => v.rateNairaPerTonne ? UI.fmtMoney(Money.fromNaira(v.rateNairaPerTonne)) : '—' },
            { key: 'notes', label: 'Notes', render: v => v.notes || '—' }
          ]
        })
      })));

    container.appendChild(UI.card({
      title: 'Trips on this route', subtitle: trips.length + ' trip(s)',
      body: trips.length ? UI.table({
        caption: 'Route trips', rows: trips, pageSize: 8,
        columns: [
          { key: 'code', label: 'Trip', render: t => h('a', { class: 'link', href: '#/trips/' + t.id, text: t.code }) },
          { key: 'version', label: 'Policy version used', render: t => 'v' + t.routeVersion },
          { key: 'status', label: 'Status', render: t => UI.badge(t.status) },
          { key: 'driver', label: 'Driver', render: t => Store.driverName(t.driverId) },
          { key: 'tonnes', label: 'Tonnes', align: 'right', render: t => UI.fmtWeight(t.plannedTonnesMt) }
        ]
      }) : UI.emptyState('No trips on this route yet')
    }));
  };

  Views.routeForm = async function (container, params) {
    const editing = !!params.id;
    let route = null;
    if (editing) {
      route = Store.find('routes', params.id);
      if (!route) { container.appendChild(UI.errorState('Route not found.')); return; }
    }
    if (!Store.can('route.manage')) return Views.accessDenied(container, 'route.manage');
    Views.setHeader({
      title: editing ? 'Edit route' : 'New route',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Routes', href: '#/routes' }, { label: editing ? 'Edit' : 'New' }],
      actions: [UI.backLink(editing ? '#/routes/' + route.id : '#/routes', 'Back to routes')]
    });

    const last = route ? route.versions[route.versions.length - 1] : null;
    const form = h('form', { class: 'form form--panel', attrs: { novalidate: 'novalidate' } });
    const alertBox = h('div');
    container.appendChild(alertBox);
    container.appendChild(form);

    form.appendChild(UI.card({
      title: editing ? 'Edit route ' + route.name : 'Create route',
      subtitle: editing ? 'Changing the allowance policy or rate creates a NEW version — trips keep the version they were created with.' : '',
      body: h('div', { class: 'form' },
        h('div', { class: 'form__row' },
          UI.field('Route name', UI.input({ name: 'name', value: route ? route.name : '', required: true, placeholder: 'e.g. Ankpa to Sokoto (BUA)' }), { required: true }),
          UI.field('Route code', UI.input({ name: 'code', value: route ? route.code : '', placeholder: 'e.g. ANK-SKT' }))),
        h('div', { class: 'form__row' },
          UI.field('Origin', UI.input({ name: 'origin', value: route ? route.origin : '', required: true }), { required: true }),
          UI.field('Destination', UI.input({ name: 'destination', value: route ? route.destination : '', required: true }), { required: true }),
          UI.field('Stops (comma separated)', UI.input({ name: 'stops', value: route ? route.stops.join(', ') : '' }))),
        h('div', { class: 'form__row form__row--3' },
          UI.field('Distance (km)', UI.input({ name: 'distanceKm', type: 'number', min: '0', value: route ? route.distanceKm : '' })),
          UI.field('Expected duration (h)', UI.input({ name: 'durationHrs', type: 'number', min: '0', value: route ? route.durationHrs : '' })),
          UI.field('Fuel expectation (L/100km)', UI.input({ name: 'litresPer100km', type: 'number', min: '0', value: route && route.fuelExpectation ? route.fuelExpectation.litresPer100km : '' }))),
        h('div', { class: 'form__row form__row--3' },
          UI.field('Trip allowance (₦)', UI.input({ name: 'tripAllowanceNaira', type: 'number', min: '0', value: last ? last.tripAllowanceNaira : '' })),
          UI.field('Meal allowance (₦)', UI.input({ name: 'mealAllowanceNaira', type: 'number', min: '0', value: last ? last.mealAllowanceNaira : '' })),
          UI.field('Rate (₦ / tonne)', UI.input({ name: 'rateNairaPerTonne', type: 'number', min: '0', value: last && last.rateNairaPerTonne ? last.rateNairaPerTonne : '' }))),
        UI.field('Notes', UI.textarea({ name: 'notes', rows: 2, value: route ? route.notes : '' })),
        UI.field('Known risks (one per line)', UI.textarea({ name: 'risks', rows: 2, value: route && route.risks ? route.risks.join('\n') : '' })),
        h('div', { class: 'form__actions' },
          UI.button({ label: editing ? 'Save (new version if policy changed)' : 'Create route', variant: 'primary', icon: 'check', type: 'submit', onClick: submit }),
          UI.linkButton({ label: 'Cancel', href: editing ? '#/routes/' + route.id : '#/routes', variant: 'ghost' })))
    }));

    async function submit(ev) {
      ev.preventDefault();
      UI.clearErrors(form); alertBox.innerHTML = '';
      if (!UI.validate(form)) return;
      const q = n => form.querySelector('[name=' + n + ']');
      const payload = {
        name: q('name').value.trim(), code: q('code').value.trim().toUpperCase() || null,
        origin: q('origin').value.trim(), destination: q('destination').value.trim(),
        stops: q('stops').value.split(',').map(s => s.trim()).filter(Boolean),
        distanceKm: parseInt(q('distanceKm').value, 10) || 0,
        durationHrs: parseInt(q('durationHrs').value, 10) || 0,
        fuelExpectation: { litresPer100km: parseInt(q('litresPer100km').value, 10) || 0 },
        tripAllowanceNaira: parseInt(q('tripAllowanceNaira').value, 10) || 0,
        mealAllowanceNaira: parseInt(q('mealAllowanceNaira').value, 10) || 0,
        rateNairaPerTonne: q('rateNairaPerTonne').value ? parseInt(q('rateNairaPerTonne').value, 10) : null,
        notes: q('notes').value.trim(),
        risks: q('risks').value.split('\n').map(s => s.trim()).filter(Boolean)
      };
      try {
        const saved = editing ? await API.saveRoute(Object.assign({ id: route.id }, payload)) : await API.saveRoute(payload);
        UI.toast(editing ? 'Route saved — a new policy version is recorded when rates/allowances change.' : 'Route created.');
        location.hash = '#/routes/' + saved.id;
      } catch (e) {
        alertBox.appendChild(UI.formAlert(e.message));
      }
    }
  };

})(window.Views);
