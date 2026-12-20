import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  DEFAULTS,
  z,
  crf,
  evaluateMode,
  evaluateBuilding,
  amdahlCurve,
  summarizePortfolio,
} from '../web/js/model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'web', 'data', 'buildings.json'), 'utf8'),
);

function hasNegZero(val) {
  if (Object.is(val, -0)) return true;
  if (Array.isArray(val)) return val.some(hasNegZero);
  if (val && typeof val === 'object') return Object.values(val).some(hasNegZero);
  return false;
}

function assertAllFiniteNumbers(obj, label = 'root') {
  if (typeof obj === 'number') {
    assert.ok(Number.isFinite(obj), `Non-finite number at ${label}: ${obj}`);
    assert.ok(!Object.is(obj, -0), `Negative zero at ${label}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => assertAllFiniteNumbers(v, `${label}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'steps') continue; // checked separately where needed
      assertAllFiniteNumbers(v, `${label}.${k}`);
    }
  }
}

test('1. loads all 10 real FacilityAtlas facility packs and 78 steps', () => {
  assert.equal(DATA.buildings.length, 10);
  const totalSteps = DATA.buildings.reduce((s, b) => s + b.steps.length, 0);
  assert.equal(totalSteps, 78);
  const ids = new Set(DATA.buildings.map((b) => b.id));
  for (const req of [
    'fresh_produce', 'parcel_crossdock', 'ra_bartender', 'ra_coffeeshop',
    'ra_elder_care', 'ra_haircut', 'ra_home_kitchen', 'ra_laundry',
    'ra_restaurant_kitchen', 'ra_warehouse_benchmark',
  ]) {
    assert.ok(ids.has(req), `Missing pack ${req}`);
  }
});

test('2. every building has positive area, annual hours, and valid flow steps', () => {
  for (const b of DATA.buildings) {
    assert.ok(b.facility.area_m2 > 0, `${b.id} area > 0`);
    assert.ok(b.facility.annual_hours > 0, `${b.id} annual_hours > 0`);
    const flowSteps = b.steps.filter((s) => !s.is_batch);
    assert.ok(flowSteps.length >= 4, `${b.id} has flow steps`);
    for (const s of flowSteps) {
      assert.ok(s.options.human.rate > 0, `${b.id}/${s.id} human rate`);
      assert.ok(s.options.robot.rate > 0, `${b.id}/${s.id} robot rate`);
    }
  }
});

test('3. zero buildings achieve true lights-out dark mode under real FacilityAtlas parameters', () => {
  const s = summarizePortfolio(DATA, {});
  assert.equal(s.buildingCount, 10);
  assert.equal(s.darkUnlockedCount, 0);
  assert.equal(s.unlockedCreditTotal, 0);
  assert.ok(s.potentialCreditTotal > 300000);
  for (const r of s.results) {
    assert.equal(r.dark.isDarkMode, false);
    assert.equal(r.dark.darkHvacCredit, 0);
    assert.ok(r.dark.totalOperators > 0, `${r.id} has >0 residual operators`);
  }
});

test('4. dark-mode HVAC credit unlocks strictly when totalOperators === 0 across every step', () => {
  const wh = DATA.buildings.find((b) => b.id === 'ra_warehouse_benchmark');
  const res = evaluateMode(wh, 'dark', { minTrl: 6, exceptionScale: 0, hvacCreditPerM2Yr: 30 }, DATA.defaults);
  assert.equal(res.totalOperators, 0);
  assert.equal(res.isDarkMode, true);
  assert.equal(res.darkHvacCredit, wh.facility.area_m2 * 30);
  assert.equal(res.annualNetCost, res.annualGrossCost - res.darkHvacCredit);
});

