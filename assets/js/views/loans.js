/*
 * loans.js — Debt & loan management: driver loans (principal → repayments →
 * derived outstanding), repayment recording, and driver debt/credit positions
 * from the ledger. Simple model: no due dates, no editable balance field.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * LOANS LIST  (#/loans) — overview + loan book + driver debt positions
   * =================================================================== */
  Views.loansList = async function (container, params, query) {
    if (!Store.can('debt.view')) return Views.accessDenied(container, 'debt.view');
    if (Views.consumeNewFlag(query)) { window.location.hash = '#/loans/new'; return; }

    const driverFilter = query.driver || '';
    const driverFiltered = driverFilter ? Store.find('drivers', driverFilter) : null;
    Views.setHeader({
      title: 'Loans & debts',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Loans & debts' }],
      actions: [
        UI.backLink('#/ledger', 'Driver ledger'),
        Store.can('debt.create') ? UI.linkButton({ label: 'New loan', href: '#/loans/new', icon: 'plus', variant: 'primary' }) : null
      ].filter(Boolean)
    });

    const input = UI.input({ type: 'search', value: query.q || '', placeholder: 'Driver or purpose…' });
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);
    let term = query.q || '', debounce = null;
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => { term = input.value.trim(); load(); }, 300);
    });

    async function load() {
      UI.clear(bar);
      const fields = [Views.filterField('Search loans', input)];
      bar.appendChild(Views.filterBar(fields));
      if (driverFiltered) {
        bar.appendChild(h('p', { class: 'perm-note' },
          h('span', { text: 'Filtered to ' + driverFiltered.name + ' (' + driverFiltered.code + ') — ' }),
          h('a', { class: 'link', href: '#/loans', text: 'clear filter' })));
      }

      await Views.asyncRender(box, async () => {
        let rows = await API.listLoans({});
        if (driverFilter) rows = rows.filter(l => l.driverId === driverFilter);
        if (term) {
          const t = term.toLowerCase();
          rows = rows.filter(l =>
            (l.purpose + ' ' + Store.driverName(l.driverId) + ' ' + l.id).toLowerCase().indexOf(t) !== -1);
        }
        /* driver debt/credit positions — the ledger side of “debts” */
        let debtRows = Store.list('drivers')
          .filter(d => !Store.isDriverRole() || d.id === Store.scopedDriverId())
          .map(d => ({ d, lg: Store.ledgerFor(d.id) }))
          .filter(r => r.lg.closingKobo !== 0)
          .sort((a, b) => Math.abs(b.lg.closingKobo) - Math.abs(a.lg.closingKobo));
        return { rows, debtRows };
      }, ({ rows, debtRows }) => {
        const paid = rows.reduce((s, l) => s + Store.loanMath(l).paidKobo, 0);
        const outstanding = rows.reduce((s, l) => s + Store.loanMath(l).outstandingKobo, 0);
        const active = rows.filter(l => Store.loanMath(l).status === 'Active').length;

        box.appendChild(UI.statRow([
          UI.statCard({ label: 'Active loans', value: String(active), tone: active ? 'amber' : undefined }),
          UI.statCard({ label: 'Principal outstanding', value: UI.fmtMoney(outstanding), tone: outstanding ? 'red' : 'green', hint: 'Principal − repayments' }),
          UI.statCard({ label: 'Repayments collected', value: UI.fmtMoney(paid), tone: 'green' }),
          UI.statCard({
            label: 'Drivers with ledger debt', value: String(debtRows.filter(r => r.lg.closingKobo < 0).length), tone: 'red',
            hint: 'Owed BY driver (from ledger)'
          })
        ]));

        box.appendChild(UI.table({
          caption: 'Driver loans', rows, pageSize: 15,
          emptyTitle: 'No loans found',
          columns: [
            {
              key: 'id', label: 'Loan', sortValue: l => l.id,
              render: l => h('a', { class: 'link', href: '#/loans/' + l.id, text: l.id })
            },
            {
              key: 'driver', label: 'Driver', sortValue: l => Store.driverName(l.driverId),
              render: l => h('a', { class: 'link', href: '#/ledger/' + l.driverId, text: Store.driverName(l.driverId) })
            },
            { key: 'purpose', label: 'Purpose', sortValue: l => l.purpose, render: l => l.purpose },
            { key: 'disbursedISO', label: 'Disbursed', sortValue: l => l.disbursedISO, render: l => UI.fmtDate(l.disbursedISO) },
            { key: 'principalKobo', label: 'Principal', align: 'right', sortValue: l => l.principalKobo, render: l => UI.fmtMoney(l.principalKobo) },
            {
              key: 'paid', label: 'Repaid', align: 'right',
              sortValue: l => Store.loanMath(l).paidKobo,
              render: l => UI.fmtMoney(Store.loanMath(l).paidKobo)
            },
            {
              key: 'outstanding', label: 'Outstanding', align: 'right',
              sortValue: l => Store.loanMath(l).outstandingKobo,
              render: l => UI.fmtMoney(Store.loanMath(l).outstandingKobo)
            },
            {
              key: 'status', label: 'Status', sortValue: l => Store.loanMath(l).status,
              render: l => {
                return UI.badge(Store.loanMath(l).status);
              }
            },
            {
              key: 'actions', label: 'Actions', align: 'right', sortable: false,
              render: l => UI.linkButton({ label: 'Open', href: '#/loans/' + l.id, size: 'sm', variant: 'ghost' })
            }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('loans.csv',
          ['Loan', 'Driver', 'Purpose', 'Disbursed', 'Principal (NGN)', 'Repaid (NGN)', 'Outstanding (NGN)', 'Status'],
          rows.map(l => {
            const m = Store.loanMath(l);
            return [l.id, Store.driverName(l.driverId), l.purpose, l.disbursedISO,
              Money.plain(l.principalKobo), Money.plain(m.paidKobo), Money.plain(m.outstandingKobo), m.status];
          }))));

        box.appendChild(UI.card({
          title: 'Driver debt positions (ledger)',
          subtitle: 'Balances are derived from ledger transactions — positive = owed TO driver, negative = owed BY driver.',
          body: debtRows.length ? UI.table({
            caption: 'Driver debt and credit positions', rows: debtRows, pageSize: 10,
            columns: [
              { key: 'code', label: 'Code', sortValue: r => r.d.code, render: r => r.d.code },
              {
                key: 'name', label: 'Driver', sortValue: r => r.d.name,
                render: r => h('a', { class: 'link', href: '#/ledger/' + r.d.id, text: r.d.name })
              },
              {
                key: 'balance', label: 'Ledger balance', align: 'right', sortValue: r => r.lg.closingKobo,
                render: r => h('span', {
                  class: 'badge badge--' + (r.lg.closingKobo < 0 ? 'red' : 'blue'),
                  text: UI.fmtMoney(r.lg.closingKobo)
                })
              },
              {
                key: 'dir', label: 'Position',
                render: r => r.lg.closingKobo < 0 ? 'Owed BY driver' : 'Owed TO driver'
              },
              {
                key: 'actions', label: 'Actions', align: 'right', sortable: false,
                render: r => h('span', { class: 'row-actions' },
                  UI.linkButton({ label: 'Ledger', href: '#/ledger/' + r.d.id, size: 'sm', variant: 'ghost' }),
                  Store.can('debt.view') ? UI.linkButton({ label: 'Statement', href: '#/drivers/' + r.d.id + '/statement', size: 'sm', variant: 'ghost' }) : null)
              }
            ]
          }) : UI.emptyState('No outstanding positions', 'Every driver ledger balance is settled at zero.')
        }));
      });
    }
    await load();
  };

  /* =====================================================================
   * LOAN DETAIL  (#/loans/:id)
   * =================================================================== */
  Views.loanDetail = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    if (!Store.can('debt.view')) return Views.accessDenied(container, 'debt.view');
    const sync = Store.find('loans', params.id);
    if (!sync) { container.appendChild(UI.errorState('Loan not found.')); return; }
    const driver = Store.find('drivers', sync.driverId);

    Views.setHeader({
      title: 'Loan — ' + (driver ? driver.name : sync.driverId),
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Loans & debts', href: '#/loans' }, { label: sync.id }],
      actions: [
        UI.backLink('#/loans', 'All loans'),
        driver ? UI.linkButton({ label: 'Driver ledger', href: '#/ledger/' + driver.id, icon: 'ledger' }) : null,
        Store.can('debt.settle') && Store.loanMath(sync).outstandingKobo > 0
          ? UI.button({ label: 'Record repayment', icon: 'money', variant: 'primary', onClick: () => repaymentModal(sync, () => Views.loanDetail(container, params, query)) })
          : null
      ].filter(Boolean)
    });

    await Views.asyncRender(container, () => API.getLoan(params.id), loan => {
      const m = Store.loanMath(loan);
      container.appendChild(h('p', { class: 'perm-note' }, UI.icon('roles', 15),
        h('span', { text: 'Outstanding is calculated as principal minus repayments — there is no editable balance field.' })));
      container.appendChild(UI.statRow([
        UI.statCard({ label: 'Principal', value: UI.fmtMoney(loan.principalKobo) }),
        UI.statCard({ label: 'Repaid', value: UI.fmtMoney(m.paidKobo), tone: 'green', hint: loan.repayments.length + ' repayment(s)' }),
        UI.statCard({ label: 'Outstanding', value: UI.fmtMoney(m.outstandingKobo), tone: m.outstandingKobo > 0 ? 'red' : 'green', hint: 'Principal − repayments' }),
        UI.statCard({ label: 'Status', value: m.status, tone: m.status === 'Repaid' ? 'green' : 'amber' })
      ]));

      container.appendChild(UI.card({
        title: 'Loan details',
        body: h('dl', { class: 'kv-grid' },
          UI.kv('Loan ID', h('span', { class: 'mono', text: loan.id })),
          UI.kv('Driver', driver
            ? h('a', { class: 'link', href: '#/drivers/' + driver.id, text: driver.name + ' (' + driver.code + ')' })
            : loan.driverId),
          UI.kv('Disbursed', UI.fmtDate(loan.disbursedISO)),
          UI.kv('Purpose', loan.purpose || '—'),
          UI.kv('Note', loan.note || '—'),
          UI.kv('Ledger balance', driver
            ? h('a', { class: 'link', href: '#/ledger/' + driver.id, text: UI.fmtMoney(Store.ledgerFor(driver.id).closingKobo) })
            : '—'))
      }));

      container.appendChild(UI.card({
        title: 'Repayments',
        subtitle: 'Each repayment reduces the outstanding balance.',
        body: loan.repayments.length ? UI.table({
          caption: 'Repayments for ' + loan.id, rows: loan.repayments.slice().reverse(),
          columns: [
            { key: 'dateISO', label: 'Date', sortValue: r => r.dateISO, render: r => UI.fmtDate(r.dateISO) },
            { key: 'method', label: 'Method', render: r => r.method },
            { key: 'ref', label: 'Reference', render: r => h('span', { class: 'mono small', text: r.ref }) },
            { key: 'note', label: 'Note', render: r => r.note || '—' },
            { key: 'amountKobo', label: 'Amount', align: 'right', render: r => h('strong', { text: UI.fmtMoney(r.amountKobo) }) }
          ]
        }) : UI.emptyState('No repayments yet', 'The full principal of ' + UI.fmtMoney(loan.principalKobo) + ' is still outstanding.')
      }));

      container.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('loan-' + loan.id + '.csv',
        ['Date', 'Method', 'Reference', 'Note', 'Amount (NGN)'],
        loan.repayments.map(r => [r.dateISO, r.method, r.ref, r.note, Money.plain(r.amountKobo)]))));
    });
  };

  /* =====================================================================
   * NEW LOAN  (#/loans/new)
   * =================================================================== */
  Views.loanForm = async function (container, params, query) {
    if (!Store.can('debt.create')) return Views.accessDenied(container, 'debt.create');
    Views.setHeader({
      title: 'New loan',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Loans & debts', href: '#/loans' }, { label: 'New' }],
      actions: [UI.backLink('#/loans', 'All loans')]
    });
    UI.clear(container);

    const driverSel = UI.select({
      name: 'driverId', required: true,
      options: [{ value: '', label: 'Choose a driver…' }]
        .concat(Store.list('drivers').slice().sort((a, b) => a.name.localeCompare(b.name))
          .map(d => ({ value: d.id, label: d.code + ' — ' + d.name })))
    });
    const principal = UI.input({ name: 'principal', type: 'number', min: '0.01', step: '0.01', required: true, placeholder: '0.00' });
    const disbursed = UI.input({ name: 'disbursedISO', type: 'date', value: Store.todayISO(), required: true });
    const purpose = UI.input({ name: 'purpose', required: true, placeholder: 'e.g. School fees support' });
    const note = UI.textarea({ name: 'note', rows: 2, placeholder: 'Optional approval note' });
    const alertBox = h('div');
    const form = h('div', { class: 'form' },
      alertBox,
      h('div', { class: 'form__row' },
        UI.field('Driver', driverSel, { required: true }),
        UI.field('Principal (₦)', principal, { required: true, help: 'All money is stored as integer kobo.' })),
      h('div', { class: 'form__row' },
        UI.field('Disbursed on', disbursed, { required: true }),
          UI.field('Purpose', purpose, { required: true, help: 'Why the loan was given — required.' })),
      UI.field('Note', note, { help: 'Optional approval context.' }));

    container.appendChild(UI.card({ title: 'Loan details', subtitle: 'Outstanding is always derived: principal minus repayments.', body: form }));
    container.appendChild(h('div', { class: 'form__actions' },
      UI.button({
        label: 'Create loan', variant: 'primary', icon: 'check', onClick: async () => {
          UI.clear(alertBox);
          if (!UI.validate(form)) return;
          try {
            const rec = await API.createLoan({
              driverId: driverSel.value,
              principalKobo: Math.round((parseFloat(principal.value) || 0) * 100),
              disbursedISO: disbursed.value,
              purpose: purpose.value,
              note: note.value
            });
            UI.toast('Loan ' + rec.id + ' created.');
            window.location.hash = '#/loans/' + rec.id;
          } catch (e) { alertBox.prepend(UI.formAlert(e.message)); }
        }
      }),
      UI.linkButton({ label: 'Cancel', href: '#/loans', variant: 'ghost' })));
  };

  /* ------------------------ repayment modal -------------------------- */
  function repaymentModal(loan, onSaved) {
    const m = Store.loanMath(loan);
    const body = h('div', { class: 'form' },
      UI.formAlert('A repayment reduces the outstanding balance (principal − repayments) and is recorded with your user, date and reference.', 'warning'),
      h('div', { class: 'form__row' },
        UI.field('Amount (₦)', UI.input({
          name: 'amount', type: 'number', min: '0.01', step: '0.01', required: true,
          value: (m.outstandingKobo / 100).toFixed(2)
        }), { required: true, help: 'Outstanding: ' + UI.fmtMoney(m.outstandingKobo) }),
        UI.field('Date', UI.input({ name: 'dateISO', type: 'date', value: Store.todayISO(), required: true }), { required: true })),
      h('div', { class: 'form__row' },
        UI.field('Method', UI.select({
          name: 'method', options: [
            { value: 'Cash', label: 'Cash' },
            { value: 'Salary deduction', label: 'Salary deduction' },
            { value: 'Bank transfer', label: 'Bank transfer' },
            { value: 'Other', label: 'Other' }
          ]
        })),
        UI.field('Reference', UI.input({ name: 'ref', placeholder: 'e.g. receipt number' }))),
      UI.field('Note', UI.textarea({ name: 'note', rows: 2, placeholder: 'Optional' })));

    UI.modal({
      title: 'Record repayment — ' + loan.id, body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: 'Record repayment', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.recordLoanRepayment({
              loanId: loan.id,
              amountKobo: Math.round((parseFloat(body.querySelector('[name=amount]').value) || 0) * 100),
              dateISO: body.querySelector('[name=dateISO]').value,
              method: body.querySelector('[name=method]').value,
              ref: body.querySelector('[name=ref]').value,
              note: body.querySelector('[name=note]').value
            });
            UI.toast('Repayment recorded.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  Views.repaymentModal = repaymentModal;

})(window.Views);
