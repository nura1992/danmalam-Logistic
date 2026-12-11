/*
 * admin.js — Access restricted screen, users, roles & permissions,
 * settings (company, VAT, statuses, expense categories, demo controls)
 * and the audit log.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  /* =====================================================================
   * ACCESS RESTRICTED
   * =================================================================== */
  Views.accessDenied = function (container, permission) {
    Views.setHeader({
      title: 'Access restricted',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Access restricted' }]
    });
    UI.clear(container);
    container.appendChild(h('div', { class: 'denied', attrs: { role: 'alert' } },
      UI.icon('roles', 40),
      h('h2', { text: 'Access restricted' }),
      h('p', {},
        'Your current demo role (', h('strong', { text: Store.currentRole().name }), ') does not have ',
        h('code', { text: permission || 'the required permission' }), '.'),
      h('p', { class: 'muted', text: 'Use the demo role switcher in the top bar to preview a different role. Frontend checks shape the demo interface only — the PHP backend must enforce every rule server-side.' }),
      h('div', { class: 'denied__actions' },
        UI.linkButton({ label: 'Go to dashboard', href: '#/dashboard', variant: 'primary' }),
        UI.button({ label: 'Back', variant: 'ghost', onClick: () => { if (history.length > 1) history.back(); else location.hash = '#/dashboard'; } }))));
    return null;
  };

  /* =====================================================================
   * USERS
   * =================================================================== */
  Views.usersList = async function (container, params) {
    if (!Store.can('users.manage')) return Views.accessDenied(container, 'users.manage');
    Views.setHeader({
      title: 'Users', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Administration' }, { label: 'Users' }],
      actions: [UI.button({ label: 'New user', icon: 'plus', variant: 'primary', onClick: () => userModal(null, () => Views.usersList(container, params)) })]
    });
    await Views.asyncRender(container, async () => Store.list('users'), users => {
      container.appendChild(UI.permissionsNote());
      container.appendChild(UI.table({
        caption: 'Users', rows: users, pageSize: 15,
        columns: [
          { key: 'name', label: 'Name', render: u => u.name },
          { key: 'email', label: 'Email', render: u => u.email },
          { key: 'role', label: 'Role', sortValue: u => (Store.find('roles', u.role) || {}).name || u.role, render: u => (Store.find('roles', u.role) || {}).name || u.role },
          { key: 'status', label: 'Status', render: u => UI.badge(u.status) },
          { key: 'lastLoginISO', label: 'Last login', sortValue: u => u.lastLoginISO || '', render: u => u.lastLoginISO ? UI.fmtDateTime(u.lastLoginISO) : 'Never' },
          {
            key: 'actions', label: 'Actions', align: 'right', sortable: false,
            render: u => UI.button({
              label: 'Edit', size: 'sm', variant: 'ghost', icon: 'edit',
              onClick: () => userModal(u, () => Views.usersList(container, params))
            })
          }
        ]
      }));
      container.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('users.csv',
        ['Name', 'Email', 'Role', 'Status', 'Last login'],
        users.map(u => [u.name, u.email, (Store.find('roles', u.role) || {}).name || u.role, u.status, u.lastLoginISO || '']))));
    });
  };

  function userModal(existing, onSaved) {
    const u = existing || {};
    const roles = Store.list('roles') || DEFAULT_ROLES;
    const body = h('div', { class: 'form' },
      h('div', { class: 'form__row' },
        UI.field('Full name', UI.input({ name: 'name', value: u.name || '', required: true }), { required: true }),
        UI.field('Email', UI.input({ name: 'email', type: 'email', value: u.email || '', required: true }), { required: true })),
      h('div', { class: 'form__row' },
        UI.field('Role', UI.select({
          name: 'role', value: u.role || 'dispatcher',
          options: roles.map(r => ({ value: r.key, label: r.name }))
        }), { required: true, help: 'The role determines which demo permissions apply.' }),
        UI.field('Status', UI.select({
          name: 'status', value: u.status || 'Active', options: ['Active', 'Inactive'].map(s => ({ value: s, label: s }))
        }))),
      UI.field('Linked driver (for the Driver role)', UI.select({
        name: 'driverId', value: u.driverId || '',
        options: [{ value: '', label: 'None' }].concat(Store.list('drivers').map(d => ({ value: d.id, label: d.name })))
      })));
    UI.modal({
      title: existing ? 'Edit user' : 'New user', body,
      actions: [{ label: 'Cancel', variant: 'ghost' }, {
        label: existing ? 'Save' : 'Create user', variant: 'primary', keepOpen: true,
        onClick: async ({ close }) => {
          if (!UI.validate(body)) return false;
          try {
            await API.saveUser(Object.assign(existing ? { id: existing.id } : {}, {
              name: body.querySelector('[name=name]').value.trim(),
              email: body.querySelector('[name=email]').value.trim(),
              role: body.querySelector('[name=role]').value,
              status: body.querySelector('[name=status]').value,
              driverId: body.querySelector('[name=driverId]').value || undefined
            }));
            UI.toast(existing ? 'User updated.' : 'User created.');
            close(); if (onSaved) onSaved();
          } catch (e) { body.prepend(UI.formAlert(e.message)); return false; }
        }
      }]
    });
  }

  /* =====================================================================
   * ROLES & PERMISSIONS
   * =================================================================== */
  Views.rolesScreen = async function (container, params, query) {
    if (!Store.can('roles.manage')) return Views.accessDenied(container, 'roles.manage');
    const selected = query.role || 'admin';
    Views.setHeader({
      title: 'Roles & permissions',
      crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Administration' }, { label: 'Roles & permissions' }]
    });
    await Views.asyncRender(container, async () => Store.list('roles'), roles => {
      container.appendChild(UI.permissionsNote('Demo role definitions. Changes persist to localStorage and immediately affect the role switcher — they still provide no real security.'));
      const nav = h('nav', { class: 'report-nav', attrs: { 'aria-label': 'Roles' } });
      roles.forEach(r => {
        nav.appendChild(h('a', {
          class: 'report-nav__item' + (r.key === selected ? ' is-active' : ''),
          href: '#/admin/roles?role=' + r.key
        }, UI.icon('roles', 16), h('span', { text: r.name })));
      });
      const role = roles.find(r => r.key === selected) || roles[0];
      const main = h('div', { class: 'reports-main' });
      const current = Store.getSession().roleId === role.key;

      const groups = {};
      PERMISSION_CATALOG.forEach(p => {
        if (!groups[p.group]) groups[p.group] = [];
        groups[p.group].push(p);
      });
      const saveBtn = UI.button({
        label: 'Save permissions', variant: 'primary', icon: 'check', disabled: true,
        disabledReason: 'No changes yet.',
        onClick: async () => {
          const checked = Array.prototype.slice.call(main.querySelectorAll('input[type=checkbox]:checked')).map(c => c.value);
          try {
            await API.saveRole(role.key, checked);
            UI.toast('Permissions saved for ' + role.name + '.');
            Views.rolesScreen(container, params, query);
          } catch (e) { UI.toast(e.message, 'error'); }
        }
      });

      main.appendChild(h('section', { class: 'card' },
        h('header', { class: 'card__head' },
          h('div', { class: 'card__titles' },
            h('h2', { class: 'card__title', text: role.name + (current ? ' (active demo role)' : '') }),
            h('p', { class: 'card__subtitle', text: role.description || '' })),
          h('div', { class: 'card__actions' }, saveBtn)),
        h('div', { class: 'card__body perm-grid' },
          Object.keys(groups).map(g => h('div', { class: 'perm-group' },
            h('h3', { class: 'perm-group__title', text: g }),
            groups[g].map(p => {
              const cb = UI.input({ type: 'checkbox', value: p.code });
              cb.checked = (role.permissions || []).indexOf(p.code) !== -1;
              cb.addEventListener('change', () => {
                saveBtn.disabled = false;
                saveBtn.removeAttribute('title');
                saveBtn.querySelector('.btn__label') && (saveBtn.querySelector('.btn__label').textContent = 'Save permissions');
              });
              return h('label', { class: 'perm' }, cb,
                h('span', { class: 'perm__code mono', text: p.code }),
                h('span', { class: 'perm__label', text: p.label }));
            })))),
      ));
      container.appendChild(h('div', { class: 'reports-layout' }, nav, main));
    });
  };

  /* =====================================================================
   * SETTINGS
   * =================================================================== */
  Views.settingsScreen = async function (container, params, query) {
    UI.clear(container); /* re-invoked after mutations must not stack on old DOM */
    if (!Store.can('settings.manage')) return Views.accessDenied(container, 'settings.manage');
    const tab = query.tab || 'company';
    Views.setHeader({
      title: 'Settings', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Administration' }, { label: 'Settings' }]
    });
    container.appendChild(UI.tabs({
      items: [
        { key: 'company', label: 'Company profile' },
        { key: 'vat', label: 'VAT & finance' },
        { key: 'statuses', label: 'Status settings' },
        { key: 'categories', label: 'Expense categories' },
        { key: 'demo', label: 'Demo controls' }
      ],
      active: tab, label: 'Settings sections',
      onChange: k => { location.hash = '#/settings?tab=' + k; }
    }));
    const body = h('div');
    container.appendChild(body);

    const s = Store.settings();
    const d = Store.get();

    if (tab === 'company') {
      const c = d.company;
      const name = UI.input({ name: 'name', value: c.name, required: true });
      const address = UI.input({ name: 'address', value: c.address });
      const contacts = UI.input({ name: 'contacts', value: c.contacts });
      const email = UI.input({ name: 'email', value: c.email, type: 'email' });
      const bankName = UI.input({ value: c.bank.name });
      const bankAcct = UI.input({ value: c.bank.accountName });
      const bankNo = UI.input({ value: c.bank.accountNo });
      body.appendChild(UI.card({
        title: 'Company profile',
        subtitle: 'Used across the interface and on printed documents.',
        body: h('form', { class: 'form', attrs: { novalidate: 'novalidate' } },
          UI.field('Company name', name, { required: true }),
          UI.field('Address', address),
          h('div', { class: 'form__row' },
            UI.field('Contact numbers', contacts),
            UI.field('Email', email)),
          h('fieldset', { class: 'fieldset' }, h('legend', { class: 'fieldset__legend', text: 'Bank details (printed on invoices)' }),
            h('div', { class: 'fieldset__grid' },
              UI.field('Bank', bankName), UI.field('Account name', bankAcct), UI.field('Account number', bankNo))),
          h('div', { class: 'form__actions' }, UI.button({
            label: 'Save company profile', variant: 'primary', icon: 'check',
            onClick: async () => {
              if (!name.value.trim()) { UI.toast('Company name is required.', 'error'); return; }
              await API.saveCompany({
                name: name.value.trim(), address: address.value.trim(), contacts: contacts.value.trim(),
                email: email.value.trim(),
                bank: { name: bankName.value.trim(), accountName: bankAcct.value.trim(), accountNo: bankNo.value.trim() }
              });
              UI.toast('Company profile saved.');
            }
          }))
        )
      }));
    } else if (tab === 'vat') {
      const vat = UI.input({ type: 'number', min: '0', max: '100', step: '0.1', value: s.vatRateBps / 100 });
      const threshold = UI.input({ type: 'number', min: '1', value: s.alertThresholdHours });
      const funds = UI.input({ type: 'number', min: '0', step: '0.01', value: s.fundsReceivedKobo / 100 });
      const prev = UI.input({ type: 'number', step: '0.01', value: s.previousBalanceKobo / 100 });
      const attention = UI.input({ type: 'number', min: '0', step: '0.01', value: s.driverAttentionThresholdKobo / 100 });
      body.appendChild(UI.card({
        title: 'VAT & finance configuration',
        subtitle: 'The VAT rate applies to NEW invoices; issued invoices keep the rate they were created with.',
        body: h('form', { class: 'form', attrs: { novalidate: 'novalidate' } },
          h('div', { class: 'form__row' },
            UI.field('VAT rate (%)', vat, { required: true, help: 'Sample data uses 7.5%. Stored as basis points (750 bps).' }),
            UI.field('Dispatch alert threshold (hours)', threshold, { help: 'Trips waiting longer than this raise an alert on the dispatch board.' })),
          h('div', { class: 'form__row' },
            UI.field('Expense workspace — funds received (₦)', funds),
            UI.field('Expense workspace — previous balance (₦)', prev)),
          UI.field('Driver balance attention threshold (₦)', attention, { help: 'Balances at or above this magnitude are flagged on the dashboard.' }),
          h('div', { class: 'form__actions' }, UI.button({
            label: 'Save configuration', variant: 'primary', icon: 'check',
            onClick: async () => {
              const rate = parseFloat(vat.value);
              if (isNaN(rate) || rate < 0 || rate > 100) { UI.toast('VAT rate must be between 0 and 100.', 'error'); return; }
              await API.saveSettings({
                vatRateBps: Math.round(rate * 100),
                alertThresholdHours: Math.max(1, parseInt(threshold.value, 10) || 12),
                fundsReceivedKobo: Math.round((parseFloat(funds.value) || 0) * 100),
                previousBalanceKobo: Math.round((parseFloat(prev.value) || 0) * 100),
                driverAttentionThresholdKobo: Math.round((parseFloat(attention.value) || 0) * 100)
              });
              UI.toast('Configuration saved.');
            }
          }))
        )
      }));
    } else if (tab === 'statuses') {
      body.appendChild(UI.card({
        title: 'Trip status workflow',
        subtitle: 'Planned → Assigned → … → Completed, plus exception statuses. Status updates always append history events.',
        body: h('div', {},
          h('div', { class: 'status-list' }, Store.tripStatusFlow().map(x => UI.badge(x))),
          h('p', { class: 'muted small', text: 'Exception statuses:' }),
          h('div', { class: 'status-list' }, Store.tripStatusExceptions().map(x => UI.badge(x))))
      }));
      body.appendChild(UI.card({
        title: 'Other status vocabularies',
        body: h('div', {},
          h('p', {}, h('strong', { text: 'Invoices: ' }), SEED.INVOICE_STATUSES.join(', ')),
          h('p', {}, h('strong', { text: 'Waybills: ' }), SEED.WAYBILL_STATUSES.join(', ')),
          h('p', {}, h('strong', { text: 'Manifests: ' }), SEED.MANIFEST_STATUSES.join(', ')),
          h('p', {}, h('strong', { text: 'Expenses: ' }), SEED.EXPENSE_STATUSES.join(', ')),
          h('p', {}, h('strong', { text: 'Advances: ' }), SEED.ADVANCE_STATUSES.join(', ')),
          h('p', { class: 'muted small', text: 'These vocabularies are seeded for the demo; the PHP backend will make them fully configurable.' }))
      }));
      /* add a custom trip status */
      const custom = UI.input({ placeholder: 'e.g. Awaiting Escort' });
      body.appendChild(UI.card({
        title: 'Add a custom trip status',
        body: h('form', { class: 'form', attrs: { novalidate: 'novalidate' } },
          UI.field('Status name', custom, { help: 'Appends to the workflow list used by status forms.' }),
          h('div', { class: 'form__actions' }, UI.button({
            label: 'Add status', variant: 'primary', icon: 'plus',
            onClick: async () => {
              const v = custom.value.trim();
              if (v.length < 3) { UI.toast('Enter a status name (3+ characters).', 'error'); return; }
              const flow = Store.tripStatusFlow().slice();
              if (flow.indexOf(v) !== -1) { UI.toast('That status already exists.', 'error'); return; }
              flow.push(v);
              await API.saveSettings({ tripStatuses: { flow, exceptions: Store.tripStatusExceptions() } });
              UI.toast('Status added.');
              Views.settingsScreen(container, params, query);
            }
          })))
      }));
    } else if (tab === 'categories') {
      const cats = Store.expenseCategories();
      body.appendChild(UI.card({
        title: 'Expense categories',
        subtitle: '“Kudin Abinci” maps to Meal Allowance while retaining the original label in source/reference fields.',
        body: h('div', { class: 'status-list' }, cats.map(c => h('span', { class: 'badge badge--navy', text: c })))
      }));
      const add = UI.input({ placeholder: 'e.g. Escort fee' });
      body.appendChild(UI.card({
        title: 'Add a category',
        body: h('form', { class: 'form', attrs: { novalidate: 'novalidate' } },
          UI.field('Category name', add),
          h('div', { class: 'form__actions' }, UI.button({
            label: 'Add category', variant: 'primary', icon: 'plus',
            onClick: async () => {
              const v = add.value.trim();
              if (v.length < 3) { UI.toast('Enter a category name (3+ characters).', 'error'); return; }
              if (cats.indexOf(v) !== -1) { UI.toast('That category already exists.', 'error'); return; }
              await API.saveSettings({ expenseCategories: cats.concat([v]) });
              UI.toast('Category added.');
              Views.settingsScreen(container, params, query);
            }
          })))
      }));
      body.appendChild(UI.card({
        title: 'Bashi handling',
        body: h('p', { text: '“Kudi (Bashi)” entries are stored with bucket = bashi, shown in their own section, and excluded from operating expense totals until the company confirms the accounting meaning.' })
      }));
    } else if (tab === 'demo') {
      const mode = UI.select({
        value: API.getMode(),
        options: [{ value: 'demo', label: 'demo — seeded data + localStorage (current)' }, { value: 'api', label: 'api — fetch() against the PHP backend' }]
      });
      const base = UI.input({ value: API.config.baseUrl, disabled: false });
      const sim = UI.input({ type: 'checkbox' });
      sim.checked = !!s.simulateErrors;
      body.appendChild(UI.card({
        title: 'Demo controls',
        subtitle: 'Everything below is a demo convenience — none of it is a security boundary.',
        body: h('form', { class: 'form', attrs: { novalidate: 'novalidate' } },
          UI.field('Data mode', mode, {
            help: 'demo = local seeded data. api = same-origin fetch to /api (the PHP backend does not exist yet — requests will show error states until it does).'
          }),
          UI.field('API base URL', base, { help: 'Used only in api mode, e.g. /api' }),
          h('div', { class: 'field' },
            h('span', { class: 'field__label', text: 'Simulate API errors' }),
            h('label', { class: 'check' }, sim, h('span', { text: 'Force every request to fail — demonstrates loading/error/retry states' }))),
          h('div', { class: 'form__actions' },
            UI.button({
              label: 'Apply data mode', variant: 'primary', icon: 'refresh',
              onClick: async () => {
                if (mode.value === 'api') {
                  const ok = await UI.confirmDialog({
                    title: 'Switch to API mode?',
                    message: 'No PHP backend exists yet in this demo — screens will show network/authorization error states instead of data.',
                    confirmLabel: 'Switch anyway'
                  });
                  if (!ok) return;
                }
                API.setMode(mode.value);
                API.setBaseUrl(base.value.trim() || '/api');
                await API.saveSettings({ simulateErrors: sim.checked });
                UI.toast('Mode: ' + mode.value + (mode.value === 'demo' ? ' (demo data restored on next load — refresh if screens show errors).' : ' (requests go to ' + base.value + ')'));
                if (mode.value === 'demo') location.reload();
              }
            }),
            UI.button({
              label: 'Save error simulation', variant: 'secondary',
              onClick: async () => {
                await API.saveSettings({ simulateErrors: sim.checked });
                UI.toast(sim.checked ? 'All requests will now fail (demo).' : 'Error simulation off.');
              }
            }))
        )
      }));
      body.appendChild(UI.card({
        title: 'Reset demo data',
        subtitle: 'Restores every seeded record (trips, invoices, expenses, ledgers…) and clears local changes.',
        body: h('div', { class: 'form__actions' }, UI.button({
          label: 'Reset demo data', variant: 'danger', icon: 'refresh',
          onClick: async () => {
            const ok = await UI.confirmDialog({
              title: 'Reset all demo data?', danger: true, confirmLabel: 'Reset everything',
              message: 'All local changes (new trips, status updates, invoices, ledger entries) will be discarded and the seed data restored.',
              detail: 'This cannot be undone.'
            });
            if (!ok) return;
            Store.reset();
            UI.toast('Demo data reset to the seed.');
            location.hash = '#/dashboard';
            location.reload();
          }
        }))
      }));
      body.appendChild(UI.card({
        title: 'Storage',
        body: h('dl', { class: 'kv-grid' },
          UI.kv('Persistence', 'localStorage key “danlawan.db.v1”'),
          UI.kv('Database created', Store.get().meta ? UI.fmtDateTime(Store.get().meta.createdISO) : '—'),
          UI.kv('Records', String((d.trips || []).length) + ' trips · ' + String((d.expenses || []).length) + ' expenses · ' + String((d.invoices || []).length) + ' invoices · ' + String((d.ledgerTxns || []).length) + ' ledger entries'))
      }));
    }
  };

  /* =====================================================================
   * AUDIT LOG
   * =================================================================== */
  Views.auditScreen = async function (container, params, query) {
    if (!Store.can('audit.view')) return Views.accessDenied(container, 'audit.view');
    Views.setHeader({
      title: 'Audit log', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Administration' }, { label: 'Audit log' }]
    });
    const filters = { userId: '', action: '', q: '' };
    const bar = h('div'), box = h('div');
    container.appendChild(bar); container.appendChild(box);

    async function load() {
      const user = UI.select({
        value: filters.userId,
        options: [{ value: '', label: 'All users' }].concat(Store.list('users').map(u => ({ value: u.id, label: u.name })))
      });
      const actions = Array.from(new Set(Store.list('audit').map(a => a.action))).sort();
      const action = UI.select({ value: filters.action, options: [{ value: '', label: 'All actions' }].concat(actions.map(a => ({ value: a, label: a }))) });
      const q = UI.input({ type: 'search', value: filters.q, placeholder: 'Reference or summary…' });
      const apply = () => { filters.userId = user.value; filters.action = action.value; filters.q = q.value.trim(); load(); };
      let t = null;
      q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 300); });
      user.addEventListener('change', apply); action.addEventListener('change', apply);
      UI.clear(bar);
      bar.appendChild(Views.filterBar([Views.filterField('User', user), Views.filterField('Action', action), Views.filterField('Search', q)]));

      await Views.asyncRender(box, async () => {
        let rows = Store.list('audit').slice().sort((a, b) => b.atISO.localeCompare(a.atISO));
        if (filters.userId) rows = rows.filter(a => a.userId === filters.userId);
        if (filters.action) rows = rows.filter(a => a.action === filters.action);
        if (filters.q) {
          const s = filters.q.toLowerCase();
          rows = rows.filter(a => (a.summary + ' ' + a.entityId + ' ' + a.action).toLowerCase().indexOf(s) !== -1);
        }
        return rows;
      }, rows => {
        UI.clear(box);
        box.appendChild(UI.table({
          caption: 'Audit log', rows, pageSize: 15,
          emptyTitle: 'No audit entries match',
          columns: [
            { key: 'atISO', label: 'When', sortValue: a => a.atISO, render: a => UI.fmtDateTime(a.atISO) },
            { key: 'userId', label: 'Who', sortValue: a => Store.userName(a.userId), render: a => Store.userName(a.userId) },
            { key: 'action', label: 'Action', render: a => h('span', { class: 'mono small', text: a.action }) },
            { key: 'entity', label: 'Entity', render: a => a.entity },
            { key: 'entityId', label: 'Reference', render: a => a.entityId ? h('span', { class: 'mono small', text: a.entityId }) : '—' },
            { key: 'summary', label: 'What changed', render: a => a.summary }
          ]
        }));
        box.appendChild(h('div', { class: 'table-foot' }, UI.exportButton('audit-log.csv',
          ['When', 'User', 'Action', 'Entity', 'Reference', 'What changed'],
          rows.map(a => [a.atISO, Store.userName(a.userId), a.action, a.entity, a.entityId, a.summary]))));
      });
    }
    await load();
  };

})(window.Views);