test('5. even 1 single human-only step drops dark-mode HVAC credit strictly to 0', () => {
  const wh = DATA.buildings.find((b) => b.id === 'ra_warehouse_benchmark');
  const oneStepId = wh.steps[0].id;
  const blocked = evaluateMode(wh, 'dark', {
    minTrl: 6,
    exceptionScale: 0,
    hvacCreditPerM2Yr: 30,
    forcedHumanStepIds: [oneStepId],
  }, DATA.defaults);
  assert.ok(blocked.totalOperators > 0);
  assert.equal(blocked.isDarkMode, false);
  assert.equal(blocked.darkHvacCredit, 0);
  assert.equal(blocked.hvacCliffDropped, true);
  assert.equal(blocked.annualNetCost, blocked.annualGrossCost);
});

test('6. TRL>=6 with 0-op assumption unlocks only warehouse and cross-dock (8 remain blocked)', () => {
  const s = summarizePortfolio(DATA, { minTrl: 6, exceptionScale: 0 });
  assert.equal(s.darkUnlockedCount, 2);
  const unlockedIds = s.results.filter((r) => r.darkUnlocked).map((r) => r.id).sort();
  assert.deepEqual(unlockedIds, ['parcel_crossdock', 'ra_warehouse_benchmark']);
});

test('7. bottleneck throughput strictly equals min(step.rate) across active flow steps', () => {
  for (const b of DATA.buildings) {
    for (const mode of ['human', 'hybrid', 'dark']) {
      const ev = evaluateMode(b, mode, {}, DATA.defaults);
      const rates = ev.steps.filter((s) => !s.isBatch).map((s) => s.rate);
      const expected = Math.min(...rates);
      assert.equal(ev.bottleneckRatePerHr, expected, `${b.id}/${mode} bottleneck`);
      assert.equal(ev.annualOutputUnits, expected * b.facility.annual_hours);
    }
  }
});

test('8. annual labor cost scales monotonically with wagePerHr when operators > 0', () => {
  for (const b of DATA.buildings) {
    const lo = evaluateMode(b, 'dark', { wagePerHr: 10 }, DATA.defaults);
    const mid = evaluateMode(b, 'dark', { wagePerHr: 20 }, DATA.defaults);
    const hi = evaluateMode(b, 'dark', { wagePerHr: 40 }, DATA.defaults);
    assert.ok(lo.annualLabor < mid.annualLabor, `${b.id} labor 10 < 20`);
    assert.ok(mid.annualLabor < hi.annualLabor, `${b.id} labor 20 < 40`);
  }
});

test('9. annual floor rent scales monotonically with rentPerM2Yr', () => {
  const pc = DATA.buildings.find((b) => b.id === 'parcel_crossdock');
  const r1 = evaluateMode(pc, 'hybrid', { rentPerM2Yr: 50 }, DATA.defaults);
  const r2 = evaluateMode(pc, 'hybrid', { rentPerM2Yr: 150 }, DATA.defaults);
  assert.ok(r2.annualRent > r1.annualRent);
  assert.equal(r2.annualRent - r1.annualRent, pc.facility.area_m2 * 100);
});

test('10. HVAC credit affects net cost ONLY when dark mode is actually unlocked', () => {
  const wh = DATA.buildings.find((b) => b.id === 'ra_warehouse_benchmark');
  // Locked (real operators > 0): raising credit has ZERO effect
  const litLow = evaluateMode(wh, 'dark', { hvacCreditPerM2Yr: 0 }, DATA.defaults);
  const litHigh = evaluateMode(wh, 'dark', { hvacCreditPerM2Yr: 80 }, DATA.defaults);
  assert.equal(litLow.annualNetCost, litHigh.annualNetCost);
  assert.equal(litHigh.darkHvacCredit, 0);

  // Unlocked (0 ops, TRL >= 6): raising credit strictly lowers net cost
  const darkLow = evaluateMode(wh, 'dark', { minTrl: 6, exceptionScale: 0, hvacCreditPerM2Yr: 0 }, DATA.defaults);
  const darkHigh = evaluateMode(wh, 'dark', { minTrl: 6, exceptionScale: 0, hvacCreditPerM2Yr: 80 }, DATA.defaults);
  assert.ok(darkHigh.annualNetCost < darkLow.annualNetCost);
  assert.equal(darkLow.annualNetCost - darkHigh.annualNetCost, wh.facility.area_m2 * 80);
});

