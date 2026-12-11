/*
 * billing.js — Invoices (list, create, detail, printable preview) and Reports.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * INVOICES LIST
   * =================================================================== */
  Views.invoicesList = async function (container, params, query) {
    Views.setHeader({
      title: 'Invoices & payments',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Invoices' }],
      actions: [
        Store.can('invoice.create') ? UI.linkButton({ label: 'New invoice', href: '#/invoices/new', variant: 'primary', icon: 'plus' }) : null
      ].filter(Boolean)
    });
    const filters = { q: query.q || '', status: query.status || '', customerId: query.customerId || '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    async function load() {
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Invoice number…' });
      const st = UI.select({ value: filters.status, options: [{ value: '', label: 'All statuses' }].concat(SEED.INVOICE_STATUSES.map(s => ({ value: s, label: s }))) });
      const cust = UI.select({ value: filters.customerId, options: [{ value: '', label: 'All customers' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name }))) });
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { filters.q = q.value.trim(); load(); }, 300); });
      st.addEventListener('change', () => { filters.status = st.value; load(); });
      cust.addEventListener('change', () => { filters.customerId = cust.value; load(); });
      UI.clear(bar);
      bar.appendChild(Views.filterBar([
        Views.filterField('Search', q), Views.filterField('Status', st), Views.filterField('Customer', cust)
      ]));

      await Views.asyncRender(box, async () => API.listInvoices({
        q: filters.q || undefined, status: filters.status || undefined, customerId: filters.customerId || undefined
      }), rows => {
        UI.clear(box);
        const outstanding = rows.filter(i => ['Issued', 'Part Paid', 'Overdue'].indexOf(i.status) !== -1)
          .reduce((s, i) => s + Money.outstandingKobo(i), 0);
        box.appendChild(UI.statRow([
          UI.statCard({ label: 'Invoices in view', value: String(rows.length) }),
          UI.statCard({ label: 'Value excl. VAT', value: UI.fmtMoney(rows.filter(i => i.status !== 'Void').reduce((s, i) => s + Money.invoiceTotals(i.lines, i.vatRateBps).subtotalKobo, 0)) }),
          UI.statCard({ label: 'VAT total', value: UI.fmtMoney(rows.filter(i => i.status !== 'Void').reduce((s, i) => s + Money.invoiceTotals(i.lines, i.vatRateBps).vatKobo, 0)), hint: 'Held separate from operating revenue' }),
          UI.statCard({ label: 'Outstanding', value: UI.fmtMoney(outstanding), tone: outstanding ? 'red' : 'green' }),
          UI.statCard({ label: 'Overdue', value: String(rows.filter(i => i.status === 'Overdue').length), tone: rows.some(i => i.status === 'Overdue') ? 'red' : undefined })
        ]));
        box.appendChild(UI.table({
          caption: 'Invoices', rows, pageSize: 12,
          emptyTitle: 'No invoices match',
          columns: [
            { key: 'number', label: 'Invoice', render: i => h('a', { class: 'link', href: '#/invoices/' + i.id, text: i.number }) },
            { key: 'customer', label: 'Customer', sortValue: i => Store.customerName(i.customerId), render: i => Store.customerName(i.customerId) },
            { key: 'order', label: 'Order ref', sortValue: i => (Store.find('orders', i.orderId) || {}).ref || '', render: i => (Store.find('orders', i.orderId) || {}).ref || '—' },
            { key: 'dateSource', label: 'Date (as printed)', sortValue: i => i.dateISO, render: i => h('span', {}, h('span', { class: 'mono', text: UI.fmtSource(i.dateSource) }), i.dateSource !== i.dateISO ? h('span', { class: 'muted small', text: ' · ' + i.dateISO }) : null) },
            { key: 'status', label: 'Status', render: i => UI.badge(i.status) },
            { key: 'subtotal', label: 'Excl. VAT', align: 'right', sortValue: i => Money.invoiceTotals(i.lines, i.vatRateBps).subtotalKobo, render: i => UI.fmtMoney(Money.invoiceTotals(i.lines, i.vatRateBps).subtotalKobo) },
            { key: 'total', label: 'Total', align: 'right', sortValue: i => Money.invoiceTotals(i.lines, i.vatRateBps).totalKobo, render: i => UI.fmtMoney(Money.invoiceTotals(i.lines, i.vatRateBps).totalKobo) },
            { key: 'outstanding', label: 'Outstanding', align: 'right', sortValue: i => Money.outstandingKobo(i), render: i => UI.fmtMoney(Money.outstandingKobo(i)) },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: i => h('span', { class: 'row-actions' },
                UI.linkButton({ label: 'View', href: '#/invoices/' + i.id, size: 'sm', variant: 'ghost' }),
                UI.linkButton({ label: 'Print', href: '#/invoices/' + i.id + '/print', size: 'sm', variant: 'ghost' }))
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('invoices.csv',
          ['Invoice', 'Customer', 'Order ref', 'Date (source)', 'Status', 'Subtotal excl VAT (NGN)', 'VAT (NGN)', 'Total (NGN)', 'Paid (NGN)', 'Outstanding (NGN)'],
          rows.map(i => {
            const t = Money.invoiceTotals(i.lines, i.vatRateBps);
            return [i.number, Store.customerName(i.customerId), (Store.find('orders', i.orderId) || {}).ref || '', i.dateSource || i.dateISO,
              i.status, Money.plain(t.subtotalKobo), Money.plain(t.vatKobo), Money.plain(t.totalKobo),
              Money.plain(Money.sumPayments(i)), Money.plain(Money.outstandingKobo(i))];
          }))));
      });
    }
    await load();
  };

  /* =====================================================================
   * INVOICE CREATE
   * =================================================================== */
  Views.invoiceForm = async function (container) {
    if (!Store.can('invoice.create')) return Views.accessDenied(container, 'invoice.create');
    Views.setHeader({
      title: 'New invoice',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Invoices', href: '#/invoices' }, { label: 'New' }],
      actions: [UI.backLink('#/invoices', 'Back to invoices')]
    });

    const state = { customerId: '', orderId: '', lines: [] };
    const alertBox = h('div');
    container.appendChild(alertBox);

    const custSel = UI.select({
      name: 'customerId', required: true,
      options: [{ value: '', label: 'Select customer…' }].concat(Store.list('customers').map(c => ({ value: c.id, label: c.name })))
    });
    const orderSel = UI.select({
      name: 'orderId', required: true,
      options: [{ value: '', label: 'Select order…' }]
    });
    const dateISO = UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true });
    const dateSource = UI.input({ name: 'dateSource', value: Store.todayISO(), placeholder: 'exactly as printed, e.g. 03/12/2026' });
    const due = UI.input({ name: 'dueDateISO', type: 'date' });
    const number = UI.input({ name: 'number', placeholder: 'Auto-generated if empty' });
    const notes = UI.textarea({ name: 'notes', rows: 2 });

    custSel.addEventListener('change', () => {
      state.customerId = custSel.value;
      const orders = Store.list('orders').filter(o => o.customerId === state.customerId);
      UI.clear(orderSel);
      orderSel.appendChild(h('option', { value: '', text: 'Select order…' }));
      orders.forEach(o => orderSel.appendChild(h('option', { value: o.id, text: o.ref })));
      state.orderId = '';
      renderWaybillPicker();
      updateTotals();
    });
    orderSel.addEventListener('change', () => { state.orderId = orderSel.value; renderWaybillPicker(); updateTotals(); });

    const picker = h('div');
    const linesBox = h('div');
    const totalsBox = h('div');

    container.appendChild(UI.card({
      title: 'Invoice details',
      body: h('div', { class: 'form' },
        h('div', { class: 'form__row' },
          UI.field('Customer', custSel, { required: true }),
          UI.field('Order', orderSel, { required: true, help: 'A customer order can be associated with multiple trips and waybills.' })),
        h('div', { class: 'form__row' },
          UI.field('Invoice date (ISO)', dateISO, { required: true }),
          UI.field('Date as printed in source', dateSource, { help: 'Stored verbatim — e.g. “03/12/2026”. Not reinterpreted.' }),
          UI.field('Due date', due)),
        h('div', { class: 'form__row' },
          UI.field('Invoice number', number, { help: 'Leave empty to auto-generate.' }),
          UI.field('Notes', notes)))
    }));
    container.appendChild(UI.card({
      title: 'Delivered but unbilled waybills',
      subtitle: 'Tick waybills to include them as invoice lines. Waybills are marked billed only when the invoice is issued.',
      body: picker
    }));
    container.appendChild(UI.card({
      title: 'Invoice lines', subtitle: 'Amount = weight × rate. Weights in tonnes; all money math is integer kobo.',
      actions: UI.button({ label: 'Add manual line', size: 'sm', icon: 'plus', onClick: addManualLine }),
      body: linesBox
    }));
    container.appendChild(totalsBox);
    container.appendChild(h('div', { class: 'form__actions' },
      UI.button({ label: 'Save as draft', variant: 'primary', icon: 'check', onClick: save }),
      UI.linkButton({ label: 'Cancel', href: '#/invoices', variant: 'ghost' })));

    function renderWaybillPicker() {
      UI.clear(picker);
      if (!state.customerId) {
        picker.appendChild(UI.emptyState('Select a customer first', 'Eligible delivered waybills will be listed here.'));
        return;
      }
      let wbs = Store.list('waybills').filter(w => w.status === 'Delivered' && !w.billedInvoiceId && w.customerId === state.customerId);
      if (state.orderId) wbs = wbs.filter(w => w.orderId === state.orderId);
      if (!wbs.length) {
        picker.appendChild(UI.emptyState('No delivered-but-unbilled waybills',
          'All delivered waybills for this selection are already invoiced (or none exist). You can still add manual lines.'));
        return;
      }
      wbs.forEach(w => {
        const cb = UI.input({ type: 'checkbox' });
        cb.checked = state.lines.some(l => l.waybillId === w.id);
        cb.addEventListener('change', () => {
          if (cb.checked) {
            if (!state.lines.some(l => l.waybillId === w.id)) {
              state.lines.push({
                waybillId: w.id, waybillNumber: w.number,
                truckReg: (Store.find('trucks', w.truckId) || {}).regNo || '',
                weightMt: w.weightMt, rateNairaPerTonne: w.rateNairaPerTonne || 75000
              });
            }
          } else {
            state.lines = state.lines.filter(l => l.waybillId !== w.id);
          }
          renderLines(); updateTotals();
        });
        picker.appendChild(h('label', { class: 'pick-row' }, cb,
          h('span', { class: 'pick-row__label mono', text: w.number }),
          h('span', { class: 'pick-row__sub', text: Store.truckLabel(Store.find('trucks', w.truckId)) + ' · ' + UI.fmtWeight(w.weightMt) + ' · trip ' + (w.tripId || '—') }),
          h('span', { class: 'pick-row__amt', text: UI.fmtMoney(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)) })));
      });
    }

    function addManualLine() {
      state.lines.push({ waybillId: null, waybillNumber: '', truckReg: '', weightMt: 0, rateNairaPerTonne: 75000 });
      renderLines(); updateTotals();
      setTimeout(() => {
        const inputs = linesBox.querySelectorAll('[data-line-num]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      }, 0);
    }

    function renderLines() {
      UI.clear(linesBox);
      if (!state.lines.length) {
        linesBox.appendChild(UI.emptyState('No lines yet', 'Tick waybills above or add a manual line.'));
        return;
      }
      const tbl = h('table', { class: 'table' },
        h('thead', {}, h('tr', {},
          ['Waybill no.', 'Truck reg.', 'Weight (t)', 'Rate / tonne (₦)', 'Amount (₦)', ''].map(t => h('th', { attrs: { scope: 'col' }, text: t }))))),
      tbody = h('tbody');
      state.lines.forEach((l, idx) => {
        const num = UI.input({ value: l.waybillNumber, attrs: { 'data-line-num': '1' } });
        num.addEventListener('input', () => { l.waybillNumber = num.value; });
        const reg = UI.input({ value: l.truckReg });
        reg.addEventListener('input', () => { l.truckReg = reg.value; });
        const wt = UI.input({ type: 'number', step: '0.001', min: '0', value: l.weightMt / 1000 });
        wt.addEventListener('input', () => { l.weightMt = Math.round((parseFloat(wt.value) || 0) * 1000); updateTotals(); });
        const rt = UI.input({ type: 'number', min: '0', value: l.rateNairaPerTonne });
        rt.addEventListener('input', () => { l.rateNairaPerTonne = parseInt(rt.value, 10) || 0; updateTotals(); });
        const amt = h('span', { class: 'mono', text: UI.fmtMoney(Money.lineAmountKobo(l.weightMt, l.rateNairaPerTonne)) });
        l._amtEl = amt;
        tbody.appendChild(h('tr', {},
          h('td', {}, num), h('td', {}, reg), h('td', {}, wt), h('td', {}, rt),
          h('td', {}, amt),
          h('td', { class: 'text-right' }, UI.button({
            label: 'Remove', size: 'sm', variant: 'danger', icon: 'trash', title: 'Remove line',
            onClick: () => { state.lines.splice(idx, 1); renderLines(); updateTotals(); renderWaybillPicker(); }
          }))));
      });
      tbl.appendChild(tbody);
      linesBox.appendChild(tbl);
    }

    function updateTotals() {
      state.lines.forEach(l => { if (l._amtEl) l._amtEl.textContent = UI.fmtMoney(Money.lineAmountKobo(l.weightMt, l.rateNairaPerTonne)); });
      const t = Money.invoiceTotals(state.lines, Store.settings().vatRateBps);
      UI.clear(totalsBox);
      totalsBox.appendChild(UI.card({
        title: 'Totals (calculated)',
        body: h('div', { class: 'invoice-totals' },
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Total weight' }), h('strong', { text: UI.fmtWeight(t.weightMt) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Subtotal before VAT' }), h('strong', { text: UI.fmtMoney(t.subtotalKobo) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'VAT at ' + (t.vatRateBps / 100) + '%' }), h('strong', { text: UI.fmtMoney(t.vatKobo) })),
          h('div', { class: 'invoice-totals__row invoice-totals__row--grand' }, h('span', { text: 'Grand total' }), h('strong', { text: UI.fmtMoney(t.totalKobo) })),
          h('p', { class: 'muted small', text: 'VAT is kept separate from operating revenue. The rate is configurable in Settings (currently ' + (t.vatRateBps / 100) + '%).' }))
      }));
    }

    async function save() {
      alertBox.innerHTML = '';
      if (!custSel.value) { alertBox.appendChild(UI.formAlert('Select a customer.')); custSel.focus(); return; }
      if (!orderSel.value) { alertBox.appendChild(UI.formAlert('Select an order.')); orderSel.focus(); return; }
      if (!state.lines.length) { alertBox.appendChild(UI.formAlert('Add at least one invoice line.')); return; }
      const bad = state.lines.find(l => !l.waybillNumber || l.weightMt <= 0 || l.rateNairaPerTonne <= 0);
      if (bad) { alertBox.appendChild(UI.formAlert('Every line needs a waybill number, a weight and a rate greater than zero.')); return; }
      try {
        const saved = await API.createInvoice({
          customerId: custSel.value, orderId: orderSel.value,
          dateISO: dateISO.value, dateSource: dateSource.value.trim() || dateISO.value,
          dueDateISO: due.value || null, number: number.value.trim() || undefined,
          lines: state.lines.map(l => ({
            waybillId: l.waybillId, waybillNumber: String(l.waybillNumber),
            truckReg: l.truckReg, weightMt: l.weightMt, rateNairaPerTonne: l.rateNairaPerTonne
          })),
          notes: notes.value.trim()
        });
        UI.toast('Invoice ' + saved.number + ' saved as draft.');
        location.hash = '#/invoices/' + saved.id;
      } catch (e) {
        alertBox.appendChild(UI.formAlert(e.message));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }

    renderWaybillPicker(); renderLines(); updateTotals();
  };

  /* =====================================================================
   * INVOICE DETAIL
   * =================================================================== */
  Views.invoiceDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    let inv;
    try { inv = await API.getInvoice(params.id); }
    catch (e) {
      Views.setHeader({ title: 'Invoice', crumbs: [{ label: 'Invoices', href: '#/invoices' }, { label: 'Not found' }] });
      container.appendChild(UI.errorState(e.message, () => { location.hash = '#/invoices'; }));
      return;
    }
    const canIssue = Store.can('invoice.issue');
    const canPay = Store.can('payment.record');
    const totals = Money.invoiceTotals(inv.lines, inv.vatRateBps);
    const paid = Money.sumPayments(inv);
    const outstanding = Math.max(0, totals.totalKobo - paid);

    Views.setHeader({
      title: inv.number,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Invoices', href: '#/invoices' }, { label: inv.number }],
      actions: [
        UI.linkButton({ label: 'Print / PDF', href: '#/invoices/' + inv.id + '/print', icon: 'print' }),
        canIssue && inv.status === 'Draft' ? UI.button({
          label: 'Issue invoice', variant: 'primary', icon: 'check',
          onClick: async () => {
            const ok = await UI.confirmDialog({
              title: 'Issue ' + inv.number + '?', confirmLabel: 'Issue invoice',
              message: 'Issuing marks the invoice as issued and marks its waybills as billed.',
              detail: 'This action is recorded in the audit log.'
            });
            if (!ok) return;
            try { await API.issueInvoice(inv.id); UI.toast('Invoice issued.'); Views.invoiceDetail(container, params, query); }
            catch (e) { UI.toast(e.message, 'error'); }
          }
        }) : null,
        canPay && ['Issued', 'Part Paid', 'Overdue'].indexOf(inv.status) !== -1 ? UI.button({
          label: 'Record payment', icon: 'money', onClick: () => paymentModal(inv, () => Views.invoiceDetail(container, params, query))
        }) : null,
        canIssue && ['Draft', 'Issued', 'Part Paid', 'Overdue'].indexOf(inv.status) !== -1 ? UI.button({
          label: 'Void', variant: 'danger', onClick: () => voidModal(inv, () => Views.invoiceDetail(container, params, query))
        }) : null
      ].filter(Boolean)
    });

    container.appendChild(h('div', { class: 'detail-head' },
      h('div', { class: 'detail-head__badges' },
        UI.badge(inv.status),
        h('span', { class: 'badge badge--grey', text: 'Date as printed: ' + UI.fmtSource(inv.dateSource) }),
        UI.demoChip()),
      h('p', { class: 'detail-head__meta', text: Store.customerName(inv.customerId) + ' · order ' + ((Store.find('orders', inv.orderId) || {}).ref || '—') + ' · issued ' + (inv.issuedAtISO ? UI.fmtDateTime(inv.issuedAtISO) : 'not yet') })));

    container.appendChild(h('div', { class: 'grid grid--2' },
      UI.card({
        title: 'Lines (' + inv.lines.length + ')',
        body: UI.table({
          caption: 'Invoice lines', rows: inv.lines, pageSize: 20, dense: true,
          columns: [
            { key: 'waybillNumber', label: 'Waybill no.', render: l => h('span', { class: 'mono', text: l.waybillNumber }) },
            { key: 'truckReg', label: 'Truck registration', render: l => l.truckReg || '—' },
            { key: 'weightMt', label: 'Weight (tonnes)', align: 'right', sortValue: l => l.weightMt, render: l => UI.fmtWeight(l.weightMt) },
            { key: 'rateNairaPerTonne', label: 'Rate / tonne (₦)', align: 'right', render: l => UI.fmtMoney(Money.fromNaira(l.rateNairaPerTonne)) },
            { key: 'amount', label: 'Amount (₦)', align: 'right', sortValue: l => Money.lineAmountKobo(l.weightMt, l.rateNairaPerTonne), render: l => UI.fmtMoney(Money.lineAmountKobo(l.weightMt, l.rateNairaPerTonne)) }
          ]
        })
      }),
      UI.card({
        title: 'Totals',
        body: h('div', { class: 'invoice-totals' },
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Total weight' }), h('strong', { text: UI.fmtWeight(totals.weightMt) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Subtotal (excl. VAT)' }), h('strong', { text: UI.fmtMoney(totals.subtotalKobo) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'VAT @ ' + (totals.vatRateBps / 100) + '%' }), h('strong', { text: UI.fmtMoney(totals.vatKobo) })),
          h('div', { class: 'invoice-totals__row invoice-totals__row--grand' }, h('span', { text: 'Grand total' }), h('strong', { text: UI.fmtMoney(totals.totalKobo) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Paid' }), h('strong', { text: UI.fmtMoney(paid) })),
          h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Outstanding' }), h('strong', { text: UI.fmtMoney(outstanding), class: outstanding ? 'text-red' : 'text-green' })),
          h('p', { class: 'muted small', text: 'Bank: ' + (inv.bankSnapshot || {}).name + ' · ' + (inv.bankSnapshot || {}).accountName + ' · ' + (inv.bankSnapshot || {}).accountNo }))
      })));

    container.appendChild(UI.card({
      title: 'Payments',
      body: inv.payments.length ? UI.table({
        caption: 'Payments', rows: inv.payments, pageSize: 10,
        columns: [
          { key: 'dateISO', label: 'Date', render: p => UI.fmtDate(p.dateISO) },
          { key: 'amountKobo', label: 'Amount', align: 'right', sortValue: p => p.amountKobo, render: p => UI.fmtMoney(p.amountKobo) },
          { key: 'mode', label: 'Mode', render: p => p.mode },
          { key: 'reference', label: 'Reference', render: p => p.reference || '—' },
          { key: 'notes', label: 'Notes', render: p => p.notes || '—' }
        ]
      }) : UI.emptyState('No payments recorded', canPay ? 'Use “Record payment” to log a receipt against this invoice.' : 'Payments will appear here.')
    }));
    if (inv.notes) {
      container.appendChild(UI.card({ title: 'Notes', body: h('p', { class: 'prewrap', text: inv.notes }) }));
    }

    function paymentModal(invoice, onSaved) {
      const t = Money.invoiceTotals(invoice.lines, invoice.vatRateBps);
      const out = t.totalKobo - Money.sumPayments(invoice);
      const body = h('div', { class: 'form' },
        UI.formAlert('Outstanding balance: ' + UI.fmtMoney(out) + '. Payments cannot exceed it.', 'warning'),
        h('div', { class: 'form__row' },
          UI.field('Amount (₦)', UI.input({ name: 'amount', type: 'number', min: '0', step: '0.01', required: true, value: (out / 100) }), { required: true }),
          UI.field('Date', UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true }), { required: true })),
        h('div', { class: 'form__row' },
          UI.field('Mode', UI.select({ name: 'mode', options: ['Bank transfer', 'Cash', 'Cheque', 'POS'].map(m => ({ value: m, label: m })) })),
          UI.field('Reference', UI.input({ name: 'reference', placeholder: 'e.g. transfer receipt no.' }))),
        UI.field('Notes', UI.textarea({ name: 'notes', rows: 2 })));
      UI.modal({
        title: 'Record payment — ' + invoice.number, body,
        actions: [{ label: 'Cancel', variant: 'ghost' }, {
          label: 'Record payment', variant: 'primary', keepOpen: true,
          onClick: async ({ close }) => {
            if (!UI.validate(body)) return false;
            try {
              await API.recordPayment(invoice.id, {
                amountKobo: Math.round((parseFloat(body.querySelector('[name=amount]').value) || 0) * 100),
                dateISO: body.querySelector('[name=dateISO]').value,
                mode: body.querySelector('[name=mode]').value,
                reference: body.querySelector('[name=reference]').value.trim(),
                notes: body.querySelector('[name=notes]').value.trim()
              });
              UI.toast('Payment recorded.');
              close(); if (onSaved) onSaved();
            } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
          }
        }]
      });
    }
    function voidModal(invoice, onSaved) {
      const body = h('div', { class: 'form' },
        UI.field('Void reason', UI.textarea({ name: 'reason', rows: 3, required: true }), { required: true, help: 'At least 5 characters — stored on the invoice and in the audit log.' }));
      UI.modal({
        title: 'Void ' + invoice.number, body,
        actions: [{ label: 'Cancel', variant: 'ghost' }, {
          label: 'Void invoice', variant: 'danger', keepOpen: true,
          onClick: async ({ close }) => {
            const reason = body.querySelector('[name=reason]').value.trim();
            if (reason.length < 5) { body.querySelector('.field').setError('A reason of at least 5 characters is required.'); return false; }
            try {
              const ok = await UI.confirmDialog({ title: 'Confirm void', message: 'Voiding releases the invoice’s waybills for re-invoicing.', danger: true, confirmLabel: 'Yes, void it' });
              if (!ok) return false;
              await API.voidInvoice(invoice.id, reason);
              UI.toast('Invoice voided.');
              close(); if (onSaved) onSaved();
            } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
          }
        }]
      });
    }
  };

  /* =====================================================================
   * PRINTABLE INVOICE
   * =================================================================== */
  Views.invoicePrint = async function (container, params) {
    let inv;
    try { inv = await API.getInvoice(params.id); }
    catch (e) { container.appendChild(UI.errorState(e.message)); return; }
    const co = Store.get().company;
    const cust = Store.find('customers', inv.customerId) || {};
    const order = Store.find('orders', inv.orderId) || {};
    const t = Money.invoiceTotals(inv.lines, inv.vatRateBps);
    Views.setHeader({
      title: 'Invoice ' + inv.number,
      crumbs: [{ label: 'Invoices', href: '#/invoices' }, { label: inv.number, href: '#/invoices/' + inv.id }, { label: 'Print preview' }],
      actions: [UI.backLink('#/invoices/' + inv.id, 'Back to invoice'), UI.printButton('Print / Save as PDF')]
    });

    container.appendChild(h('article', { class: 'doc doc--invoice' },
      h('header', { class: 'doc__head' },
        h('div', {},
          h('h2', { class: 'doc__brand', text: co.name }),
          h('p', { class: 'doc__sub', text: co.address }),
          h('p', { class: 'doc__sub', text: 'Tel: ' + co.contacts }),
          h('p', { class: 'doc__sub', text: 'Email: ' + co.email })),
        h('div', { class: 'doc__meta' },
          h('h3', { text: 'INVOICE' }),
          h('p', {}, h('strong', { text: 'No: ' }), inv.number),
          h('p', {}, h('strong', { text: 'Date: ' }), UI.fmtSource(inv.dateSource)),
          h('p', {}, h('strong', { text: 'Status: ' }), inv.status),
          order.ref ? h('p', {}, h('strong', { text: 'Order ref: ' }), order.ref) : null)),
      h('section', { class: 'doc__party' },
        h('div', {},
          h('h4', { text: 'Bill to' }),
          h('p', { text: cust.name || '—' }),
          h('p', { text: cust.address || '' }),
          h('p', { text: cust.contact ? 'Contact: ' + cust.contact : '' })),
        h('div', {},
          h('h4', { text: 'Order / cargo' }),
          h('p', { text: 'Reference: ' + (order.ref || '—') }),
          h('p', { text: 'Cargo: ' + (order.cargo || '—') }),
          h('p', { text: 'Date as printed: ' + UI.fmtSource(order.dateSource) }))),
      h('table', { class: 'table doc__table' },
        h('thead', {}, h('tr', {},
          ['S/N', 'Truck registration', 'Waybill number', 'Weight (tonnes)', 'Rate / tonne (₦)', 'Amount (₦)'].map(x => h('th', { attrs: { scope: 'col' }, text: x })))),
        h('tbody', {}, inv.lines.map((l, i) => h('tr', {},
          h('td', { text: String(i + 1) }),
          h('td', { text: l.truckReg || '—' }),
          h('td', { class: 'mono', text: l.waybillNumber }),
          h('td', { class: 'text-right mono', text: Money.weight(l.weightMt) }),
          h('td', { class: 'text-right mono', text: Money.plain(Money.fromNaira(l.rateNairaPerTonne)) }),
          h('td', { class: 'text-right mono', text: Money.plain(Money.lineAmountKobo(l.weightMt, l.rateNairaPerTonne)) }))))),
      h('section', { class: 'doc__totals' },
        h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Total weight' }), h('strong', { text: Money.weight(t.weightMt) + ' tonnes' })),
        h('div', { class: 'invoice-totals__row' }, h('span', { text: 'Subtotal before VAT' }), h('strong', { text: Money.plain(t.subtotalKobo) })),
        h('div', { class: 'invoice-totals__row' }, h('span', { text: 'VAT @ ' + (t.vatRateBps / 100) + '%' }), h('strong', { text: Money.plain(t.vatKobo) })),
        h('div', { class: 'invoice-totals__row invoice-totals__row--grand' }, h('span', { text: 'GRAND TOTAL (₦)' }), h('strong', { text: Money.plain(t.totalKobo) }))),
      h('section', { class: 'doc__bank' },
        h('h4', { text: 'Bank details' }),
        h('p', { text: 'Bank: ' + (inv.bankSnapshot || co.bank).name }),
        h('p', { text: 'Account name: ' + (inv.bankSnapshot || co.bank).accountName }),
        h('p', { text: 'Account number: ' + (inv.bankSnapshot || co.bank).accountNo })),
      h('section', { class: 'doc__sign' },
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Prepared by (Billing Officer)' })),
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Authorised by (Finance)' })),
        h('div', {}, h('p', { class: 'doc__sign-line', text: '________________________' }), h('p', { text: 'Company stamp' }))),
      h('p', { class: 'doc__footnote', text: 'Amounts in words: ' + amountInWords(t.totalKobo) + '. Invoice ' + inv.number + ' — demo/sample document generated from seeded data. Date printed as supplied: ' + UI.fmtSource(inv.dateSource) + '.' })));
  };

  /* Small helper: naira amount in words (English) for invoice footnotes. */
  function amountInWords(kobo) {
    const n = Math.floor(Math.abs(kobo) / 100);
    const k = Math.abs(kobo) % 100;
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function three(x) {
      if (x < 20) return ones[x];
      const t = Math.floor(x / 10), o = x % 10;
      return tens[t] + (o ? '-' + ones[o] : '');
    }
    function words(x) {
      if (x === 0) return 'Zero';
      let out = '';
      const m = Math.floor(x / 1000000);
      const t = Math.floor((x % 1000000) / 1000);
      const r = x % 1000;
      if (m) out += three(m) + ' Million';
      if (t) out += (out ? ' ' : '') + three(t) + ' Thousand';
      if (r) out += (out ? ' ' : '') + three(r);
      return out;
    }
    const sign = kobo < 0 ? 'Negative ' : '';
    return sign + words(n) + ' Naira' + (k ? ' and ' + three(k) + ' Kobo' : ' only');
  }

  /* =====================================================================
   * REPORTS
   * =================================================================== */
  const REPORTS = [
    { id: 'trips', label: 'Trip & dispatch', icon: 'trip' },
    { id: 'truck-utilization', label: 'Truck status & utilization', icon: 'truck' },
    { id: 'driver-statements', label: 'Driver trips & balances', icon: 'driver' },
    { id: 'route-performance', label: 'Route performance', icon: 'route' },
    { id: 'waybill-tonnage', label: 'Waybill & tonnage', icon: 'waybill' },
    { id: 'expenses-advances', label: 'Expenses & advances', icon: 'money' },
    { id: 'fuel', label: 'Fuel litres & cost', icon: 'fuel' },
    { id: 'debt-aging', label: 'Debt aging', icon: 'ledger' },
    { id: 'customer-invoices', label: 'Customer invoices & payments', icon: 'invoice' },
    { id: 'audit-history', label: 'Audit / activity history', icon: 'audit' }
  ];

  Views.reports = async function (container, params, query) {
    if (!Store.can('reports.view')) return Views.accessDenied(container, 'reports.view');
    const active = query.r || 'trips';
    Views.setHeader({
      title: 'Reports',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Reports' }]
    });

    const nav = h('nav', { class: 'report-nav', attrs: { 'aria-label': 'Report types' } });
    REPORTS.forEach(r => {
      nav.appendChild(h('a', {
        class: 'report-nav__item' + (r.id === active ? ' is-active' : ''),
        href: '#/reports?r=' + r.id,
        attrs: { 'aria-current': r.id === active ? 'page' : undefined }
      }, UI.icon(r.icon, 16), h('span', { text: r.label })));
    });
    container.appendChild(h('div', { class: 'reports-layout' }, nav, h('div', { class: 'reports-main' }, (() => {
      const host = h('div');
      /* filters */
      const from = UI.input({ type: 'date', value: query.from || '' });
      const to = UI.input({ type: 'date', value: query.to || '' });
      const run = () => { location.hash = '#/reports?r=' + active + (from.value ? '&from=' + from.value : '') + (to.value ? '&to=' + to.value : ''); };
      from.addEventListener('change', run); to.addEventListener('change', run);
      host.appendChild(h('div', { class: 'page-toolbar' },
        Views.filterBar([Views.filterField('From', from), Views.filterField('To', to)]),
        h('div', { class: 'page-toolbar__actions' },
          UI.button({ label: 'Run', icon: 'refresh', variant: 'secondary', onClick: run }),
          UI.printButton('Print report'))));
      const out = h('div');
      host.appendChild(out);
      setTimeout(() => loadReport(out, active, { from: query.from || '', to: query.to || '' }), 0);
      return host;
    })())));

    async function loadReport(out, reportId, f) {
      await Views.asyncRender(out, () => API.runReport(reportId, f), data => {
        UI.clear(out);
        out.appendChild(h('div', { class: 'report-head' },
          h('h2', { class: 'section-title', text: data.title }),
          h('p', { class: 'muted small', text: data.rows.length + ' row(s)' + (f.from || f.to ? ' · range ' + (f.from || 'start') + ' → ' + (f.to || 'today') : '') })));
        if (!data.rows.length) {
          out.appendChild(UI.emptyState('No rows for this range', 'Widen the date range and run the report again.'));
          return;
        }
        out.appendChild(UI.table({
          caption: data.title, rows: data.rows.map(r => {
            const o = {}; data.columns.forEach((c, i) => { o[c] = r[i]; });
            return o;
          }),
          pageSize: 20, dense: true,
          columns: data.columns.map((c, i) => ({
            key: c, label: c,
            align: i > 0 && data.rows.every(r => typeof r[i] === 'number' || /^-?[\d,.\s]+$/.test(String(r[i]))) ? 'right' : 'left'
          }))
        }));
        out.appendChild(h('div', { class: 'table-foot' },
          UI.exportButton(reportId + '-report.csv', data.columns, data.rows)));
      }, { label: 'Running report…' });
    }
  };

})(window.Views);
