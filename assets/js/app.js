/*
 * app.js — application shell: sidebar navigation, top bar (global search,
 * quick-create, notifications, demo role switcher), hash router with
 * permission guards, and boot.
 */
(function () {
  'use strict';
  const h = UI.h;

  /* ----------------------------- routes ------------------------------ */
  function route(pattern, view, perm, title) {
    const keys = [];
    const rx = new RegExp('^' + pattern.replace(/:[a-zA-Z]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
    return { rx, keys, view, perm, title };
  }
  const ROUTES = [
    /* public (pre-login) routes — no permission required */
    route('', Views.landing, null, 'Welcome'),
    route('login', Views.landing, null, 'Sign in'),
    route('', Views.dashboard, 'dashboard.view', 'Dashboard'),
    route('dashboard', Views.dashboard, 'dashboard.view', 'Dashboard'),
    route('dispatch', Views.dispatch, 'trip.view', 'Dispatch board'),
    route('trips/new', Views.tripForm, 'trip.create', 'New trip'),
    route('trips/:id/edit', Views.tripForm, 'trip.edit', 'Edit trip'),
    route('trips/:id', Views.tripDetail, 'trip.view', 'Trip'),
    route('trips', Views.tripsList, 'trip.view', 'Trips'),
    route('drivers/:id/statement', Views.driverStatement, 'debt.view', 'Driver statement'),
    route('drivers/:id', Views.driverDetail, 'driver.view', 'Driver'),
    route('drivers', Views.driversList, 'driver.view', 'Drivers'),
    route('trucks/:id', Views.truckDetail, 'truck.view', 'Truck'),
    route('trucks', Views.trucksList, 'truck.view', 'Trucks / fleet'),
    route('routes/new', Views.routeForm, 'route.manage', 'New route'),
    route('routes/:id/edit', Views.routeForm, 'route.manage', 'Edit route'),
    route('routes/:id', Views.routeDetail, 'route.view', 'Route'),
    route('routes', Views.routesList, 'route.view', 'Routes'),
    route('customers/:id', Views.customerDetail, 'customer.view', 'Customer'),
    route('customers', Views.customersList, 'customer.view', 'Customers'),
    route('orders/:id', Views.orderDetail, 'order.view', 'Order'),
    route('orders', Views.ordersList, 'order.view', 'Orders'),
    route('waybills/:id/print', Views.waybillPrint, 'waybill.view', 'Print waybill'),
    route('waybills', Views.waybillsList, 'waybill.view', 'Waybills'),
    route('manifests/:id/print', Views.manifestPrint, 'manifest.view', 'Print manifest'),
    route('manifests/:id', Views.manifestDetail, 'manifest.view', 'Manifest'),
    route('manifests', Views.manifestsList, 'manifest.view', 'Manifests'),
    route('expenses', Views.expenses, 'expense.view', 'Expenses & advances'),
    route('ledger/:id', Views.ledgerDetail, 'debt.view', 'Driver ledger'),
    route('ledger', Views.ledgerList, 'debt.view', 'Driver ledger'),
    route('hosts/:id', Views.hostDetail, 'gateway.view', 'Payment host'),
    route('hosts', Views.hostsList, 'gateway.view', 'Payment hosts'),
    route('domains', Views.domainsList, 'gateway.view', 'Payment domains'),
    route('payments', Views.paymentsHistory, 'gateway.view', 'Payment history'),
    route('loans/new', Views.loanForm, 'debt.create', 'New loan'),
    route('loans/:id', Views.loanDetail, 'debt.view', 'Loan'),
    route('loans', Views.loansList, 'debt.view', 'Loans & debts'),
    route('invoices/new', Views.invoiceForm, 'invoice.create', 'New invoice'),
    route('invoices/:id/print', Views.invoicePrint, 'invoice.view', 'Print invoice'),
    route('invoices/:id', Views.invoiceDetail, 'invoice.view', 'Invoice'),
    route('invoices', Views.invoicesList, 'invoice.view', 'Invoices'),
    route('reports', Views.reports, 'reports.view', 'Reports'),
    route('users', Views.usersList, 'users.manage', 'Users'),
    route('admin/roles', Views.rolesScreen, 'roles.manage', 'Roles & permissions'),
    route('settings', Views.settingsScreen, 'settings.manage', 'Settings'),
    route('audit', Views.auditScreen, 'audit.view', 'Audit log')
  ];

  function parseHash() {
    const raw = (location.hash || '').replace(/^#\/?/, '');
    const parts = raw.split('?');
    const path = parts[0].replace(/\/+$/, '');
    const query = {};
    (parts[1] || '').split('&').filter(Boolean).forEach(kv => {
      const i = kv.indexOf('=');
      const k = i === -1 ? kv : kv.slice(0, i);
      const v = i === -1 ? '' : kv.slice(i + 1);
      try { query[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { query[k] = v; }
    });
    return { path, query };
  }

  function matchRoute(path) {
    for (const r of ROUTES) {
      const m = path.match(r.rx);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { route: r, params };
      }
    }
    return null;
  }

  /* --------------------------- navigation ---------------------------- */
  const NAV = [
    {
      section: 'Operations', items: [
        { label: 'Dashboard', href: '#/dashboard', icon: 'dashboard', perm: 'dashboard.view' },
        { label: 'Dispatch board', href: '#/dispatch', icon: 'dispatch', perm: 'trip.view' },
        { label: 'Trips', href: '#/trips', icon: 'trip', perm: 'trip.view' },
        { label: 'Routes', href: '#/routes', icon: 'route', perm: 'route.view' }
      ]
    },
    {
      section: 'Fleet & people', items: [
        { label: 'Drivers', href: '#/drivers', icon: 'driver', perm: 'driver.view' },
        { label: 'Trucks / fleet', href: '#/trucks', icon: 'truck', perm: 'truck.view' },
        { label: 'Customers', href: '#/customers', icon: 'customer', perm: 'customer.view' },
        { label: 'Orders', href: '#/orders', icon: 'order', perm: 'order.view' }
      ]
    },
    {
      section: 'Documents', items: [
        { label: 'Manifests', href: '#/manifests', icon: 'manifest', perm: 'manifest.view' },
        { label: 'Waybills', href: '#/waybills', icon: 'waybill', perm: 'waybill.view' }
      ]
    },
    {
      section: 'Finance', items: [
        { label: 'Expenses & advances', href: '#/expenses', icon: 'money', perm: 'expense.view' },
        { label: 'Driver ledger', href: '#/ledger', icon: 'ledger', perm: 'debt.view' },
        { label: 'Loans & debts', href: '#/loans', icon: 'loan', perm: 'debt.view' },
        { label: 'Invoices', href: '#/invoices', icon: 'invoice', perm: 'invoice.view' },
        { label: 'Reports', href: '#/reports', icon: 'report', perm: 'reports.view' }
      ]
    },
    {
      section: 'Payments', items: [
        { label: 'Payment hosts', href: '#/hosts', icon: 'host', perm: 'gateway.view' },
        { label: 'Domains', href: '#/domains', icon: 'domain', perm: 'gateway.view' },
        { label: 'Payment history', href: '#/payments', icon: 'invoice', perm: 'gateway.view' }
      ]
    },
    {
      section: 'Administration', items: [
        { label: 'Users', href: '#/users', icon: 'users', perm: 'users.manage' },
        { label: 'Roles & permissions', href: '#/admin/roles', icon: 'roles', perm: 'roles.manage' },
        { label: 'Audit log', href: '#/audit', icon: 'audit', perm: 'audit.view' },
        { label: 'Settings', href: '#/settings', icon: 'settings', perm: 'settings.manage' }
      ]
    }
  ];

  function renderSidebar() {
    const nav = document.getElementById('sidebar-nav');
    UI.clear(nav);
    NAV.forEach(group => {
      const visible = group.items.filter(it => Store.can(it.perm));
      if (!visible.length) return;
      nav.appendChild(h('p', { class: 'nav-section', text: group.section }));
      visible.forEach(it => {
        nav.appendChild(h('a', {
          class: 'nav-item', href: it.href, dataset: { navHref: it.href },
          attrs: { 'aria-label': it.label }
        }, UI.icon(it.icon, 18), h('span', { class: 'nav-item__label', text: it.label })));
      });
    });
    const collapseBtn = document.getElementById('sidebar-collapse');
    if (collapseBtn) {
      const collapsed = !!Store.settings().sidebarCollapsed;
      document.body.classList.toggle('nav-collapsed', collapsed);
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
      collapseBtn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    }
  }

  function setActiveNav(path) {
    document.querySelectorAll('.nav-item').forEach(a => {
      const href = a.getAttribute('href').replace(/^#\/?/, '').replace(/\/+$/, '');
      const active = href === path || (href && path.indexOf(href + '/') === 0 && href !== 'dashboard') || (href === 'dashboard' && (path === '' || path === 'dashboard'));
      a.classList.toggle('is-active', !!active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* ---------------------------- top bar ------------------------------ */
  function buildTopbar() {
    /* global search */
    const input = document.getElementById('global-search');
    const panel = document.getElementById('search-results');
    let t = null, items = [];
    function closePanel() { UI.clear(panel); panel.hidden = true; input.setAttribute('aria-expanded', 'false'); }
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = input.value.trim();
        if (q.length < 2) { closePanel(); return; }
        try {
          items = await API.search(q);
          UI.clear(panel);
          if (!items.length) {
            panel.appendChild(h('p', { class: 'search-empty', text: 'No matches for “' + q + '”' }));
          } else {
            items.forEach((it, i) => {
              panel.appendChild(h('a', {
                class: 'search-result', href: it.href,
                dataset: { idx: String(i) }
              },
                h('span', { class: 'search-result__type', text: it.type }),
                h('span', { class: 'search-result__title', text: it.title }),
                h('span', { class: 'search-result__sub', text: it.sub })));
            });
          }
          panel.hidden = false;
          input.setAttribute('aria-expanded', 'true');
        } catch (e) {
          UI.clear(panel);
          panel.appendChild(h('p', { class: 'search-empty', text: e.message }));
          panel.hidden = false;
        }
      }, 250);
    });
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') { closePanel(); input.blur(); }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (items.length) { location.hash = items[0].href.replace(/^#/, '#'); closePanel(); input.blur(); }
      }
      if (ev.key === 'ArrowDown') {
        const first = panel.querySelector('.search-result');
        if (first) { ev.preventDefault(); first.focus(); }
      }
    });
    panel.addEventListener('click', () => setTimeout(closePanel, 0));
    document.addEventListener('mousedown', ev => {
      if (!panel.hidden && !panel.contains(ev.target) && ev.target !== input) closePanel();
    });

    /* quick create */
    const quickBtn = document.getElementById('quick-create-btn');
    const quick = UI.dropdown({
      trigger: quickBtn,
      items: [
        { header: 'Quick create' },
        { label: 'New trip', href: '#/trips/new', icon: 'trip', disabled: !Store.can('trip.create'), disabledReason: 'Requires trip.create' },
        { label: 'New expense', href: '#/expenses?new=1', icon: 'money', disabled: !Store.can('expense.submit'), disabledReason: 'Requires expense.submit' },
        { label: 'Request advance', href: '#/expenses?tab=advances&new=1', icon: 'money', disabled: !Store.can('expense.submit'), disabledReason: 'Requires expense.submit' },
        { label: 'New loan', href: '#/loans/new', icon: 'loan', disabled: !Store.can('debt.create'), disabledReason: 'Requires debt.create' },
        { label: 'New waybill', href: '#/waybills?new=1', icon: 'waybill', disabled: !Store.can('waybill.create'), disabledReason: 'Requires waybill.create' },
        { label: 'New manifest', href: '#/manifests?new=1', icon: 'manifest', disabled: !Store.can('manifest.manage'), disabledReason: 'Requires manifest.manage' },
        { label: 'New invoice', href: '#/invoices/new', icon: 'invoice', disabled: !Store.can('invoice.create'), disabledReason: 'Requires invoice.create' },
        { label: 'Record payment', href: '#/payments?new=1', icon: 'money', disabled: !Store.can('payment.record'), disabledReason: 'Requires payment.record' },
        { label: 'New order', href: '#/orders?new=1', icon: 'order', disabled: !Store.can('order.manage'), disabledReason: 'Requires order.manage' },
        { label: 'New route', href: '#/routes/new', icon: 'route', disabled: !Store.can('route.manage'), disabledReason: 'Requires route.manage' },
        { label: 'New driver', href: '#/drivers?new=1', icon: 'driver', disabled: !Store.can('driver.manage'), disabledReason: 'Requires driver.manage' }
      ]
    });
    quick.id = 'quick-create';

    /* notifications */
    const bellBtn = document.getElementById('notifications-btn');
    const bell = UI.dropdown({ trigger: bellBtn, items: [] });
    bell.id = 'notifications';
    function refreshBell() {
      const notifs = Store.list('notifications').slice().sort((a, b) => b.atISO.localeCompare(a.atISO));
      const unread = notifs.filter(n => !n.read).length;
      const badge = bellBtn.querySelector('.icon-badge');
      if (badge) { badge.textContent = unread ? String(unread) : ''; badge.hidden = !unread; }
      bellBtn.setAttribute('aria-label', 'Notifications' + (unread ? ' (' + unread + ' unread)' : ''));
      /* rebuild items lazily on open */
      const build = () => {
        const items = [{ header: unread ? unread + ' unread notification(s)' : 'Notifications' }];
        notifs.slice(0, 8).forEach(n => items.push({
          label: n.title + ' — ' + n.body.slice(0, 60) + (n.body.length > 60 ? '…' : ''),
          href: n.href, icon: n.read ? 'check' : 'bell'
        }));
        if (unread) items.push({ divider: true }, { label: 'Mark all as read', icon: 'check', onClick: markAllRead });
        return items;
      };
      bell.setItems(build);
    }
    function markAllRead() {
      Store.save(d => d.notifications.forEach(n => { n.read = true; }));
      refreshBell();
      UI.toast('All notifications marked read.');
    }
    /* user menu */
    const userBtn = document.getElementById('user-menu-btn');
    const user = UI.dropdown({ trigger: userBtn, items: [] });
    user.id = 'user-menu';
    function refreshUser() {
      const u = Store.currentUser();
      const role = Store.currentRole();
      userBtn.querySelector('.user-menu__name').textContent = u ? u.name : 'Demo user';
      userBtn.querySelector('.user-menu__role').textContent = role ? role.name : '';
      user.setItems([
        { header: 'Signed in as (demo): ' + (u ? u.name : '—') + ' · ' + (role ? role.name : '') },
        { header: 'Demo role switcher' },
        ...(Store.list('roles') || DEFAULT_ROLES).map(r => ({
          label: (r.key === Store.getSession().roleId ? '✓ ' : '   ') + r.name,
          onClick: () => {
            if (r.key === Store.getSession().roleId) return;
            Store.setRole(r.key);
            UI.toast('Demo role: ' + r.name + ' — navigation and controls updated.');
            renderSidebar();
            rerenderCurrentRoute();
          }
        })),
        { divider: true },
        {
          label: 'Reset demo data', icon: 'refresh', danger: true,
          onClick: async () => {
            const ok = await UI.confirmDialog({
              title: 'Reset demo data?', danger: true, confirmLabel: 'Reset',
              message: 'All local changes will be discarded and the seed data restored.'
            });
            if (!ok) return;
            Store.reset();
            UI.toast('Demo data reset.');
            location.hash = '#/dashboard';
            location.reload();
          }
        },
        { divider: true },
        {
          label: 'Sign out', icon: 'close',
          onClick: () => {
            Store.signOut();
            document.body.classList.add('is-public');
            renderSidebar();
            UI.toast('Signed out.');
            location.hash = '#/';
          }
        },
        { divider: true },
        { header: 'Frontend demo only — no real authentication.' }
      ]);
    }
    window.__refreshTopbar = function () { refreshBell(); refreshUser(); };
    refreshBell(); refreshUser();

    /* sidebar controls */
    document.getElementById('sidebar-collapse').addEventListener('click', () => {
      const collapsed = !document.body.classList.contains('nav-collapsed');
      document.body.classList.toggle('nav-collapsed', collapsed);
      Store.save(d => { d.settings.sidebarCollapsed = collapsed; }, { broadcast: false });
      renderSidebar(); setActiveNav(parseHash().path);
    });
    document.getElementById('nav-open').addEventListener('click', () => {
      document.body.classList.add('nav-open');
      document.getElementById('sidebar-overlay').hidden = false;
      const first = document.querySelector('#sidebar-nav .nav-item');
      if (first) first.focus();
    });
    document.getElementById('nav-close').addEventListener('click', closeDrawer);
    document.getElementById('sidebar-overlay').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && document.body.classList.contains('nav-open')) closeDrawer();
    });
    document.getElementById('sidebar-nav').addEventListener('click', ev => {
      if (ev.target.closest('.nav-item')) closeDrawer();
    });
    function closeDrawer() {
      document.body.classList.remove('nav-open');
      document.getElementById('sidebar-overlay').hidden = true;
    }
  }

  /* ------------------------- header rendering ------------------------ */
  let headerActions = [];
  Views._setHeader = function (meta) {
    const title = document.getElementById('page-title');
    const crumbs = document.getElementById('page-crumbs');
    const actions = document.getElementById('page-actions');
    title.textContent = meta.title || '';
    UI.clear(crumbs);
    (meta.crumbs || []).forEach((c, i, arr) => {
      if (i > 0) crumbs.appendChild(h('span', { class: 'crumb-sep', text: '/', 'aria-hidden': 'true' }));
      crumbs.appendChild(c.href
        ? h('a', { class: 'crumb', href: c.href, text: c.label })
        : h('span', { class: 'crumb is-current', attrs: { 'aria-current': 'page' }, text: c.label }));
    });
    headerActions = (meta.actions || []).filter(Boolean);
    UI.clear(actions);
    headerActions.forEach(a => actions.appendChild(a));
    Views._actionsHost = actions; /* views may swap their header buttons after async loads */
    document.title = (meta.title ? meta.title + ' · ' : '') + 'Danlawan Logistics Operations';
  };

  /* ---------------------------- router ------------------------------- */
  let currentLeave = null;
  let currentPath = null;
  Views._onLeave = function (fn) { currentLeave = fn; };

  const PUBLIC_PATHS = ['', 'login'];
  async function render() {
    const { path, query } = parseHash();
    /* auth gate: guests get the landing page; signed-in users skip it */
    if (!Store.isLoggedIn() && PUBLIC_PATHS.indexOf(path) === -1) { location.hash = '#/'; return; }
    if (Store.isLoggedIn() && PUBLIC_PATHS.indexOf(path) !== -1) { location.hash = '#/dashboard'; return; }
    if (currentPath === path + JSON.stringify(query)) return;
    currentPath = path + JSON.stringify(query);

    if (typeof currentLeave === 'function') { try { currentLeave(); } catch (e) { /* ignore */ } currentLeave = null; }

    const host = document.getElementById('view-host');
    if (host) { host.dataset.stale = '1'; }
    const next = h('div', { class: 'view-host', id: 'view-host' });
    if (host && host.parentNode) host.parentNode.replaceChild(next, host);
    else document.getElementById('main').appendChild(next);

    setActiveNav(path);
    if (window.__refreshTopbar) window.__refreshTopbar();

    const matched = matchRoute(path);
    if (!matched) {
      Views._setHeader({ title: 'Page not found', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Not found' }] });
      UI.clear(next);
      next.appendChild(h('div', { class: 'denied' },
        UI.icon('alert', 40),
        h('h2', { text: 'Page not found' }),
        h('p', { text: 'No route matches “#' + path + '”.' }),
        h('div', { class: 'denied__actions' }, UI.linkButton({ label: 'Go to dashboard', href: '#/dashboard', variant: 'primary' }))));
      return;
    }

    const { route: r, params } = matched;
    if (r.perm && !Store.can(r.perm)) {
      Views._setHeader({ title: 'Access restricted', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Access restricted' }] });
      UI.clear(next);
      Views.accessDenied(next, r.perm);
      return;
    }

    /* default header — views may override via Views.setHeader */
    Views._setHeader({ title: r.title, crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: r.title }] });
    try {
      await r.view(next, params, query);
    } catch (e) {
      if (next.dataset.stale === '1') return;
      UI.clear(next);
      next.appendChild(UI.errorState(e && e.message ? e.message : 'Screen failed to load.', () => render()));
      if (window.console) console.error('[route]', e);
    }
    /* scroll to top on navigation */
    window.scrollTo({ top: 0 });
  }

  function rerenderCurrentRoute() {
    currentPath = null;
    render();
  }

  /* ------------------------------- boot ------------------------------ */
  function boot() {
    Store.load();
    const authed = Store.isLoggedIn();
    if (authed) Store.setRole(Store.getSession().roleId || 'admin');
    document.body.classList.toggle('is-public', !authed);
    buildTopbar();
    renderSidebar();
    window.__refreshSidebar = renderSidebar;
    if (!location.hash) location.hash = authed ? '#/dashboard' : '#/';
    window.addEventListener('hashchange', () => { currentPath = null; render(); });
    render();
    /* react to data changes (e.g. role switch already re-renders explicitly) */
    Store.subscribe(() => { if (window.__refreshTopbar) window.__refreshTopbar(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