test('11. Amdahl dexterity curve spans 0%..100% with monotonically falling human share', () => {
  const fp = DATA.buildings.find((b) => b.id === 'fresh_produce');
  const curve = amdahlCurve(fp, { exceptionScale: 0 }, DATA.defaults);
  assert.equal(curve.length, fp.steps.length + 1);
  assert.equal(curve[0].automationFraction, 0);
  assert.equal(curve[curve.length - 1].automationFraction, 1);
  assert.equal(curve[0].isDarkMode, false);
  assert.equal(curve[curve.length - 1].isDarkMode, true);
  assert.equal(curve[curve.length - 2].isDarkMode, false); // cliff right at the final step!
  for (let i = 1; i < curve.length; i += 1) {
    assert.ok(curve[i].humanStepShare < curve[i - 1].humanStepShare);
    assert.ok(Number.isFinite(curve[i].costPerUnit));
  }
});

test('12. batch/overhead steps without rate are preserved and excluded from min(rate)', () => {
  const batchIds = [];
  for (const b of DATA.buildings) {
    for (const s of b.steps) {
      if (s.is_batch) batchIds.push(`${b.id}:${s.id}`);
    }
  }
  assert.equal(batchIds.length, 3);
  const fp = DATA.buildings.find((b) => b.id === 'fresh_produce');
  const ev = evaluateMode(fp, 'human', {}, DATA.defaults);
  const san = ev.steps.find((s) => s.id === 'sanitation');
  assert.ok(san && san.isBatch === true && san.rate === null && san.operators > 0);
  assert.ok(ev.bottleneckRatePerHr > 0);
});

test('13. parcel_crossdock hybrid strictly beats attempted dark on unit cost', () => {
  const pc = DATA.buildings.find((b) => b.id === 'parcel_crossdock');
  const r = evaluateBuilding(pc, {}, DATA.defaults);
  assert.ok(r.hybrid.costPerUnit < r.dark.costPerUnit, 'hybrid cheaper than dark');
  assert.ok(r.dark.costPerUnit < r.human.costPerUnit, 'dark cheaper than human');
});

test('14. zero -0 values across all 10 buildings × 3 modes', () => {
  for (const b of DATA.buildings) {
    const r = evaluateBuilding(b, {}, DATA.defaults);
    assert.equal(hasNegZero(r), false, `${b.id} contains -0`);
  }
  assert.equal(Object.is(z(-0), 0), true);
  assert.equal(Object.is(z(0), 0), true);
});

test('15. all outputs remain finite at extreme slider bounds', () => {
  const extremes = [
    { wagePerHr: 0, energyUsdPerKwh: 0, rentPerM2Yr: 0, hvacCreditPerM2Yr: 0, discountRate: 0, minTrl: 3, exceptionScale: 0 },
    { wagePerHr: 80, energyUsdPerKwh: 0.6, rentPerM2Yr: 400, hvacCreditPerM2Yr: 100, discountRate: 0.25, minTrl: 9, exceptionScale: 1 },
  ];
  for (const ov of extremes) {
    for (const b of DATA.buildings) {
      const r = evaluateBuilding(b, ov, DATA.defaults);
      assertAllFiniteNumbers(r, b.id);
    }
  }
  assert.ok(crf(0, 10) === 0.1);
  assert.ok(DEFAULTS.minTrl === 7);
});

test('16. summarizePortfolio aggregates match sum of individual building evaluations', () => {
  const s = summarizePortfolio(DATA, {});
  const sumPot = s.results.reduce((a, r) => a + r.dark.potentialHvacCredit, 0);
  const sumUnl = s.results.reduce((a, r) => a + r.dark.darkHvacCredit, 0);
  const sumSteps = s.results.reduce((a, r) => a + r.stepCount, 0);
  assert.equal(s.potentialCreditTotal, sumPot);
  assert.equal(s.unlockedCreditTotal, sumUnl);
  assert.equal(s.totalSteps, sumSteps);
});
