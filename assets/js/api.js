/*
 * api.js — data-access adapter. All screens talk to THIS module only; screen
 * code never touches localStorage directly, so the demo backend can later be
 * swapped for a raw PHP/MySQL API without rewriting views.
 *
 * MODE SWITCH
 *   API.setMode('demo')  — default: seeded data + localStorage (this prototype)
 *   API.setMode('api')   — fetch() against API.baseUrl (future PHP endpoints)
 *
 * In `api` mode every call goes to same-origin HTTP endpoints under baseUrl
 * (default "/api") with `credentials: 'same-origin'`. Loading, network and
 * authorization errors are surfaced as ApiError and rendered by the views —
 * API errors are NEVER silently replaced with demo data.
 *
 * SECURITY: demo mode applies no real security. The PHP backend must enforce
 * authentication, authorization, record ownership and approval rules on every
 * request. Frontend role checks are not a security boundary.
 */
const API = (function () {
  'use strict';

  const config = { mode: 'demo', baseUrl: '/api', delayMs: 110 };

  class ApiError extends Error {
    constructor(status, message) {
      super(message || 'Request failed');
      this.name = 'ApiError';
      this.status = status;
    }
  }

  function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

  /* Simulated latency + optional demo error switch (Settings → Demo controls). */
  async function demoOp(fn) {
    if (config.delayMs > 0) await delay(config.delayMs);
    const s = Store.settings();
    if (s.simulateErrors) {
      throw new ApiError(500, 'Simulated API failure (demo control is ON in Settings → Demo controls).');
    }
    return fn();
  }

  async function http(method, path, body) {
    let res;
    try {
      res = await fetch(config.baseUrl + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        credentials: 'same-origin',
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      throw new ApiError(0, 'Network error — could not reach ' + config.baseUrl + path);
    }
    if (res.status === 401 || res.status === 403) {
      throw new ApiError(res.status, 'Not authorized to perform this action.');
    }
    if (res.status === 204) return null;
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      throw new ApiError(res.status, (data && data.message) || ('Request failed (' + res.status + ')'));
    }
    return data;
  }

  /* ======================================================================
   * Suggested future endpoints (raw PHP). Each demo method documents its URL.
   * ==================================================================== */
  const inApi = () => config.mode === 'api';

  /* ---------------------------- dashboard ---------------------------- */
  async function dashboard(params) {
    if (inApi()) return http('GET', '/dashboard' + qs(params));
    return demoOp(() => computeDashboard(params || {}));
  }

  function qs(params) {
    if (!params) return '';
    const parts = Object.keys(params).filter(k => params[k] !== undefined && params[k] !== null && params[k] !== '')
      .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
    return parts.length ? '?' + parts.join('&') : '';
  }

  function activeStatuses() { return Store.get().trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled'); }

  function hoursSince(iso) {
    const now = new Date(Store.nowISO()).getTime();
    const then = new Date(iso).getTime();
    return (now - then) / 3600000;
  }

  function computeDashboard(params) {
    const d = Store.get();
    const s = Store.settings();
    const from = params.from || null, to = params.to || null;
    const inRange = (iso) => (!from || iso >= from) && (!to || iso <= to);
    let trips = d.trips.slice();
    if (Store.isDriverRole()) {
      const me = Store.scopedDriverId();
      trips = trips.filter(t => t.driverId === me);
    }
    const ranged = trips.filter(t => inRange(t.createdAtISO));
    const active = ranged.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled');
    const byStatus = {};
    ranged.forEach(t => { byStatus[t.status] = (byStatus[t.status] || 0) + 1; });

    const threshold = s.alertThresholdHours;
    const waitingTooLong = active.filter(t =>
      ['Waiting Load', 'Loading', 'At Origin', 'Assigned'].indexOf(t.status) !== -1 &&
      hoursSince(t.lastUpdateISO) > threshold);

    const dueToday = active.filter(t => t.plannedDeliveryISO === s.todayISO);

    const tonnesTransported = ranged
      .filter(t => ['Completed', 'Delivered/Offloaded'].indexOf(t.status) !== -1)
      .reduce((sum, t) => sum + (t.plannedTonnesMt || 0), 0);

    /* invoices (demo + api share the same shapes) */
    const invoices = d.invoices || [];
    const nonVoid = invoices.filter(i => i.status !== 'Void');
    const invoicingExVat = nonVoid.reduce((sum, i) => sum + Money.invoiceTotals(i.lines, i.vatRateBps).subtotalKobo, 0);
    const outstanding = nonVoid.filter(i => ['Issued', 'Part Paid', 'Overdue'].indexOf(i.status) !== -1)
      .reduce((sum, i) => sum + Money.outstandingKobo(i), 0);

    const expensesAwaiting = (d.expenses || []).filter(e =>
      e.bucket === 'operating' && !e.reconciled && ['Approved', 'Disbursed', 'Submitted'].indexOf(e.status) !== -1);
    const expensesAwaitingKobo = expensesAwaiting.reduce((sum, e) => sum + (e.amountKobo || 0), 0);

    /* driver balances requiring attention */
    const attention = [];
    (d.drivers || []).forEach(dr => {
      if (Store.isDriverRole() && dr.id !== Store.scopedDriverId()) return;
      const bal = Store.driverBalanceKobo(dr.id);
      if (Math.abs(bal) >= s.driverAttentionThresholdKobo) attention.push({ driver: dr, balanceKobo: bal });
    });

    /* documents */
    const today = s.todayISO;
    const soon = new Date(new Date(today + 'T00:00:00').getTime() + 30 * 86400000).toISOString().slice(0, 10);
    const expiredTrucks = [];
    const expiringTrucks = [];
    (d.trucks || []).forEach(t => {
      ['insuranceExpiryISO', 'roadworthyExpiryISO', 'licenceExpiryISO'].forEach(k => {
        const v = t.docs && t.docs[k];
        if (!v) return;
        if (v < today) expiredTrucks.push({ truck: t, doc: k, expiry: v });
        else if (v <= soon) expiringTrucks.push({ truck: t, doc: k, expiry: v });
      });
    });
    const expiredLicences = (d.drivers || []).filter(dr => dr.licenceExpiryISO && dr.licenceExpiryISO < today);

    /* unbilled delivered waybills (driver role: own trips only) */
    let unbilled = (d.waybills || []).filter(w => w.status === 'Delivered' && !w.billedInvoiceId);
    const me = Store.isDriverRole() ? Store.scopedDriverId() : null;
    if (me) unbilled = unbilled.filter(w => {
      const t = (d.trips || []).find(x => x.id === w.tripId);
      return t && t.driverId === me;
    });

    const delayed = ranged.filter(t => t.status === 'Delayed');
    const onHold = ranged.filter(t => t.status === 'On Hold');

    /* tonnage by day for the chart (completed/delivered trips) */
    const tonnageByDay = {};
    ranged.filter(t => ['Completed', 'Delivered/Offloaded'].indexOf(t.status) !== -1).forEach(t => {
      const day = (t.lastUpdateISO || '').slice(0, 10);
      if (!day) return;
      tonnageByDay[day] = (tonnageByDay[day] || 0) + (t.plannedTonnesMt || 0);
    });

    /* invoice value by month (excl. VAT) */
    const invoiceByMonth = {};
    nonVoid.forEach(i => {
      const m = (i.dateISO || '').slice(0, 7);
      if (!m) return;
      invoiceByMonth[m] = (invoiceByMonth[m] || 0) + Money.invoiceTotals(i.lines, i.vatRateBps).subtotalKobo;
    });

    const activity = (d.audit || []).slice().sort((a, b) => b.atISO.localeCompare(a.atISO)).slice(0, 12);

    /* advances awaiting approval/disbursement (finance dashboard) */
    const advAwaiting = (d.advances || []).filter(a => a.status === 'Requested' || a.status === 'Approved');
    const advAwaitingKobo = advAwaiting.reduce((sum, a) => sum + (a.amountKobo || 0), 0);

    /* VAT held separate from revenue (never merged into the revenue figure) */
    const vatCollected = nonVoid.reduce((sum, i) => sum + Money.invoiceTotals(i.lines, i.vatRateBps).vatKobo, 0);

    /* loans — only roles with debt.view see the loan book; drivers see their own */
    let loans = Store.can('debt.view') ? (d.loans || []) : [];
    if (me) loans = loans.filter(l => l.driverId === me);
    const loanAgg = loans.map(l => {
      const m = Store.loanMath(l);
      return {
        id: l.id, driverId: l.driverId, purpose: l.purpose,
        principalKobo: l.principalKobo, disbursedISO: l.disbursedISO,
        paidKobo: m.paidKobo, outstandingKobo: m.outstandingKobo, status: m.status
      };
    }).sort((a, b) => b.outstandingKobo - a.outstandingKobo);

    return {
      range: { from, to },
      activeCount: active.length,
      waitingCount: active.filter(t => t.status === 'Waiting Load').length,
      loadedCount: active.filter(t => t.status === 'Loaded').length,
      inTransitCount: active.filter(t => t.status === 'In Transit').length,
      dueTodayCount: dueToday.length,
      tonnesTransportedMt: tonnesTransported,
      invoicingExVatKobo: invoicingExVat,
      expensesAwaitingKobo,
      expensesAwaitingCount: expensesAwaiting.length,
      outstandingInvoicesKobo: outstanding,
      outstandingInvoicesCount: nonVoid.filter(i => ['Issued', 'Part Paid', 'Overdue'].indexOf(i.status) !== -1).length,
      vatCollectedKobo: vatCollected,
      loansActiveCount: loanAgg.filter(l => l.status === 'Active').length,
      loansOutstandingKobo: loanAgg.reduce((sum, l) => sum + l.outstandingKobo, 0),
      loansCollectedKobo: loanAgg.reduce((sum, l) => sum + l.paidKobo, 0),
      loansTotalKobo: loanAgg.reduce((sum, l) => sum + l.principalKobo, 0),
      loans: loanAgg.slice(0, 6),
      advancesAwaitingCount: advAwaiting.length,
      advancesAwaitingKobo: advAwaitingKobo,
      driverAttention: attention,
      delayed, onHold, waitingTooLong,
      dueTodayTrips: dueToday.slice(0, 10),
      expiredDocs: me
        ? expiredLicences.filter(dr => dr.id === me).map(dr => ({ driver: dr, doc: 'licenceExpiryISO', expiry: dr.licenceExpiryISO }))
        : expiredTrucks.concat(expiredLicences.map(dr => ({ driver: dr, doc: 'licenceExpiryISO', expiry: dr.licenceExpiryISO }))),
      expiringDocs: me ? [] : expiringTrucks,
      unbilledWaybills: unbilled,
      byStatus, tonnageByDay, invoiceByMonth, activity,
      tripCount: ranged.length,
      demoDriverOnly: Store.isDriverRole()
    };
  }

  /* ------------------------------ trips ------------------------------ */
  async function listTrips(params) {
    if (inApi()) return http('GET', '/trips' + qs(params));
    return demoOp(() => {
      let rows = Store.list('trips').slice();
      if (Store.isDriverRole()) {
        const me = Store.scopedDriverId();
        rows = rows.filter(t => t.driverId === me);
      }
      const p = params || {};
      if (p.q) {
        const q = p.q.toLowerCase();
        rows = rows.filter(t => {
          const truck = Store.find('trucks', t.truckId);
          return (t.code + ' ' + Store.truckLabel(truck) + ' ' + Store.driverName(t.driverId) + ' ' +
            Store.routeName(t.routeId) + ' ' + (t.location || '') + ' ' + (t.cargoDesc || '')).toLowerCase().indexOf(q) !== -1;
        });
      }
      if (p.status) rows = rows.filter(t => t.status === p.status);
      if (p.routeId) rows = rows.filter(t => t.routeId === p.routeId);
      if (p.customerId) rows = rows.filter(t => t.customerId === p.customerId);
      if (p.truckId) rows = rows.filter(t => t.truckId === p.truckId);
      if (p.driverId) rows = rows.filter(t => t.driverId === p.driverId);
      if (p.location) rows = rows.filter(t => (t.location || '').toLowerCase().indexOf(String(p.location).toLowerCase()) !== -1);
      if (p.from) rows = rows.filter(t => (t.createdAtISO || '') >= p.from);
      if (p.to) rows = rows.filter(t => (t.createdAtISO || '') <= p.to + 'T23:59');
      return rows;
    });
  }

  async function getTrip(id) {
    if (inApi()) return http('GET', '/trips/' + encodeURIComponent(id));
    return demoOp(() => {
      const t = Store.find('trips', id);
      if (!t) throw new ApiError(404, 'Trip not found.');
      if (Store.isDriverRole() && t.driverId !== Store.scopedDriverId()) {
        throw new ApiError(403, 'The driver role can only open its own trips.');
      }
      return t;
    });
  }

  async function createTrip(data) {
    if (inApi()) return http('POST', '/trips', data);
    return demoOp(() => {
      if (!data.orderId) throw new ApiError(422, 'Customer order is required.');
      if (!data.routeId) throw new ApiError(422, 'Route is required.');
      if (!data.truckId) throw new ApiError(422, 'Truck is required.');
      if (!data.driverId) throw new ApiError(422, 'Driver is required.');
      const id = Store.nextId('trips', 'TRP-');
      const now = Store.nowISO();
      const trip = {
        id, code: id, orderId: data.orderId, customerId: data.customerId || (Store.find('orders', data.orderId) || {}).customerId,
        routeId: data.routeId, routeVersion: ((Store.find('routes', data.routeId) || {}).versions || []).length || 1,
        truckId: data.truckId, driverId: data.driverId, manifestId: null,
        status: 'Planned', location: data.location || '—', statusUnclear: false, sourceText: null,
        plannedPickupISO: data.plannedPickupISO || Store.todayISO(),
        plannedDeliveryISO: data.plannedDeliveryISO || Store.todayISO(),
        cargoDesc: data.cargoDesc || (Store.find('orders', data.orderId) || {}).cargo || '',
        plannedTonnesMt: data.plannedTonnesMt || 0, rateNairaPerTonne: data.rateNairaPerTonne || 0,
        createdAtISO: now, lastUpdateISO: now, notes: data.notes || '', attachments: [],
        statusHistory: [{ atISO: now, status: 'Planned', location: data.location || '—', userId: Store.getSession().userId, note: 'Trip created.', attachment: null }],
        reconciled: false, demo: true
      };
      Store.insert('trips', trip);
      const truck = Store.find('trucks', trip.truckId);
      if (truck && !truck.currentTripId) { truck.currentTripId = trip.id; if (trip.location !== '—') truck.location = trip.location; }
      Store.audit('trip.create', 'trip', id, 'Trip ' + id + ' created');
      return trip;
    });
  }

  async function updateTrip(id, patch) {
    if (inApi()) return http('PATCH', '/trips/' + encodeURIComponent(id), patch);
    return demoOp(() => {
      const t = Store.find('trips', id);
      if (!t) throw new ApiError(404, 'Trip not found.');
      const allowed = ['orderId', 'routeId', 'truckId', 'driverId', 'plannedPickupISO', 'plannedDeliveryISO',
        'cargoDesc', 'plannedTonnesMt', 'rateNairaPerTonne', 'notes', 'location', 'manifestId'];
      const clean = {};
      allowed.forEach(k => { if (k in patch) clean[k] = patch[k]; });
      Store.update('trips', id, clean);
      Store.audit('trip.edit', 'trip', id, 'Trip ' + id + ' updated');
      return Store.find('trips', id);
    });
  }

  async function removeTrip(id) {
    if (inApi()) return http('DELETE', '/trips/' + encodeURIComponent(id));
    return demoOp(() => {
      const t = Store.find('trips', id);
      if (!t) throw new ApiError(404, 'Trip not found.');
      if (t.status !== 'Planned' && t.status !== 'Cancelled') {
        throw new ApiError(409, 'Only Planned or Cancelled trips can be deleted.');
      }
      Store.remove('trips', id);
      Store.audit('trip.delete', 'trip', id, 'Trip ' + id + ' deleted');
      return true;
    });
  }

  /* Status update — ALWAYS appends a history event; never overwrites history. */
  async function updateTripStatus(id, patch) {
    if (inApi()) return http('POST', '/trips/' + encodeURIComponent(id) + '/status-events', patch);
    return demoOp(() => {
      const t = Store.find('trips', id);
      if (!t) throw new ApiError(404, 'Trip not found.');
      const allStatuses = Store.tripStatusFlow().concat(Store.tripStatusExceptions());
      if (!patch.status || allStatuses.indexOf(patch.status) === -1) {
        throw new ApiError(422, 'Choose a valid status.');
      }
      if (!patch.location || String(patch.location).trim().length < 2) {
        throw new ApiError(422, 'Location is required for a status update.');
      }
      const isException = Store.tripStatusExceptions().indexOf(patch.status) !== -1;
      if (isException && (!patch.note || String(patch.note).trim().length < 5)) {
        throw new ApiError(422, 'A reason/note is required for exception statuses (' + patch.status + ').');
      }
      if (t.statusUnclear && (!patch.note || String(patch.note).trim().length < 5)) {
        throw new ApiError(422, 'Confirming a source status requires a note.');
      }
      const atISO = patch.atISO || Store.nowISO();
      const event = {
        atISO: String(atISO).slice(0, 16), status: patch.status,
        location: String(patch.location).trim(), userId: Store.getSession().userId,
        note: String(patch.note || '').trim() || 'Status update.',
        attachment: patch.attachmentName || null
      };
      Store.save(d => {
        const trip = d.trips.find(x => x.id === id);
        trip.statusHistory.push(event);
        trip.status = event.status;
        trip.location = event.location;
        trip.lastUpdateISO = event.atISO;
        trip.statusUnclear = false; // dispatcher has now confirmed a status
        const truck = d.trucks.find(x => x.id === trip.truckId);
        if (truck) truck.location = event.location;
        const u = d.users.find(x => x.id === event.userId);
        d.audit.push({
          id: 'aud-' + Date.now(), atISO: event.atISO, userId: event.userId,
          action: 'trip.status.update', entity: 'trip', entityId: id,
          summary: 'Status changed to ' + event.status + ' at ' + event.location, demo: true, live: true
        });
        if (event.status === 'Delayed') {
          d.notifications.push({
            id: 'ntf-' + Date.now(), title: 'Trip delayed', body: trip.code + ' marked Delayed at ' + event.location + '.',
            atISO: event.atISO, read: false, href: '#/trips/' + trip.id, demo: true
          });
        }
      });
      return Store.find('trips', id);
    });
  }

  /* --------------------------- drivers/trucks ------------------------- */
  async function saveDriver(data) {
    if (inApi()) return data.id ? http('PATCH', '/drivers/' + data.id, data) : http('POST', '/drivers', data);
    return demoOp(() => {
      if (!data.name || data.name.trim().length < 2) throw new ApiError(422, 'Driver name is required.');
      if (data.id) {
        Store.update('drivers', data.id, data);
        Store.audit('driver.edit', 'driver', data.id, 'Driver record updated: ' + data.name);
        return Store.find('drivers', data.id);
      }
      const id = Store.nextId('drivers', 'drv-');
      const rec = Object.assign({ id, code: 'DRV-' + id.split('-')[1], status: 'Active', demo: true, notes: '' }, data, { id });
      Store.insert('drivers', rec);
      Store.audit('driver.create', 'driver', id, 'Driver created: ' + rec.name);
      return rec;
    });
  }

  async function saveTruck(data) {
    if (inApi()) return data.id ? http('PATCH', '/trucks/' + data.id, data) : http('POST', '/trucks', data);
    return demoOp(() => {
      if (!data.fleetCode && !data.regNo) throw new ApiError(422, 'Provide a fleet code, a registration number, or both.');
      if (data.id) {
        const prev = Store.find('trucks', data.id) || {};
        const patch = Object.assign({}, data);
        /* An explicit mapping is only stored when BOTH fields are present and changed together. */
        if (patch.fleetCode && patch.regNo) patch.mappingNote = 'Explicit fleet-code ↔ registration mapping recorded.';
        Store.update('trucks', data.id, patch);
        Store.audit('truck.edit', 'truck', data.id, 'Truck updated: ' + Store.truckLabel(Store.find('trucks', data.id)) +
          (prev.fleetCode !== patch.fleetCode || prev.regNo !== patch.regNo ? ' (mapping fields changed)' : ''));
        return Store.find('trucks', data.id);
      }
      const id = 'trk-' + String(Date.now()).slice(-6);
      const rec = Object.assign({
        id, status: 'Available', location: '—', driverId: null, currentTripId: null,
        assignmentConflict: false, maintenance: [], docs: {}, demo: true,
        mappingNote: data.fleetCode && data.regNo ? 'Explicit mapping recorded.' : (data.fleetCode ? 'Fleet code only.' : 'Registration number only.')
      }, data, { id });
      Store.insert('trucks', rec);
      Store.audit('truck.create', 'truck', id, 'Truck created: ' + Store.truckLabel(rec));
      return rec;
    });
  }

  /* ------------------------------ routes ----------------------------- */
  async function saveRoute(data) {
    if (inApi()) return data.id ? http('PATCH', '/routes/' + data.id, data) : http('POST', '/routes', data);
    return demoOp(() => {
      if (!data.name || !data.origin || !data.destination) throw new ApiError(422, 'Name, origin and destination are required.');
      if (data.id) {
        const r = Store.find('routes', data.id);
        if (!r) throw new ApiError(404, 'Route not found.');
        /* Rate/policy changes create a NEW version so completed trips keep theirs. */
        const last = r.versions[r.versions.length - 1];
        const policyChanged = data.tripAllowanceNaira !== undefined &&
          (data.tripAllowanceNaira !== last.tripAllowanceNaira ||
           data.mealAllowanceNaira !== last.mealAllowanceNaira ||
           data.rateNairaPerTonne !== last.rateNairaPerTonne);
        Store.save(d => {
          const route = d.routes.find(x => x.id === data.id);
          ['name', 'code', 'origin', 'destination', 'stops', 'distanceKm', 'durationHrs', 'notes', 'risks', 'fuelExpectation'].forEach(k => {
            if (k in data) route[k] = data[k];
          });
          if (policyChanged) {
            route.versions.push({
              v: route.versions.length + 1, effectiveFromISO: data.effectiveFromISO || Store.todayISO(),
              tripAllowanceNaira: data.tripAllowanceNaira, mealAllowanceNaira: data.mealAllowanceNaira,
              rateNairaPerTonne: data.rateNairaPerTonne, notes: 'Policy revision — existing trips keep their version.'
            });
          }
        });
        Store.audit('route.edit', 'route', data.id, 'Route updated: ' + data.name + (policyChanged ? ' (new policy version)' : ''));
        return Store.find('routes', data.id);
      }
      const id = 'rt-' + String(Date.now()).slice(-6);
      const rec = Object.assign({
        id, stops: [], notes: '', risks: [], fuelExpectation: { litresPer100km: 30 }, demo: true,
        versions: [{
          v: 1, effectiveFromISO: Store.todayISO(),
          tripAllowanceNaira: data.tripAllowanceNaira || 0, mealAllowanceNaira: data.mealAllowanceNaira || 0,
          rateNairaPerTonne: data.rateNairaPerTonne || null, notes: 'Baseline policy.'
        }]
      }, data, { id });
      delete rec.tripAllowanceNaira; delete rec.mealAllowanceNaira; delete rec.rateNairaPerTonne;
      Store.insert('routes', rec);
      Store.audit('route.create', 'route', id, 'Route created: ' + rec.name);
      return rec;
    });
  }

  /* ------------------------ customers & orders ------------------------ */
  async function saveCustomer(data) {
    if (inApi()) return data.id ? http('PATCH', '/customers/' + data.id, data) : http('POST', '/customers', data);
    return demoOp(() => {
      if (!data.name || data.name.trim().length < 2) throw new ApiError(422, 'Customer name is required.');
      if (data.id) {
        Store.update('customers', data.id, data);
        Store.audit('customer.edit', 'customer', data.id, 'Customer updated: ' + data.name);
        return Store.find('customers', data.id);
      }
      const id = 'cus-' + String(Date.now()).slice(-6);
      const seq = Store.list('customers').length + 1;
      const rec = Object.assign({ id, code: 'CUS-' + String(seq).padStart(3, '0'), billing: { terms: '', vatNo: '', invoiceEmail: '' }, notes: '', demo: true }, data, { id });
      Store.insert('customers', rec);
      Store.audit('customer.create', 'customer', id, 'Customer created: ' + rec.name);
      return rec;
    });
  }

  async function saveOrder(data) {
    if (inApi()) return data.id ? http('PATCH', '/orders/' + data.id, data) : http('POST', '/orders', data);
    return demoOp(() => {
      if (!data.customerId) throw new ApiError(422, 'Customer is required.');
      if (!data.ref || data.ref.trim().length < 3) throw new ApiError(422, 'Order reference is required.');
      if (data.id) {
        Store.update('orders', data.id, data);
        Store.audit('order.edit', 'order', data.id, 'Order updated: ' + data.ref);
        return Store.find('orders', data.id);
      }
      const id = 'ord-' + String(Date.now()).slice(-6);
      const rec = Object.assign({ id, status: 'Requested', notes: '', demo: true }, data, { id });
      Store.insert('orders', rec);
      Store.audit('order.create', 'order', id, 'Order created: ' + rec.ref);
      return rec;
    });
  }

  /* --------------------------- waybills ------------------------------ */
  async function listWaybills(params) {
    if (inApi()) return http('GET', '/waybills' + qs(params));
    return demoOp(() => {
      let rows = Store.list('waybills').slice();
      if (Store.isDriverRole()) {
        const me = Store.scopedDriverId();
        rows = rows.filter(w => { const t = Store.find('trips', w.tripId); return t && t.driverId === me; });
      }
      const p = params || {};
      if (p.q) {
        const q = p.q.toLowerCase();
        rows = rows.filter(w => (w.number + ' ' + Store.customerName(w.customerId)).toLowerCase().indexOf(q) !== -1);
      }
      if (p.status) rows = rows.filter(w => w.status === p.status);
      if (p.customerId) rows = rows.filter(w => w.customerId === p.customerId);
      if (p.unbilled) rows = rows.filter(w => w.status === 'Delivered' && !w.billedInvoiceId);
      return rows;
    });
  }

  async function createWaybill(data) {
    if (inApi()) return http('POST', '/waybills', data);
    return demoOp(() => {
      if (!data.number || String(data.number).trim() === '') throw new ApiError(422, 'Waybill number is required.');
      /* Waybill numbers are TEXT — leading zeros must survive. */
      const number = String(data.number).trim();
      if (Store.list('waybills').some(w => w.number === number)) throw new ApiError(409, 'Waybill number ' + number + ' already exists.');
      if (!data.tripId) throw new ApiError(422, 'Trip is required.');
      if (!data.weightMt || data.weightMt <= 0) throw new ApiError(422, 'Weight (tonnes) must be greater than zero.');
      const trip = Store.find('trips', data.tripId);
      const id = Store.nextId('waybills', 'wb-');
      const rec = {
        id, number, tripId: data.tripId, truckId: trip ? trip.truckId : null,
        customerId: trip ? trip.customerId : data.customerId, orderId: trip ? trip.orderId : data.orderId,
        description: data.description || trip && trip.cargoDesc || '', weightMt: Math.round(data.weightMt),
        rateNairaPerTonne: data.rateNairaPerTonne || (trip && trip.rateNairaPerTonne) || 0,
        status: 'Draft', createdAtISO: Store.nowISO(), verifiedAtISO: null, verifiedBy: null,
        billedInvoiceId: null, sourceDate: null, demo: true
      };
      Store.insert('waybills', rec);
      Store.audit('waybill.create', 'waybill', id, 'Waybill ' + number + ' created');
      return rec;
    });
  }

  async function verifyWaybill(id) {
    if (inApi()) return http('POST', '/waybills/' + encodeURIComponent(id) + '/verify');
    return demoOp(() => {
      const w = Store.find('waybills', id);
      if (!w) throw new ApiError(404, 'Waybill not found.');
      if (w.status === 'Billed') throw new ApiError(409, 'A billed waybill cannot be re-verified.');
      Store.update('waybills', id, { status: 'Verified', verifiedAtISO: Store.nowISO(), verifiedBy: Store.getSession().userId });
      Store.audit('waybill.verify', 'waybill', id, 'Waybill ' + w.number + ' verified');
      return Store.find('waybills', id);
    });
  }

  async function markWaybillDelivered(id) {
    if (inApi()) return http('POST', '/waybills/' + encodeURIComponent(id) + '/deliver');
    return demoOp(() => {
      const w = Store.find('waybills', id);
      if (!w) throw new ApiError(404, 'Waybill not found.');
      Store.update('waybills', id, { status: 'Delivered' });
      Store.audit('waybill.deliver', 'waybill', id, 'Waybill ' + w.number + ' marked delivered');
      return Store.find('waybills', id);
    });
  }

  async function removeWaybill(id) {
    if (inApi()) return http('DELETE', '/waybills/' + encodeURIComponent(id));
    return demoOp(() => {
      const w = Store.find('waybills', id);
      if (!w) throw new ApiError(404, 'Waybill not found.');
      if (w.status === 'Billed') throw new ApiError(409, 'Billed waybills cannot be removed (void the invoice instead).');
      if (w.status === 'Verified' && w.verifiedAtISO) throw new ApiError(409, 'Verified waybills cannot be removed in the demo.');
      Store.remove('waybills', id);
      Store.audit('waybill.delete', 'waybill', id, 'Waybill ' + w.number + ' removed');
      return true;
    });
  }

  /* --------------------------- manifests ----------------------------- */
  async function createManifest(data) {
    if (inApi()) return http('POST', '/manifests', data);
    return demoOp(() => {
      if (!data.title || data.title.trim().length < 3) throw new ApiError(422, 'Manifest title is required.');
      const id = Store.nextId('manifests', 'man-');
      const code = 'MAN-' + String(Store.list('manifests').length + 1).padStart(3, '0');
      const rec = Object.assign({
        id, code, status: 'Draft', tripIds: [], waybillIds: [], notes: '',
        dateSource: data.dateSource || Store.todayISO(), createdAtISO: Store.nowISO(), demo: true
      }, data, { id, code });
      Store.insert('manifests', rec);
      Store.audit('manifest.create', 'manifest', id, 'Manifest ' + code + ' created');
      return rec;
    });
  }

  async function updateManifest(id, patch) {
    if (inApi()) return http('PATCH', '/manifests/' + encodeURIComponent(id), patch);
    return demoOp(() => {
      const m = Store.find('manifests', id);
      if (!m) throw new ApiError(404, 'Manifest not found.');
      const allowed = ['title', 'notes', 'routeId', 'customerId', 'dateSource', 'status', 'tripIds', 'waybillIds'];
      const clean = {};
      allowed.forEach(k => { if (k in patch) clean[k] = patch[k]; });
      Store.update('manifests', id, clean);
      if ('status' in patch || 'title' in patch) {
        Store.audit('manifest.edit', 'manifest', id, 'Manifest ' + m.code + ' updated' + (patch.status ? ' → ' + patch.status : ''));
      }
      return Store.find('manifests', id);
    });
  }

  async function manifestAddTrip(manifestId, tripId) {
    if (inApi()) return http('POST', '/manifests/' + encodeURIComponent(manifestId) + '/trips', { tripId });
    return demoOp(() => {
      const m = Store.find('manifests', manifestId);
      const t = Store.find('trips', tripId);
      if (!m || !t) throw new ApiError(404, 'Manifest or trip not found.');
      if (m.status !== 'Draft') throw new ApiError(409, 'Trips can only be added to Draft manifests.');
      if (m.tripIds.indexOf(tripId) !== -1) throw new ApiError(409, 'Trip already on this manifest.');
      Store.save(d => {
        const mm = d.manifests.find(x => x.id === manifestId);
        mm.tripIds.push(tripId);
        const tt = d.trips.find(x => x.id === tripId);
        tt.manifestId = manifestId;
        d.audit.push({ id: 'aud-' + Date.now(), atISO: Store.nowISO(), userId: Store.getSession().userId, action: 'manifest.add.trip', entity: 'manifest', entityId: manifestId, summary: 'Trip ' + tripId + ' added to ' + mm.code, demo: true, live: true });
      });
      return Store.find('manifests', manifestId);
    });
  }

  async function manifestRemoveTrip(manifestId, tripId) {
    if (inApi()) return http('DELETE', '/manifests/' + encodeURIComponent(manifestId) + '/trips/' + encodeURIComponent(tripId));
    return demoOp(() => {
      const m = Store.find('manifests', manifestId);
      if (!m) throw new ApiError(404, 'Manifest not found.');
      if (m.status !== 'Draft') throw new ApiError(409, 'Trips can only be removed from Draft manifests.');
      Store.save(d => {
        const mm = d.manifests.find(x => x.id === manifestId);
        mm.tripIds = mm.tripIds.filter(x => x !== tripId);
        const tt = d.trips.find(x => x.id === tripId);
        if (tt && tt.manifestId === manifestId) tt.manifestId = null;
        d.audit.push({ id: 'aud-' + Date.now(), atISO: Store.nowISO(), userId: Store.getSession().userId, action: 'manifest.remove.trip', entity: 'manifest', entityId: manifestId, summary: 'Trip ' + tripId + ' removed from ' + mm.code, demo: true, live: true });
      });
      return Store.find('manifests', manifestId);
    });
  }

  /* --------------------- expenses & advances ------------------------- */
  async function listExpenses(params) {
    if (inApi()) return http('GET', '/expenses' + qs(params));
    return demoOp(() => {
      let rows = Store.list('expenses').slice();
      if (Store.isDriverRole()) {
        const me = Store.scopedDriverId();
        rows = rows.filter(e => e.driverId === me);
      }
      const p = params || {};
      if (p.bucket) rows = rows.filter(e => e.bucket === p.bucket);
      if (p.category) rows = rows.filter(e => e.category === p.category);
      if (p.status) rows = rows.filter(e => e.status === p.status);
      if (p.truckId) rows = rows.filter(e => e.truckId === p.truckId);
      if (p.tripId) rows = rows.filter(e => e.tripId === p.tripId);
      if (p.from) rows = rows.filter(e => e.dateISO >= p.from);
      if (p.to) rows = rows.filter(e => e.dateISO <= p.to);
      if (p.q) {
        const q = p.q.toLowerCase();
        rows = rows.filter(e => ((e.sourceLabel || '') + ' ' + (e.category || '') + ' ' + Store.truckShort(Store.find('trucks', e.truckId))).toLowerCase().indexOf(q) !== -1);
      }
      return rows;
    });
  }

  async function createExpense(data) {
    if (inApi()) return http('POST', '/expenses', data);
    return demoOp(() => {
      if (!data.category) throw new ApiError(422, 'Expense category is required.');
      if (!data.amountKobo || data.amountKobo <= 0) throw new ApiError(422, 'Amount must be greater than zero.');
      if (!data.dateISO) throw new ApiError(422, 'Date is required.');
      if (data.category === 'Fuel' && (!data.litres || data.litres <= 0)) {
        throw new ApiError(422, 'Fuel expenses require litres (and price per litre is calculated).');
      }
      const id = Store.nextId('expenses', 'exp-');
      const rec = {
        id, truckId: data.truckId || null,
        driverId: data.driverId || (Store.isDriverRole() ? Store.scopedDriverId() : null),
        tripId: data.tripId || null,
        category: data.category,
        sourceLabel: data.sourceLabel || data.category,
        amountKobo: Math.round(data.amountKobo), dateISO: data.dateISO,
        sourceDate: data.sourceDate || null,
        litres: data.litres || null,
        unitPriceKobo: data.litres ? Math.round(data.amountKobo / data.litres) : null,
        status: 'Submitted', bucket: data.bucket || 'operating',
        evidenceName: data.evidenceName || null, approvedBy: null, rejectReason: null,
        reconciled: false, submittedBy: Store.getSession().userId, notes: data.notes || '', demo: true
      };
      Store.insert('expenses', rec);
      Store.audit('expense.submit', 'expense', id, rec.category + ' ' + Money.format(rec.amountKobo) + ' submitted' + (rec.sourceLabel !== rec.category ? ' (source: ' + rec.sourceLabel + ')' : ''));
      return rec;
    });
  }

  async function decideExpense(id, decision, reason) {
    if (inApi()) return http('POST', '/expenses/' + encodeURIComponent(id) + '/' + (decision === 'approve' ? 'approve' : 'reject'), { reason });
    return demoOp(() => {
      const e = Store.find('expenses', id);
      if (!e) throw new ApiError(404, 'Expense not found.');
      if (e.status === 'Reconciled') throw new ApiError(409, 'A reconciled expense cannot be re-decided.');
      if (decision === 'approve') {
        Store.update('expenses', id, { status: 'Approved', approvedBy: Store.getSession().userId });
        Store.audit('expense.approve', 'expense', id, e.category + ' ' + Money.format(e.amountKobo) + ' approved');
      } else {
        if (!reason || reason.trim().length < 5) throw new ApiError(422, 'A rejection reason is required.');
        Store.update('expenses', id, { status: 'Rejected', rejectReason: reason.trim(), approvedBy: Store.getSession().userId });
        Store.audit('expense.reject', 'expense', id, e.category + ' ' + Money.format(e.amountKobo) + ' rejected: ' + reason.trim());
      }
      return Store.find('expenses', id);
    });
  }

  async function disburseExpense(id) {
    if (inApi()) return http('POST', '/expenses/' + encodeURIComponent(id) + '/disburse');
    return demoOp(() => {
      const e = Store.find('expenses', id);
      if (!e) throw new ApiError(404, 'Expense not found.');
      if (e.status !== 'Approved') throw new ApiError(409, 'Only approved expenses can be disbursed.');
      Store.update('expenses', id, { status: 'Disbursed' });
      Store.audit('expense.disburse', 'expense', id, e.category + ' ' + Money.format(e.amountKobo) + ' disbursed');
      return Store.find('expenses', id);
    });
  }

  async function createAdvance(data) {
    if (inApi()) return http('POST', '/advances', data);
    return demoOp(() => {
      if (!data.driverId) throw new ApiError(422, 'Driver is required.');
      if (!data.amountKobo || data.amountKobo <= 0) throw new ApiError(422, 'Amount must be greater than zero.');
      const id = Store.nextId('advances', 'adv-');
      const rec = {
        id, driverId: data.driverId, tripId: data.tripId || null, amountKobo: Math.round(data.amountKobo),
        requestedAtISO: Store.nowISO(), status: 'Requested', approvedBy: null, disbursedAtISO: null,
        notes: data.notes || '', demo: true
      };
      Store.insert('advances', rec);
      Store.audit('advance.request', 'advance', id, 'Cash advance ' + Money.format(rec.amountKobo) + ' requested for ' + Store.driverName(rec.driverId));
      Store.addNotification('Advance awaiting approval', Money.format(rec.amountKobo) + ' requested for ' + Store.driverName(rec.driverId) + '.', '#/expenses?tab=advances');
      return rec;
    });
  }

  async function decideAdvance(id, decision, reason) {
    if (inApi()) return http('POST', '/advances/' + encodeURIComponent(id) + '/' + decision, { reason });
    return demoOp(() => {
      const a = Store.find('advances', id);
      if (!a) throw new ApiError(404, 'Advance not found.');
      if (decision === 'approve') {
        Store.update('advances', id, { status: 'Approved', approvedBy: Store.getSession().userId });
        Store.audit('advance.approve', 'advance', id, 'Advance ' + Money.format(a.amountKobo) + ' approved for ' + Store.driverName(a.driverId));
      } else if (decision === 'reject') {
        if (!reason || reason.trim().length < 5) throw new ApiError(422, 'A rejection reason is required.');
        Store.update('advances', id, { status: 'Rejected', approvedBy: Store.getSession().userId, notes: (a.notes ? a.notes + ' — ' : '') + 'Rejected: ' + reason.trim() });
        Store.audit('advance.reject', 'advance', id, 'Advance ' + Money.format(a.amountKobo) + ' rejected: ' + reason.trim());
      } else if (decision === 'disburse') {
        if (a.status !== 'Approved') throw new ApiError(409, 'Only approved advances can be disbursed.');
        Store.update('advances', id, { status: 'Disbursed', disbursedAtISO: Store.nowISO() });
        Store.audit('advance.disburse', 'advance', id, 'Advance ' + Money.format(a.amountKobo) + ' disbursed to ' + Store.driverName(a.driverId));
        /* Disbursement is NOT an expense and NOT yet a driver debt — it is funds
           awaiting reconciliation, so no ledger debit is posted here. */
      } else {
        throw new ApiError(422, 'Unknown advance decision.');
      }
      return Store.find('advances', id);
    });
  }

  /* ------------------------- reconciliation -------------------------- */
  async function reconcileTrip(tripId, data) {
    if (inApi()) return http('POST', '/trips/' + encodeURIComponent(tripId) + '/reconcile', data);
    return demoOp(() => {
      const trip = Store.find('trips', tripId);
      if (!trip) throw new ApiError(404, 'Trip not found.');
      const supported = Math.round(data.supportedExpensesKobo || 0);
      const returned = Math.round(data.returnedFundsKobo || 0);
      const allowances = Math.round(data.allowancesOwedKobo || 0);
      const owedBy = Math.round(data.owedByDriverKobo || 0);
      const owedTo = Math.round(data.owedToDriverKobo || 0);
      const advance = Math.round(data.advanceKobo || 0);
      if (advance !== supported + returned + owedBy) {
        throw new ApiError(422, 'Advance must equal supported expenses + returned funds + amounts owed by the driver (' +
          Money.plain(advance) + ' ≠ ' + Money.plain(supported + returned + owedBy) + ' kobo check).');
      }
      const id = Store.nextId('reconciliations', 'rec-');
      const atISO = Store.nowISO();
      const rec = {
        id, tripId, atISO, userId: Store.getSession().userId,
        advanceKobo: advance, supportedExpensesKobo: supported, returnedFundsKobo: returned,
        allowancesOwedKobo: allowances, owedByDriverKobo: owedBy, owedToDriverKobo: owedTo,
        notes: data.notes || '', demo: true
      };
      Store.save(d => {
        d.reconciliations.push(rec);
        const t = d.trips.find(x => x.id === tripId);
        if (t) t.reconciled = true;
        /* Ledger postings (balance = amount owed TO driver; positive = company owes) */
        const push = (type, description, ref, dr, cr, explanation) => {
          d.ledgerTxns.push({
            id: 'ldg-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            driverId: trip.driverId, dateISO: atISO.slice(0, 10), type, description, ref,
            drKobo: dr, crKobo: cr, explanation: explanation || '', demo: true, live: true
          });
        };
        if (supported > 0) push('advance.supported', 'Reconciled: advance consumed by supported expenses', id, 0, supported, 'Reconciliation ' + id);
        if (returned > 0) push('advance.returned', 'Reconciliation: unspent advance returned', id, 0, returned, 'Reconciliation ' + id);
        if (owedBy > 0) push('owed.by.driver', 'Reconciliation: amount owed by driver (unsupported advance)', id, owedBy, 0, data.owedByNote || ('Reconciliation ' + id));
        if (owedTo > 0) push('owed.to.driver', 'Reconciliation: amount owed to driver', id, 0, owedTo, data.owedToNote || ('Reconciliation ' + id));
        if (allowances > 0) push('allowance.earned', 'Reconciliation: allowances owed to driver', id, 0, allowances, 'Route allowance policy');
        d.expenses.filter(e => e.tripId === tripId && e.bucket === 'operating' && e.status !== 'Rejected').forEach(e => {
          e.status = 'Reconciled'; e.reconciled = true;
        });
        d.advances.filter(a => a.tripId === tripId && (a.status === 'Disbursed' || a.status === 'Approved')).forEach(a => {
          a.status = 'Settled';
        });
        d.audit.push({
          id: 'aud-' + Date.now(), atISO, userId: Store.getSession().userId,
          action: 'expense.reconcile', entity: 'trip', entityId: tripId,
          summary: 'Trip ' + tripId + ' reconciled — supported ' + Money.plain(supported) + 'k, returned ' + Money.plain(returned) + 'k',
          demo: true, live: true
        });
      });
      return rec;
    });
  }

  /* ------------------------- driver ledger --------------------------- */
  async function ledger(driverId) {
    if (inApi()) return http('GET', '/ledger/' + encodeURIComponent(driverId));
    return demoOp(() => {
      if (Store.isDriverRole() && driverId !== Store.scopedDriverId()) {
        throw new ApiError(403, 'Drivers may only view their own account.');
      }
      return Store.ledgerFor(driverId);
    });
  }

  async function postLedgerEntry(data) {
    if (inApi()) return http('POST', '/ledger/' + encodeURIComponent(data.driverId) + '/entries', data);
    return demoOp(() => {
      if (!data.driverId) throw new ApiError(422, 'Driver is required.');
      if (!data.type) throw new ApiError(422, 'Transaction type is required.');
      const dr = Math.round(data.drKobo || 0), cr = Math.round(data.crKobo || 0);
      if (dr <= 0 && cr <= 0) throw new ApiError(422, 'Enter a debit or credit amount.');
      if (dr > 0 && cr > 0) throw new ApiError(422, 'Enter either a debit or a credit, not both.');
      const needsExplanation = data.type === 'adjustment' || data.type === 'disputed';
      if (needsExplanation && (!data.explanation || data.explanation.trim().length < 8)) {
        throw new ApiError(422, 'An explanation is required for adjustments/disputes.');
      }
      const id = Store.nextId('ledgerTxns', 'ldg-');
      const rec = {
        id, driverId: data.driverId, dateISO: data.dateISO || Store.todayISO(),
        type: data.type, description: data.description || (Store.LEDGER_TYPES[data.type] || {}).label || data.type,
        ref: data.ref || id, drKobo: dr, crKobo: cr,
        explanation: data.explanation || '', demo: true, live: true
      };
      Store.insert('ledgerTxns', rec);
      Store.audit('ledger.post', 'ledger', id, 'Ledger entry for ' + Store.driverName(data.driverId) + ': ' + rec.description +
        ' (' + (dr > 0 ? 'Dr ' + Money.plain(dr) : 'Cr ' + Money.plain(cr)) + ')');
      return rec;
    });
  }

  /* ------------------------------ loans ------------------------------ */
  async function listLoans(params) {
    if (inApi()) return http('GET', '/loans' + qs(params));
    return demoOp(() => {
      if (!Store.can('debt.view')) throw new ApiError(403, 'Your demo role cannot view loans (debt.view).');
      let rows = Store.list('loans').slice();
      if (Store.isDriverRole()) rows = rows.filter(l => l.driverId === Store.scopedDriverId());
      if (params && params.driverId) rows = rows.filter(l => l.driverId === params.driverId);
      return rows.sort((a, b) => String(b.disbursedISO).localeCompare(String(a.disbursedISO)));
    });
  }

  async function getLoan(id) {
    if (inApi()) return http('GET', '/loans/' + encodeURIComponent(id));
    return demoOp(() => {
      const loan = Store.find('loans', id);
      if (!loan) throw new ApiError(404, 'Loan not found.');
      if (!Store.can('debt.view')) throw new ApiError(403, 'Your demo role cannot view loans (debt.view).');
      if (Store.isDriverRole() && loan.driverId !== Store.scopedDriverId()) {
        throw new ApiError(403, 'Drivers may only view their own loans.');
      }
      return loan;
    });
  }

  async function createLoan(data) {
    if (inApi()) return http('POST', '/loans', data);
    return demoOp(() => {
      roleGuard('debt.create');
      if (!data.driverId || !Store.find('drivers', data.driverId)) throw new ApiError(422, 'Choose a valid driver.');
      const principal = Math.round(data.principalKobo || 0);
      if (principal <= 0) throw new ApiError(422, 'Principal must be greater than zero.');
      if (!data.purpose || String(data.purpose).trim().length < 3) throw new ApiError(422, 'Purpose is required.');
      const id = Store.nextId('loans', 'loan-');
      const rec = {
        id, driverId: data.driverId, principalKobo: principal,
        disbursedISO: data.disbursedISO || Store.todayISO(),
        purpose: String(data.purpose).trim(), note: (data.note || '').trim(),
        repayments: [], demo: true, live: true
      };
      Store.insert('loans', rec);
      Store.audit('loan.create', 'loan', id, 'Loan of ' + Money.plain(principal) + ' created for ' +
        Store.driverName(rec.driverId) + ' — ' + rec.purpose);
      return rec;
    });
  }

  async function recordLoanRepayment(data) {
    if (inApi()) return http('POST', '/loans/' + encodeURIComponent(data.loanId) + '/repayments', data);
    return demoOp(() => {
      roleGuard('debt.settle');
      const loan = Store.find('loans', data.loanId);
      if (!loan) throw new ApiError(404, 'Loan not found.');
      const amount = Math.round(data.amountKobo || 0);
      if (amount <= 0) throw new ApiError(422, 'Repayment amount must be greater than zero.');
      const m = Store.loanMath(loan);
      if (amount > m.outstandingKobo) {
        throw new ApiError(422, 'Repayment exceeds the outstanding balance of ' + Money.plain(m.outstandingKobo) + '.');
      }
      const rid = loan.id + '-r' + (loan.repayments.length + 1);
      const rec = {
        id: rid, dateISO: data.dateISO || Store.todayISO(), amountKobo: amount,
        method: data.method || 'Cash', ref: (data.ref || '').trim() || rid, note: (data.note || '').trim()
      };
      Store.save(d => {
        const l = d.loans.find(x => x.id === loan.id);
        l.repayments.push(rec);
      });
      Store.audit('loan.repay', 'loan', loan.id, 'Repayment of ' + Money.plain(amount) + ' recorded for ' +
        Store.driverName(loan.driverId) + ' (loan ' + loan.id + ')');
      return Store.find('loans', loan.id);
    });
  }

  /* --------------- payment hosts, domains & gateway history ---------- */
  const HOST_STATUSES = ['Active', 'Inactive'];
  const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

  async function listPaymentHosts() {
    if (inApi()) return http('GET', '/payment-hosts');
    return demoOp(() => {
      roleGuard('gateway.view');
      return Store.list('paymentHosts').slice().sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async function savePaymentHost(data) {
    if (inApi()) return http('POST', '/payment-hosts' + (data.id ? '/' + encodeURIComponent(data.id) : ''), data);
    return demoOp(() => {
      roleGuard('gateway.manage');
      const name = String(data.name || '').trim();
      const code = String(data.code || '').trim().toUpperCase();
      if (name.length < 2) throw new ApiError(422, 'Host name is required.');
      if (!code) throw new ApiError(422, 'Host code is required.');
      if (Store.gatewayVocab().modes.indexOf(data.mode) === -1) throw new ApiError(422, 'Mode must be live or test.');
      if (HOST_STATUSES.indexOf(data.status) === -1) throw new ApiError(422, 'Status must be Active or Inactive.');
      const dup = Store.list('paymentHosts').find(h => h.code === code && h.id !== data.id);
      if (dup) throw new ApiError(422, 'A host with code ' + code + ' already exists.');
      let rec;
      if (data.id) {
        rec = Store.find('paymentHosts', data.id);
        if (!rec) throw new ApiError(404, 'Payment host not found.');
        Store.save(d => {
          const t = d.paymentHosts.find(x => x.id === data.id);
          t.name = name; t.code = code; t.mode = data.mode; t.status = data.status;
          t.merchantRef = String(data.merchantRef || '').trim();
          t.notes = String(data.notes || '').trim();
        });
        Store.audit('host.save', 'paymentHost', rec.id, 'Payment host updated: ' + name + ' (' + code + ')');
      } else {
        const id = Store.nextId('paymentHosts', 'phost-');
        rec = {
          id, name, code, mode: data.mode, status: data.status,
          merchantRef: String(data.merchantRef || '').trim(),
          notes: String(data.notes || '').trim(),
          createdAtISO: Store.todayISO(), demo: true, live: true
        };
        Store.insert('paymentHosts', rec);
        Store.audit('host.create', 'paymentHost', id, 'Payment host created: ' + name + ' (' + code + ')');
      }
      return Store.find('paymentHosts', rec.id);
    });
  }

  async function listPaymentDomains(params) {
    if (inApi()) return http('GET', '/payment-domains' + qs(params));
    return demoOp(() => {
      roleGuard('gateway.view');
      let rows = Store.list('paymentDomains').slice();
      if (params && params.hostId) rows = rows.filter(d => d.hostId === params.hostId);
      return rows.sort((a, b) => String(b.addedISO).localeCompare(String(a.addedISO)));
    });
  }

  async function savePaymentDomain(data) {
    if (inApi()) return http('POST', '/payment-domains' + (data.id ? '/' + encodeURIComponent(data.id) : ''), data);
    return demoOp(() => {
      roleGuard('gateway.manage');
      const host = Store.find('paymentHosts', data.hostId);
      if (!host) throw new ApiError(422, 'Choose a valid payment host.');
      const domain = String(data.domain || '').trim().toLowerCase();
      if (!DOMAIN_RE.test(domain)) throw new ApiError(422, 'Enter a valid domain (e.g. pay.example.com).');
      if (Store.gatewayVocab().purposes.indexOf(data.purpose) === -1) throw new ApiError(422, 'Choose a domain purpose.');
      const status = data.status === 'Verified' ? 'Verified' : 'Pending';
      const dup = Store.list('paymentDomains').find(d => d.hostId === host.id && d.domain === domain && d.id !== data.id);
      if (dup) throw new ApiError(422, domain + ' is already registered with ' + host.name + '.');
      const wasVerified = data.id ? (Store.find('paymentDomains', data.id) || {}).status === 'Verified' : false;
      let rec;
      if (data.id) {
        rec = Store.find('paymentDomains', data.id);
        if (!rec) throw new ApiError(404, 'Domain not found.');
        Store.save(d => {
          const t = d.paymentDomains.find(x => x.id === data.id);
          t.hostId = host.id; t.domain = domain; t.purpose = data.purpose; t.status = status;
          if (status === 'Verified' && !wasVerified) t.lastCheckedISO = Store.todayISO();
        });
        Store.audit('domain.save', 'paymentDomain', rec.id, 'Domain updated: ' + domain + ' (' + host.name + ')');
      } else {
        const id = Store.nextId('paymentDomains', 'pdom-');
        rec = {
          id, hostId: host.id, domain, purpose: data.purpose, status,
          addedISO: Store.todayISO(), lastCheckedISO: status === 'Verified' ? Store.todayISO() : undefined,
          demo: true, live: true
        };
        Store.insert('paymentDomains', rec);
        Store.audit('domain.create', 'paymentDomain', id, 'Domain added to ' + host.name + ': ' + domain);
      }
      return Store.find('paymentDomains', rec.id);
    });
  }

  async function verifyPaymentDomain(id) {
    if (inApi()) return http('POST', '/payment-domains/' + encodeURIComponent(id) + '/verify');
    return demoOp(() => {
      roleGuard('gateway.manage');
      const rec = Store.find('paymentDomains', id);
      if (!rec) throw new ApiError(404, 'Domain not found.');
      Store.save(d => {
        const t = d.paymentDomains.find(x => x.id === id);
        t.status = 'Verified';
        t.lastCheckedISO = Store.todayISO();
      });
      Store.audit('domain.verify', 'paymentDomain', id, 'Domain verified: ' + rec.domain);
      return Store.find('paymentDomains', id);
    });
  }

  async function removePaymentDomain(id) {
    if (inApi()) return http('DELETE', '/payment-domains/' + encodeURIComponent(id));
    return demoOp(() => {
      roleGuard('gateway.manage');
      const rec = Store.find('paymentDomains', id);
      if (!rec) throw new ApiError(404, 'Domain not found.');
      Store.save(d => {
        d.paymentDomains = d.paymentDomains.filter(x => x.id !== id);
        /* history is preserved: payments keep a null domain link */
        d.gatewayPayments.forEach(p => { if (p.domainId === id) p.domainId = null; });
      });
      Store.audit('domain.remove', 'paymentDomain', id, 'Domain removed: ' + rec.domain);
      return { ok: true };
    });
  }

  async function listGatewayPayments(params) {
    if (inApi()) return http('GET', '/gateway-payments' + qs(params));
    return demoOp(() => {
      roleGuard('gateway.view');
      const p = params || {};
      let rows = Store.list('gatewayPayments').slice();
      if (p.hostId) rows = rows.filter(r => r.hostId === p.hostId);
      if (p.domainId) rows = rows.filter(r => r.domainId === p.domainId);
      if (p.status) rows = rows.filter(r => r.status === p.status);
      if (p.method) rows = rows.filter(r => r.method === p.method);
      if (p.from) rows = rows.filter(r => (r.paidISO || '').slice(0, 10) >= p.from);
      if (p.to) rows = rows.filter(r => (r.paidISO || '').slice(0, 10) <= p.to);
      if (p.q) {
        const q = String(p.q).toLowerCase();
        rows = rows.filter(r => (r.reference + ' ' + r.payerName + ' ' + r.id).toLowerCase().indexOf(q) !== -1);
      }
      return rows.sort((a, b) => String(b.paidISO).localeCompare(String(a.paidISO)));
    });
  }

  async function createGatewayPayment(data) {
    if (inApi()) return http('POST', '/gateway-payments', data);
    return demoOp(() => {
      roleGuard('payment.record');
      const host = Store.find('paymentHosts', data.hostId);
      if (!host) throw new ApiError(422, 'Choose a payment host.');
      if (data.domainId) {
        const dom = Store.find('paymentDomains', data.domainId);
        if (!dom || dom.hostId !== host.id) throw new ApiError(422, 'That domain does not belong to the selected host.');
      }
      const reference = String(data.reference || '').trim();
      if (!reference) throw new ApiError(422, 'Gateway reference is required.');
      if (Store.list('gatewayPayments').some(r => r.reference === reference)) {
        throw new ApiError(422, 'Reference ' + reference + ' already exists.');
      }
      const payerName = String(data.payerName || '').trim();
      if (!payerName) throw new ApiError(422, 'Payer name is required.');
      const amount = Math.round(data.amountKobo || 0);
      const fee = Math.round(data.feeKobo || 0);
      if (amount <= 0) throw new ApiError(422, 'Amount must be greater than zero.');
      if (fee < 0 || fee >= amount) throw new ApiError(422, 'Fee must be zero or positive and less than the amount.');
      if (Store.gatewayVocab().statuses.indexOf(data.status) === -1) throw new ApiError(422, 'Choose a valid status.');
      if (Store.gatewayVocab().methods.indexOf(data.method) === -1) throw new ApiError(422, 'Choose a valid method.');
      if (data.invoiceId && !Store.find('invoices', data.invoiceId)) throw new ApiError(422, 'Invoice not found.');
      const id = Store.nextId('gatewayPayments', 'gpay-');
      const rec = {
        id, hostId: host.id, domainId: data.domainId || null, reference,
        payerName, invoiceId: data.invoiceId || null,
        amountKobo: amount, feeKobo: fee, netKobo: amount - fee,
        method: data.method, status: data.status,
        paidISO: data.paidISO || Store.nowISO(), demo: true, live: true
      };
      Store.insert('gatewayPayments', rec);
      Store.audit('gateway.payment', 'gatewayPayment', id, 'Gateway payment ' + reference + ' recorded via ' +
        host.name + ': ' + Money.plain(amount) + ' (' + data.status + ')');
      return rec;
    });
  }

  /* ---------------------------- invoices ----------------------------- */
  async function listInvoices(params) {
    if (inApi()) return http('GET', '/invoices' + qs(params));
    return demoOp(() => {
      let rows = Store.list('invoices').slice();
      const p = params || {};
      if (p.status) rows = rows.filter(i => i.status === p.status);
      if (p.customerId) rows = rows.filter(i => i.customerId === p.customerId);
      if (p.q) {
        const q = p.q.toLowerCase();
        rows = rows.filter(i => (i.number + ' ' + Store.customerName(i.customerId)).toLowerCase().indexOf(q) !== -1);
      }
      return rows;
    });
  }

  async function getInvoice(id) {
    if (inApi()) return http('GET', '/invoices/' + encodeURIComponent(id));
    return demoOp(() => {
      const inv = Store.find('invoices', id);
      if (!inv) throw new ApiError(404, 'Invoice not found.');
      return inv;
    });
  }

  async function createInvoice(data) {
    if (inApi()) return http('POST', '/invoices', data);
    return demoOp(() => {
      if (!data.customerId) throw new ApiError(422, 'Customer is required.');
      const lines = (data.lines || []).filter(l => l.waybillNumber);
      if (!lines.length) throw new ApiError(422, 'Add at least one waybill line.');
      lines.forEach(l => {
        if (l.weightMt === undefined || l.weightMt === null || Number(l.weightMt) <= 0) {
          throw new ApiError(422, 'Every line needs a weight greater than zero.');
        }
        if (Number(l.rateNairaPerTonne) <= 0) throw new ApiError(422, 'Every line needs a rate per tonne.');
      });
      const id = Store.nextId('invoices', 'inv-');
      const seq = Store.list('invoices').length + 41;
      const rec = {
        id, number: data.number || ('DNL/INV/2026/0' + seq),
        customerId: data.customerId, orderId: data.orderId || null,
        dateISO: data.dateISO || Store.todayISO(),
        dateSource: data.dateSource || data.dateISO || Store.todayISO(),
        dueDateISO: data.dueDateISO || null,
        status: 'Draft',
        lines: lines.map(l => ({
          waybillId: l.waybillId || null, waybillNumber: String(l.waybillNumber),
          truckReg: l.truckReg || '', weightMt: Math.round(l.weightMt),
          rateNairaPerTonne: Number(l.rateNairaPerTonne)
        })),
        vatRateBps: Store.settings().vatRateBps,
        payments: [], bankSnapshot: Object.assign({}, Store.get().company.bank),
        notes: data.notes || '', issuedAtISO: null, demo: true
      };
      Store.insert('invoices', rec);
      Store.audit('invoice.create', 'invoice', id, 'Invoice ' + rec.number + ' drafted');
      return rec;
    });
  }

  async function issueInvoice(id) {
    if (inApi()) return http('POST', '/invoices/' + encodeURIComponent(id) + '/issue');
    return demoOp(() => {
      const inv = Store.find('invoices', id);
      if (!inv) throw new ApiError(404, 'Invoice not found.');
      if (inv.status !== 'Draft') throw new ApiError(409, 'Only draft invoices can be issued.');
      Store.save(d => {
        const i = d.invoices.find(x => x.id === id);
        i.status = 'Issued';
        i.issuedAtISO = Store.nowISO();
        /* mark waybills as billed */
        i.lines.forEach(l => {
          if (l.waybillId) {
            const w = d.waybills.find(x => x.id === l.waybillId);
            if (w) { w.billedInvoiceId = i.id; w.status = 'Billed'; }
          }
        });
        d.audit.push({ id: 'aud-' + Date.now(), atISO: Store.nowISO(), userId: Store.getSession().userId, action: 'invoice.issue', entity: 'invoice', entityId: id, summary: 'Invoice ' + i.number + ' issued', demo: true, live: true });
      });
      return Store.find('invoices', id);
    });
  }

  async function voidInvoice(id, reason) {
    if (inApi()) return http('POST', '/invoices/' + encodeURIComponent(id) + '/void', { reason });
    return demoOp(() => {
      const inv = Store.find('invoices', id);
      if (!inv) throw new ApiError(404, 'Invoice not found.');
      if (inv.status === 'Paid') throw new ApiError(409, 'Paid invoices cannot be voided in the demo.');
      if (inv.status === 'Void') throw new ApiError(409, 'Invoice is already void.');
      if (!reason || reason.trim().length < 5) throw new ApiError(422, 'A void reason is required.');
      Store.save(d => {
        const i = d.invoices.find(x => x.id === id);
        i.status = 'Void';
        i.notes = (i.notes ? i.notes + ' — ' : '') + 'Voided: ' + reason.trim();
        i.lines.forEach(l => {
          if (l.waybillId) {
            const w = d.waybills.find(x => x.id === l.waybillId);
            if (w && w.billedInvoiceId === i.id) { w.billedInvoiceId = null; w.status = 'Delivered'; }
          }
        });
        d.audit.push({ id: 'aud-' + Date.now(), atISO: Store.nowISO(), userId: Store.getSession().userId, action: 'invoice.void', entity: 'invoice', entityId: id, summary: 'Invoice ' + i.number + ' voided: ' + reason.trim(), demo: true, live: true });
      });
      return Store.find('invoices', id);
    });
  }

  async function recordPayment(id, data) {
    if (inApi()) return http('POST', '/invoices/' + encodeURIComponent(id) + '/payments', data);
    return demoOp(() => {
      const inv = Store.find('invoices', id);
      if (!inv) throw new ApiError(404, 'Invoice not found.');
      if (['Issued', 'Part Paid', 'Overdue'].indexOf(inv.status) === -1) {
        throw new ApiError(409, 'Payments can only be recorded against issued invoices.');
      }
      const amount = Math.round(data.amountKobo || 0);
      if (amount <= 0) throw new ApiError(422, 'Payment amount must be greater than zero.');
      const totals = Money.invoiceTotals(inv.lines, inv.vatRateBps);
      const outstanding = totals.totalKobo - Money.sumPayments(inv);
      if (amount > outstanding) throw new ApiError(422, 'Payment exceeds outstanding balance (' + Money.plain(outstanding) + ' kobo).');
      Store.save(d => {
        const i = d.invoices.find(x => x.id === id);
        i.payments.push({
          id: 'pay-' + Date.now(), dateISO: data.dateISO || Store.todayISO(),
          amountKobo: amount, mode: data.mode || 'Bank transfer',
          reference: data.reference || '', notes: data.notes || '', demo: true
        });
        const paid = Money.sumPayments(i);
        i.status = paid >= totals.totalKobo ? 'Paid' : 'Part Paid';
        d.audit.push({ id: 'aud-' + Date.now(), atISO: Store.nowISO(), userId: Store.getSession().userId, action: 'payment.record', entity: 'invoice', entityId: id, summary: 'Payment ' + Money.plain(amount) + 'k recorded against ' + i.number, demo: true, live: true });
      });
      return Store.find('invoices', id);
    });
  }

  /* ----------------------------- reports ----------------------------- */
  const REPORT_IDS = [
    'trips', 'truck-utilization', 'driver-statements', 'route-performance',
    'waybill-tonnage', 'expenses-advances', 'fuel', 'debt-aging',
    'customer-invoices', 'audit-history'
  ];

  async function runReport(reportId, params) {
    if (inApi()) return http('GET', '/reports/' + encodeURIComponent(reportId) + qs(params));
    return demoOp(() => buildReport(reportId, params || {}));
  }

  function buildReport(id, p) {
    const d = Store.get();
    const from = p.from || null, to = p.to || null;
    const inRange = (iso) => (!from || (iso || '') >= from) && (!to || (iso || '') <= to + 'T23:59');
    const cols = (arr) => arr;
    switch (id) {
      case 'trips':
        return {
          title: 'Trip & dispatch report',
          columns: cols(['Trip', 'Created', 'Customer', 'Route', 'Truck', 'Driver', 'Status', 'Location', 'Tonnes']),
          rows: d.trips.filter(t => inRange(t.createdAtISO)).map(t => [
            t.code, t.createdAtISO.slice(0, 10), Store.customerName(t.customerId), Store.routeName(t.routeId),
            Store.truckLabel(Store.find('trucks', t.truckId)), Store.driverName(t.driverId),
            t.status, t.location, Money.weight(t.plannedTonnesMt)
          ])
        };
      case 'truck-utilization':
        return {
          title: 'Truck status & utilization',
          columns: cols(['Truck', 'Fleet code', 'Registration', 'Status', 'Location', 'Current trip', 'Driver', 'Capacity (t)']),
          rows: d.trucks.map(t => [
            Store.truckLabel(t), t.fleetCode || '—', t.regNo || '—', t.status, t.location,
            t.assignmentConflict ? 'Unconfirmed (conflicting reports)' : (t.currentTripId || '—'),
            Store.driverName(t.driverId), String(t.capacityTonnes)
          ])
        };
      case 'driver-statements':
        return {
          title: 'Driver trips & balances',
          columns: cols(['Driver', 'Code', 'Trips (all)', 'Active trips', 'Completed', 'Opening', 'Debits', 'Credits', 'Closing balance']),
          rows: d.drivers.map(dr => {
            const trips = d.trips.filter(t => t.driverId === dr.id);
            const lg = Store.ledgerFor(dr.id);
            return [
              dr.name, dr.code, String(trips.length),
              String(trips.filter(t => t.status !== 'Completed' && t.status !== 'Cancelled').length),
              String(trips.filter(t => t.status === 'Completed').length),
              Money.plain(lg.openingKobo), Money.plain(lg.debitsKobo), Money.plain(lg.creditsKobo), Money.plain(lg.closingKobo)
            ];
          })
        };
      case 'route-performance':
        return {
          title: 'Route performance',
          columns: cols(['Route', 'Code', 'Distance (km)', 'Duration (h)', 'Trips', 'Completed', 'Delayed', 'Avg tonnes']),
          rows: d.routes.map(r => {
            const trips = d.trips.filter(t => t.routeId === r.id);
            const completed = trips.filter(t => t.status === 'Completed');
            const avg = completed.length ? Math.round(completed.reduce((s, t) => s + t.plannedTonnesMt, 0) / completed.length) : 0;
            return [
              r.name, r.code, String(r.distanceKm), String(r.durationHrs), String(trips.length),
              String(completed.length), String(trips.filter(t => t.status === 'Delayed').length), Money.weight(avg)
            ];
          })
        };
      case 'waybill-tonnage':
        return {
          title: 'Waybill & tonnage summary',
          columns: cols(['Waybill', 'Status', 'Customer', 'Trip', 'Description', 'Weight (t)', 'Rate/t (₦)', 'Amount (₦)', 'Invoiced']),
          rows: d.waybills.map(w => [
            w.number, w.status, Store.customerName(w.customerId), w.tripId || '—', w.description,
            Money.weight(w.weightMt), Money.plain(Money.fromNaira(w.rateNairaPerTonne)),
            Money.plain(Money.lineAmountKobo(w.weightMt, w.rateNairaPerTonne)),
            w.billedInvoiceId ? 'Yes' : 'No'
          ])
        };
      case 'expenses-advances':
        return {
          title: 'Expenses & advances',
          columns: cols(['Date', 'Source date', 'Category', 'Source label', 'Bucket', 'Truck', 'Amount (₦)', 'Status', 'Reconciled']),
          rows: d.expenses.map(e => [
            e.dateISO, e.sourceDate || '—', e.category, e.sourceLabel || '—',
            e.bucket === 'bashi' ? 'Bashi (separate)' : 'Operating',
            Store.truckShort(Store.find('trucks', e.truckId)), Money.plain(e.amountKobo),
            e.status, e.reconciled ? 'Yes' : 'No'
          ]).concat(d.advances.map(a => [
            (a.requestedAtISO || '').slice(0, 10), '—', 'Cash advance (NOT an expense)', '—', 'Advance',
            '—', Money.plain(a.amountKobo), a.status, a.status === 'Settled' ? 'Yes' : 'No'
          ]))
        };
      case 'fuel': {
        const fuel = d.expenses.filter(e => e.category === 'Fuel');
        return {
          title: 'Fuel litres & cost',
          columns: cols(['Date', 'Source date', 'Truck', 'Trip', 'Litres', 'Price/litre (₦)', 'Amount (₦)']),
          rows: fuel.map(e => [
            e.dateISO, e.sourceDate || '—', Store.truckShort(Store.find('trucks', e.truckId)),
            e.tripId || '—', String(e.litres || 0), Money.plain(e.unitPriceKobo || 0), Money.plain(e.amountKobo)
          ])
        };
      }
      case 'debt-aging': {
        const rows = [];
        d.drivers.forEach(dr => {
          const lg = Store.ledgerFor(dr.id);
          if (lg.closingKobo >= 0) return; // only amounts owed BY drivers age
          const oldest = lg.rows.filter(r => r.drKobo > 0 && r.type !== 'opening').sort((a, b) => a.dateISO.localeCompare(b.dateISO))[0];
          const ageDays = oldest ? Math.round((new Date(Store.todayISO()) - new Date(oldest.dateISO)) / 86400000) : 0;
          const bucket = ageDays > 60 ? '61+ days' : ageDays > 30 ? '31–60 days' : ageDays > 14 ? '15–30 days' : '0–14 days';
          rows.push([dr.name, dr.code, Money.plain(Math.abs(lg.closingKobo)), oldest ? oldest.dateISO : '—', String(ageDays), bucket]);
        });
        return { title: 'Debt aging (amounts owed by drivers)', columns: cols(['Driver', 'Code', 'Amount owed (₦)', 'Oldest item', 'Age (days)', 'Aging bucket']), rows };
      }
      case 'customer-invoices':
        return {
          title: 'Customer invoices & payments',
          columns: cols(['Invoice', 'Customer', 'Order ref', 'Date (source)', 'Status', 'Subtotal excl. VAT (₦)', 'VAT (₦)', 'Total (₦)', 'Paid (₦)', 'Outstanding (₦)']),
          rows: d.invoices.map(i => {
            const t = Money.invoiceTotals(i.lines, i.vatRateBps);
            return [
              i.number, Store.customerName(i.customerId),
              (Store.find('orders', i.orderId) || {}).ref || '—',
              i.dateSource || i.dateISO, i.status,
              Money.plain(t.subtotalKobo), Money.plain(t.vatKobo), Money.plain(t.totalKobo),
              Money.plain(Money.sumPayments(i)), Money.plain(Money.outstandingKobo(i))
            ];
          })
        };
      case 'audit-history':
        return {
          title: 'Audit / activity history',
          columns: cols(['When', 'User', 'Action', 'Entity', 'Reference', 'What changed']),
          rows: d.audit.slice().sort((a, b) => b.atISO.localeCompare(a.atISO))
            .filter(a => inRange(a.atISO))
            .map(a => [a.atISO.replace('T', ' '), Store.userName(a.userId), a.action, a.entity, a.entityId, a.summary])
        };
      default:
        throw new ApiError(404, 'Unknown report: ' + id);
    }
  }

  /* ------------------------ users / roles / settings ------------------ */
  async function saveUser(data) {
    if (inApi()) return data.id ? http('PATCH', '/users/' + data.id, data) : http('POST', '/users', data);
    return demoOp(() => {
      if (!data.name || !data.email) throw new ApiError(422, 'Name and email are required.');
      if (data.id) {
        Store.update('users', data.id, data);
        Store.audit('user.edit', 'user', data.id, 'User updated: ' + data.name);
        return Store.find('users', data.id);
      }
      const id = 'u-' + String(Date.now()).slice(-6);
      const rec = Object.assign({ status: 'Active', lastLoginISO: null, demo: true }, data, { id });
      Store.insert('users', rec);
      Store.audit('user.create', 'user', id, 'User created: ' + rec.name);
      return rec;
    });
  }

  async function saveRole(roleKey, permissions) {
    if (inApi()) return http('PATCH', '/roles/' + encodeURIComponent(roleKey), { permissions });
    return demoOp(() => {
      Store.save(d => {
        const r = d.roles.find(x => x.key === roleKey);
        if (!r) throw new ApiError(404, 'Role not found.');
        r.permissions = permissions.slice();
      });
      Store.audit('role.edit', 'role', roleKey, 'Permissions updated for ' + roleKey + ' (' + permissions.length + ' granted)');
      return Store.currentRole();
    });
  }

  async function saveSettings(patch) {
    if (inApi()) return http('PATCH', '/settings', patch);
    return demoOp(() => {
      Store.save(d => { Object.assign(d.settings, patch); });
      Store.audit('settings.update', 'settings', 'settings', 'Settings updated: ' + Object.keys(patch).join(', '));
      return Store.settings();
    });
  }

  async function saveCompany(patch) {
    if (inApi()) return http('PATCH', '/settings/company', patch);
    return demoOp(() => {
      Store.save(d => { Object.assign(d.company, patch); });
      Store.audit('settings.update', 'settings', 'company', 'Company profile updated');
      return Store.get().company;
    });
  }

  /* ----------------------------- search ------------------------------ */
  async function search(q) {
    if (inApi()) return http('GET', '/search' + qs({ q }));
    return demoOp(() => {
      const term = String(q || '').trim().toLowerCase();
      if (!term) return [];
      const out = [];
      const push = (type, title, sub, href) => out.push({ type, title, sub, href });
      Store.list('trips').forEach(t => {
        if (Store.isDriverRole() && t.driverId !== Store.scopedDriverId()) return;
        const hay = (t.code + ' ' + t.location + ' ' + t.status + ' ' + Store.truckLabel(Store.find('trucks', t.truckId))).toLowerCase();
        if (hay.indexOf(term) !== -1) push('Trip', t.code + ' — ' + t.status, Store.routeName(t.routeId) + ' · ' + t.location, '#/trips/' + t.id);
      });
      Store.list('trucks').forEach(t => {
        const hay = Store.truckLabel(t).toLowerCase();
        if (hay.indexOf(term) !== -1) push('Truck', Store.truckLabel(t), t.status + ' · ' + t.location, '#/trucks/' + t.id);
      });
      Store.list('drivers').forEach(dr => {
        if (Store.isDriverRole() && dr.id !== Store.scopedDriverId()) return;
        if ((dr.name + ' ' + dr.code + ' ' + dr.licenceNo).toLowerCase().indexOf(term) !== -1) {
          push('Driver', dr.name, dr.code + ' · Licence ' + dr.licenceNo, '#/drivers/' + dr.id);
        }
      });
      Store.list('invoices').forEach(i => {
        if ((i.number + ' ' + Store.customerName(i.customerId)).toLowerCase().indexOf(term) !== -1) {
          push('Invoice', i.number, i.status + ' · ' + Store.customerName(i.customerId), '#/invoices/' + i.id);
        }
      });
      Store.list('waybills').forEach(w => {
        if (w.number.toLowerCase().indexOf(term) !== -1) {
          push('Waybill', 'Waybill ' + w.number, w.status + ' · ' + Store.customerName(w.customerId), '#/waybills?q=' + encodeURIComponent(w.number));
        }
      });
      Store.list('customers').forEach(c => {
        if ((c.name + ' ' + c.code).toLowerCase().indexOf(term) !== -1) push('Customer', c.name, c.code, '#/customers/' + c.id);
      });
      Store.list('orders').forEach(o => {
        if (o.ref.toLowerCase().indexOf(term) !== -1) push('Order', o.ref, Store.customerName(o.customerId), '#/orders/' + o.id);
      });
      if (Store.can('debt.view')) {
        Store.list('loans').forEach(l => {
          if (Store.isDriverRole() && l.driverId !== Store.scopedDriverId()) return;
          const m = Store.loanMath(l);
          const hay = (l.purpose + ' ' + Store.driverName(l.driverId) + ' ' + l.id).toLowerCase();
          if (hay.indexOf(term) !== -1) {
            push('Loan', 'Loan ' + l.id + ' — ' + m.status,
              Store.driverName(l.driverId) + ' · outstanding ' + Money.plain(m.outstandingKobo), '#/loans/' + l.id);
          }
        });
      }
      if (Store.can('gateway.view')) {
        Store.list('paymentHosts').forEach(h => {
          if ((h.name + ' ' + h.code + ' ' + h.merchantRef).toLowerCase().indexOf(term) !== -1) {
            push('Payment host', h.name, h.code + ' · ' + h.mode + ' · ' + h.status, '#/hosts/' + h.id);
          }
        });
        Store.list('paymentDomains').forEach(d => {
          if (d.domain.indexOf(term) !== -1) {
            push('Domain', d.domain, d.purpose + ' · ' + Store.paymentHostName(d.hostId), '#/domains?host=' + d.hostId);
          }
        });
        Store.list('gatewayPayments').forEach(r => {
          if ((r.reference + ' ' + r.payerName).toLowerCase().indexOf(term) !== -1) {
            push('Gateway payment', r.reference, r.payerName + ' · ' + r.status, '#/payments?q=' + encodeURIComponent(r.reference));
          }
        });
      }
      return out.slice(0, 10);
    });
  }

  /* --------------------------- role helpers --------------------------- */
  function roleGuard(code, message) {
    if (!Store.can(code)) throw new ApiError(403, message || ('Your demo role cannot perform this action (' + code + ').'));
  }

  return {
    config, ApiError,
    setMode(mode) { config.mode = mode === 'api' ? 'api' : 'demo'; },
    getMode() { return config.mode; },
    setBaseUrl(url) { config.baseUrl = url || '/api'; },
    dashboard, listTrips, getTrip, createTrip, updateTrip, removeTrip, updateTripStatus,
    saveDriver, saveTruck, saveRoute, saveCustomer, saveOrder,
    listWaybills, createWaybill, verifyWaybill, markWaybillDelivered, removeWaybill,
    createManifest, updateManifest, manifestAddTrip, manifestRemoveTrip,
    listExpenses, createExpense, decideExpense, disburseExpense,
    createAdvance, decideAdvance, reconcileTrip,
    ledger, postLedgerEntry, listLoans, getLoan, createLoan, recordLoanRepayment,
    listPaymentHosts, savePaymentHost, listPaymentDomains, savePaymentDomain,
    verifyPaymentDomain, removePaymentDomain, listGatewayPayments, createGatewayPayment,
    listInvoices, getInvoice, createInvoice, issueInvoice, voidInvoice, recordPayment,
    runReport, REPORT_IDS,
    saveUser, saveRole, saveSettings, saveCompany,
    search, roleGuard
  };
})();
