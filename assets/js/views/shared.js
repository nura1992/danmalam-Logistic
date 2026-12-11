/*
 * shared.js — helpers shared by all screens (loaded first among views).
 * View contract: each view is `async (container, params, query) => void` and
 * renders into `container`. Views call Views.setHeader({title, crumbs}) to set
 * the page header, and may register cleanup with Views.onLeave.
 */
window.Views = window.Views || {};

(function (Views) {
  'use strict';
  const h = UI.h;

  /* ---------- async load with loading / error / empty states ---------- */
  Views.asyncRender = async function (container, loader, renderFn, opts) {
    opts = opts || {};
    UI.clear(container);
    container.appendChild(UI.loading(opts.label));
    try {
      const data = await loader();
      if (container.dataset.stale === '1') return;
      UI.clear(container);
      await renderFn(data);
    } catch (e) {
      if (container.dataset.stale === '1') return;
      UI.clear(container);
      container.appendChild(UI.errorState(e && e.message ? e.message : 'Failed to load', () => {
        Views.asyncRender(container, loader, renderFn, opts);
      }));
      if (window.console) console.warn('[view]', e);
    }
  };

  Views.setHeader = function (meta) {
    if (Views._setHeader) Views._setHeader(meta);
  };

  Views.onLeave = function (fn) {
    if (Views._onLeave) Views._onLeave(fn);
  };

  /* Consume a ?new=1 flag (quick-create links): strips it from the query object
     and from the URL via replaceState (no hashchange), so later re-renders and
     onSaved callbacks do not reopen the modal. Returns true exactly once. */
  Views.consumeNewFlag = function (query) {
    if (!query || query.new !== '1') return false;
    delete query.new;
    try {
      const hash = location.hash || '#/';
      const qi = hash.indexOf('?');
      const base = qi === -1 ? hash : hash.slice(0, qi);
      const rest = [];
      Object.keys(query).forEach(k => {
        if (query[k] === '' || query[k] === null || query[k] === undefined) return;
        rest.push(encodeURIComponent(k) + '=' + encodeURIComponent(query[k]));
      });
      history.replaceState(null, '', base + (rest.length ? '?' + rest.join('&') : ''));
    } catch (e) { /* ignore — URL hygiene only */ }
    return true;
  };

  /* ---------- filter bar layout ---------- */
  Views.filterBar = function (children, opts) {
    opts = opts || {};
    return h('div', { class: 'filter-bar' + (opts.className ? ' ' + opts.className : '') },
      h('div', { class: 'filter-bar__grid' }, children),
      opts.extra || null);
  };
  Views.filterField = function (labelText, control) {
    const fid = control.id || control.name || ('ff' + Math.random().toString(36).slice(2, 7));
    control.id = fid;
    return h('div', { class: 'filter-field' },
      h('label', { class: 'filter-field__label', attrs: { for: fid }, text: labelText }),
      control);
  };

  /* ---------- trip status update modal (creates a history event) ---------- */
  Views.statusModal = function (tripId, onSaved) {
    let trip = null;
    const m = UI.modal({
      title: 'Update trip status',
      body: UI.loading('Loading trip…'),
      actions: [
        { label: 'Cancel', variant: 'ghost' },
        {
          label: 'Save status', variant: 'primary', icon: 'check', keepOpen: true,
          onClick: async ({ close }) => {
            UI.clearErrors(m.body);
            const status = m.body.querySelector('[name=status]').value;
            const location = m.body.querySelector('[name=location]').value.trim();
            const at = m.body.querySelector('[name=atISO]').value;
            const note = m.body.querySelector('[name=note]').value.trim();
            const file = m.body.querySelector('[name=attachment]').files[0];
            const isException = Store.tripStatusExceptions().indexOf(status) !== -1;
            let ok = true;
            if (!status) { fieldError(m.body, 'status', 'Choose a status.'); ok = false; }
            if (location.length < 2) { fieldError(m.body, 'location', 'Location is required.'); ok = false; }
            if (!at) { fieldError(m.body, 'atISO', 'Date and time are required.'); ok = false; }
            if ((isException || (trip && trip.statusUnclear)) && note.length < 5) {
              fieldError(m.body, 'note', 'A reason/note of at least 5 characters is required.'); ok = false;
            }
            if (!ok) return false;
            try {
              await API.updateTripStatus(tripId, {
                status, location, atISO: at.replace('T', ' ').slice(0, 16),
                note, attachmentName: file ? file.name : null
              });
              UI.toast('Status updated to “' + status + '” — history event recorded.');
              if (onSaved) onSaved();
              close();
            } catch (e) {
              const alert = m.body.querySelector('.form-alert');
              if (alert) alert.remove();
              m.body.prepend(UI.formAlert(e.message));
              return false;
            }
          }
        }
      ]
    });

    API.getTrip(tripId).then(t => {
      trip = t;
      const all = UI.h('div');
      if (t.statusUnclear) {
        all.appendChild(UI.formAlert('Source report did not state a status for this trip (original text: “' + (t.sourceText || '—') + '”). Confirm the real status now.', 'warning'));
      }
      const statuses = Store.tripStatusFlow().concat(Store.tripStatusExceptions());
      const nowLocal = Store.nowISO().slice(0, 16);
      const needNote = Store.tripStatusExceptions().indexOf(t.status) !== -1 || t.statusUnclear;
      const form = h('div', { class: 'form' },
        h('div', { class: 'form__row' },
          UI.field('New status', UI.select({
            name: 'status', value: t.status, required: true,
            options: statuses.map(s => ({ value: s, label: s + (Store.tripStatusExceptions().indexOf(s) !== -1 ? ' (exception)' : '') }))
          }), { required: true }),
          UI.field('Location', UI.input({ name: 'location', value: t.location === '—' ? '' : t.location, required: true, placeholder: 'e.g. Gombe Yard' }), { required: true })),
        h('div', { class: 'form__row' },
          UI.field('Date & time', UI.input({ name: 'atISO', type: 'datetime-local', value: nowLocal, required: true }), { required: true, help: 'Captured on the history event.' }),
          UI.field('Attachment (optional)', UI.input({ name: 'attachment', type: 'file' }), { help: 'Demo stores the file name only — no upload happens.' })),
        UI.field('Note / reason', UI.textarea({ name: 'note', rows: 3, placeholder: needNote ? 'Required for exception statuses / source confirmation' : 'Optional context for the history event' }), {
          help: 'Required for Delayed / On Hold / Cancelled and for confirming source statuses.'
        })
      );
      UI.clear(m.body);
      m.body.appendChild(all);
      m.body.appendChild(form);
    }).catch(e => {
      UI.clear(m.body);
      m.body.appendChild(UI.errorState(e.message, () => m.close()));
    });
    return m;
  };

  function fieldError(root, name, msg) {
    const ctrl = root.querySelector('[name=' + name + ']');
    if (!ctrl) return;
    const f = ctrl.closest('.field');
    if (f && f.setError) f.setError(msg);
    else ctrl.setAttribute('aria-invalid', 'true');
  }

  /* ---------- generic "pick from list" modal ---------- */
  Views.pickModal = function (o) {
    const list = h('div', { class: 'pick-list' });
    const m = UI.modal({
      title: o.title, size: 'lg',
      body: h('div', {}, o.hint ? h('p', { class: 'muted small', text: o.hint }) : null,
        o.searchable !== false ? UI.input({ type: 'search', placeholder: 'Filter…', className: 'pick-search' }) : null,
        list),
      actions: [{ label: 'Close', variant: 'ghost' }]
    });
    const search = m.body.querySelector('.pick-search');
    function renderRows(filter) {
      UI.clear(list);
      const rows = (o.rows || []).filter(r => !filter || String(r.search || r.label).toLowerCase().indexOf(filter.toLowerCase()) !== -1);
      if (!rows.length) { list.appendChild(UI.emptyState('No matches', o.emptyHint || 'Try a different filter.')); return; }
      rows.forEach(r => {
        const row = h('button', { class: 'pick-row', type: 'button', onClick: () => { m.close(); r.onPick(); } },
          h('span', { class: 'pick-row__label', text: r.label }),
          r.sub ? h('span', { class: 'pick-row__sub', text: r.sub }) : null,
          r.badge || null);
        list.appendChild(row);
      });
    }
    renderRows('');
    if (search) search.addEventListener('input', () => renderRows(search.value));
    return m;
  };

  /* ---------- summary card row ---------- */
  Views.statRow = function (cards) {
    return h('div', { class: 'stat-row' }, cards);
  };

  /* ---------- alert banner ---------- */
  Views.banner = function (tone, message, actionNodes) {
    return h('div', { class: 'banner banner--' + tone, attrs: { role: tone === 'red' ? 'alert' : 'status' } },
      UI.icon(tone === 'red' ? 'alert' : 'clock', 16),
      h('span', { class: 'banner__text', text: message }),
      actionNodes ? h('span', { class: 'banner__actions' }, actionNodes) : null);
  };

})(window.Views);
