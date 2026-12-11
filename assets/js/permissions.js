/*
 * permissions.js — demo RBAC definitions (permission catalogue + default roles).
 *
 * SECURITY NOTICE (frontend demo only):
 * These checks exist to shape the demo INTERFACE (hide/disable controls the
 * selected demo role cannot use). They are NOT a security boundary. The future
 * raw PHP + MySQL backend MUST enforce authentication, authorization, record
 * ownership and approval rules on EVERY request, server-side.
 */
const PERMISSION_CATALOG = [
  /* Dashboard */
  { code: 'dashboard.view',    label: 'View dashboard',              group: 'Dashboard' },
  /* Trips */
  { code: 'trip.view',         label: 'View trips',                  group: 'Trips' },
  { code: 'trip.create',       label: 'Create trips',                group: 'Trips' },
  { code: 'trip.edit',         label: 'Edit trips',                  group: 'Trips' },
  { code: 'trip.assign',       label: 'Assign driver/truck',         group: 'Trips' },
  { code: 'trip.status.update',label: 'Update trip status',          group: 'Trips' },
  /* Drivers */
  { code: 'driver.view',       label: 'View drivers',                group: 'Drivers' },
  { code: 'driver.manage',     label: 'Manage driver records',       group: 'Drivers' },
  /* Trucks */
  { code: 'truck.view',        label: 'View trucks/fleet',           group: 'Trucks' },
  { code: 'truck.manage',      label: 'Manage truck records',        group: 'Trucks' },
  /* Routes */
  { code: 'route.view',        label: 'View routes',                 group: 'Routes' },
  { code: 'route.manage',      label: 'Manage routes & versions',    group: 'Routes' },
  /* Customers / orders */
  { code: 'customer.view',     label: 'View customers',              group: 'Customers & orders' },
  { code: 'order.view',        label: 'View customer orders',        group: 'Customers & orders' },
  { code: 'order.manage',      label: 'Manage customer orders',      group: 'Customers & orders' },
  /* Waybills / manifests */
  { code: 'waybill.view',      label: 'View waybills',               group: 'Waybills & manifests' },
  { code: 'waybill.create',    label: 'Create waybills',             group: 'Waybills & manifests' },
  { code: 'waybill.verify',    label: 'Verify waybills',             group: 'Waybills & manifests' },
  { code: 'manifest.view',     label: 'View manifests',              group: 'Waybills & manifests' },
  { code: 'manifest.manage',   label: 'Create/edit manifests',       group: 'Waybills & manifests' },
  /* Expenses / advances */
  { code: 'expense.view',      label: 'View expenses & advances',    group: 'Expenses & advances' },
  { code: 'expense.submit',    label: 'Submit expenses/advances',    group: 'Expenses & advances' },
  { code: 'expense.approve',   label: 'Approve/reject expenses',     group: 'Expenses & advances' },
  { code: 'expense.disburse',  label: 'Disburse advances',           group: 'Expenses & advances' },
  { code: 'expense.reconcile', label: 'Reconcile trips',             group: 'Expenses & advances' },
  /* Driver debt / credit */
  { code: 'debt.view',         label: 'View driver ledgers',         group: 'Driver ledger' },
  { code: 'debt.create',       label: 'Post ledger adjustments',     group: 'Driver ledger' },
  { code: 'debt.approve',      label: 'Approve ledger adjustments',  group: 'Driver ledger' },
  { code: 'debt.settle',       label: 'Settle driver balances',      group: 'Driver ledger' },
  /* Payment hosts & domains (gateways) */
  { code: 'gateway.view',      label: 'View hosts, domains & payment history', group: 'Payment gateways' },
  { code: 'gateway.manage',    label: 'Manage hosts & domains',  group: 'Payment gateways' },
  /* Invoices / payments */
  { code: 'invoice.view',      label: 'View invoices',               group: 'Invoices & payments' },
  { code: 'invoice.create',    label: 'Create invoices',             group: 'Invoices & payments' },
  { code: 'invoice.issue',     label: 'Issue/void invoices',         group: 'Invoices & payments' },
  { code: 'payment.record',    label: 'Record payments',             group: 'Invoices & payments' },
  /* Reports */
  { code: 'reports.view',      label: 'View reports',                group: 'Reports' },
  { code: 'reports.export',    label: 'Export/print reports',        group: 'Reports' },
  /* Administration */
  { code: 'users.manage',      label: 'Manage users',                group: 'Administration' },
  { code: 'roles.manage',      label: 'Manage roles & permissions',  group: 'Administration' },
  { code: 'audit.view',        label: 'View audit log',              group: 'Administration' },
  { code: 'settings.manage',   label: 'Manage settings',             group: 'Administration' }
];

