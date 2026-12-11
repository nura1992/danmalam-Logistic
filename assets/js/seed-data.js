/*
 * seed-data.js — DEMO / SAMPLE data for the Danlawan Logistics Operations frontend.
 *
 * IMPORTANT: Everything in this file is fictional demo data except the source
 * figures explicitly supplied in the project brief (company details, invoice
 * lines, truck snapshots, expense breakdown). Those source figures are preserved
 * verbatim — including ambiguous date strings such as "03/12/2026" and
 * "08-12-26" — and are never silently reinterpreted.
 *
 * Money is stored as integer kobo. Weights are stored as integer milli-tonnes.
 * This keeps all financial arithmetic decimal-safe (no floating point money).
 *
 * This file has no DOM dependencies so it can also be loaded in Node for tests.
 */
const SEED = (function () {
  'use strict';

  /* ---------- helpers (naira -> kobo, tonnes -> milli-tonnes) ---------- */
  const N = (n) => Math.round(n * 100); // naira -> kobo
  const MT = (t) => Math.round(t * 1000); // tonnes -> milli-tonnes

  /* ---------- configurable status vocabulary ---------- */
  const TRIP_FLOW = [
    'Planned', 'Assigned', 'At Origin', 'Waiting Load', 'Loading', 'Loaded',
    'In Transit', 'At Destination', 'Delivered/Offloaded', 'Returned', 'Completed'
  ];
  const TRIP_EXCEPTIONS = ['Delayed', 'On Hold', 'Cancelled'];
  const INVOICE_STATUSES = ['Draft', 'Issued', 'Part Paid', 'Paid', 'Overdue', 'Void'];
  const WAYBILL_STATUSES = ['Draft', 'Verified', 'Delivered', 'Billed', 'Cancelled'];
  const MANIFEST_STATUSES = ['Draft', 'Dispatched', 'Closed'];
  const EXPENSE_STATUSES = ['Submitted', 'Approved', 'Rejected', 'Disbursed', 'Reconciled'];
  const ADVANCE_STATUSES = ['Requested', 'Approved', 'Disbursed', 'Settled', 'Rejected'];
  const EXPENSE_CATEGORIES = [
    'Trip Allowance', 'Meal Allowance', 'Fuel', 'Car Wash',
    'Repairs and Maintenance', 'Tolls/Loading/Unloading', 'Other Approved Expense'
  ];
  /* "Kudin Abinci" maps to Meal Allowance; the original label is kept in sourceLabel. */

  /* ---------- company ---------- */
  const company = {
    name: 'DANLAWAN NIGERIA LIMITED',
    address: 'Opposite INEC, Bypass, Zamfara State, Nigeria',
    contacts: '08037915286 | 08141724787',
    email: 'danlawibro@gmail.com',
    bank: { name: 'Jaiz Bank', accountName: 'Danlawan Nigeria Limited', accountNo: '0018415108' },
    demo: true
  };

  /* ---------- settings / configuration ---------- */
  const settings = {
    todayISO: '2026-12-10',            // demo "today" so seeded data stays meaningful
    demoNowISO: '2026-12-10T12:00:00', // demo "now" for age calculations
    alertThresholdHours: 12,           // configurable dispatch alert threshold
    vatRateBps: 750,                   // 7.5% (basis points: 10000 = 100%)
    fundsReceivedKobo: N(2000000),     // expense workspace: funds received
    previousBalanceKobo: N(29308),     // expense workspace: previous balance
    driverAttentionThresholdKobo: N(50000),
    simulateErrors: false,             // demo control: force API error states
    sidebarCollapsed: false,
    dbVersion: 1
  };

  /* ---------- users (one demo user per role) ---------- */
  const users = [
    { id: 'u-admin',    name: 'Amina Yusuf',      email: 'amina.yusuf@danlawan.demo',     role: 'admin',            status: 'Active', lastLoginISO: '2026-12-10T07:40:00' },
    { id: 'u-ops',      name: 'Chinedu Okafor',   email: 'chinedu.okafor@danlawan.demo',  role: 'ops',              status: 'Active', lastLoginISO: '2026-12-10T06:55:00' },
    { id: 'u-dispatch', name: 'Bala Haruna',      email: 'bala.haruna@danlawan.demo',     role: 'dispatcher',       status: 'Active', lastLoginISO: '2026-12-10T08:12:00' },
    { id: 'u-fleet',    name: 'Grace Eze',        email: 'grace.eze@danlawan.demo',       role: 'fleet',            status: 'Active', lastLoginISO: '2026-12-09T16:20:00' },
    { id: 'u-finance',  name: 'Funmi Adeyemi',    email: 'funmi.adeyemi@danlawan.demo',   role: 'finance',          status: 'Active', lastLoginISO: '2026-12-10T08:02:00' },
    { id: 'u-approver', name: 'Alhaji Sani Bello',email: 'sani.bello@danlawan.demo',      role: 'finance-approver', status: 'Active', lastLoginISO: '2026-12-09T18:31:00' },
    { id: 'u-billing',  name: 'Ngozi Okonkwo',    email: 'ngozi.okonkwo@danlawan.demo',   role: 'accountant',       status: 'Active', lastLoginISO: '2026-12-10T07:15:00' },
    { id: 'u-driver',   name: 'Musa Danjuma',     email: 'musa.danjuma@danlawan.demo',    role: 'driver',           status: 'Active', lastLoginISO: '2026-12-10T05:50:00', driverId: 'drv-01' },
    { id: 'u-auditor',  name: 'Tunde Bakare',     email: 'tunde.bakare@danlawan.demo',    role: 'auditor',          status: 'Active', lastLoginISO: '2026-12-08T09:00:00' }
  ];

  const DEMO_DRIVER_ID = 'drv-01'; // driver identity used when the Driver role is selected

  /* Shared password for every demo account — printed on the landing page.
     Demo only: the PHP backend must enforce real authentication. */
  const DEMO_PASSWORD = 'demo1234';

  /* ---------- drivers (fictional placeholder names) ---------- */
  const driverSeed = [
    ['drv-01', 'Musa Danjuma',     '08031110001', 'Gusau, Zamfara',   'KZN-2019-00411', 'CMRV', '2027-04-18'],
    ['drv-02', 'Ibrahim Sule',     '08031110002', 'Sokoto, Sokoto',   'SKT-2020-00912', 'CMRV', '2026-12-31'],
    ['drv-03', 'Ahmed Bello',      '08031110003', 'Ankpa, Kogi',      'KGI-2018-00233', 'CMRV', '2026-12-20'],
    ['drv-04', 'Yusuf Aliyu',      '08031110004', 'Zaria, Kaduna',    'KDR-2021-00577', 'C',    '2028-02-11'],
    ['drv-05', 'Kabiru Shehu',     '08031110005', 'Gombe, Gombe',     'GMB-2017-00188', 'CMRV', '2026-11-30'],
    ['drv-06', 'Nasiru Abubakar',  '08031110006', 'Opella, Edo',      'EDO-2022-00640', 'CMRV', '2029-06-05'],
    ['drv-07', 'Usman Garba',      '08031110007', 'Kano, Kano',       'KNO-2019-00871', 'C',    '2027-09-29'],
    ['drv-08', 'Bashir Lawal',     '08031110008', 'Bida, Niger',      'NGR-2020-00354', 'CMRV', '2028-05-14'],
    ['drv-09', 'Zubairu Idris',    '08031110009', 'Daji, Zamfara',    'ZMF-2021-00129', 'CMRV', '2027-01-22'],
    ['drv-10', 'Salisu Nuhu',      '08031110010', 'Wazobia, Kogi',    'KGI-2023-00705', 'C',    '2029-03-08'],
    ['drv-11', 'Aliyu Danlami',    '08031110011', 'Zamfara Bypass',   'ZMF-2018-00466', 'CMRV', '2027-07-19'],
    ['drv-12', 'Hussaini Zurmi',   '08031110012', 'Zurmi, Zamfara',   'ZMF-2020-00258', 'CMRV', '2028-10-02'],
    ['drv-13', 'Sadiq Kware',      '08031110013', 'Kware, Sokoto',    'SKT-2022-00981', 'C',    '2027-11-11'],
    ['drv-14', 'Bala Anchau',      '08031110014', 'Anchau, Kaduna',   'KDR-2019-00612', 'CMRV', '2026-12-15'],
    ['drv-15', 'Garba Maru',       '08031110015', 'Maru, Zamfara',    'ZMF-2021-00877', 'CMRV', '2028-08-27'],
    ['drv-16', 'Idris Kaura',      '08031110016', 'Kaura Namoda',     'ZMF-2022-00310', 'C',    '2029-01-30'],
    ['drv-17', 'Mustapha Bindawa', '08031110017', 'Bindawa, Katsina', 'KTS-2020-00543', 'CMRV', '2027-05-23'],
    ['drv-18', 'Shehu Dankaka',    '08031110018', 'Dankaka, Zamfara', 'ZMF-2019-00155', 'CMRV', '2027-03-17'],
    ['drv-19', 'Nura Kalgo',       '08031110019', 'Kalgo, Zamfara',   'ZMF-2021-00488', 'C',    '2028-06-24'],
    ['drv-20', 'Abubakar Ringim',  '08031110020', 'Ringim, Jigawa',   'JIG-2020-00711', 'CMRV', '2027-12-05'],
    ['drv-21', 'Suleiman Yabo',    '08031110021', 'Yabo, Sokoto',     'SKT-2022-00244', 'CMRV', '2029-04-19'],
    ['drv-22', 'Isah Kiyawa',      '08031110022', 'Kiyawa, Jigawa',   'JIG-2018-00932', 'C',    '2027-02-28'],
    ['drv-23', 'Hamidu Tsafe',     '08031110023', 'Tsafe, Zamfara',   'ZMF-2020-00617', 'CMRV', '2028-09-13'],
    ['drv-24', 'Lawal Gummi',      '08031110024', 'Gummi, Zamfara',   'ZMF-2021-00309', 'CMRV', '2027-10-07'],
    ['drv-25', 'Yunusa Shinkafi',  '08031110025', 'Shinkafi, Zamfara','ZMF-2023-00126', 'C',    '2029-08-21'],
    ['drv-26', 'Kabiru Bungudu',   '08031110026', 'Bungudu, Zamfara', 'ZMF-2019-00874', 'CMRV', '2027-06-30'],
    ['drv-27', 'Nasiru Gudu',      '08031110027', 'Gudu, Sokoto',     'SKT-2021-00563', 'CMRV', '2028-11-16'],
    ['drv-28', 'Usman Chafe',      '08031110028', 'Chafe, Zamfara',   'ZMF-2022-00901', 'C',    '2029-05-09']
  ];
  const drivers = driverSeed.map((d, i) => ({
    id: d[0], code: 'DRV-' + String(i + 1).padStart(3, '0'), name: d[1], phone: d[2], address: d[3],
    licenceNo: d[4], licenceClass: d[5], licenceExpiryISO: d[6], status: 'Active',
    hiredISO: (2023 + (i % 3)) + '-' + String((i % 9) + 1).padStart(2, '0') + '-' + String((i % 27) + 1).padStart(2, '0'),
    emergencyContact: '0803999' + String(1000 + i),
    notes: 'Demo driver record (fictional).', demo: true
  }));
  const driverById = {};
  drivers.forEach(d => { driverById[d.id] = d; });

  /* ---------- trucks ----------
   * Internal fleet codes and registration numbers are kept as SEPARATE fields.
   * No explicit mapping exists in the source documents, so no seeded truck has
   * both fields. A mapping can be recorded later from the truck detail screen.
   */
  const fleetCodeOnly = [
    'T-01A', 'T-02A', 'T-03A', 'T-04A', 'T-05A', 'T-06A', 'T-07A', 'T-08A', 'T-09A',
    'T-010A', 'T-011B', 'T-12B', 'T-013B', 'T-014B', 'T-015B', 'T-016B', 'T-017B',
    'T-018B', 'T-019B', 'T-020B', 'T-021B', 'T-022B', 'T-024B', 'T-025B',
    'T-027B', 'T-028B', 'T-030C'
  ];
  const regOnly = [
    'AAA824YN', 'TRK470XA', 'EKY486YP', 'RBC751XK', 'ANC704XA', 'DKA330XD',
    'AAA823YN', 'KJA401YN', 'AAA829YN', 'KSF432YN', 'EKY483YP', 'EKY481YP',
    'AAA828YN', 'EKY484YP', 'KSF430YN', 'LND556ZK', 'KTM889PL'
  ];
  const truckMakes = ['Mercedes Actros', 'Man TGX', 'Volvo FH', 'Scania R450', 'Shacman F3000', 'Howo A7'];

  const trucks = [];
  fleetCodeOnly.forEach((code, i) => {
    trucks.push({
      id: 'trk-' + code.toLowerCase().replace(/[^a-z0-9]/g, ''),
      fleetCode: code, regNo: null, // no mapping exists in the sources
      make: truckMakes[i % truckMakes.length],
      capacityTonnes: 40 + (i % 5) * 5,
      status: 'In Use', location: '—',
      driverId: null, currentTripId: null, assignmentConflict: false,
      docs: {
        insuranceExpiryISO: i === 4 ? '2026-11-30' : (i % 6 === 0 ? '2026-12-18' : '2027-' + String((i % 8) + 1).padStart(2, '0') + '-14'),
        roadworthyExpiryISO: i % 7 === 3 ? '2026-12-16' : '2027-' + String((i % 8) + 1).padStart(2, '0') + '-21',
        licenceExpiryISO: '2027-05-' + String((i % 9) + 1).padStart(2, '0')
      },
      maintenance: i % 5 === 0 ? [{
        id: 'mnt-' + i, dateISO: '2026-11-1' + (i % 9), type: 'Routine service',
        costKobo: N(85000 + i * 1000), notes: 'Oil, filters and brake check.', vendor: 'Gusau Heavy Motors'
      }] : [],
      mappingNote: 'Fleet code only — registration number not stated in source reports.',
      demo: true
    });
  });
  regOnly.forEach((reg, i) => {
    trucks.push({
      id: 'trk-' + reg.toLowerCase(),
      fleetCode: null, regNo: reg, // registration only — no fleet code mapping exists
      make: truckMakes[(i + 2) % truckMakes.length],
      capacityTonnes: 45 + (i % 4) * 5,
      status: 'In Use', location: '—',
      driverId: null, currentTripId: null, assignmentConflict: false,
      docs: {
        insuranceExpiryISO: i === 9 ? '2026-12-14' : '2027-' + String((i % 8) + 1).padStart(2, '0') + '-09',
        roadworthyExpiryISO: '2027-' + String((i % 8) + 1).padStart(2, '0') + '-27',
        licenceExpiryISO: '2028-' + String((i % 8) + 1).padStart(2, '0') + '-12'
      },
      maintenance: i % 6 === 2 ? [{
        id: 'mnt-r' + i, dateISO: '2026-10-2' + (i % 9), type: 'Tyre replacement',
        costKobo: N(240000), notes: 'Six tyres replaced.', vendor: 'Sokoto Tyre House'
      }] : [],
      mappingNote: 'Registration number only — internal fleet code not stated in source reports.',
      demo: true
    });
  });
  const truckById = {};
  trucks.forEach(t => { truckById[t.id] = t; });
  const truckIdByFleet = {};
  const truckIdByReg = {};
  trucks.forEach(t => { if (t.fleetCode) truckIdByFleet[t.fleetCode] = t.id; if (t.regNo) truckIdByReg[t.regNo] = t.id; });

  /* ---------- routes (rates/policies are versioned) ---------- */
  const routes = [
    {
      id: 'rt-ankpa-opella', code: 'ANK-OPA', name: 'Ankpa to Opella',
      origin: 'Ankpa, Kogi', destination: 'Opella, Edo', stops: ['Lokoja', 'Auchi'],
      distanceKm: 415, durationHrs: 9,
      notes: 'Hilly corridor; early dispatch recommended.', risks: ['Steep gradients', 'Rain-season flooding near Auchi'],
      fuelExpectation: { litresPer100km: 32 },
      versions: [{ v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 30000, mealAllowanceNaira: 5000, rateNairaPerTonne: null, notes: 'Baseline policy.' }],
      demo: true
    },
    {
      id: 'rt-ankpa-sokoto', code: 'ANK-SKT', name: 'Ankpa to Sokoto (BUA)',
      origin: 'Ankpa, Kogi', destination: 'Sokoto, Sokoto', stops: ['Zaria', 'Kebbi'],
      distanceKm: 690, durationHrs: 15,
      notes: 'Long-haul coal run to BUA Cement, Sokoto.', risks: ['Night travel restrictions', 'Fuel stop scarcity after Zaria'],
      fuelExpectation: { litresPer100km: 30 },
      versions: [
        { v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 30000, mealAllowanceNaira: 5000, rateNairaPerTonne: 75000, notes: 'Baseline policy.' },
        { v: 2, effectiveFromISO: '2026-10-01', tripAllowanceNaira: 35000, mealAllowanceNaira: 5000, rateNairaPerTonne: 75000, notes: 'Trip allowance revised upward — completed trips keep the version they were created with.' }
      ],
      demo: true
    },
    {
      id: 'rt-gusau-sokoto', code: 'GUS-SKT', name: 'Gusau to Sokoto',
      origin: 'Gusau, Zamfara', destination: 'Sokoto, Sokoto', stops: ['Birnin Kebbi'],
      distanceKm: 355, durationHrs: 7,
      notes: 'Preferred haulage lane for building materials.', risks: ['Border checkpoints'],
      fuelExpectation: { litresPer100km: 28 },
      versions: [{ v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 25000, mealAllowanceNaira: 5000, rateNairaPerTonne: 62000, notes: 'Baseline policy.' }],
      demo: true
    },
    {
      id: 'rt-gusau-abuja', code: 'GUS-ABJ', name: 'Gusau to Abuja',
      origin: 'Gusau, Zamfara', destination: 'Abuja, FCT', stops: ['Kaduna'],
      distanceKm: 540, durationHrs: 11,
      notes: '', risks: ['Heavy traffic on Kaduna-Abuja expressway'],
      fuelExpectation: { litresPer100km: 29 },
      versions: [{ v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 32000, mealAllowanceNaira: 5000, rateNairaPerTonne: 68000, notes: 'Baseline policy.' }],
      demo: true
    },
    {
      id: 'rt-kano-bida', code: 'KNO-BDA', name: 'Kano to Bida',
      origin: 'Kano, Kano', destination: 'Bida, Niger', stops: ['Zaria', 'Minna'],
      distanceKm: 480, durationHrs: 10,
      notes: '', risks: ['Sand drifts during harmattan season'],
      fuelExpectation: { litresPer100km: 31 },
      versions: [{ v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 28000, mealAllowanceNaira: 5000, rateNairaPerTonne: 64500, notes: 'Baseline policy.' }],
      demo: true
    },
    {
      id: 'rt-okene-lokoja', code: 'OKN-LKJ', name: 'Okene to Lokoja',
      origin: 'Okene, Kogi', destination: 'Lokoja, Kogi', stops: [],
      distanceKm: 165, durationHrs: 4,
      notes: 'Short shuttle lane.', risks: ['Fog early mornings'],
      fuelExpectation: { litresPer100km: 27 },
      versions: [{ v: 1, effectiveFromISO: '2026-01-01', tripAllowanceNaira: 15000, mealAllowanceNaira: 5000, rateNairaPerTonne: 52000, notes: 'Baseline policy.' }],
      demo: true
    }
  ];
  const routeById = {};
  routes.forEach(r => { routeById[r.id] = r; });

  /* ---------- customers & orders ---------- */
  const customers = [
    {
      id: 'cus-bua', code: 'CUS-001', name: 'BUA CEMENT SOKOTO',
      address: 'KM 10 Kalambaina Road, Sokoto, Sokoto State, Nigeria',
      contact: '08086664470-71', email: 'purchasing.sokoto@bua-demo.example',
      billing: { terms: '30 days', vatNo: 'DEMO-VAT-001', invoiceEmail: 'ap.sokoto@bua-demo.example' },
      notes: 'Key account — coal haulage.', demo: true
    },
    {
      id: 'cus-sahel', code: 'CUS-002', name: 'Sahel Building Materials Ltd',
      address: 'Plot 14 Industrial Layout, Gusau, Zamfara State',
      contact: '08092223344', email: 'orders@sahel-demo.example',
      billing: { terms: '14 days', vatNo: '', invoiceEmail: 'accounts@sahel-demo.example' },
      notes: '', demo: true
    },
    {
      id: 'cus-zagro', code: 'CUS-003', name: 'Zamfara Agro Imports Ltd',
      address: 'Market Road, Talata Mafara, Zamfara State',
      contact: '08075556677', email: 'logistics@zagro-demo.example',
      billing: { terms: 'On delivery', vatNo: '', invoiceEmail: '' },
      notes: '', demo: true
    },
    {
      id: 'cus-kanop', code: 'CUS-004', name: 'Kano Paints & Chemicals Ltd',
      address: 'Challawa Industrial Estate, Kano, Kano State',
      contact: '08064445588', email: 'supply@kanop-demo.example',
      billing: { terms: '21 days', vatNo: 'DEMO-VAT-004', invoiceEmail: 'ap@kanop-demo.example' },
      notes: '', demo: true
    }
  ];
  const customerById = {};
  customers.forEach(c => { customerById[c.id] = c; });

  const orders = [
    {
      id: 'ord-011', ref: 'ORD-2026-011/03/12/2026', customerId: 'cus-bua', cargo: 'Coal',
      dateSource: '03/12/2026', // source string preserved exactly as printed
      requestedISO: '2026-12-03', status: 'Completed',
      notes: 'Source invoice order reference. Date string kept exactly as printed in the source document (format not confirmed).',
      demo: true
    },
    {
      id: 'ord-012', ref: 'ORD-2026-012/07/12/2026', customerId: 'cus-bua', cargo: 'Coal',
      dateSource: '07/12/2026', requestedISO: '2026-12-07', status: 'Dispatched',
      notes: 'Follow-up coal order.', demo: true
    },
    {
      id: 'ord-013', ref: 'ORD-2026-013/08/12/2026', customerId: 'cus-sahel', cargo: 'Cement (bagged)',
      dateSource: '08/12/2026', requestedISO: '2026-12-08', status: 'Dispatched', notes: '', demo: true
    },
    {
      id: 'ord-014', ref: 'ORD-2026-014/09/12/2026', customerId: 'cus-zagro', cargo: 'Sesame seed',
      dateSource: '09/12/2026', requestedISO: '2026-12-12', status: 'Confirmed', notes: '', demo: true
    },
    {
      id: 'ord-015', ref: 'ORD-2026-015/10/12/2026', customerId: 'cus-kanop', cargo: 'Paint drums',
      dateSource: '10/12/2026', requestedISO: '2026-12-14', status: 'Requested', notes: '', demo: true
    }
  ];
  const orderById = {};
  orders.forEach(o => { orderById[o.id] = o; });

  /* ---------- source invoice lines (verbatim from the brief) ---------- */
  const INVOICE_SAMPLE_LINES = [
    ['AAA824YN', '7662', 55.680],
    ['TRK470XA', '0014', 57.520],
    ['EKY486YP', '0136', 56.760],
    ['RBC751XK', '21683', 54.580],
    ['ANC704XA', '7667', 58.120],
    ['DKA330XD', '7663', 53.660],
    ['AAA823YN', '0137', 56.840],
    ['KJA401YN', '7670', 51.220],
    ['AAA829YN', '22464', 58.060],
    ['KSF432YN', '52230', 53.720],
    ['EKY483YP', '52227', 64.280],
    ['EKY481YP', '0210', 56.360],
    ['AAA828YN', '9167', 55.680],
    ['EKY484YP', '9157', 60.280],
    ['KSF430YN', '9170', 55.100]
  ];

  /* ---------- source truck snapshots (kept as SEPARATE dated snapshots) ---------- */
  const sourceSnapshots = [
    {
      id: 'snap-fleet',
      title: 'Fleet status report (10 trucks)',
      dateSource: null, // no date supplied — do not assume which report is newer
      dateKnown: false,
      entries: [
        { fleetCode: 'T-015B', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-022B', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-024B', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-028B', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-07A', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-12B', sourceText: 'Waiting Load', status: 'Waiting Load', location: null },
        { fleetCode: 'T-019B', sourceText: 'Loaded', status: 'Loaded', location: null },
        { fleetCode: 'T-020B', sourceText: 'Loaded', status: 'Loaded', location: null },
        { fleetCode: 'T-021B', sourceText: 'Loaded', status: 'Loaded', location: null },
        { fleetCode: 'T-025B', sourceText: 'Loaded', status: 'Loaded', location: null }
      ],
      sourceSummary: { waiting: 6, loaded: 4, total: 10 }, // as stated in source, for comparison
      note: 'Source report with no date string. Kept as its own snapshot — not merged with any other report.'
    },
    {
      id: 'snap-ankpa',
      title: 'Ankpa to Opella',
      dateSource: '08-12-26', // ambiguous source date string — preserved exactly, never reinterpreted
      dateKnown: true,
      entries: [
        { fleetCode: 'T-01A', sourceText: 'Daji - Waiting Load', status: 'Waiting Load', location: 'Daji' },
        { fleetCode: 'T-02A', sourceText: 'Wazobia', status: null, location: 'Wazobia' },
        { fleetCode: 'T-04A', sourceText: 'Wazobia', status: null, location: 'Wazobia' },
        { fleetCode: 'T-05A', sourceText: 'Ankpa', status: null, location: 'Ankpa' },
        { fleetCode: 'T-07A', sourceText: 'Loaded Gyara', status: 'Loaded', location: 'Gyara' },
        { fleetCode: 'T-09A', sourceText: 'Gdian Tiles', status: null, location: 'Gdian Tiles' },
        { fleetCode: 'T-011B', sourceText: 'Daji - Waiting Load', status: 'Waiting Load', location: 'Daji' }
      ],
      sourceSummary: null,
      note: 'Where the source does not state a status, none is invented — the original text is preserved and a status update is required.'
    }
  ];

  /* ---------- helpers to build trips ---------- */
  let tripSeq = 0;
  function nextTripId() { tripSeq += 1; return 'TRP-' + String(tripSeq).padStart(3, '0'); }

  function autoHistory(status, startISO, endISO, userId) {
    // Build a plausible progression up to `status` (or the exception status itself).
    const seq = TRIP_EXCEPTIONS.includes(status)
      ? ['Planned', 'Assigned', status]
      : TRIP_FLOW.slice(0, Math.max(1, TRIP_FLOW.indexOf(status) + 1));
    const start = new Date(startISO).getTime();
    const end = new Date(endISO).getTime();
    const span = Math.max(1, end - start);
    return seq.map((s, i) => {
      const t = new Date(start + Math.round(span * (i / Math.max(1, seq.length - 1))));
      return {
        atISO: t.toISOString().slice(0, 16),
        status: s, location: '—', userId,
        note: s === seq[seq.length - 1] ? 'Latest status update.' : 'Progression update.',
        attachment: null
      };
    });
  }

  const trips = [];
  const group = { A: [], B: [], C: [], E: [], D: [] };

  /* Group A — completed coal trips for the sample invoice (15 waybills) */
  INVOICE_SAMPLE_LINES.forEach((line, i) => {
    const [reg, wb, w] = line;
    const id = nextTripId();
    const driverId = drivers[i % 17].id;
    const truckId = truckIdByReg[reg];
    const last = '2026-12-0' + ((i % 3) + 1) + 'T1' + (i % 8) + ':00';
    const hist = autoHistory('Completed', '2026-11-2' + (i % 9) + 'T06:00', last, 'u-dispatch');
    const trip = {
      id, code: id, orderId: 'ord-011', customerId: 'cus-bua', routeId: 'rt-ankpa-sokoto', routeVersion: 1,
      truckId, driverId, manifestId: 'man-001', status: 'Completed', location: 'Sokoto (BUA)',
      statusUnclear: false, sourceText: null,
      plannedPickupISO: '2026-11-2' + (i % 9), plannedDeliveryISO: '2026-12-0' + ((i % 3) + 1),
      cargoDesc: 'Coal', plannedTonnesMt: MT(w), rateNairaPerTonne: 75000,
      createdAtISO: '2026-11-2' + (i % 9) + 'T05:00', lastUpdateISO: last,
      notes: 'Coal haulage for BUA CEMENT SOKOTO (waybill ' + wb + ').', attachments: [],
      statusHistory: hist, reconciled: true, demo: true
    };
    trips.push(trip); group.A.push(trip);
    truckById[truckId].driverId = driverId;
    truckById[truckId].currentTripId = null;
    truckById[truckId].location = 'Sokoto (BUA)';
    truckById[truckId].status = 'Available';
  });

  /* Group B — first supplied snapshot: 6 waiting + 4 loaded (10 trucks) */
  const snapB = [
    ['T-015B', 'Waiting Load', 'Gombe Yard', '2026-12-09T06:00'],
    ['T-022B', 'Waiting Load', 'Ankpa Yard', '2026-12-09T07:30'],
    ['T-024B', 'Waiting Load', 'Gusau Bypass', '2026-12-10T08:00'],
    ['T-028B', 'Waiting Load', 'Ankpa Yard', '2026-12-10T09:15'],
    ['T-07A', 'Waiting Load', 'Daji', '2026-12-09T05:40'],
    ['T-12B', 'Waiting Load', 'Zamfara Yard', '2026-12-10T07:05'],
    ['T-019B', 'Loaded', 'Gombe Weighbridge', '2026-12-10T06:20'],
    ['T-020B', 'Loaded', 'Ankpa Weighbridge', '2026-12-09T22:10'],
    ['T-021B', 'Loaded', 'Gusau Weighbridge', '2026-12-10T05:50'],
    ['T-025B', 'Loaded', 'Zaria Weighbridge', '2026-12-10T09:40']
  ];
  snapB.forEach((row, i) => {
    const [fleet, status, loc, last] = row;
    const id = nextTripId();
    const driverId = drivers[i].id; // drv-01 … drv-10
    const truckId = truckIdByFleet[fleet];
    const hist = autoHistory(status, '2026-12-08T06:00', last, 'u-dispatch');
    hist[hist.length - 1].location = loc;
    const trip = {
      id, code: id, orderId: i % 2 === 0 ? 'ord-012' : 'ord-013',
      customerId: i % 2 === 0 ? 'cus-bua' : 'cus-sahel',
      routeId: i % 3 === 0 ? 'rt-ankpa-sokoto' : (i % 3 === 1 ? 'rt-gusau-sokoto' : 'rt-gusau-abuja'),
      routeVersion: i % 3 === 0 ? 2 : 1,
      truckId, driverId, manifestId: 'man-003', status, location: loc,
      statusUnclear: false, sourceText: null,
      plannedPickupISO: '2026-12-09', plannedDeliveryISO: '2026-12-12',
      cargoDesc: i % 2 === 0 ? 'Coal' : 'Cement (bagged)',
      plannedTonnesMt: MT(50 + (i % 5) * 2.5), rateNairaPerTonne: i % 2 === 0 ? 75000 : 62000,
      createdAtISO: '2026-12-08T05:30', lastUpdateISO: last,
      notes: 'Seeded from the 10-truck source snapshot (demo).', attachments: [],
      statusHistory: hist, reconciled: false, demo: true
    };
    trips.push(trip); group.B.push(trip);
    truckById[truckId].driverId = driverId;
    truckById[truckId].currentTripId = id;
    truckById[truckId].location = loc;
  });

  /* Group C — "Ankpa to Opella" source snapshot (date string "08-12-26") */
  const snapC = [
    ['T-01A', 'Waiting Load', 'Daji', 'Daji - Waiting Load', '2026-12-09T10:00'],
    ['T-02A', null, 'Wazobia', 'Wazobia', '2026-12-09T11:20'],
    ['T-04A', null, 'Wazobia', 'Wazobia', '2026-12-09T11:35'],
    ['T-05A', null, 'Ankpa', 'Ankpa', '2026-12-09T12:05'],
    ['T-07A', 'Loaded', 'Gyara', 'Loaded Gyara', '2026-12-09T09:10'],
    ['T-09A', null, 'Gdian Tiles', 'Gdian Tiles', '2026-12-09T13:00'],
    ['T-011B', 'Waiting Load', 'Daji', 'Daji - Waiting Load', '2026-12-09T10:45']
  ];
  snapC.forEach((row, i) => {
    const [fleet, status, loc, srcText, last] = row;
    const id = nextTripId();
    const driverId = drivers[10 + i].id; // drv-11 … drv-17
    const truckId = truckIdByFleet[fleet];
    const effectiveStatus = status || 'Planned'; // never invent a source status — flag it instead
    const unclear = !status;
    const hist = unclear
      ? [{ atISO: '2026-12-08T18:00', status: 'Planned', location: loc, userId: 'u-dispatch',
           note: 'Source text "' + srcText + '" (dated 08-12-26) does not state a status — status update required.', attachment: null },
         { atISO: last, status: 'Planned', location: loc, userId: 'u-dispatch',
           note: 'Held as Planned pending dispatcher confirmation. Original source text preserved.', attachment: null }]
      : autoHistory(effectiveStatus, '2026-12-08T18:00', last, 'u-dispatch');
    if (!unclear) hist[hist.length - 1].location = loc;
    const trip = {
      id, code: id, orderId: 'ord-013', customerId: 'cus-sahel',
      routeId: 'rt-ankpa-opella', routeVersion: 1,
      truckId, driverId, manifestId: 'man-002', status: effectiveStatus, location: loc,
      statusUnclear: unclear, sourceText: srcText,
      plannedPickupISO: '2026-12-08', plannedDeliveryISO: '2026-12-11',
      cargoDesc: 'General goods', plannedTonnesMt: MT(38 + i * 2), rateNairaPerTonne: 64500,
      createdAtISO: '2026-12-08T17:40', lastUpdateISO: last,
      notes: 'Seeded from the "Ankpa to Opella" source snapshot dated 08-12-26 (demo). Source text: "' + srcText + '".',
      attachments: [], statusHistory: hist, reconciled: false, demo: true
    };
    trips.push(trip); group.C.push(trip);
    const t = truckById[truckId];
    if (t.currentTripId && t.currentTripId !== id) {
      // Same truck appears in two source reports — do not assume which is current.
      t.currentTripId = null;
      t.assignmentConflict = true;
    } else if (!t.assignmentConflict) {
      t.currentTripId = id;
      t.location = loc;
    }
    t.driverId = t.driverId || driverId;
  });

  /* Group E — delivered but NOT yet billed (feeds the unbilled-waybill flow) */
  [['LND556ZK', '0042', 52.400, 'drv-18', '2026-12-09T16:00'],
   ['KTM889PL', '88901', 58.900, 'drv-19', '2026-12-10T10:30']].forEach((row, i) => {
    const [reg, wb, w, driverId, last] = row;
    const id = nextTripId();
    const truckId = truckIdByReg[reg];
    const hist = autoHistory('Completed', '2026-12-06T06:00', last, 'u-dispatch');
    const trip = {
      id, code: id, orderId: 'ord-011', customerId: 'cus-bua', routeId: 'rt-ankpa-sokoto', routeVersion: 2,
      truckId, driverId, manifestId: null, status: 'Completed', location: 'Sokoto (BUA)',
      statusUnclear: false, sourceText: null,
      plannedPickupISO: '2026-12-06', plannedDeliveryISO: '2026-12-09',
      cargoDesc: 'Coal', plannedTonnesMt: MT(w), rateNairaPerTonne: 75000,
      createdAtISO: '2026-12-06T05:00', lastUpdateISO: last,
      notes: 'Delivered — waybill ' + wb + ' still awaiting invoicing.', attachments: [],
      statusHistory: hist, reconciled: false, demo: true
    };
    trips.push(trip); group.E.push(trip);
    truckById[truckId].driverId = driverId;
    truckById[truckId].currentTripId = null;
    truckById[truckId].location = 'Sokoto (BUA)';
    truckById[truckId].status = 'Available';
  });

  /* Group D — live variety for dashboards (in transit, delayed, on hold, etc.)
     Uses trucks that are not part of any source snapshot, plus 4 extra fleet codes. */
  const liveTrips = [
    ['In Transit', 'Daji – Gusau corridor', 'rt-gusau-sokoto', 'ord-013', 'cus-sahel', 'Cement (bagged)', 62000, '2026-12-10T11:10', '2026-12-10', 'T-013B'],
    ['In Transit', 'Zaria – Sokoto corridor', 'rt-ankpa-sokoto', 'ord-012', 'cus-bua', 'Coal', 75000, '2026-12-10T10:45', '2026-12-10', 'T-017B'],
    ['At Destination', 'BUA Sokoto gate', 'rt-ankpa-sokoto', 'ord-012', 'cus-bua', 'Coal', 75000, '2026-12-10T09:05', '2026-12-10', 'T-018B'],
    ['Delayed', 'Lokoja corridor', 'rt-okene-lokoja', 'ord-014', 'cus-zagro', 'Sesame seed', 52000, '2026-12-09T14:20', '2026-12-12', 'T-03A'],
    ['On Hold', 'Kano yard', 'rt-kano-bida', 'ord-015', 'cus-kanop', 'Paint drums', 64500, '2026-12-09T16:40', '2026-12-14', 'T-08A'],
    ['Assigned', 'Gusau yard', 'rt-gusau-abuja', 'ord-014', 'cus-zagro', 'Sesame seed', 68000, '2026-12-10T07:50', '2026-12-13', 'T-014B'],
    ['At Origin', 'Ankpa yard', 'rt-ankpa-opella', 'ord-013', 'cus-sahel', 'General goods', 64500, '2026-12-10T08:30', '2026-12-12', 'T-016B'],
    ['Loading', 'Gombe yard', 'rt-gusau-sokoto', 'ord-013', 'cus-sahel', 'Cement (bagged)', 62000, '2026-12-10T10:05', '2026-12-12', 'T-010A'],
    ['Planned', '—', 'rt-okene-lokoja', 'ord-015', 'cus-kanop', 'Paint drums', 52000, '2026-12-10T06:15', '2026-12-15', 'T-06A']
  ];
  liveTrips.forEach((row, i) => {
    const [status, loc, routeId, orderId, customerId, cargo, rate, last, due, fleet] = row;
    const id = nextTripId();
    const driverId = drivers[19 + i].id; // drv-20 … drv-28
    const truckId = truckIdByFleet[fleet];
    const hist = autoHistory(status, '2026-12-09T06:00', last, status === 'Delayed' || status === 'On Hold' ? 'u-ops' : 'u-dispatch');
    if (status === 'Delayed') hist[hist.length - 1].note = 'Delayed: slow traffic along the Lokoja corridor. Reason recorded by Operations Manager.';
    if (status === 'On Hold') hist[hist.length - 1].note = 'On hold: customer confirmed pickup date pending.';
    const trip = {
      id, code: id, orderId, customerId, routeId, routeVersion: routeById[routeId].versions.length,
      truckId, driverId, manifestId: null, status, location: loc,
      statusUnclear: false, sourceText: null,
      plannedPickupISO: '2026-12-09', plannedDeliveryISO: due,
      cargoDesc: cargo, plannedTonnesMt: MT(42 + i * 2), rateNairaPerTonne: rate,
      createdAtISO: '2026-12-09T05:00', lastUpdateISO: last,
      notes: '', attachments: [], statusHistory: hist, reconciled: false, demo: true
    };
    trips.push(trip); group.D.push(trip);
    const t = truckById[truckId];
    if (!t.currentTripId) { t.currentTripId = id; if (loc !== '—') t.location = loc; }
    if (!t.driverId) t.driverId = driverId;
  });

  /* ---------- waybills ---------- */
  const waybills = [];
  INVOICE_SAMPLE_LINES.forEach((line, i) => {
    const [reg, wb, w] = line;
    const trip = group.A[i];
    waybills.push({
      id: 'wb-' + String(i + 1).padStart(3, '0'),
      number: wb, // TEXT — leading zeros such as "0014" and "0136" are preserved
      tripId: trip.id, truckId: trip.truckId, customerId: 'cus-bua', orderId: 'ord-011',
      description: 'Coal', weightMt: MT(w), rateNairaPerTonne: 75000,
      status: 'Billed', createdAtISO: '2026-11-2' + (i % 9) + 'T07:00',
      verifiedAtISO: '2026-11-2' + (i % 9) + 'T09:00', verifiedBy: 'u-dispatch',
      billedInvoiceId: 'inv-001', sourceDate: null, demo: true
    });
  });
  /* Delivered but unbilled */
  [['0042', 52.400, group.E[0]], ['88901', 58.900, group.E[1]]].forEach((row, i) => {
    const [num, w, trip] = row;
    waybills.push({
      id: 'wb-un' + (i + 1), number: num, tripId: trip.id, truckId: trip.truckId,
      customerId: 'cus-bua', orderId: 'ord-011', description: 'Coal', weightMt: MT(w),
      rateNairaPerTonne: 75000, status: 'Delivered', createdAtISO: '2026-12-06T07:00',
      verifiedAtISO: '2026-12-06T10:00', verifiedBy: 'u-dispatch', billedInvoiceId: null,
      sourceDate: null, demo: true
    });
  });
  /* A draft waybill on the Gombe loading trip */
  waybills.push({
    id: 'wb-dr1', number: '0007', tripId: group.D[7].id, truckId: group.D[7].truckId,
    customerId: 'cus-sahel', orderId: 'ord-013', description: 'Cement (bagged)', weightMt: MT(48.5),
    rateNairaPerTonne: 62000, status: 'Draft', createdAtISO: '2026-12-10T08:40',
    verifiedAtISO: null, verifiedBy: null, billedInvoiceId: null, sourceDate: null, demo: true
  });

  /* ---------- manifests ---------- */
  const manifests = [
    {
      id: 'man-001', code: 'MAN-001', title: 'BUA Coal Dispatch — 03 Dec 2026',
      dateSource: '03/12/2026', routeId: 'rt-ankpa-sokoto', customerId: 'cus-bua',
      status: 'Closed', tripIds: group.A.map(t => t.id),
      waybillIds: waybills.slice(0, 15).map(w => w.id),
      notes: 'Dispatch manifest for the sample BUA invoice consignments.', createdAtISO: '2026-11-28T09:00', demo: true
    },
    {
      id: 'man-002', code: 'MAN-002', title: 'Ankpa–Opella Dispatch',
      dateSource: '08-12-26', routeId: 'rt-ankpa-opella', customerId: 'cus-sahel',
      status: 'Draft', tripIds: group.C.map(t => t.id),
      waybillIds: [], notes: 'Draft manifest — trips can still be added or removed.', createdAtISO: '2026-12-08T17:50', demo: true
    },
    {
      id: 'man-003', code: 'MAN-003', title: 'Multi-route dispatch — 09 Dec 2026',
      dateSource: '09/12/2026', routeId: null, customerId: null,
      status: 'Dispatched', tripIds: group.B.map(t => t.id),
      waybillIds: [], notes: 'Open dispatch covering waiting/loaded trucks.', createdAtISO: '2026-12-08T06:00', demo: true
    }
  ];

  /* ---------- expenses (source breakdown preserved; Bashi kept separate) ---------- */
  const expenses = [];
  let expSeq = 0;
  function addExp(o) {
    expSeq += 1;
    expenses.push(Object.assign({
      id: 'exp-' + String(expSeq).padStart(3, '0'),
      driverId: null, tripId: null, bucket: 'operating', evidenceName: null,
      status: 'Disbursed', approvedBy: null, rejectReason: null, reconciled: false,
      submittedBy: 'u-finance', notes: '', demo: true
    }, o));
  }
  function truckIdFor(fleet) { return truckIdByFleet[fleet] || null; }

  /* 08-Dec-26 — source total ₦115,000 */
  addExp({ truckId: truckIdFor('T-017B'), category: 'Trip Allowance', sourceLabel: 'Trip Allowance', amountKobo: N(30000), dateISO: '2026-12-08', sourceDate: '08-Dec-26' });
  addExp({ truckId: truckIdFor('T-030C'), category: 'Trip Allowance', sourceLabel: 'Trip Allowance', amountKobo: N(30000), dateISO: '2026-12-08', sourceDate: '08-Dec-26' });
  addExp({ truckId: truckIdFor('T-027B'), category: 'Meal Allowance', sourceLabel: 'Kudin Abinci', amountKobo: N(25000), dateISO: '2026-12-08', sourceDate: '08-Dec-26' });
  addExp({ truckId: truckIdFor('T-013B'), category: 'Trip Allowance', sourceLabel: 'Trip Allowance', amountKobo: N(30000), dateISO: '2026-12-08', sourceDate: '08-Dec-26' });

  /* 09-Dec-26 — source total ₦1,923,397 (fuel: 980 litres) */
  addExp({ truckId: truckIdFor('T-027B'), category: 'Fuel', sourceLabel: 'Fuel', amountKobo: N(346000), litres: 200, dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-019B'), category: 'Fuel', sourceLabel: 'Fuel', amountKobo: N(346000), litres: 200, dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-013B'), category: 'Fuel', sourceLabel: 'Fuel', amountKobo: N(618397), litres: 350, dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-06A'), category: 'Meal Allowance', sourceLabel: 'Kudin Abinci', amountKobo: N(5000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-028B'), category: 'Car Wash', sourceLabel: 'Car Wash', amountKobo: N(13000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-09A'), category: 'Fuel', sourceLabel: 'Fuel', amountKobo: N(54000), litres: 30, dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-022B'), category: 'Meal Allowance', sourceLabel: 'Kudin Abinci', amountKobo: N(5000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-010A'), category: 'Meal Allowance', sourceLabel: 'Kudin Abinci', amountKobo: N(5000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-024B'), category: 'Meal Allowance', sourceLabel: 'Kudin Abinci', amountKobo: N(5000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-015B'), category: 'Fuel', sourceLabel: 'Fuel', amountKobo: N(346000), litres: 200, dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-018B'), category: 'Trip Allowance', sourceLabel: 'Trip Allowance', amountKobo: N(80000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });
  addExp({ truckId: truckIdFor('T-06A'), category: 'Trip Allowance', sourceLabel: 'Trip Allowance', amountKobo: N(100000), dateISO: '2026-12-09', sourceDate: '09-Dec-26' });

  /* "Bashi" section — held separate until the company confirms its meaning */
  addExp({ truckId: truckIdFor('T-018B'), category: 'Other Approved Expense', sourceLabel: 'Kudi (Bashi)', amountKobo: N(10000), dateISO: '2026-12-09', sourceDate: '09-Dec-26', bucket: 'bashi', status: 'Submitted', notes: 'Source label "Bashi" — accounting meaning not yet confirmed; excluded from operating expenses.' });
  addExp({ truckId: truckIdFor('T-025B'), category: 'Other Approved Expense', sourceLabel: 'Kudi (Bashi)', amountKobo: N(20000), dateISO: '2026-12-09', sourceDate: '09-Dec-26', bucket: 'bashi', status: 'Submitted', notes: 'Source label "Bashi" — accounting meaning not yet confirmed; excluded from operating expenses.' });

  /* attach expenses to trips where the truck has one, and record unit prices for fuel */
  expenses.forEach(e => {
    const t = e.truckId ? truckById[e.truckId] : null;
    if (t && t.currentTripId) { e.tripId = t.currentTripId; }
    if (e.tripId) {
      const trip = trips.find(x => x.id === e.tripId);
      if (trip) e.driverId = trip.driverId;
    }
    if (e.litres) e.unitPriceKobo = Math.round(e.amountKobo / e.litres);
  });

  /* Source totals for comparison against calculated totals */
  const expenseSourceTotals = {
    byDate: { '08-Dec-26': N(115000), '09-Dec-26': N(1923397) },
    bashi: N(30000),
    fuelLitres: 980,
    fundsReceivedKobo: N(2000000),
    subtotal0809Kobo: N(2038397),
    totalWithBashiKobo: N(2068397),
    overspendKobo: N(68397),
    previousBalanceKobo: N(29308),
    remainingBalanceKobo: -N(39089)
  };

  /* ---------- advances (funds awaiting reconciliation — NOT expenses, NOT debt) ---------- */
  function activeTripFor(driverId) {
    return trips.find(t => t.driverId === driverId && !['Completed', 'Cancelled'].includes(t.status)) || null;
  }
  const advances = [
    { id: 'adv-001', driverId: 'drv-13', tripId: (activeTripFor('drv-13') || {}).id || null, amountKobo: N(150000), requestedAtISO: '2026-12-09T18:20', status: 'Requested', approvedBy: null, disbursedAtISO: null, notes: 'Cash advance for fuel and tolls.', demo: true },
    { id: 'adv-002', driverId: 'drv-14', tripId: (activeTripFor('drv-14') || {}).id || null, amountKobo: N(200000), requestedAtISO: '2026-12-08T07:10', status: 'Disbursed', approvedBy: 'u-approver', disbursedAtISO: '2026-12-08T09:00', notes: 'Disbursed via bank transfer.', demo: true },
    { id: 'adv-003', driverId: 'drv-15', tripId: (activeTripFor('drv-15') || {}).id || null, amountKobo: N(80000), requestedAtISO: '2026-12-10T06:40', status: 'Approved', approvedBy: 'u-approver', disbursedAtISO: null, notes: 'Awaiting disbursement.', demo: true },
    { id: 'adv-004', driverId: 'drv-01', tripId: group.A[0].id, amountKobo: N(100000), requestedAtISO: '2026-12-01T08:30', status: 'Settled', approvedBy: 'u-approver', disbursedAtISO: '2026-12-01T10:00', notes: 'Fully reconciled against supported expenses (see reconciliation rec-001).', demo: true },
    { id: 'adv-011', driverId: 'drv-04', tripId: null, amountKobo: N(95000), requestedAtISO: '2026-12-05T07:00', status: 'Disbursed', approvedBy: 'u-approver', disbursedAtISO: '2026-12-05T09:00', notes: 'Recoverable advance — Gombe to Sokoto run.', demo: true }
  ];

  /* ---------- driver ledger (balances derived from these transactions) ---------- */
  const ledgerTxns = [
    { id: 'ldg-001', driverId: 'drv-01', dateISO: '2026-12-01', type: 'opening', description: 'Opening balance brought forward', ref: 'OB-12', drKobo: 0, crKobo: N(15000), explanation: '', demo: true },
    { id: 'ldg-002', driverId: 'drv-01', dateISO: '2026-12-03', type: 'allowance.earned', description: 'Trip allowance earned — Ankpa to Sokoto', ref: group.A[0].id, drKobo: 0, crKobo: N(35000), explanation: '', demo: true },
    { id: 'ldg-003', driverId: 'drv-01', dateISO: '2026-12-01', type: 'advance.disbursed', description: 'Cash advance disbursed (funds awaiting reconciliation)', ref: 'adv-004', drKobo: N(100000), crKobo: 0, explanation: '', demo: true },
    { id: 'ldg-004', driverId: 'drv-01', dateISO: '2026-12-04', type: 'advance.supported', description: 'Advance consumed by supported business expenses', ref: 'rec-001', drKobo: 0, crKobo: N(88000), explanation: 'Fuel, tolls and loading receipts verified at reconciliation.', demo: true },
    { id: 'ldg-005', driverId: 'drv-01', dateISO: '2026-12-04', type: 'advance.returned', description: 'Unspent advance returned in cash', ref: 'rec-001', drKobo: 0, crKobo: N(12000), explanation: 'Returned cash counted and acknowledged at reconciliation.', demo: true },
    { id: 'ldg-006', driverId: 'drv-01', dateISO: '2026-12-07', type: 'owed.to.driver', description: 'Approved out-of-pocket amount owed to driver', ref: 'rec-001', drKobo: 0, crKobo: N(12000), explanation: 'Approved by Finance Approver with receipt attached.', demo: true },

    { id: 'ldg-010', driverId: 'drv-04', dateISO: '2026-12-01', type: 'opening', description: 'Opening balance brought forward', ref: 'OB-12', drKobo: N(40000), crKobo: 0, explanation: '', demo: true },
    { id: 'ldg-011', driverId: 'drv-04', dateISO: '2026-12-05', type: 'advance.disbursed', description: 'Recoverable advance — Gombe to Sokoto run', ref: 'adv-011', drKobo: N(95000), crKobo: 0, explanation: '', demo: true },
    { id: 'ldg-012', driverId: 'drv-04', dateISO: '2026-12-08', type: 'repayment', description: 'Approved repayment via salary deduction', ref: 'PAY-1208', drKobo: 0, crKobo: N(15000), explanation: 'Deduction approved by Finance Approver.', demo: true },

    { id: 'ldg-020', driverId: 'drv-07', dateISO: '2026-12-01', type: 'opening', description: 'Opening balance brought forward', ref: 'OB-12', drKobo: 0, crKobo: 0, explanation: '', demo: true },
    { id: 'ldg-021', driverId: 'drv-07', dateISO: '2026-12-06', type: 'allowance.earned', description: 'Meal allowance earned', ref: group.B[6].id, drKobo: 0, crKobo: N(5000), explanation: '', demo: true },
    { id: 'ldg-022', driverId: 'drv-07', dateISO: '2026-12-09', type: 'adjustment', description: 'Manual balance adjustment', ref: 'ADJ-003', drKobo: N(5000), crKobo: 0, explanation: 'Corrects a duplicate meal allowance credited on 06 Dec — approved by Finance Approver.', demo: true },

    { id: 'ldg-030', driverId: 'drv-14', dateISO: '2026-12-01', type: 'opening', description: 'Opening balance brought forward', ref: 'OB-12', drKobo: 0, crKobo: N(8000), explanation: '', demo: true },
    { id: 'ldg-031', driverId: 'drv-14', dateISO: '2026-12-08', type: 'advance.disbursed', description: 'Cash advance disbursed', ref: 'adv-002', drKobo: N(200000), crKobo: 0, explanation: '', demo: true },
    { id: 'ldg-032', driverId: 'drv-14', dateISO: '2026-12-09', type: 'expense.unreconciled', description: 'Fuel receipts submitted — advance awaiting reconciliation', ref: 'adv-002', drKobo: 0, crKobo: N(110397), explanation: 'Supported fuel receipts submitted so far; balance pending reconciliation.', demo: true },

    { id: 'ldg-040', driverId: 'drv-16', dateISO: '2026-12-01', type: 'opening', description: 'Opening balance brought forward', ref: 'OB-12', drKobo: 0, crKobo: N(2000), explanation: '', demo: true },
    { id: 'ldg-041', driverId: 'drv-16', dateISO: '2026-12-09', type: 'disputed', description: 'Disputed toll receipt — under review', ref: 'exp-009', drKobo: N(7500), crKobo: 0, explanation: 'Driver disputes the amount; held pending review.', demo: true }
  ];

  /* ---------- reconciliations ---------- */
  const reconciliations = [
    {
      id: 'rec-001', tripId: group.A[0].id, atISO: '2026-12-04T10:00', userId: 'u-finance',
      advanceKobo: N(100000), supportedExpensesKobo: N(88000), returnedFundsKobo: N(12000),
      allowancesOwedKobo: N(35000), owedByDriverKobo: 0, owedToDriverKobo: N(12000),
      notes: 'All advance receipts verified. Advance fully consumed (supported + returned). Out-of-pocket amount approved as owed to driver.', demo: true
    }
  ];

  /* ---------- invoices ---------- */
  const sampleLines = INVOICE_SAMPLE_LINES.map((line, i) => ({
    waybillId: 'wb-' + String(i + 1).padStart(3, '0'),
    waybillNumber: line[1], truckReg: line[0], weightMt: MT(line[2]), rateNairaPerTonne: 75000
  }));
  const invoices = [
    {
      id: 'inv-001', number: 'DNL/INV/2026/041', customerId: 'cus-bua', orderId: 'ord-011',
      dateISO: '2026-12-03', dateSource: '03/12/2026', // source string preserved exactly
      dueDateISO: '2027-01-02', status: 'Issued',
      lines: sampleLines, vatRateBps: 750,
      payments: [], bankSnapshot: Object.assign({}, company.bank),
      notes: 'Sample invoice built from the supplied source document (demo). Amounts calculated as weight × rate; VAT 7.5% held separate from operating revenue.',
      issuedAtISO: '2026-12-03T11:00', demo: true
    },
    {
      id: 'inv-002', number: 'DNL/INV/2026/042', customerId: 'cus-sahel', orderId: 'ord-013',
      dateISO: '2026-11-25', dateSource: '25/11/2026', dueDateISO: '2026-12-09', status: 'Part Paid',
      lines: [
        { waybillId: null, waybillNumber: '7101', truckReg: 'TRK470XA', weightMt: MT(50.000), rateNairaPerTonne: 62000 },
        { waybillId: null, waybillNumber: '7102', truckReg: 'EKY486YP', weightMt: MT(48.500), rateNairaPerTonne: 62000 }
      ],
      vatRateBps: 750,
      payments: [{ id: 'pay-001', dateISO: '2026-12-02', amountKobo: N(2000000), mode: 'Bank transfer', reference: 'SHL-88421', notes: 'Part payment received.', demo: true }],
      bankSnapshot: Object.assign({}, company.bank), notes: '', issuedAtISO: '2026-11-25T09:30', demo: true
    },
    {
      id: 'inv-003', number: 'DNL/INV/2026/038', customerId: 'cus-kanop', orderId: 'ord-015',
      dateISO: '2026-11-15', dateSource: '15/11/2026', dueDateISO: '2026-11-30', status: 'Overdue',
      lines: [{ waybillId: null, waybillNumber: '6988', truckReg: 'ANC704XA', weightMt: MT(30.000), rateNairaPerTonne: 64500 }],
      vatRateBps: 750, payments: [], bankSnapshot: Object.assign({}, company.bank),
      notes: 'Overdue — reminders sent.', issuedAtISO: '2026-11-15T10:00', demo: true
    },
    {
      id: 'inv-004', number: 'DNL/INV/2026/043', customerId: 'cus-bua', orderId: 'ord-011',
      dateISO: '2026-12-10', dateSource: '10/12/2026', dueDateISO: '2027-01-09', status: 'Draft',
      lines: [
        { waybillId: 'wb-un1', waybillNumber: '0042', truckReg: 'LND556ZK', weightMt: MT(52.400), rateNairaPerTonne: 75000 },
        { waybillId: 'wb-un2', waybillNumber: '88901', truckReg: 'KTM889PL', weightMt: MT(58.900), rateNairaPerTonne: 75000 }
      ],
      vatRateBps: 750, payments: [], bankSnapshot: Object.assign({}, company.bank),
      notes: 'Draft built from delivered-but-unbilled waybills. Waybills are marked billed only when the invoice is issued.',
      issuedAtISO: null, demo: true
    },
    {
      id: 'inv-005', number: 'DNL/INV/2026/035', customerId: 'cus-zagro', orderId: 'ord-014',
      dateISO: '2026-10-30', dateSource: '30/10/2026', dueDateISO: '2026-11-13', status: 'Paid',
      lines: [{ waybillId: null, waybillNumber: '6712', truckReg: 'DKA330XD', weightMt: MT(44.000), rateNairaPerTonne: 68000 }],
      vatRateBps: 750,
      payments: [{ id: 'pay-002', dateISO: '2026-11-10', amountKobo: 321640000, mode: 'Bank transfer', reference: 'ZAG-1190', notes: 'Full settlement (subtotal 299,200,000k + VAT 22,440,000k).', demo: true }],
      bankSnapshot: Object.assign({}, company.bank), notes: '', issuedAtISO: '2026-10-30T08:45', demo: true
    },
    {
      id: 'inv-006', number: 'DNL/INV/2026/039', customerId: 'cus-sahel', orderId: 'ord-013',
      dateISO: '2026-11-20', dateSource: '20/11/2026', dueDateISO: '2026-12-04', status: 'Void',
      lines: [{ waybillId: null, waybillNumber: '7050', truckReg: 'KJA401YN', weightMt: MT(12.000), rateNairaPerTonne: 62000 }],
      vatRateBps: 750, payments: [], bankSnapshot: Object.assign({}, company.bank),
      notes: 'Raised against the wrong order — voided.', issuedAtISO: '2026-11-20T12:00', demo: true
    }
  ];

  /* ---------- audit log ---------- */
  const audit = [
    { id: 'aud-001', atISO: '2026-12-10T09:45', userId: 'u-dispatch', action: 'trip.status.update', entity: 'trip', entityId: group.B[0].id, summary: 'Status changed to Waiting Load at Gombe Yard', demo: true },
    { id: 'aud-002', atISO: '2026-12-10T09:40', userId: 'u-dispatch', action: 'trip.status.update', entity: 'trip', entityId: group.B[9].id, summary: 'Status changed to Loaded at Zaria Weighbridge', demo: true },
    { id: 'aud-003', atISO: '2026-12-10T08:30', userId: 'u-finance', action: 'expense.submit', entity: 'expense', entityId: 'exp-008', summary: 'Meal allowance ₦5,000 submitted for T-06A', demo: true },
    { id: 'aud-004', atISO: '2026-12-10T07:20', userId: 'u-approver', action: 'expense.approve', entity: 'expense', entityId: 'exp-016', summary: 'Trip allowance ₦100,000 approved', demo: true },
    { id: 'aud-005', atISO: '2026-12-10T06:58', userId: 'u-approver', action: 'advance.approve', entity: 'advance', entityId: 'adv-003', summary: 'Advance ₦80,000 approved for drv-15', demo: true },
    { id: 'aud-006', atISO: '2026-12-09T18:22', userId: 'u-dispatch', action: 'advance.request', entity: 'advance', entityId: 'adv-001', summary: 'Cash advance ₦150,000 requested by driver', demo: true },
    { id: 'aud-007', atISO: '2026-12-09T16:42', userId: 'u-ops', action: 'trip.status.update', entity: 'trip', entityId: group.D[4].id, summary: 'Status changed to On Hold — customer pickup date pending', demo: true },
    { id: 'aud-008', atISO: '2026-12-09T14:25', userId: 'u-ops', action: 'trip.status.update', entity: 'trip', entityId: group.D[3].id, summary: 'Status changed to Delayed — slow traffic on Lokoja corridor', demo: true },
    { id: 'aud-009', atISO: '2026-12-09T11:05', userId: 'u-billing', action: 'invoice.issue', entity: 'invoice', entityId: 'inv-002', summary: 'Invoice DNL/INV/2026/042 issued', demo: true },
    { id: 'aud-010', atISO: '2026-12-08T09:05', userId: 'u-finance', action: 'advance.disburse', entity: 'advance', entityId: 'adv-002', summary: 'Advance ₦200,000 disbursed to drv-14', demo: true },
    { id: 'aud-011', atISO: '2026-12-07T15:12', userId: 'u-finance', action: 'expense.reconcile', entity: 'trip', entityId: group.A[0].id, summary: 'Trip ' + group.A[0].id + ' reconciled — supported ₦88,000, returned ₦12,000', demo: true },
    { id: 'aud-012', atISO: '2026-12-06T10:30', userId: 'u-dispatch', action: 'waybill.verify', entity: 'waybill', entityId: 'wb-016', summary: 'Waybill 0042 verified', demo: true },
    { id: 'aud-013', atISO: '2026-12-04T10:00', userId: 'u-finance', action: 'payment.record', entity: 'invoice', entityId: 'inv-002', summary: 'Part payment ₦2,000,000 recorded', demo: true },
    { id: 'aud-014', atISO: '2026-12-03T11:00', userId: 'u-billing', action: 'invoice.issue', entity: 'invoice', entityId: 'inv-001', summary: 'Sample invoice DNL/INV/2026/041 issued (₦68,358,712.50 incl. VAT)', demo: true },
    { id: 'aud-015', atISO: '2026-12-01T08:00', userId: 'u-admin', action: 'settings.update', entity: 'settings', entityId: 'vat', summary: 'VAT rate confirmed at 7.5% for sample invoices', demo: true }
  ];

  const notifications = [
    { id: 'ntf-001', title: 'Advance awaiting approval', body: '₦150,000 advance requested for Sadiq Kware (drv-13).', atISO: '2026-12-09T18:21', read: false, href: '#/expenses?tab=advances', demo: true },
    { id: 'ntf-002', title: 'Documents expiring soon', body: 'Truck insurance and roadworthiness dates need review — several expire within 30 days.', atISO: '2026-12-09T07:00', read: false, href: '#/trucks', demo: true },
    { id: 'ntf-003', title: 'Invoice overdue', body: 'DNL/INV/2026/038 passed its due date (30/11/2026).', atISO: '2026-12-01T08:00', read: true, href: '#/invoices/inv-003', demo: true }
  ];

  /* ---------- driver loans (debt & loan management) ----------
   * Simple model: outstanding = principal − repayments (derived, no editable
   * balance field). Loans are separate from advances (awaiting reconciliation)
   * and from ledger balances. Demo records on fictional drivers. */
  const loans = [
    {
      id: 'loan-001', driverId: 'drv-05', principalKobo: 45000000,
      disbursedISO: '2026-09-02', purpose: 'Tyre replacement on personal vehicle',
      note: 'Approved by Finance Officer', demo: true,
      repayments: [
        { id: 'loan-001-r1', dateISO: '2026-09-28', amountKobo: 15000000, method: 'Salary deduction', ref: 'DED-0914', note: 'First deduction' },
        { id: 'loan-001-r2', dateISO: '2026-10-30', amountKobo: 10000000, method: 'Cash', ref: 'CASH-1022', note: '' }
      ]
    },
    {
      id: 'loan-002', driverId: 'drv-11', principalKobo: 30000000,
      disbursedISO: '2026-10-11', purpose: 'School fees support',
      note: '', demo: true, repayments: []
    },
    {
      id: 'loan-003', driverId: 'drv-01', principalKobo: 25000000,
      disbursedISO: '2026-08-19', purpose: 'Medical emergency',
      note: 'Repaid in full', demo: true,
      repayments: [
        { id: 'loan-003-r1', dateISO: '2026-09-05', amountKobo: 10000000, method: 'Bank transfer', ref: 'TRF-0905', note: '' },
        { id: 'loan-003-r2', dateISO: '2026-10-02', amountKobo: 15000000, method: 'Salary deduction', ref: 'DED-1002', note: 'Final settlement' }
      ]
    },
    {
      id: 'loan-004', driverId: 'drv-20', principalKobo: 60000000,
      disbursedISO: '2026-11-05', purpose: 'Family support while off-duty',
      note: '', demo: true,
      repayments: [
        { id: 'loan-004-r1', dateISO: '2026-11-28', amountKobo: 5000000, method: 'Cash', ref: 'CASH-1128', note: 'Part payment' }
      ]
    },
    {
      id: 'loan-005', driverId: 'drv-08', principalKobo: 18000000,
      disbursedISO: '2026-07-21', purpose: 'Funeral contribution',
      note: 'Repaid in full', demo: true,
      repayments: [
        { id: 'loan-005-r1', dateISO: '2026-08-10', amountKobo: 6000000, method: 'Cash', ref: 'CASH-0810', note: '' },
        { id: 'loan-005-r2', dateISO: '2026-09-15', amountKobo: 12000000, method: 'Bank transfer', ref: 'TRF-0915', note: '' }
      ]
    }
  ];

  /* ---------- payment hosts, domains & gateway payment history ----------
   * "Host" = payment gateway/provider; "Domain" = callback/checkout domain
   * registered with that host. Gateway payments are the transaction history
   * processed through a host — separate from invoice payments (which stay on
   * the invoice). Demo records, fictional payers. */
  const GATEWAY_PAYMENT_STATUSES = ['Success', 'Pending', 'Failed', 'Refunded'];
  const GATEWAY_METHODS = ['Card', 'Bank transfer', 'USSD', 'Wallet'];
  const DOMAIN_PURPOSES = ['Callback URL', 'Checkout origin', 'Webhook', 'Dashboard'];
  const HOST_MODES = ['live', 'test'];

  const paymentHosts = [
    {
      id: 'phost-001', name: 'Paystack', code: 'PAYSTACK', mode: 'live', status: 'Active',
      merchantRef: 'MCH-danlawan-001', notes: 'Primary gateway — cards and bank transfers.',
      createdAtISO: '2026-06-14', demo: true
    },
    {
      id: 'phost-002', name: 'Flutterwave', code: 'FLUTTERWAVE', mode: 'live', status: 'Active',
      merchantRef: 'FLW-danlawan-2210', notes: 'Secondary gateway — USSD and wallets.',
      createdAtISO: '2026-08-02', demo: true
    },
    {
      id: 'phost-003', name: 'Interswitch', code: 'INTERSWITCH', mode: 'test', status: 'Inactive',
      merchantRef: 'ISW-sandbox-77', notes: 'Sandbox only — not enabled for live traffic.',
      createdAtISO: '2026-09-27', demo: true
    }
  ];

  const paymentDomains = [
    { id: 'pdom-001', hostId: 'phost-001', domain: 'danlawan.com.ng', purpose: 'Callback URL', status: 'Verified', addedISO: '2026-06-14', lastCheckedISO: '2026-12-01', demo: true },
    { id: 'pdom-002', hostId: 'phost-001', domain: 'pay.danlawan.com.ng', purpose: 'Checkout origin', status: 'Verified', addedISO: '2026-06-20', lastCheckedISO: '2026-12-01', demo: true },
    { id: 'pdom-003', hostId: 'phost-001', domain: 'api.danlawan.com.ng', purpose: 'Webhook', status: 'Pending', addedISO: '2026-11-30', demo: true },
    { id: 'pdom-004', hostId: 'phost-002', domain: 'danlawan.ng', purpose: 'Callback URL', status: 'Verified', addedISO: '2026-08-03', lastCheckedISO: '2026-11-28', demo: true },
    { id: 'pdom-005', hostId: 'phost-002', domain: 'billing.danlawan.ng', purpose: 'Checkout origin', status: 'Pending', addedISO: '2026-12-02', demo: true },
    { id: 'pdom-006', hostId: 'phost-003', domain: 'sandbox.danlawan.com.ng', purpose: 'Dashboard', status: 'Verified', addedISO: '2026-09-27', lastCheckedISO: '2026-10-15', demo: true }
  ];

  const gatewayPayments = [
    { id: 'gpay-001', hostId: 'phost-001', domainId: 'pdom-001', reference: 'PSK-261209143201', payerName: 'BUA CEMENT SOKOTO', invoiceId: 'inv-001', amountKobo: 250000000, feeKobo: 3760000, method: 'Card', status: 'Success', paidISO: '2026-12-09T14:32:00', demo: true },
    { id: 'gpay-002', hostId: 'phost-001', domainId: 'pdom-002', reference: 'PSK-261209091502', payerName: 'Sahel Building Materials Ltd', invoiceId: 'inv-002', amountKobo: 175000000, feeKobo: 2635000, method: 'Card', status: 'Success', paidISO: '2026-12-09T09:15:00', demo: true },
    { id: 'gpay-003', hostId: 'phost-002', domainId: 'pdom-004', reference: 'FLW-882130944', payerName: 'Northgate Oil & Gas Ltd', invoiceId: null, amountKobo: 98000000, feeKobo: 1480000, method: 'Bank transfer', status: 'Success', paidISO: '2026-12-08T16:44:00', demo: true },
    { id: 'gpay-004', hostId: 'phost-001', domainId: 'pdom-001', reference: 'PSK-261208110244', payerName: 'Walk-in customer', invoiceId: null, amountKobo: 1500000, feeKobo: 32500, method: 'Card', status: 'Success', paidISO: '2026-12-08T11:02:00', demo: true },
    { id: 'gpay-005', hostId: 'phost-002', domainId: 'pdom-004', reference: 'FLW-882117755', payerName: 'Zaria Textiles Ltd', invoiceId: null, amountKobo: 45000000, feeKobo: 50000, method: 'USSD', status: 'Pending', paidISO: '2026-12-07T13:20:00', demo: true },
    { id: 'gpay-006', hostId: 'phost-001', domainId: 'pdom-002', reference: 'PSK-261206101109', payerName: 'BUA CEMENT SOKOTO', invoiceId: 'inv-004', amountKobo: 120000000, feeKobo: 1810000, method: 'Card', status: 'Success', paidISO: '2026-12-06T10:11:00', demo: true },
    { id: 'gpay-007', hostId: 'phost-002', domainId: 'pdom-004', reference: 'FLW-882094120', payerName: 'Chellarams Feeds Ltd', invoiceId: null, amountKobo: 67500000, feeKobo: 50000, method: 'Bank transfer', status: 'Failed', paidISO: '2026-12-05T15:55:00', demo: true },
    { id: 'gpay-008', hostId: 'phost-001', domainId: 'pdom-001', reference: 'PSK-261204124003', payerName: 'Zenith Hotels Ltd', invoiceId: null, amountKobo: 8500000, feeKobo: 137500, method: 'Card', status: 'Success', paidISO: '2026-12-04T12:40:00', demo: true },
    { id: 'gpay-009', hostId: 'phost-002', domainId: 'pdom-004', reference: 'FLW-882061088', payerName: 'Lagos Waterfront Services', invoiceId: null, amountKobo: 32000000, feeKobo: 490000, method: 'Wallet', status: 'Success', paidISO: '2026-12-03T08:27:00', demo: true },
    { id: 'gpay-010', hostId: 'phost-001', domainId: 'pdom-001', reference: 'PSK-261202170811', payerName: 'Federal Works Contractors', invoiceId: null, amountKobo: 156000000, feeKobo: 2350000, method: 'Card', status: 'Refunded', paidISO: '2026-12-02T17:08:00', demo: true },
    { id: 'gpay-011', hostId: 'phost-003', domainId: 'pdom-006', reference: 'ISW-SBX-0007', payerName: 'Sandbox tester', invoiceId: null, amountKobo: 1000000, feeKobo: 25000, method: 'Card', status: 'Failed', paidISO: '2026-11-30T14:19:00', demo: true },
    { id: 'gpay-012', hostId: 'phost-002', domainId: 'pdom-004', reference: 'FLW-881902551', payerName: 'Shoprite Nigeria Ltd', invoiceId: null, amountKobo: 210000000, feeKobo: 50000, method: 'Bank transfer', status: 'Success', paidISO: '2026-11-28T10:05:00', demo: true },
    { id: 'gpay-013', hostId: 'phost-001', domainId: 'pdom-001', reference: 'PSK-261126094400', payerName: 'Zamfara Agro Imports Ltd', invoiceId: 'inv-005', amountKobo: 12500000, feeKobo: 197500, method: 'Card', status: 'Success', paidISO: '2026-11-26T09:44:00', demo: true },
    { id: 'gpay-014', hostId: 'phost-002', domainId: 'pdom-005', reference: 'FLW-881870002', payerName: 'Filmhouse Cinemas Ltd', invoiceId: null, amountKobo: 44000000, feeKobo: 50000, method: 'USSD', status: 'Pending', paidISO: '2026-11-25T16:31:00', demo: true },
    { id: 'gpay-015', hostId: 'phost-001', domainId: 'pdom-002', reference: 'PSK-261122111205', payerName: 'Kano Paints & Chemicals Ltd', invoiceId: 'inv-003', amountKobo: 76500000, feeKobo: 1157500, method: 'Card', status: 'Success', paidISO: '2026-11-22T11:12:00', demo: true }
  ];

  return {
    company, settings, users, drivers, trucks, routes, customers, orders,
    trips, waybills, manifests, expenses, advances, loans, ledgerTxns, reconciliations,
    paymentHosts, paymentDomains, gatewayPayments,
    GATEWAY_PAYMENT_STATUSES, GATEWAY_METHODS, DOMAIN_PURPOSES, HOST_MODES,
    invoices, audit, notifications, sourceSnapshots, expenseSourceTotals,
    TRIP_FLOW, TRIP_EXCEPTIONS, INVOICE_STATUSES, WAYBILL_STATUSES, MANIFEST_STATUSES,
    EXPENSE_STATUSES, ADVANCE_STATUSES, EXPENSE_CATEGORIES, INVOICE_SAMPLE_LINES,
    DEMO_DRIVER_ID, DEMO_PASSWORD
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SEED;
