# DANLAWAN NIGERIA LIMITED — Logistics Operations Frontend

A polished, responsive **frontend-only** prototype for a logistics operations and
finance system: driver & truck management, dispatch and route management,
allowances, advances, expenses, driver debt/credit, driver loans, payment
gateways (hosts & domains) with gateway payment history, waybills, manifests
and customer invoices.

Built with **HTML5 + CSS3 + vanilla JavaScript (ES6+)** only — no frameworks, no
build step, no external CDN assets, no icon libraries (inline SVG/CSS only).

---

## ⚠️ Security notice (read first)

This is a **frontend demonstration**. The demo role switcher, hidden controls and
permission guards shape the *interface only* — **they are not a security
boundary**. The future raw **PHP + MySQL backend must enforce authentication,
authorization, record ownership and approval rules on every request**, and must
never trust anything sent by the browser. Frontend role checks provide no real
security, and no claim is made otherwise. The landing page sign-in is
demo-only too: a shared password (`demo1234`) lives in the seed data and all
checks run in the browser — the backend must verify credentials and issue a
real session.

---

## How to run

The app is static — any local web server works (needed so that `localStorage`
and relative assets behave normally; opening `index.html` via `file://` mostly
works but a server is recommended):

```bash
# option 1 — Python
python3 -m http.server 8080
# then open http://localhost:8080

# option 2 — Node (npx)
npx serve -l 8080
# then open http://localhost:8080
```

Open `http://localhost:8080/` in a modern browser. You land on the
**public landing page** — sign in with any demo account (shared password
`demo1234`, quick-fill chips on the card, or the *Launch live demo* button for
the admin account). Signed-in users land on the dashboard at `#/dashboard`;
**Sign out** (user menu) returns to the landing page, and guests hitting any
app route are redirected there. Each role gets a **dedicated dashboard screen**
chosen
automatically: Driver → *My dashboard* (own trips, waybills, ledger), Finance
Officer/Approver/Accountant → *Finance dashboard* (receivables, VAT, expenses,
advances), Operations Manager/Dispatcher/Fleet Officer → *Operations
dashboard* (dispatch focus), System Administrator/Auditor → *Overview*.

No build step, no dependencies, no installation.

---

## File structure

```
index.html                     — app shell (sidebar, topbar, page header, hosts)
assets/css/app.css             — design system + components + responsive + print
assets/js/seed-data.js         — demo/sample data (source figures preserved verbatim)
assets/js/permissions.js       — permission catalogue + default demo roles (RBAC)
assets/js/store.js             — localStorage persistence, session, money math, ledgers
assets/js/api.js               — data adapter: demo mode ↔ future PHP API mode
assets/js/ui.js                — DOM builder, tables, modals, toasts, SVG charts, CSV
assets/js/views/shared.js      — shared view helpers + status-update modal
assets/js/views/public.js      — public landing page & sign-in (pre-login mode)
assets/js/views/dashboard.js   — role-specific dashboards (driver / finance / operations / overview) + dispatch board
assets/js/views/trips.js       — trips list / create / detail (tabs)
assets/js/views/fleet.js       — drivers, driver statement, trucks, routes
assets/js/views/documents.js   — customers, orders, waybills, manifests (+ print views)
assets/js/views/finance.js     — expense workspace + driver ledger
assets/js/views/loans.js       — debt & loan management (loans, repayments, debt positions)
assets/js/views/payments.js    — payment hosts, domains & gateway payment history
assets/js/views/billing.js     — invoices (+ printable invoice) + reports
assets/js/views/admin.js       — access-restricted screen, users, roles, settings, audit
assets/js/app.js               — hash router, navigation, top bar, boot
tests/verify-seed.js           — acceptance checks for the seeded figures (Node, no deps)
tests/smoke.js                 — end-to-end SPA test in jsdom (routing, RBAC, flows)
package.json                   — test scripts only; the app itself needs no build step
README.md
```

### Running the acceptance checks (optional)

```bash
# syntax-check every JS file
for f in assets/js/*.js assets/js/views/*.js; do node --check "$f" && echo "OK $f"; done

# verify seeded calculations (invoice totals, expense reconciliation, snapshot counts)
node tests/verify-seed.js

# end-to-end smoke test (landing/login + sign-out, hash routing, dispatch
# snapshot 6/4/10, invoice totals, status-update history, role switcher +
# access-restricted screen, dropdowns, CSV export, mobile drawer, form
# validation, all 51 routes, clean console)
npm install        # once — installs the jsdom devDependency used only by tests
npm test           # runs verify-seed.js + smoke.js
```

