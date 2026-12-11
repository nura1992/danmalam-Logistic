/*
 * ui.js — reusable UI components: safe DOM builder, cards, badges, tables
 * (sort + pagination), forms with inline validation, modals, toasts, tabs,
 * dropdowns, empty/loading/error states, CSV export and native SVG charts.
 *
 * Safe rendering: everything is built with createElement/textContent —
 * untrusted values are never assigned to innerHTML.
 */
const UI = (function () {
  'use strict';

  /* --------------------------- DOM builder --------------------------- */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    const children = Array.prototype.slice.call(arguments, 2);
    if (attrs) {
      Object.keys(attrs).forEach(k => {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'dataset') Object.keys(v).forEach(dk => { el.dataset[dk] = v[dk]; });
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'attrs') Object.keys(v).forEach(a => el.setAttribute(a, v[a]));
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      });
    }
    append(el, children);
    return el;
  }
  function append(el, children) {
    children.forEach(c => {
      if (c === null || c === undefined || c === false || c === '') return;
      if (Array.isArray(c)) { append(el, c); return; }
      if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    });
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ------------------------------ icons ------------------------------ */
  const ICON_PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    dispatch: '<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="17" r="3"/><path d="M18 14v-2"/>',
    trip: '<path d="M4 19V7a2 2 0 0 1 2-2h6l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>',
    driver: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6"/>',
    truck: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
    route: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 0 8H9a4 4 0 0 0 0 8h.5" stroke-dasharray="2 2"/>',
    customer: '<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>',
    order: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
    waybill: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    manifest: '<path d="M4 6h16v4H4zM4 14h16v4H4z"/><path d="M8 6v12"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 12h.01M17 12h.01"/>',
    ledger: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M8 8h7M8 12h7M8 16h4"/>',
    loan: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 15.5v-7l5 7v-7"/><path d="M8.5 10.7h7"/><path d="M8.5 13.1h7"/>',
    host: '<rect x="4" y="4" width="16" height="5" rx="1.5"/><rect x="4" y="10.5" width="16" height="5" rx="1.5"/><rect x="4" y="17" width="16" height="3.5" rx="1.5"/><path d="M7.5 6.5h.01"/><path d="M7.5 13h.01"/>',
    domain: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.3 3.8 5.2 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.2-3.8-8.5s1.3-6.2 3.8-8.5z"/>',
    invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    report: '<path d="M4 20h16"/><rect x="6" y="10" width="3" height="7"/><rect x="11" y="6" width="3" height="11"/><rect x="16" y="13" width="3" height="4"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17 14c2.4.6 4 2.4 4 5"/>',
    roles: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    audit: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 2.6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.7 1L9.5 21h5l.3-2.6a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5c.06-.33.1-.66.1-1z"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    print: '<path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="8" rx="1"/><path d="M7 14h10v7H7z"/>',
    download: '<path d="M12 4v10M8 11l4 4 4-4"/><path d="M5 19h14"/>',
    check: '<path d="M5 13l4 4L19 7"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
    refresh: '<path d="M4 12a8 8 0 0 1 13.7-5.7L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 0 1-13.7 5.7L4 16"/><path d="M4 20v-4h4"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M8 7l1 13h6l1-13"/>',
    location: '<path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    fuel: '<rect x="5" y="4" width="9" height="16" rx="1"/><path d="M14 9h3l2 2v7a2 2 0 0 1-4 0v-4"/>'
  };
  function icon(name, size) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size || 18));
    svg.setAttribute('height', String(size || 18));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = ICON_PATHS[name] || ICON_PATHS.dashboard; // static, trusted path data only
    const span = h('span', { class: 'icon' });
    span.appendChild(svg);
    return span;
  }

  /* --------------------------- state blocks -------------------------- */
  function loading(label) {
    return h('div', { class: 'state state--loading', attrs: { role: 'status', 'aria-live': 'polite' } },
      h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      h('span', { text: label || 'Loading…' }));
  }
  function emptyState(title, hint, action) {
    return h('div', { class: 'state state--empty' },
      h('p', { class: 'state__title', text: title || 'Nothing here yet' }),
      hint ? h('p', { class: 'state__hint', text: hint }) : null,
      action || null);
  }
  function errorState(message, retryFn) {
    return h('div', { class: 'state state--error', attrs: { role: 'alert' } },
      h('p', { class: 'state__title', text: 'Something went wrong' }),
      h('p', { class: 'state__hint', text: message || 'The request failed.' }),
      retryFn ? button({ label: 'Try again', icon: 'refresh', onClick: retryFn }) : null);
  }

  /* ----------------------------- buttons ----------------------------- */
  function button(opts) {
    const o = opts || {};
    const cls = ['btn', o.variant ? 'btn--' + o.variant : 'btn--secondary', o.size ? 'btn--' + o.size : '', o.className || ''].filter(Boolean).join(' ');
    const b = h('button', {
      class: cls, type: o.type || 'button',
      disabled: o.disabled || false,
      title: o.title || (o.disabled && o.disabledReason ? o.disabledReason : undefined),
      onClick: o.onClick
    },
      o.icon ? icon(o.icon, o.size === 'sm' ? 15 : 16) : null,
      o.label ? h('span', { class: 'btn__label', text: o.label }) : null);
    if (o.disabled && o.disabledReason) b.setAttribute('aria-describedby', '');
    return b;
  }
  function linkButton(opts) {
    const o = opts || {};
    return h('a', {
      class: ['btn', o.variant ? 'btn--' + o.variant : 'btn--secondary', o.size ? 'btn--' + o.size : ''].filter(Boolean).join(' '),
      href: o.href || '#', title: o.title || undefined
    }, o.icon ? icon(o.icon, 16) : null, o.label ? h('span', { class: 'btn__label', text: o.label }) : null);
  }

  /* ----------------------------- badges ------------------------------ */
  function badge(status, extraClass) {
    const tone = Store.statusTone(status);
    return h('span', { class: 'badge badge--' + tone + (extraClass ? ' ' + extraClass : ''), text: String(status), attrs: { 'data-status': String(status) } });
  }
  function flagBadge(labelText, tone) {
    return h('span', { class: 'badge badge--' + (tone || 'amber'), text: labelText });
  }

  /* ------------------------------ cards ------------------------------ */
  function card(opts) {
    const o = opts || {};
    return h('section', { class: 'card' + (o.className ? ' ' + o.className : '') },
      (o.title || o.actions) ? h('header', { class: 'card__head' },
        h('div', { class: 'card__titles' },
          o.title ? h('h2', { class: 'card__title', text: o.title }) : null,
          o.subtitle ? h('p', { class: 'card__subtitle', text: o.subtitle }) : null),
        o.actions ? h('div', { class: 'card__actions' }, o.actions) : null) : null,
      h('div', { class: 'card__body' }, o.body || o.children || []));
  }
  function statCard(o) {
    const inner = h('div', { class: 'stat' },
      h('p', { class: 'stat__label', text: o.label }),
      h('p', { class: 'stat__value' + (o.tone ? ' stat__value--' + o.tone : ''), text: o.value }),
      o.hint ? h('p', { class: 'stat__hint', text: o.hint }) : null);
    if (o.href) {
      return h('a', { class: 'stat-link', href: o.href }, inner);
    }
    return inner;
  }

  /* ---------------------------- formatting --------------------------- */
  function fmtMoney(kobo) { return Money.format(kobo); }
  function fmtWeight(mt) { return Money.weight(mt) + ' t'; }
  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(String(iso).length <= 10 ? iso + 'T00:00:00' : iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(String(iso).length <= 16 ? iso + ':00' : iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
      d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  /* Source strings are printed EXACTLY as supplied (e.g. "03/12/2026", "08-12-26"). */
  function fmtSource(s) { return s === null || s === undefined || s === '' ? '—' : String(s); }

  /* ------------------------------ tables ----------------------------- */
  function compareValues(a, b) {
    if (a === null || a === undefined) a = '';
    if (b === null || b === undefined) b = '';
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }
  function table(opts) {
    const o = opts || {};
    const columns = o.columns || [];
    const pageSize = o.pageSize || 15;
    const state = { sortKey: o.sortKey || null, sortDir: o.sortDir || 'asc', page: 1 };
    const wrap = h('div', { class: 'table-block' });
    const scroller = h('div', { class: 'table-scroll' });
    const pager = h('nav', { class: 'pager', attrs: { 'aria-label': 'Table pagination' } });
    wrap.appendChild(scroller);
    wrap.appendChild(pager);

    function cellContent(col, row) {
      const v = col.render ? col.render(row) : row[col.key];
      if (v === null || v === undefined || v === '') return '—';
      if (v instanceof Node) return v;
      return String(v);
    }
    function sortValue(col, row) {
      if (col.sortValue) return col.sortValue(row);
      return row[col.key];
    }
    function render() {
      clear(scroller); clear(pager);
      let rows = (o.rows || []).slice();
      if (state.sortKey) {
        const col = columns.find(c => c.key === state.sortKey);
        if (col) {
          rows.sort((a, b) => {
            const r = compareValues(sortValue(col, a), sortValue(col, b));
            return state.sortDir === 'asc' ? r : -r;
          });
        }
      }
      const total = rows.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      if (state.page > pages) state.page = pages;
      const slice = rows.slice((state.page - 1) * pageSize, state.page * pageSize);

      if (!total) {
        scroller.appendChild(o.emptyNode || emptyState(o.emptyTitle || 'No records match', o.emptyHint));
        return;
      }

      const tbl = h('table', { class: 'table' + (o.dense ? ' table--dense' : '') });
      if (o.caption) tbl.appendChild(h('caption', { class: 'sr-only', text: o.caption }));
      const thead = h('thead');
      const trh = h('tr');
      columns.forEach(col => {
        const sortable = col.sortable !== false;
        const active = state.sortKey === col.key;
        const th = h('th', {
          class: (col.align ? 'text-' + col.align : '') + (col.className ? ' ' + col.className : ''),
          attrs: { scope: 'col', 'aria-sort': active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : (sortable ? 'none' : undefined) },
          style: col.width ? { width: col.width } : undefined
        });
        if (sortable) {
          const btn = h('button', {
            class: 'th-sort' + (active ? ' is-active' : ''), type: 'button',
            onClick: () => {
              if (state.sortKey === col.key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
              else { state.sortKey = col.key; state.sortDir = 'asc'; }
              render();
            }
          },
            h('span', { text: col.label }),
            h('span', { class: 'th-sort__arrow', 'aria-hidden': 'true', text: active ? (state.sortDir === 'asc' ? '▲' : '▼') : '↕' }));
          th.appendChild(btn);
        } else {
          th.appendChild(document.createTextNode(col.label));
        }
        trh.appendChild(th);
      });
      thead.appendChild(trh);
      tbl.appendChild(thead);

      const tbody = h('tbody');
      slice.forEach(row => {
        const tr = h('tr', o.rowAttrs ? o.rowAttrs(row) : {});
        columns.forEach(col => {
          const td = h('td', {
            class: (col.align ? 'text-' + col.align : '') + (col.className ? ' ' + col.className : ''),
            dataset: col.key ? { label: col.label } : undefined
          });
          const content = cellContent(col, row);
          if (content instanceof Node) td.appendChild(content);
          else td.textContent = content;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      scroller.appendChild(tbl);

      if (pages > 1 || total > pageSize) {
        pager.appendChild(button({ label: 'Prev', size: 'sm', variant: 'ghost', icon: 'chevronLeft', disabled: state.page <= 1, disabledReason: 'Already on the first page', onClick: () => { state.page--; render(); } }));
        pager.appendChild(h('span', { class: 'pager__info', text: 'Page ' + state.page + ' of ' + pages + ' · ' + total + ' rows' }));
        pager.appendChild(button({ label: 'Next', size: 'sm', variant: 'ghost', icon: 'chevronRight', disabled: state.page >= pages, disabledReason: 'Already on the last page', onClick: () => { state.page++; render(); } }));
      } else {
        pager.appendChild(h('span', { class: 'pager__info', text: total + ' row' + (total === 1 ? '' : 's') }));
      }
    }
    render();
    wrap.rerender = render;
    return wrap;
  }

  /* ------------------------------ forms ------------------------------ */
  function input(o) {
    const el = h('input', {
      class: 'input' + (o.className ? ' ' + o.className : ''),
      type: o.type || 'text', name: o.name || '', value: o.value === undefined || o.value === null ? '' : String(o.value),
      placeholder: o.placeholder || undefined, id: o.id || undefined,
      required: o.required || false, min: o.min, max: o.max, step: o.step,
      autocomplete: o.autocomplete || 'off',
      attrs: Object.assign({}, o.attrs, o.required ? { 'aria-required': 'true' } : {})
    });
    return el;
  }
  function select(o) {
    const el = h('select', {
      class: 'input select' + (o.className ? ' ' + o.className : ''),
      name: o.name || '', id: o.id || undefined, required: o.required || false,
      attrs: Object.assign({}, o.attrs, o.required ? { 'aria-required': 'true' } : {})
    });
    (o.options || []).forEach(opt => {
      const option = h('option', { value: String(opt.value), text: opt.label });
      if (String(opt.value) === String(o.value)) option.selected = true;
      if (opt.disabled) option.disabled = true;
      el.appendChild(option);
    });
    return el;
  }
  function textarea(o) {
    return h('textarea', {
      class: 'input textarea' + (o.className ? ' ' + o.className : ''),
      name: o.name || '', id: o.id || undefined, placeholder: o.placeholder || undefined,
      rows: o.rows || 3, required: o.required || false,
      text: o.value || '',
      attrs: Object.assign({}, o.attrs, o.required ? { 'aria-required': 'true' } : {})
    });
  }
  function field(labelText, control, o) {
    o = o || {};
    const fid = control.id || control.name || ('f' + Math.random().toString(36).slice(2, 7));
    control.id = fid;
    const errorId = fid + '-err';
    const helpId = fid + '-help';
    const described = [];
    if (o.help) described.push(helpId);
    described.push(errorId);
    control.setAttribute('aria-describedby', described.join(' '));
    const wrap = h('div', { class: 'field' + (o.className ? ' ' + o.className : '') },
      h('label', { class: 'field__label', attrs: { for: fid } },
        labelText,
        o.required ? h('span', { class: 'field__req', text: ' *', attrs: { 'aria-label': 'required' } }) : null),
      control,
      o.help ? h('p', { class: 'field__help', id: helpId, text: o.help }) : null,
      h('p', { class: 'field__error', id: errorId, attrs: { 'aria-live': 'polite' } }));
    wrap.control = control;
    wrap.setError = (msg) => {
      const err = wrap.querySelector('.field__error');
      err.textContent = msg || '';
      wrap.classList.toggle('is-invalid', !!msg);
      control.setAttribute('aria-invalid', msg ? 'true' : 'false');
      if (msg) control.setAttribute('aria-describedby', described.join(' '));
    };
    return wrap;
  }
  function clearErrors(root) {
    root.querySelectorAll('.field').forEach(f => { if (f.setError) f.setError(''); });
    root.querySelectorAll('.form-alert').forEach(a => a.remove());
  }
  function formAlert(message, tone) {
    return h('div', { class: 'form-alert form-alert--' + (tone || 'error'), attrs: { role: 'alert' } }, icon('alert', 16), h('span', { text: message }));
  }
  /* Validate required fields inside a form container: native [required]
     controls (set by input/select/textarea) plus explicit [data-required]. */
  function validate(root) {
    clearErrors(root);
    let ok = true, first = null;
    root.querySelectorAll('[data-required], [required]').forEach(ctrl => {
      const v = String(ctrl.value || '').trim();
      if (!v) {
        ok = false;
        const f = ctrl.closest('.field');
        if (f && f.setError) f.setError('This field is required.');
        if (!first) first = ctrl;
      }
    });
    root.querySelectorAll('[data-min-length]').forEach(ctrl => {
      const min = parseInt(ctrl.dataset.minLength, 10);
      const v = String(ctrl.value || '').trim();
      if (v && v.length < min) {
        ok = false;
        const f = ctrl.closest('.field');
        if (f && f.setError) f.setError('Must be at least ' + min + ' characters.');
        if (!first) first = ctrl;
      }
    });
    if (first) first.focus();
    return ok;
  }
  function fieldset(legendText, children) {
    return h('fieldset', { class: 'fieldset' },
      h('legend', { class: 'fieldset__legend', text: legendText }),
      h('div', { class: 'fieldset__grid' }, children));
  }

  /* ----------------------------- modals ------------------------------ */
  let modalStack = [];
  function modal(o) {
    const backdrop = h('div', { class: 'modal-backdrop' });
    const dialog = h('div', {
      class: 'modal' + (o.size === 'lg' ? ' modal--lg' : o.size === 'sm' ? ' modal--sm' : ''),
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title-' + (modalStack.length + 1) }
    });
    const titleId = 'modal-title-' + (modalStack.length + 1);
    dialog.setAttribute('aria-labelledby', titleId);
    const body = h('div', { class: 'modal__body' });
    if (o.body instanceof Node) body.appendChild(o.body);
    else if (Array.isArray(o.body)) append(body, o.body);

    const footer = h('footer', { class: 'modal__foot' });
    let closeFn = () => {};
    const actions = (o.actions || []).map(a =>
      button({
        label: a.label, variant: a.variant || 'secondary', icon: a.icon,
        disabled: a.disabled, disabledReason: a.disabledReason,
        onClick: async (ev) => {
          if (a.onClick) {
            const r = await a.onClick({ close: () => closeFn(), event: ev });
            if (r === false) return;
          }
          if (a.keepOpen) return;
          closeFn();
        }
      }));
    actions.forEach(a => footer.appendChild(a));

    dialog.appendChild(h('header', { class: 'modal__head' },
      h('h2', { class: 'modal__title', id: titleId, text: o.title || 'Dialog' }),
      button({ variant: 'ghost', size: 'sm', icon: 'close', title: 'Close dialog', onClick: () => closeFn(), className: 'modal__close' })));
    dialog.appendChild(body);
    if (actions.length) dialog.appendChild(footer);

    backdrop.appendChild(dialog);
    const prevFocus = document.activeElement;
    function onKey(ev) {
      if (ev.key === 'Escape') { ev.stopPropagation(); closeFn(); }
      if (ev.key === 'Tab') trapFocus(ev, dialog);
    }
    closeFn = function () {
      document.removeEventListener('keydown', onKey, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      modalStack = modalStack.filter(m => m !== api);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      if (o.onClose) o.onClose();
    };
    backdrop.addEventListener('mousedown', (ev) => { if (ev.target === backdrop && o.dismissable !== false) closeFn(); });
    document.addEventListener('keydown', onKey, true);
    document.getElementById('modal-root').appendChild(backdrop);
    const api = { close: closeFn, body, dialog };
    modalStack.push(api);
    /* focus first focusable */
    setTimeout(() => {
      const f = dialog.querySelector('input, select, textarea, button:not(.modal__close), [href]');
      (f || dialog).focus();
    }, 0);
    return api;
  }
  function trapFocus(ev, container) {
    const nodes = container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }
  function confirmDialog(o) {
    return new Promise(resolve => {
      let settled = false;
      const m = modal({
        title: o.title || 'Please confirm',
        size: 'sm',
        body: h('div', { class: 'confirm' },
          h('p', { text: o.message || 'Are you sure?' }),
          o.detail ? h('p', { class: 'muted small', text: o.detail }) : null),
        actions: [
          { label: o.cancelLabel || 'Cancel', variant: 'ghost', onClick: () => { settled = true; resolve(false); } },
          {
            label: o.confirmLabel || 'Confirm', variant: o.danger ? 'danger' : 'primary',
            onClick: () => { settled = true; resolve(true); }
          }
        ],
        onClose: () => { if (!settled) resolve(false); }
      });
      return m;
    });
  }

  /* ----------------------------- toasts ------------------------------ */
  function toast(message, tone) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const t = h('div', { class: 'toast toast--' + (tone || 'success'), attrs: { role: 'status' } },
      icon(tone === 'error' ? 'alert' : 'check', 16),
      h('span', { text: message }));
    root.appendChild(t);
    setTimeout(() => { t.classList.add('is-out'); setTimeout(() => t.remove(), 400); }, 3800);
  }

  /* ---------------------------- dropdowns ---------------------------- */
  function dropdown(o) {
    const wrap = h('div', { class: 'dropdown' + (o.className ? ' ' + o.className : '') });
    let panel = null;
    let items = normalizeItems(o.items);
    function normalizeItems(list) {
      if (typeof list === 'function') { try { list = list(); } catch (e) { list = []; } }
      return (list || []).slice();
    }
    function close() {
      if (panel) { panel.remove(); panel = null; wrap.classList.remove('is-open'); document.removeEventListener('mousedown', onDoc, true); document.removeEventListener('keydown', onEsc, true); }
    }
    function onDoc(ev) { if (!wrap.contains(ev.target)) close(); }
    function onEsc(ev) { if (ev.key === 'Escape') close(); }
    function renderPanel() {
      const p = h('div', { class: 'dropdown__panel', attrs: { role: 'menu' } });
      items.forEach(item => {
        if (item.divider) { p.appendChild(h('hr', { class: 'dropdown__divider' })); return; }
        if (item.header) { p.appendChild(h('p', { class: 'dropdown__header', text: item.header })); return; }
        const el = item.href
          ? h('a', { class: 'dropdown__item', href: item.href, attrs: { role: 'menuitem' } },
            item.icon ? icon(item.icon, 15) : null, h('span', { text: item.label }))
          : h('button', { class: 'dropdown__item', type: 'button', attrs: { role: 'menuitem' } },
            item.icon ? icon(item.icon, 15) : null, h('span', { text: item.label }));
        if (item.danger) el.classList.add('is-danger');
        if (item.disabled) { el.disabled = true; el.classList.add('is-disabled'); el.title = item.disabledReason || 'Not available'; }
        el.addEventListener('click', () => {
          close();
          if (item.onClick) item.onClick();
        });
        p.appendChild(el);
      });
      return p;
    }
    const trigger = o.trigger;
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => {
      if (panel) { close(); return; }
      panel = renderPanel();
      wrap.appendChild(panel);
      wrap.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
      setTimeout(() => {
        document.addEventListener('mousedown', onDoc, true);
        document.addEventListener('keydown', onEsc, true);
        const f = panel && panel.querySelector('button, a');
        if (f) f.focus();
      }, 0);
    });
    /* Re-parent the trigger into the wrapper and put the wrapper exactly where
       the trigger was, so the control never disappears from the top bar. */
    if (trigger.parentNode) trigger.parentNode.insertBefore(wrap, trigger);
    wrap.appendChild(trigger);
    wrap.closeDropdown = close;
    /* setItems accepts an array or a builder function; rebuilds the open panel in place */
    wrap.setItems = (list) => {
      items = normalizeItems(list);
      if (panel) {
        const fresh = renderPanel();
        wrap.replaceChild(fresh, panel);
        panel = fresh;
      }
    };
    return wrap;
  }

  /* ------------------------------- tabs ------------------------------ */
  function tabs(o) {
    const nav = h('div', { class: 'tabs', attrs: { role: 'tablist', 'aria-label': o.label || 'Sections' } });
    (o.items || []).forEach(it => {
      const active = it.key === o.active;
      const b = h('button', {
        class: 'tab' + (active ? ' is-active' : ''), type: 'button',
        attrs: { role: 'tab', 'aria-selected': active ? 'true' : 'false', id: 'tab-' + it.key },
        onClick: () => { if (!active) o.onChange(it.key); }
      },
        h('span', { text: it.label }),
        it.count !== undefined && it.count !== null ? h('span', { class: 'tab__count', text: String(it.count) }) : null);
      nav.appendChild(b);
    });
    return nav;
  }

  /* --------------------------- pagination ---------------------------- */
  function paginate(arr, page, size) {
    const p = Math.max(1, page), s = size || 15;
    return arr.slice((p - 1) * s, p * s);
  }

  /* ------------------------------ CSV -------------------------------- */
  function csvCell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function exportCSV(filename, headers, rows) {
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach(r => lines.push(r.map(csvCell).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, attrs: { download: filename } });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 400);
    toast('Exported ' + filename, 'success');
  }

  /* --------------------------- SVG charts ---------------------------- */
  /* Horizontal bar chart. items: [{label, value, tone}] */
  function barChartH(items, o) {
    o = o || {};
    const width = o.width || 560, rowH = 30, padL = o.padL || 150, padR = 70, padT = 8;
    const height = Math.max(40, items.length * rowH + padT * 2);
    const svg = svgEl(width, height, 'bar-chart');
    if (!items.length) { svg.appendChild(textEl(10, 20, 'No data', { class: 'chart-empty' })); return svg; }
    const max = Math.max.apply(null, items.map(i => i.value).concat([1]));
    items.forEach((it, i) => {
      const y = padT + i * rowH;
      const barW = Math.max(2, Math.round((width - padL - padR) * (it.value / max)));
      const color = toneColor(it.tone);
      svg.appendChild(textEl(padL - 8, y + 15, truncate(it.label, 20), { 'text-anchor': 'end', class: 'chart-label' }));
      svg.appendChild(rectEl(padL, y + 6, barW, 15, color, 3));
      svg.appendChild(textEl(padL + barW + 6, y + 17, o.formatValue ? o.formatValue(it.value) : String(it.value), { class: 'chart-value' }));
    });
    return svg;
  }
  /* Vertical bar chart. items: [{label, value}] */
  function barChartV(items, o) {
    o = o || {};
    const width = o.width || 560, height = o.height || 220;
    const padL = 54, padR = 12, padT = 14, padB = 42;
    const svg = svgEl(width, height, 'bar-chart bar-chart--v');
    if (!items.length) { svg.appendChild(textEl(10, 20, 'No data', { class: 'chart-empty' })); return svg; }
    const max = Math.max.apply(null, items.map(i => i.value).concat([1]));
    const plotW = width - padL - padR, plotH = height - padT - padB;
    /* gridlines */
    for (let g = 0; g <= 4; g++) {
      const gy = padT + plotH - (plotH * g / 4);
      svg.appendChild(lineEl(padL, gy, width - padR, gy, 'grid'));
      svg.appendChild(textEl(padL - 6, gy + 4, o.formatAxis ? o.formatAxis(max * g / 4) : String(Math.round(max * g / 4)), { 'text-anchor': 'end', class: 'chart-axis' }));
    }
    const slot = plotW / items.length;
    const barW = Math.max(6, Math.min(48, slot * 0.6));
    items.forEach((it, i) => {
      const x = padL + slot * i + (slot - barW) / 2;
      const hgt = Math.max(2, plotH * (it.value / max));
      const y = padT + plotH - hgt;
      svg.appendChild(rectEl(x, y, barW, hgt, it.tone ? toneColor(it.tone) : '#2E6FA3', 3));
      svg.appendChild(textEl(x + barW / 2, height - padB + 16, truncate(it.label, 8), { 'text-anchor': 'middle', class: 'chart-axis' }));
      if (it.value > 0) svg.appendChild(textEl(x + barW / 2, y - 5, o.formatValue ? o.formatValue(it.value) : String(it.value), { 'text-anchor': 'middle', class: 'chart-value' }));
    });
    return svg;
  }
  function svgEl(w, hgt, cls) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + hgt);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', String(hgt));
    svg.setAttribute('role', 'img');
    svg.setAttribute('class', cls || '');
    return svg;
  }
  function rectEl(x, y, w, hgt, fill, rx) {
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', w); r.setAttribute('height', hgt);
    r.setAttribute('fill', fill); r.setAttribute('rx', String(rx || 0));
    return r;
  }
  function lineEl(x1, y1, x2, y2, cls) {
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    l.setAttribute('class', cls || '');
    return l;
  }
  function textEl(x, y, str, attrs) {
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('x', x); t.setAttribute('y', y);
    Object.keys(attrs || {}).forEach(k => { if (k !== 'class') t.setAttribute(k, attrs[k]); });
    if (attrs && attrs.class) t.setAttribute('class', attrs.class);
    t.textContent = str;
    return t;
  }
  function toneColor(tone) {
    return ({ navy: '#193B5B', blue: '#2E6FA3', green: '#2E7D4F', amber: '#C77700', red: '#B4302A', grey: '#7A8699' })[tone] || '#2E6FA3';
  }
  function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /* ---------------------- misc shared partials ----------------------- */
  function pageActions(children) { return h('div', { class: 'page-actions' }, children); }
  function sectionTitle(text) { return h('h2', { class: 'section-title', text: text }); }
  function statRow(cards) {
    const row = h('div', { class: 'stat-row' });
    (cards || []).filter(Boolean).forEach(c => row.appendChild(c));
    return row;
  }
  function kv(label, value) {
    return h('div', { class: 'kv' }, h('dt', { class: 'kv__k', text: label }), h('dd', { class: 'kv__v' }, value instanceof Node ? value : String(value === null || value === undefined || value === '' ? '—' : value)));
  }
  function demoChip() { return h('span', { class: 'chip-demo', text: 'Demo data', attrs: { title: 'This record is fictional demo data.' } }); }
  function banner(tone, message, actionNodes) {
    return h('div', { class: 'banner banner--' + tone, attrs: { role: tone === 'red' ? 'alert' : 'status' } },
      icon(tone === 'red' ? 'alert' : 'clock', 16),
      h('span', { class: 'banner__text', text: message }),
      actionNodes ? h('span', { class: 'banner__actions' }, actionNodes) : null);
  }
  function permissionsNote(text) {
    return h('p', { class: 'perm-note' }, icon('roles', 15), h('span', { text: text || 'Frontend demo permissions only — the PHP backend must enforce every rule server-side.' }));
  }
  function printButton(label) {
    return button({ label: label || 'Print', icon: 'print', variant: 'secondary', onClick: () => window.print() });
  }
  function exportButton(filename, headers, rows, disabledReason) {
    const can = Store.can('reports.export');
    return button({
      label: 'Export CSV', icon: 'download', variant: 'secondary', className: 'is-export',
      disabled: !can, disabledReason: disabledReason || 'Your demo role does not have reports.export permission.',
      onClick: () => exportCSV(filename, headers, rows)
    });
  }
  function backLink(href, label) {
    return h('a', { class: 'back-link', href: href }, icon('chevronLeft', 14), h('span', { text: label || 'Back' }));
  }

  return {
    h, clear, esc, icon, loading, emptyState, errorState, button, linkButton,
    badge, flagBadge, card, statCard, fmtMoney, fmtWeight, fmtDate, fmtDateTime, fmtSource,
    table, input, select, textarea, field, clearErrors, formAlert, validate, fieldset,
    modal, confirmDialog, toast, dropdown, tabs, paginate, exportCSV,
    barChartH, barChartV, pageActions, sectionTitle, statRow, kv, demoChip, banner, permissionsNote,
    printButton, exportButton, backLink
  };
})();
