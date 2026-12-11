/*
 * payments.js — Payment host (gateway) & domain management plus gateway
 * payment history. "Host" = payment provider; "Domain" = callback/checkout
 * domain registered with it; payments are the transaction history processed
 * through a host (separate from invoice payments).
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  const domainRowActions = (d, reload) => {
    const can = Store.can('gateway.manage');
    return h('span', { class: 'row-actions' },
      can && d.status !== 'Verified' ? UI.button({
        label: 'Verify', size: 'sm', variant: 'primary',
        onClick: async () => {
          try { await API.verifyPaymentDomain(d.id); UI.toast('Domain verified.'); reload(); }
          catch (e) { UI.toast(e.message, 'error'); }
        }
      }) : null,
      can ? UI.button({
        label: 'Edit', size: 'sm', variant: 'ghost',
        onClick: () => domainFormModal(d, reload)
      }) : null,
      can ? UI.button({
        label: 'Remove', size: 'sm', variant: 'ghost',
        onClick: async () => {
          const ok = await UI.confirmDialog({
            title: 'Remove domain',
            message: 'Remove ' + d.domain + ' from ' + Store.paymentHostName(d.hostId) + '?',
            detail: 'Payment history keeps its records — the domain link is cleared, nothing else changes.',
            confirmLabel: 'Remove', danger: true
          });
          if (!ok) return;
          try { await API.removePaymentDomain(d.id); UI.toast('Domain removed.'); reload(); }
          catch (e) { UI.toast(e.message, 'error'); }
        }
      }) : null);
  };

  /* =====================================================================
   * PAYMENT HOSTS  (#/hosts)
   * =================================================================== */
  Views.hostsList = async function (container, params, query) {
    UI.clear(container);
    if (!Store.can('gateway.view')) return Views.accessDenied(container, 'gateway.view');
    if (Views.consumeNewFlag(query)) { hostFormModal(null, () => Views.hostsList(container, params, query)); return; }
    Views.setHeader({
      title: 'Payment hosts',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Payment hosts' }],
      actions: [
        Store.can('gateway.manage') ? UI.button({
          label: 'New host', icon: 'plus', variant: 'primary',
          onClick: () => hostFormModal(null, () => Views.hostsList(container, params, query))
        }) : null
      ].filter(Boolean)
    });

    const box = h('div');
    container.appendChild(box);
    await Views.asyncRender(box, () => Promise.all([
      API.listPaymentHosts(), API.listPaymentDomains({}), API.listGatewayPayments({})
    ]), parts => {
      const hosts = parts[0], domains = parts[1], payments = parts[2];
      const rows = hosts.map(hst => {
        const ds = domains.filter(d => d.hostId === hst.id);
        const ps = payments.filter(p => p.hostId === hst.id);
        const succ = ps.filter(p => p.status === 'Success');
        return {
          hst, domains: ds, payments: ps,
          verified: ds.filter(d => d.status === 'Verified').length,
          successGross: succ.reduce((sum, p) => sum + p.amountKobo, 0)
        };
      });
      box.appendChild(UI.statRow([
        UI.statCard({ label: 'Payment hosts', value: String(hosts.length), hint: hosts.filter(x => x.status === 'Active').length + ' active' }),
        UI.statCard({ label: 'Registered domains', value: String(domains.length), href: '#/domains', tone: domains.some(d => d.status !== 'Verified') ? 'amber' : 'green', hint: domains.filter(d => d.status === 'Verified').length + ' verified' }),
        UI.statCard({ label: 'Successful volume', value: UI.fmtMoney(rows.reduce((s, r) => s + r.successGross, 0)), href: '#/payments', tone: 'green', hint: 'Across all hosts' }),
        UI.statCard({
          label: 'Transactions', value: String(payments.length), href: '#/payments',
          hint: payments.filter(p => p.status === 'Success').length + ' successful'
        })
      ]));
      box.appendChild(UI.table({
        caption: 'Payment hosts', rows, pageSize: 10,
        emptyTitle: 'No payment hosts yet',
        columns: [
          {
            key: 'name', label: 'Host', sortValue: r => r.hst.name,
            render: r => h('a', { class: 'link', href: '#/hosts/' + r.hst.id, text: r.hst.name })
          },
          { key: 'code', label: 'Code', sortValue: r => r.hst.code, render: r => h('span', { class: 'mono small', text: r.hst.code }) },
          {
            key: 'mode', label: 'Mode', sortValue: r => r.hst.mode,
            render: r => h('span', { class: 'badge badge--' + (r.hst.mode === 'live' ? 'green' : 'amber'), text: r.hst.mode })
          },
          { key: 'status', label: 'Status', sortValue: r => r.hst.status, render: r => UI.badge(r.hst.status) },
          { key: 'merchantRef', label: 'Merchant ref', render: r => r.hst.merchantRef || '—' },
          {
            key: 'domains', label: 'Domains', align: 'right', sortValue: r => r.domains.length,
            render: r => r.verified + ' / ' + r.domains.length + ' verified'
          },
          { key: 'payments', label: 'Payments', align: 'right', sortValue: r => r.payments.length, render: r => String(r.payments.length) },
          { key: 'volume', label: 'Success volume', align: 'right', sortValue: r => r.successGross, render: r => UI.fmtMoney(r.successGross) },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: r => h('span', { class: 'row-actions' },
              UI.linkButton({ label: 'Open', href: '#/hosts/' + r.hst.id, size: 'sm', variant: 'ghost' }),
              Store.can('gateway.manage') ? UI.button({
                label: 'Edit', size: 'sm', variant: 'ghost',
                onClick: () => hostFormModal(r.hst, () => Views.hostsList(container, params, query))
              }) : null)
          }
        ]
      }));
      box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('payment-hosts.csv',
        ['Host', 'Code', 'Mode', 'Status', 'Merchant ref', 'Domains', 'Verified', 'Payments', 'Success volume (NGN)'],
        rows.map(r => [r.hst.name, r.hst.code, r.hst.mode, r.hst.status, r.hst.merchantRef,
          r.domains.length, r.verified, r.payments.length, Money.plain(r.successGross)]))));
    });
  };

  /* =====================================================================
   * HOST DETAIL  (#/hosts/:id)
   * =================================================================== */
  Views.hostDetail = async function (container, params, query) {
    UI.clear(container);
    if (!Store.can('gateway.view')) return Views.accessDenied(container, 'gateway.view');
    const sync = Store.find('paymentHosts', params.id);
    if (!sync) { container.appendChild(UI.errorState('Payment host not found.')); return; }
    const reload = () => Views.hostDetail(container, params, query);

    Views.setHeader({
      title: sync.name,
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Payment hosts', href: '#/hosts' }, { label: sync.name }],
      actions: [
        UI.backLink('#/hosts', 'All hosts'),
        UI.linkButton({ label: 'Payment history', href: '#/payments?host=' + sync.id, icon: 'invoice' }),
        Store.can('gateway.manage') ? UI.button({
          label: 'New domain', icon: 'plus', variant: 'primary',
          onClick: () => domainFormModal({ hostId: sync.id }, reload)
        }) : null,
        Store.can('gateway.manage') ? UI.button({
          label: 'Edit host', icon: 'edit',
          onClick: () => hostFormModal(sync, reload)
        }) : null
      ].filter(Boolean)
    });

    await Views.asyncRender(container, () => Promise.all([
      API.listPaymentDomains({ hostId: sync.id }),
      API.listGatewayPayments({ hostId: sync.id })
    ]), parts => {
      const domains = parts[0], payments = parts[1];
      const succ = payments.filter(p => p.status === 'Success');
      container.appendChild(h('p', { class: 'perm-note' }, UI.icon('alert', 15),
        h('span', { text: 'Hosts are deactivated, never deleted — payment history must stay intact.' })));
      container.appendChild(UI.statRow([
        UI.statCard({ label: 'Status', value: sync.status, tone: sync.status === 'Active' ? 'green' : 'grey' }),
        UI.statCard({ label: 'Domains', value: String(domains.length), tone: domains.some(d => d.status !== 'Verified') ? 'amber' : 'green', hint: domains.filter(d => d.status === 'Verified').length + ' verified' }),
        UI.statCard({ label: 'Transactions', value: String(payments.length), hint: succ.length + ' successful' }),
        UI.statCard({ label: 'Successful volume', value: UI.fmtMoney(succ.reduce((s, p) => s + p.amountKobo, 0)), tone: 'green', hint: 'Fees ' + UI.fmtMoney(succ.reduce((s, p) => s + p.feeKobo, 0)) })
      ]));
      container.appendChild(UI.card({
        title: 'Host details',
        body: h('dl', { class: 'kv-grid' },
          UI.kv('Code', h('span', { class: 'mono', text: sync.code })),
          UI.kv('Mode', sync.mode === 'live' ? 'Live' : 'Test'),
          UI.kv('Merchant reference', sync.merchantRef || '—'),
          UI.kv('Created', UI.fmtDate(sync.createdAtISO)),
          UI.kv('Notes', sync.notes || '—'))
      }));
      container.appendChild(UI.card({
        title: 'Registered domains',
        subtitle: 'Callback, checkout and webhook domains registered with this host.',
        actions: Store.can('gateway.manage') ? UI.button({
          label: 'Add domain', size: 'sm', icon: 'plus', variant: 'primary',
          onClick: () => domainFormModal({ hostId: sync.id }, reload)
        }) : null,
        body: domains.length ? UI.table({
          caption: 'Domains for ' + sync.name, rows: domains,
          columns: [
            { key: 'domain', label: 'Domain', sortValue: d => d.domain, render: d => h('span', { class: 'mono', text: d.domain }) },
            { key: 'purpose', label: 'Purpose', sortValue: d => d.purpose, render: d => d.purpose },
            { key: 'status', label: 'Status', sortValue: d => d.status, render: d => UI.badge(d.status) },
            { key: 'addedISO', label: 'Added', render: d => UI.fmtDate(d.addedISO) },
            { key: 'checked', label: 'Last checked', render: d => d.lastCheckedISO ? UI.fmtDate(d.lastCheckedISO) : '—' },
            { key: 'actions', label: 'Actions', align: 'right', sortable: false, render: d => domainRowActions(d, reload) }
          ]
        }) : UI.emptyState('No domains registered', 'Add the callback or checkout domain for this host.',
          Store.can('gateway.manage') ? UI.button({ label: 'Add domain', icon: 'plus', onClick: () => domainFormModal({ hostId: sync.id }, reload) }) : null)
      }));
      container.appendChild(UI.card({
        title: 'Recent payments',
        subtitle: 'Latest transactions processed through this host.',
        actions: UI.linkButton({ label: 'View all', href: '#/payments?host=' + sync.id, size: 'sm', variant: 'ghost' }),
        body: payments.length ? UI.table({
          caption: 'Recent payments via ' + sync.name, rows: payments.slice(0, 6),
          columns: [
            { key: 'reference', label: 'Reference', sortValue: p => p.reference, render: p => h('span', { class: 'mono small', text: p.reference }) },
            { key: 'payerName', label: 'Payer', sortValue: p => p.payerName, render: p => p.payerName },
            { key: 'paidISO', label: 'Date', sortValue: p => p.paidISO, render: p => UI.fmtDateTime(p.paidISO) },
            { key: 'method', label: 'Method', render: p => p.method },
            { key: 'amountKobo', label: 'Amount', align: 'right', sortValue: p => p.amountKobo, render: p => UI.fmtMoney(p.amountKobo) },
            { key: 'status', label: 'Status', sortValue: p => p.status, render: p => UI.badge(p.status) },
            {
              key: 'actions', label: '', align: 'right', sortable: false,
              render: p => UI.button({ label: 'Open', size: 'sm', variant: 'ghost', onClick: () => paymentDetailModal(p) })
            }
          ]
        }) : UI.emptyState('No payments yet', 'Transactions recorded for this host will appear here.')
      }));
      container.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('payments-' + sync.code + '.csv',
        ['Reference', 'Date', 'Payer', 'Domain', 'Method', 'Amount (NGN)', 'Fee (NGN)', 'Net (NGN)', 'Status'],
        payments.map(p => [p.reference, p.paidISO, p.payerName,
          p.domainId ? (Store.find('paymentDomains', p.domainId) || {}).domain || '' : '',
          p.method, Money.plain(p.amountKobo), Money.plain(p.feeKobo),
          Money.plain(p.amountKobo - p.feeKobo), p.status]))));
    });
  };

  /* =====================================================================
   * DOMAINS  (#/domains)
   * =================================================================== */
  Views.domainsList = async function (container, params, query) {
    UI.clear(container);
    if (!Store.can('gateway.view')) return Views.accessDenied(container, 'gateway.view');
    if (Views.consumeNewFlag(query)) { domainFormModal(query.host ? { hostId: query.host } : null, () => Views.domainsList(container, params, query)); return; }
    Views.setHeader({
      title: 'Payment domains',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Domains' }],
      actions: [
        UI.backLink('#/hosts', 'Payment hosts'),
        Store.can('gateway.manage') ? UI.button({
          label: 'New domain', icon: 'plus', variant: 'primary',
          onClick: () => domainFormModal(query.host ? { hostId: query.host } : null, () => Views.domainsList(container, params, query))
        }) : null
      ].filter(Boolean)
    });

    const hosts = Store.list('paymentHosts');
    const search = UI.input({ type: 'search', value: query.q || '', placeholder: 'Domain…' });
    const hostSel = UI.select({
      name: 'hostFilter',
      options: [{ value: '', label: 'All hosts' }].concat(hosts.map(x => ({ value: x.id, label: x.name })))
    });
    hostSel.value = query.host || '';
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);
    let term = query.q || '', hostId = query.host || '', debounce = null;
    search.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => { term = search.value.trim(); load(); }, 300); });
    hostSel.addEventListener('change', () => { hostId = hostSel.value; load(); });

    async function load() {
      UI.clear(bar);
      bar.appendChild(Views.filterBar([
        Views.filterField('Search domain', search),
        Views.filterField('Host', hostSel)
      ]));
      await Views.asyncRender(box, () => API.listPaymentDomains(hostId ? { hostId } : {}), rows => {
        if (term) rows = rows.filter(d => d.domain.indexOf(term.toLowerCase()) !== -1);
        box.appendChild(UI.statRow([
          UI.statCard({ label: 'Domains', value: String(rows.length), hint: hostId ? 'Filtered by host' : 'Across all hosts' }),
          UI.statCard({ label: 'Verified', value: String(rows.filter(d => d.status === 'Verified').length), tone: 'green' }),
          UI.statCard({ label: 'Pending', value: String(rows.filter(d => d.status !== 'Verified').length), tone: rows.some(d => d.status !== 'Verified') ? 'amber' : 'green' })
        ]));
        box.appendChild(UI.table({
          caption: 'Payment domains', rows, pageSize: 15,
          emptyTitle: 'No domains found',
          columns: [
            { key: 'domain', label: 'Domain', sortValue: d => d.domain, render: d => h('span', { class: 'mono', text: d.domain }) },
            {
              key: 'host', label: 'Host', sortValue: d => Store.paymentHostName(d.hostId),
              render: d => h('a', { class: 'link', href: '#/hosts/' + d.hostId, text: Store.paymentHostName(d.hostId) })
            },
            { key: 'purpose', label: 'Purpose', sortValue: d => d.purpose, render: d => d.purpose },
            { key: 'status', label: 'Status', sortValue: d => d.status, render: d => UI.badge(d.status) },
            { key: 'addedISO', label: 'Added', sortValue: d => d.addedISO, render: d => UI.fmtDate(d.addedISO) },
            { key: 'checked', label: 'Last checked', render: d => d.lastCheckedISO ? UI.fmtDate(d.lastCheckedISO) : '—' },
            { key: 'actions', label: 'Actions', align: 'right', sortable: false, render: d => domainRowActions(d, load) }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('payment-domains.csv',
          ['Domain', 'Host', 'Purpose', 'Status', 'Added', 'Last checked'],
          rows.map(d => [d.domain, Store.paymentHostName(d.hostId), d.purpose, d.status, d.addedISO, d.lastCheckedISO || '']))));
      });
    }
    await load();
  };

  /* =====================================================================
   * PAYMENT HISTORY  (#/payments)
   * =================================================================== */
  Views.paymentsHistory = async function (container, params, query) {
    UI.clear(container);
    if (!Store.can('gateway.view')) return Views.accessDenied(container, 'gateway.view');
    if (Views.consumeNewFlag(query)) {
      if (Store.can('payment.record')) recordPaymentModal(() => Views.paymentsHistory(container, params, query));
      return;
    }
    Views.setHeader({
      title: 'Payment history',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Payment history' }],
      actions: [
        UI.backLink('#/hosts', 'Payment hosts'),
        Store.can('payment.record') ? UI.button({
          label: 'Record payment', icon: 'plus', variant: 'primary',
          onClick: () => recordPaymentModal(() => Views.paymentsHistory(container, params, query))
        }) : null
      ].filter(Boolean)
    });

    const hosts = Store.list('paymentHosts');
    const vocab = Store.gatewayVocab();
    const search = UI.input({ type: 'search', value: query.q || '', placeholder: 'Reference or payer…' });
    const hostSel = UI.select({ name: 'hostFilter', options: [{ value: '', label: 'All hosts' }].concat(hosts.map(x => ({ value: x.id, label: x.name }))) });
    const statusSel = UI.select({ name: 'statusFilter', options: [{ value: '', label: 'All statuses' }].concat(vocab.statuses.map(x => ({ value: x, label: x }))) });
    const methodSel = UI.select({ name: 'methodFilter', options: [{ value: '', label: 'All methods' }].concat(vocab.methods.map(x => ({ value: x, label: x }))) });
    const fromIn = UI.input({ type: 'date', name: 'from', value: query.from || '' });
    const toIn = UI.input({ type: 'date', name: 'to', value: query.to || '' });
    hostSel.value = query.host || '';
    statusSel.value = query.status || '';
    methodSel.value = query.method || '';

    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);
    const filters = { q: query.q || '', hostId: query.host || '', status: query.status || '', method: query.method || '', from: query.from || '', to: query.to || '' };
    let debounce = null;
    const refresh = () => {
      filters.q = search.value.trim();
      filters.hostId = hostSel.value;
      filters.status = statusSel.value;
      filters.method = methodSel.value;
      filters.from = fromIn.value;
      filters.to = toIn.value;
      clearTimeout(debounce);
      debounce = setTimeout(load, 250);
    };
    search.addEventListener('input', refresh);
    [hostSel, statusSel, methodSel, fromIn, toIn].forEach(el => el.addEventListener('change', refresh));

    async function load() {
      UI.clear(bar);
      bar.appendChild(Views.filterBar([
        Views.filterField('Reference / payer', search),
        Views.filterField('Host', hostSel),
        Views.filterField('Status', statusSel),
        Views.filterField('Method', methodSel),
        Views.filterField('From', fromIn),
        Views.filterField('To', toIn)
      ]));
      await Views.asyncRender(box, () => API.listGatewayPayments(filters), rows => {
        const succ = rows.filter(p => p.status === 'Success');
        box.appendChild(UI.statRow([
          UI.statCard({ label: 'Successful volume', value: UI.fmtMoney(succ.reduce((s, p) => s + p.amountKobo, 0)), tone: 'green', hint: succ.length + ' successful' }),
          UI.statCard({ label: 'Gateway fees', value: UI.fmtMoney(succ.reduce((s, p) => s + p.feeKobo, 0)), tone: 'amber', hint: 'On successful transactions' }),
          UI.statCard({ label: 'Net settled', value: UI.fmtMoney(succ.reduce((s, p) => s + (p.amountKobo - p.feeKobo), 0)), tone: 'blue', hint: 'Volume − fees' }),
          UI.statCard({ label: 'Transactions', value: String(rows.length), hint: rows.filter(p => p.status === 'Failed').length + ' failed · ' + rows.filter(p => p.status === 'Pending').length + ' pending' })
        ]));
        box.appendChild(UI.table({
          caption: 'Gateway payment history', rows, pageSize: 15,
          emptyTitle: 'No payments match these filters',
          columns: [
            { key: 'reference', label: 'Reference', sortValue: p => p.reference, render: p => h('span', { class: 'mono small', text: p.reference }) },
            { key: 'paidISO', label: 'Date', sortValue: p => p.paidISO, render: p => UI.fmtDateTime(p.paidISO) },
            { key: 'payerName', label: 'Payer', sortValue: p => p.payerName, render: p => p.payerName },
            {
              key: 'host', label: 'Host', sortValue: p => Store.paymentHostName(p.hostId),
              render: p => h('a', { class: 'link', href: '#/hosts/' + p.hostId, text: Store.paymentHostName(p.hostId) })
            },
            {
              key: 'domain', label: 'Domain',
              render: p => p.domainId ? h('span', { class: 'mono small', text: (Store.find('paymentDomains', p.domainId) || {}).domain || '—' }) : '—'
            },
            { key: 'method', label: 'Method', render: p => p.method },
            { key: 'amountKobo', label: 'Amount', align: 'right', sortValue: p => p.amountKobo, render: p => UI.fmtMoney(p.amountKobo) },
            { key: 'feeKobo', label: 'Fee', align: 'right', sortValue: p => p.feeKobo, render: p => UI.fmtMoney(p.feeKobo) },
            { key: 'status', label: 'Status', sortValue: p => p.status, render: p => UI.badge(p.status) },
            {
              key: 'actions', label: '', align: 'right', sortable: false,
              render: p => UI.button({ label: 'Open', size: 'sm', variant: 'ghost', onClick: () => paymentDetailModal(p) })
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('gateway-payments.csv',
          ['Reference', 'Date', 'Payer', 'Host', 'Domain', 'Method', 'Amount (NGN)', 'Fee (NGN)', 'Net (NGN)', 'Status', 'Invoice'],
          rows.map(p => [p.reference, p.paidISO, p.payerName, Store.paymentHostName(p.hostId),
            p.domainId ? (Store.find('paymentDomains', p.domainId) || {}).domain || '' : '',
            p.method, Money.plain(p.amountKobo), Money.plain(p.feeKobo),
            Money.plain(p.amountKobo - p.feeKobo), p.status,
            p.invoiceId ? (Store.find('invoices', p.invoiceId) || {}).number || p.invoiceId : '']))));
      });
    }
    await load();
  };

  /* --------------------------- modals --------------------------------- */
  function hostFormModal(existing, onSaved) {
    const vocab = Store.gatewayVocab();
    const body = h('div', { class: 'form' },
      UI.formAlert('Hosts are payment providers (gateways). Deactivate instead of deleting — history must stay intact.', 'warning'),
      h('div', { class: 'form__row' },
        UI.field('Provider name', UI.input({ name: 'name', required: true, value: existing ? existing.name : '', placeholder: 'e.g. Paystack' }), { required: true }),
        UI.field('Code', UI.input({ name: 'code', required: true, value: existing ? existing.code : '', placeholder: 'e.g. PAYSTACK' }), { required: true, help: 'Short unique code.' })),
      h('div', { class: 'form__row' },
        UI.field('Mode', UI.select({
          name: 'mode', required: true, value: existing ? existing.mode : 'live',
          options: vocab.modes.map(m => ({ value: m, label: m === 'live' ? 'Live' : 'Test' }))
        }), { required: true }),
        UI.field('Status', UI.select({
          name: 'status', required: true, value: existing ? existing.status : 'Active',
          options: ['Active', 'Inactive'].map(x => ({ value: x, label: x }))
        }), { required: true })),
      UI.field('Merchant reference', UI.input({ name: 'merchantRef', value: existing ? existing.merchantRef : '', placeholder: 'e.g. MCH-…' })),
      UI.field('Notes', UI.textarea({ name: 'notes', rows: 2, value: existing ? existing.notes : '' })));

    UI.modal({
      title: existing ? 'Edit host — ' + existing.name : 'New payment host', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: existing ? 'Save host' : 'Create host', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.savePaymentHost({
              id: existing ? existing.id : undefined,
              name: body.querySelector('[name=name]').value,
              code: body.querySelector('[name=code]').value,
              mode: body.querySelector('[name=mode]').value,
              status: body.querySelector('[name=status]').value,
              merchantRef: body.querySelector('[name=merchantRef]').value,
              notes: body.querySelector('[name=notes]').value
            });
            UI.toast(existing ? 'Host updated.' : 'Host created.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  function domainFormModal(existing, onSaved) {
    const vocab = Store.gatewayVocab();
    const hosts = Store.list('paymentHosts');
    const preset = existing && existing.hostId ? existing.hostId : (hosts[0] || {}).id;
    const isEdit = !!(existing && existing.id);
    const body = h('div', { class: 'form' },
      UI.field('Payment host', UI.select({
        name: 'hostId', required: true, value: preset,
        options: hosts.map(x => ({ value: x.id, label: x.name }))
      }), { required: true }),
      UI.field('Domain', UI.input({
        name: 'domain', required: true, value: isEdit ? existing.domain : '',
        placeholder: 'e.g. pay.example.com'
      }), { required: true, help: 'Callback/checkout domain as registered with the host.' }),
      h('div', { class: 'form__row' },
        UI.field('Purpose', UI.select({
          name: 'purpose', required: true, value: isEdit ? existing.purpose : vocab.purposes[0],
          options: vocab.purposes.map(x => ({ value: x, label: x }))
        }), { required: true }),
        UI.field('Status', UI.select({
          name: 'status', required: true, value: isEdit ? existing.status : 'Pending',
          options: [{ value: 'Pending', label: 'Pending' }, { value: 'Verified', label: 'Verified' }]
        }), { required: true })));

    UI.modal({
      title: isEdit ? 'Edit domain — ' + existing.domain : 'New domain', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: isEdit ? 'Save domain' : 'Add domain', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.savePaymentDomain({
              id: isEdit ? existing.id : undefined,
              hostId: body.querySelector('[name=hostId]').value,
              domain: body.querySelector('[name=domain]').value,
              purpose: body.querySelector('[name=purpose]').value,
              status: body.querySelector('[name=status]').value
            });
            UI.toast(isEdit ? 'Domain updated.' : 'Domain added.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  function recordPaymentModal(onSaved) {
    const vocab = Store.gatewayVocab();
    const hosts = Store.list('paymentHosts');
    const hostSel = UI.select({
      name: 'hostId', required: true, value: (hosts[0] || {}).id || '',
      options: hosts.map(x => ({ value: x.id, label: x.name }))
    });
    const domainSel = UI.select({ name: 'domainId', options: [{ value: '', label: 'None — unattributed' }] });
    const invoiceSel = UI.select({
      name: 'invoiceId',
      options: [{ value: '', label: 'None' }].concat(Store.list('invoices').map(i => ({
        value: i.id, label: i.number + ' — ' + Store.customerName(i.customerId)
      })))
    });
    const fillDomains = () => {
      const prev = domainSel.value;
      UI.clear(domainSel);
      domainSel.appendChild(h('option', { value: '', text: 'None — unattributed' }));
      Store.list('paymentDomains').filter(d => d.hostId === hostSel.value)
        .forEach(d => domainSel.appendChild(h('option', { value: d.id, text: d.domain + ' (' + d.purpose + ')' })));
      if (Array.from(domainSel.options).some(o => o.value === prev)) domainSel.value = prev;
    };
    fillDomains();
    hostSel.addEventListener('change', fillDomains);

    const now = Store.nowISO();
    const body = h('div', { class: 'form' },
      UI.formAlert('Records a transaction from a payment host. Net = amount − fee (stored derived). Invoice payments stay on the invoice itself.', 'warning'),
      h('div', { class: 'form__row' },
        UI.field('Payment host', hostSel, { required: true }),
        UI.field('Domain', domainSel, { help: 'Which registered domain the payment came through.' })),
      h('div', { class: 'form__row' },
        UI.field('Gateway reference', UI.input({ name: 'reference', required: true, placeholder: 'e.g. PSK-261210101010' }), { required: true, help: 'Must be unique.' }),
        UI.field('Payer', UI.input({ name: 'payerName', required: true, placeholder: 'Who paid' }), { required: true })),
      h('div', { class: 'form__row' },
        UI.field('Amount (₦)', UI.input({ name: 'amount', type: 'number', min: '0.01', step: '0.01', required: true }), { required: true }),
        UI.field('Fee (₦)', UI.input({ name: 'fee', type: 'number', min: '0', step: '0.01', required: true, value: '0' }), { required: true, help: 'Gateway fee — must be less than the amount.' })),
      h('div', { class: 'form__row' },
        UI.field('Method', UI.select({ name: 'method', required: true, options: vocab.methods.map(x => ({ value: x, label: x })) }), { required: true }),
        UI.field('Status', UI.select({ name: 'status', required: true, options: vocab.statuses.map(x => ({ value: x, label: x })) }), { required: true })),
      h('div', { class: 'form__row' },
        UI.field('Paid at', UI.input({ name: 'paidISO', type: 'datetime-local', required: true, value: now.slice(0, 16) }), { required: true }),
        UI.field('Linked invoice (optional)', invoiceSel, { help: 'Display link only — invoice totals are not changed here.' })));

    UI.modal({
      title: 'Record gateway payment', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Record payment', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            const paid = body.querySelector('[name=paidISO]').value;
            await API.createGatewayPayment({
              hostId: hostSel.value,
              domainId: domainSel.value || null,
              reference: body.querySelector('[name=reference]').value,
              payerName: body.querySelector('[name=payerName]').value,
              invoiceId: invoiceSel.value || null,
              amountKobo: Math.round((parseFloat(body.querySelector('[name=amount]').value) || 0) * 100),
              feeKobo: Math.round((parseFloat(body.querySelector('[name=fee]').value) || 0) * 100),
              method: body.querySelector('[name=method]').value,
              status: body.querySelector('[name=status]').value,
              paidISO: paid.length === 16 ? paid + ':00' : paid
            });
            UI.toast('Payment recorded.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  function paymentDetailModal(p) {
    const dom = p.domainId ? Store.find('paymentDomains', p.domainId) : null;
    const inv = p.invoiceId ? Store.find('invoices', p.invoiceId) : null;
    UI.modal({
      title: 'Payment — ' + p.reference,
      body: h('div', {},
        h('dl', { class: 'kv-grid' },
          UI.kv('Status', UI.badge(p.status)),
          UI.kv('Reference', h('span', { class: 'mono', text: p.reference })),
          UI.kv('Payer', p.payerName),
          UI.kv('Host', h('a', { class: 'link', href: '#/hosts/' + p.hostId, text: Store.paymentHostName(p.hostId) })),
          UI.kv('Domain', dom ? h('span', { class: 'mono', text: dom.domain }) : '—'),
          UI.kv('Method', p.method),
          UI.kv('Amount', UI.fmtMoney(p.amountKobo)),
          UI.kv('Fee', UI.fmtMoney(p.feeKobo)),
          UI.kv('Net', h('strong', { text: UI.fmtMoney(p.amountKobo - p.feeKobo) })),
          UI.kv('Paid at', UI.fmtDateTime(p.paidISO)),
          UI.kv('Invoice', inv
            ? h('a', { class: 'link', href: '#/invoices/' + inv.id, text: inv.number })
            : '—'),
          UI.kv('Record ID', h('span', { class: 'mono small', text: p.id }))),
        h('p', { class: 'muted small', text: 'Net = amount − fee. This is gateway history — it does not change invoice totals.' })),
      actions: [{ label: 'Close', variant: 'secondary' }]
    });
  }

  Views.hostFormModal = hostFormModal;
  Views.domainFormModal = domainFormModal;
  Views.recordPaymentModal = recordPaymentModal;

})(window.Views);