`jsdom` is a **test-only** dependency; the application itself remains plain
HTML/CSS/JS with no build step and no runtime dependencies.

---

## Demo data

All records are fictional demo data **except** the source figures supplied in
the brief, which are preserved exactly:

- Company/customer details, contacts, Jaiz Bank account `0018415108`.
- The 15 invoice waybill lines → 847.860 t, ₦63,589,500.00 + 7.5% VAT
  ₦4,769,212.50 = **₦68,358,712.50** (calculated at runtime with integer-kobo
  math, never hard-coded totals).
- Two **separate** truck status snapshots (10-truck report, and the
  `Ankpa to Opella` report dated `08-12-26`) — never merged; ambiguous source
  dates (`03/12/2026`, `08-12-26`) are printed exactly as supplied and never
  re-interpreted.
- The 08/09-Dec expense breakdown, fuel litres (980 L), Bashi entries (kept in
  their own bucket), funds received ₦2,000,000 and the −₦39,089 remaining
  balance — all calculated from the entries and compared against the
  source-stated totals on **Expenses → Source comparison**.
- Waybill numbers are stored as **text** so leading zeros (`0014`, `0136`,
  `0210`) survive.

Use **Settings → Demo controls → Reset demo data** to restore the seed at any
time. Data persists in `localStorage` (`danlawan.db.v1`) across refreshes.

---

## Roles & permission codes

Demo roles: System Administrator, Operations Manager, Dispatcher, Fleet/HR
Officer, Finance Officer, Finance Approver, Accountant/Billing Officer, Driver,
Auditor/Executive.

Each role also gets its own dashboard screen (see above). Switch roles from the
**user menu (top right)**. Navigation, buttons and screens
re-filter instantly; unauthorised routes show an **Access restricted** screen.

Permission codes (see `assets/js/permissions.js` for the full catalogue):

```
dashboard.view
trip.view trip.create trip.edit trip.assign trip.status.update
driver.view driver.manage
truck.view truck.manage
route.view route.manage
customer.view order.view order.manage
waybill.view waybill.create waybill.verify manifest.view manifest.manage
expense.view expense.submit expense.approve expense.disburse expense.reconcile
debt.view debt.create debt.approve debt.settle
invoice.view invoice.create invoice.issue payment.record
gateway.view gateway.manage
reports.view reports.export
users.manage roles.manage audit.view settings.manage
```

The Driver role only sees **its own** trips, waybills, expenses, ledger and loans.
Roles without `gateway.view` (Driver, Dispatcher, Fleet/HR) never see the
Payments section. Read-only roles (Auditor/Executive) never see edit/approve
controls.

---

## API-ready structure (`assets/js/api.js`)

All screens talk to the `API` object only; no view touches `localStorage`.

```js
API.setMode('demo');   // default — seeded data + localStorage
API.setMode('api');    // future: same-origin fetch() against the PHP backend
API.setBaseUrl('/api'); // configurable base URL (default "/api")
```

In `api` mode every call becomes `fetch(baseUrl + path, { credentials:
'same-origin' })`. Loading, network (status 0) and authorization (401/403)
errors are surfaced as `ApiError` and rendered as error/retry states — API
errors are **never** silently replaced with demo data. You can preview this
behaviour today with **Settings → Demo controls → Simulate API errors**.

### Suggested future endpoints (raw PHP)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/dashboard` | role-scoped dashboard aggregates |
| GET / POST | `/api/trips` | list / create trips |
| GET / PATCH / DELETE | `/api/trips/{id}` | read / update / delete a trip |
| POST | `/api/trips/{id}/status-events` | append a status history event |
| POST | `/api/trips/{id}/reconcile` | reconcile advances/expenses for a trip |
| GET / POST | `/api/drivers`, `/api/trucks`, `/api/routes` | fleet resources |
| GET / POST | `/api/customers`, `/api/orders` | customers & orders |
| GET / POST | `/api/waybills` | waybills (numbers as TEXT) |
| POST | `/api/waybills/{id}/verify` | verify a waybill |
| GET / POST | `/api/manifests` | manifests |
| POST | `/api/manifests/{id}/trips` | add trip to draft manifest |
| DELETE | `/api/manifests/{id}/trips/{tripId}` | remove trip |
| GET / POST | `/api/expenses` | expenses |
| POST | `/api/expenses/{id}/approve` · `/reject` · `/disburse` | approval workflow |
| GET / POST | `/api/advances` (+ `/approve`, `/disburse`) | cash advances |
| GET | `/api/ledger/{driverId}` · POST `/api/ledger/{driverId}/entries` | driver ledger |
| GET / POST | `/api/loans` | driver loans — list / create (`debt.view`, `debt.create`) |
| POST | `/api/loans/{id}/repayments` | record a repayment (`debt.settle`, never exceeds outstanding) |
| GET / POST | `/api/payment-hosts` | payment gateway hosts (`gateway.view`, `gateway.manage`) |
| GET / POST | `/api/payment-domains` (+ `/{id}/verify`, DELETE `/{id}`) | callback/checkout domains |
| GET / POST | `/api/gateway-payments` | gateway payment history / record (`gateway.view`, `payment.record`) |
| GET / POST | `/api/invoices` | invoices |
| POST | `/api/invoices/{id}/issue` · `/void` | invoice lifecycle |
| POST | `/api/invoices/{id}/payments` | record a payment |
| GET | `/api/reports/{id}` | report datasets |
| GET | `/api/audit` · `/api/search?q=` | audit log, global search |
| GET / POST / PATCH | `/api/users`, `/api/roles/{key}`, `/api/settings` | administration |