const ALL_PERMISSIONS = PERMISSION_CATALOG.map(p => p.code);

/* Demo roles — the permission switcher in the top bar applies one of these. */
const DEFAULT_ROLES = [
  {
    key: 'admin', name: 'System Administrator',
    description: 'Full access to every module and administration screens.',
    permissions: ALL_PERMISSIONS.slice()
  },
  {
    key: 'ops', name: 'Operations Manager',
    description: 'Runs dispatch: trips, statuses, manifests, approvals for operational expenses.',
    permissions: [
      'dashboard.view', 'trip.view', 'trip.create', 'trip.edit', 'trip.assign', 'trip.status.update',
      'driver.view', 'truck.view', 'route.view', 'route.manage',
      'customer.view', 'order.view', 'order.manage',
      'waybill.view', 'waybill.create', 'waybill.verify', 'manifest.view', 'manifest.manage',
      'expense.view', 'expense.submit', 'expense.approve', 'debt.view',
      'invoice.view', 'reports.view', 'reports.export', 'audit.view'
    ]
  },
  {
    key: 'dispatcher', name: 'Dispatcher',
    description: 'Day-to-day dispatch: creates and updates trips, manifests and waybills.',
    permissions: [
      'dashboard.view', 'trip.view', 'trip.create', 'trip.edit', 'trip.assign', 'trip.status.update',
      'driver.view', 'truck.view', 'route.view',
      'customer.view', 'order.view',
      'waybill.view', 'waybill.create', 'waybill.verify', 'manifest.view', 'manifest.manage',
      'expense.view', 'expense.submit', 'reports.view'
    ]
  },
  {
    key: 'fleet', name: 'Fleet/HR Officer',
    description: 'Drivers, licences, trucks, maintenance and document expiries.',
    permissions: [
      'dashboard.view', 'trip.view', 'driver.view', 'driver.manage',
      'truck.view', 'truck.manage', 'route.view', 'expense.view', 'reports.view'
    ]
  },
  {
    key: 'finance', name: 'Finance Officer',
    description: 'Expense processing, advances, disbursements, reconciliations and payments.',
    permissions: [
      'dashboard.view', 'trip.view', 'driver.view', 'truck.view', 'route.view',
      'customer.view', 'order.view', 'waybill.view', 'manifest.view',
      'expense.view', 'expense.submit', 'expense.disburse', 'expense.reconcile',
      'debt.view', 'debt.create', 'debt.settle', 'invoice.view', 'payment.record',
      'gateway.view', 'gateway.manage',
      'reports.view', 'reports.export'
    ]
  },
  {
    key: 'finance-approver', name: 'Finance Approver',
    description: 'Approves expenses, advances, debt adjustments; issues invoices.',
    permissions: [
      'dashboard.view', 'trip.view', 'driver.view', 'truck.view', 'route.view',
      'customer.view', 'order.view', 'waybill.view', 'manifest.view',
      'expense.view', 'expense.submit', 'expense.approve', 'expense.disburse', 'expense.reconcile',
      'debt.view', 'debt.create', 'debt.approve', 'debt.settle',
      'invoice.view', 'invoice.create', 'invoice.issue', 'payment.record',
      'gateway.view', 'gateway.manage',
      'reports.view', 'reports.export', 'audit.view'
    ]
  },
  {
    key: 'accountant', name: 'Accountant/Billing Officer',
    description: 'Customer invoicing, payments, billing reports.',
    permissions: [
      'dashboard.view', 'trip.view', 'customer.view', 'order.view',
      'waybill.view', 'manifest.view', 'expense.view', 'debt.view',
      'invoice.view', 'invoice.create', 'invoice.issue', 'payment.record',
      'gateway.view',
      'reports.view', 'reports.export'
    ]
  },
  {
    key: 'driver', name: 'Driver',
    description: 'Own trips, own expense submissions and own account information only.',
    permissions: [
      'dashboard.view', 'trip.view', 'waybill.view', 'expense.view', 'expense.submit', 'debt.view'
    ]
  },
  {
    key: 'auditor', name: 'Auditor/Executive',
    description: 'Read-only oversight across operations, finance and audit history.',
    permissions: [
      'dashboard.view', 'trip.view', 'driver.view', 'truck.view', 'route.view',
      'customer.view', 'order.view', 'waybill.view', 'manifest.view',
      'expense.view', 'debt.view', 'invoice.view',
      'gateway.view',
      'reports.view', 'reports.export', 'audit.view'
    ]
  }
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PERMISSION_CATALOG, ALL_PERMISSIONS, DEFAULT_ROLES };
}
