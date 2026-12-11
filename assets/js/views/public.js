/*
 * public.js — Landing page with sign-in (public mode, rendered before login).
 * Demo authentication only: accounts and password come from the seed data;
 * the PHP backend must enforce real auth/RBAC.
 */
(function (Views) {
  'use strict';
  const h = UI.h;

  Views.landing = async function (container, params, query) {
    UI.clear(container);
    const roles = Store.list('roles') || [];
    const users = Store.list('users') || [];
    const roleByKey = k => (roles.find(r => r.key === k) || {}).name || k;

    /* ------------------------------- sign-in card ---------------------- */
    const alertBox = h('div');
    const emailIn = UI.input({
      name: 'email', type: 'email', required: true, autocomplete: 'username',
      placeholder: 'you@danlawan.demo'
    });
    const passIn = UI.input({
      name: 'password', type: 'password', required: true, autocomplete: 'current-password',
      placeholder: 'Demo password'
    });
    const form = h('form', { class: 'form', attrs: { novalidate: '' } },
      alertBox,
      UI.field('Email address', emailIn, { required: true }),
      UI.field('Password', passIn, { required: true }),
      UI.button({
        label: 'Sign in', variant: 'primary', icon: 'check', type: 'submit', className: 'is-block',
        onClick: ev => { if (ev && ev.preventDefault) ev.preventDefault(); doLogin(); }
      }));

    let signingIn = false;
    async function doLogin() {
      if (signingIn) return false;
      UI.clear(alertBox);
      if (!UI.validate(form)) return false;
      try {
        Store.login(emailIn.value, passIn.value);
        signingIn = true;
        document.body.classList.remove('is-public');
        if (window.__refreshSidebar) window.__refreshSidebar();
        UI.toast('Welcome back — signed in.');
        location.hash = '#/dashboard';
        return true;
      } catch (e) {
        alertBox.prepend(UI.formAlert(e.message));
        return false;
      }
    }
    form.addEventListener('submit', ev => { ev.preventDefault(); doLogin(); });

    function focusLogin() {
      try { loginCard.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* jsdom */ }
      emailIn.focus();
    }
    function fillAndSignIn(email) {
      emailIn.value = email;
      passIn.value = SEED.DEMO_PASSWORD;
      doLogin();
    }

    const chips = h('div', { class: 'landing__chips' },
      users.map(u => UI.button({
        label: u.name + ' · ' + roleByKey(u.role),
        size: 'sm', variant: 'ghost', className: 'landing__chip',
        onClick: () => { emailIn.value = u.email; passIn.value = ''; emailIn.focus(); }
      })));

    /* -------------------------------- page ---------------------------- */
    const loginCard = h('div', { class: 'landing__card card', attrs: { id: 'sign-in' } },
      h('p', { class: 'landing__card-kicker', text: 'Demo sign-in' }),
      h('h2', { class: 'landing__card-title', text: 'Welcome back' }),
      h('p', { class: 'muted small', text: 'Nine demo accounts — one shared password.' }),
      form,
      h('p', { class: 'landing__pw-note' },
        h('strong', { text: 'Demo password: ' }),
        h('span', { class: 'mono', text: SEED.DEMO_PASSWORD })),
      h('div', {},
        h('p', { class: 'landing__chips-label', text: 'Quick fill (pick an account):' }),
        chips),
      h('p', { class: 'muted small', text: 'Frontend demo only — no real authentication. The PHP backend must enforce auth and RBAC.' }));

    const landing = h('div', { class: 'landing' },
      h('header', { class: 'landing__nav' },
        h('a', { class: 'landing__brand', href: '#/' },
          h('span', { class: 'landing__logo', 'aria-hidden': 'true', text: 'D' }),
          h('span', {},
            h('strong', { text: 'DANLAWAN' }),
            h('small', { text: 'Nigeria Limited' }))),
        h('button', {
          class: 'btn btn--secondary', type: 'button',
          onClick: focusLogin
        }, h('span', { class: 'btn__label', text: 'Sign in' }))),
      h('section', { class: 'landing__hero' },
        h('div', { class: 'landing__copy' },
          h('span', { class: 'landing__badge', text: 'Frontend demo · no build step' }),
          h('h1', { text: 'Run your logistics operations from one dashboard' }),
          h('p', { class: 'landing__lede', text: 'Dispatch, fleet, waybills, manifests, expenses, driver ledgers, loans, invoices and payment gateways — with role-aware screens for every team member.' }),
          h('div', { class: 'landing__stats' },
            stat('28', 'drivers'), stat('44', 'trucks'), stat('43', 'trips'),
            stat('9', 'roles'), stat('51', 'screens')),
          h('div', { class: 'landing__cta' },
            UI.button({
              label: 'Launch live demo', icon: 'dispatch', variant: 'primary',
              onClick: () => fillAndSignIn(users.find(u => u.role === 'admin') ? users.find(u => u.role === 'admin').email : users[0].email)
            }),
            UI.button({ label: 'Sign in', variant: 'secondary', onClick: focusLogin }))),
        loginCard),
      h('section', { class: 'landing__features' },
        h('h2', { text: 'Everything operations and finance need' }),
        h('div', { class: 'landing__grid' },
          feature('dispatch', 'Dispatch board', 'Live snapshot of waiting, loaded and in-transit trucks with source-report comparison.'),
          feature('truck', 'Fleet & drivers', 'Trucks, drivers, licences and document expiries with attention alerts.'),
          feature('manifest', 'Waybills & manifests', 'Waybill numbers keep their leading zeros; manifests print cleanly.'),
          feature('money', 'Finance & loans', 'Expenses, advances, driver ledgers and loans with derived balances.'),
          feature('host', 'Payment gateways', 'Hosts, callback domains and gateway payment history with fees and net.'),
          feature('roles', 'Roles & audit', 'Nine demo roles, permission codes and a full audit trail.'))),
      h('footer', { class: 'landing__footer' },
        h('span', { text: '© 2026 Danlawan Nigeria Limited — demo build' }),
        h('span', { text: 'Frontend-only prototype: permissions are UI-level; the backend must enforce authentication and RBAC.' })));

    container.appendChild(landing);

    function stat(value, label) {
      return h('div', { class: 'landing__stat' },
        h('strong', { text: value }),
        h('span', { text: label }));
    }
    function feature(icon, title, body) {
      return h('div', { class: 'landing__feature' },
        UI.icon(icon, 22),
        h('h3', { text: title }),
        h('p', { text: body }));
    }
  };

})(window.Views);