---

## Design system

- **Navy `#193B5B`** — navigation, page headings, table headers
- **Pale blue `#EAF0F6`** — alternating table rows, secondary surfaces
- **White** — cards and page background
- **Amber** — waiting/pending · **Green** — loaded/delivered/approved/paid ·
  **Red** — delayed/overdue/deficit/rejected · **Grey** — inactive/draft
- Every status shows **text + colour** (never colour alone)
- CSS variables for colours, spacing, typography, radius and shadows
- Collapsible desktop sidebar, mobile drawer, sticky top bar with global
  search, quick-create, notifications and user/role menu
- Breadcrumbs, page titles, reusable buttons/cards/badges/tables/filters/forms/
  modals/toasts, visible focus states, ARIA labels, keyboard-friendly dialogs
- Money is **integer kobo** everywhere; weights are integer milli-tonnes

## Features checklist

- Hash routing with working browser back/forward
- Search, filters, sortable columns, pagination, CSV export (`reports.export`)
- Add/view/edit flows for trips, drivers, trucks, routes, customers, orders,
  waybills, manifests, expenses, advances, invoices — with confirmations for
  destructive actions and inline validation
- Payment host & domain management (`#/hosts`, `#/domains`, `#/payments`):
  gateway providers (live/test modes, active/inactive), callback & checkout
  domains with verification, and gateway payment history with fees, net,
  statuses, filters and CSV export — hosts are deactivated, never deleted,
  so history stays intact (`gateway.view` / `gateway.manage` / `payment.record`)
- Debt & loan management (`#/loans`): driver loans with **derived** outstanding
  (principal − repayments — no editable balance field), repayment recording with
  overpayment guards, driver debt/credit positions from the ledger, per-loan CSV
  export, and driver-scoped visibility — surfaced on the Overview, Finance and
  Operations dashboards (roles with `debt.view`) and as “My loans” on the Driver
  dashboard
- Dashboard counters recompute from data; `#/dashboard` renders a dedicated
  screen per role (My dashboard / Finance dashboard / Operations dashboard /
  Overview), each showing only what that role's permissions allow
- Public **landing page with sign-in** (`#/`): hero, feature grid, demo
  account chips, shared demo password, *Launch live demo* shortcut — guests
  are redirected away from app routes until signed in; **Sign out** in the
  user menu
- localStorage persistence + **Reset demo data**
- Print styles for invoice, waybill, manifest and statements (navigation and
  buttons hidden when printed) — use “Print / Save as PDF”
- Loading, empty, success, validation-error, not-found and access-restricted
  states throughout; responsive down to small phones without horizontal overflow

## Notes on ambiguous source data

- `03/12/2026`, `08-12-26` and similar strings are stored and displayed **as
  printed**; ISO fields exist alongside for computation but never replace the
  source string.
- Where a source report does not state a truck status, none is invented: the
  trip shows an amber **“Status update required”** badge with the original text
  preserved.
- Internal fleet codes (`T-07A`) and registration numbers (`AAA824YN`) are
  separate fields; no mapping is assumed unless one is recorded explicitly on
  the truck screen.
- “Kudin Abinci” maps to **Meal Allowance** while the original label is kept in
  the source/reference field. “Bashi” is displayed in its own section and is
  excluded from operating expense totals until its accounting meaning is
  confirmed.
- An **advance** is funds awaiting reconciliation: disbursement records neither
  an expense nor a driver debt. Reconciliation separates supported expenses,
  returned funds, allowances and amounts owed by/to a driver.
