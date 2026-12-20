// Pure ESM building-level automation & lights-out HVAC credit model.
// Zero side effects, zero external dependencies, zero -0 outputs.
// Note: models building-level facility workflows & dark-mode HVAC/lighting
// credits (distinct from single-robot TCO).

export const DEFAULTS = Object.freeze({
  wagePerHr: 17.44,          // US BLS SOC 53-7064 median (FacilityAtlas _shared.json)
  burden: 1.30,              // Payroll burden multiplier
  techWagePerHr: 36.0,       // Robotics/controls technician wage (USD/hr)
  energyUsdPerKwh: 0.12,     // Electricity (USD/kWh)
  rentPerM2Yr: 110.0,        // Facility shell rent (USD/m²/yr)
  hvacCreditPerM2Yr: 28.0,   // Comfort HVAC + task lighting credit unlocked ONLY at totalOperators === 0
  discountRate: 0.12,        // Capital recovery discount rate
  minTrl: 7,                 // Commercial viability threshold for autonomous robot option (TRL 1–9)
  exceptionScale: 1.0,       // 1.0 = full FacilityAtlas residual robot ops; 0.0 = hypothetical 0-op robots
  supervisionRatio: 0.10,    // Supervisors/QA per direct operator
  techPerRobotStation: 0.07, // Technician FTE per robotic station
  circulationFactor: 1.60,   // Aisle multiplier on station footprint
  lifeYears: Object.freeze({ human: 10, hybrid: 8, robot: 7 }),
  integrationFrac: Object.freeze({ human: 0.05, hybrid: 0.35, robot: 0.80 }),
  maintenanceFrac: Object.freeze({ human: 0.03, hybrid: 0.07, robot: 0.12 }),
});

/** Normalize -0 to 0 and guard non-finite values. */
export function z(x) {
  if (!Number.isFinite(x) || x === 0) return 0;
  return x;
}

/** Capital Recovery Factor: annual payment per $1 of installed capex. */
export function crf(rate, years) {
  const n = Math.max(1, years);
  if (rate <= 0) return z(1 / n);
  const f = Math.pow(1 + rate, n);
  return z((rate * f) / (f - 1));
}

function mergeParams(baseDefaults = {}, overrides = {}) {
  const d = {
    ...DEFAULTS,
    wagePerHr: baseDefaults.wage_usd_hr ?? DEFAULTS.wagePerHr,
    burden: baseDefaults.burden ?? DEFAULTS.burden,
    techWagePerHr: baseDefaults.tech_wage_usd_hr ?? DEFAULTS.techWagePerHr,
    energyUsdPerKwh: baseDefaults.energy_usd_kwh ?? DEFAULTS.energyUsdPerKwh,
    rentPerM2Yr: baseDefaults.rent_per_m2_yr ?? DEFAULTS.rentPerM2Yr,
    hvacCreditPerM2Yr: baseDefaults.hvac_credit_per_m2_yr ?? DEFAULTS.hvacCreditPerM2Yr,
    discountRate: baseDefaults.discount_rate ?? DEFAULTS.discountRate,
    supervisionRatio: baseDefaults.supervision_ratio ?? DEFAULTS.supervisionRatio,
    techPerRobotStation: baseDefaults.tech_per_robot_station ?? DEFAULTS.techPerRobotStation,
    circulationFactor: baseDefaults.circulation_factor ?? DEFAULTS.circulationFactor,
    minTrl: baseDefaults.min_trl_default ?? DEFAULTS.minTrl,
    ...overrides,
  };
  return {
    ...d,
    wagePerHr: Math.max(0, Number(d.wagePerHr) || 0),
    burden: Math.max(1, Number(d.burden) || 1),
    techWagePerHr: Math.max(0, Number(d.techWagePerHr) || 0),
    energyUsdPerKwh: Math.max(0, Number(d.energyUsdPerKwh) || 0),
    rentPerM2Yr: Math.max(0, Number(d.rentPerM2Yr) || 0),
    hvacCreditPerM2Yr: Math.max(0, Number(d.hvacCreditPerM2Yr) || 0),
    discountRate: Math.max(0, Number(d.discountRate) || 0),
    minTrl: Math.min(9, Math.max(1, Math.round(Number(d.minTrl) || 7))),
    exceptionScale: Math.min(1, Math.max(0, Number(d.exceptionScale ?? 1))),
    forcedHumanStepIds: new Set(overrides.forcedHumanStepIds || []),
  };
}

/**
 * Pick option ('human' | 'hybrid' | 'robot') for a single step under a mode.
 */
function pickStepOption(step, mode, p) {
  const opts = step.options;
  if (mode === 'human') return { key: 'human', opt: opts.human, reason: 'manual baseline' };
  if (mode === 'hybrid') {
    if ((opts.hybrid.trl || 0) >= 6) {
      return { key: 'hybrid', opt: opts.hybrid, reason: 'cobot/assisted' };
    }
    return { key: 'human', opt: opts.human, reason: 'hybrid TRL < 6' };
  }
  // mode === 'dark': attempt autonomous robot everywhere allowed by TRL and overrides
  if (p.forcedHumanStepIds.has(step.id)) {
    return { key: 'human', opt: opts.human, reason: 'manual override' };
  }
  const rTrl = opts.robot.trl || 0;
  if (rTrl >= p.minTrl) {
    return { key: 'robot', opt: opts.robot, reason: `TRL ${rTrl} ≥ ${p.minTrl}` };
  }
  if ((opts.hybrid.trl || 0) >= 6) {
    return { key: 'hybrid', opt: opts.hybrid, reason: `blocked (robot TRL ${rTrl} < ${p.minTrl}) → hybrid` };
  }
  return { key: 'human', opt: opts.human, reason: `blocked (robot TRL ${rTrl} < ${p.minTrl}) → human` };
}

/**
 * Evaluate a single building under a specific configuration mode or explicit step selections.
 * Returns normalized building-level cost, throughput, operators, and lights-out credit metrics.
 */
export function evaluateMode(building, mode = 'dark', overrides = {}, baseDefaults = {}) {
  const p = mergeParams(baseDefaults, overrides);
  const explicitChoices = overrides.stepChoices || null; // optional Map/Object stepId -> 'human'|'hybrid'|'robot'
  const annualHours = z(building.facility.annual_hours || 0);
  const areaM2 = z(building.facility.area_m2 || 0);

  let rawCapex = 0;
  let installedCapex = 0;
  let annualCapital = 0;
  let directOperators = 0;
  let robotStepCount = 0;
  let viableRobotSteps = 0;
  let blockedRobotSteps = 0;
  let humanOnlySteps = 0;
  let activeOperatorSteps = 0;
  let totalKw = 0;
  let stationFootprintM2 = 0;
  let damageSum = 0;
  let damageCount = 0;
  const flowRates = [];
  const stepDetails = [];

  for (const step of building.steps) {
    const rTrl = step.options.robot.trl || 0;
    if (rTrl >= p.minTrl && !p.forcedHumanStepIds.has(step.id)) viableRobotSteps += 1;
    else blockedRobotSteps += 1;

    let picked;
    if (explicitChoices && explicitChoices[step.id]) {
      const k = explicitChoices[step.id];
      picked = { key: k, opt: step.options[k], reason: k === 'robot' ? 'scenario robot' : 'scenario manual/cobot' };
    } else {
      picked = pickStepOption(step, mode, p);
    }

    const { key, opt, reason } = picked;
    const isRobot = key === 'robot';
    if (isRobot) robotStepCount += 1;
    if (key === 'human') humanOnlySteps += 1;

    // Residual robot operators scale with exceptionScale (1.0 = real pack value, 0.0 = hypothetical 0-op).
    // Human and hybrid steps ALWAYS keep their real operators (> 0).
    const stepOps = isRobot ? z((opt.operators || 0) * p.exceptionScale) : z(opt.operators || 0);
    if (stepOps > 0) activeOperatorSteps += 1;
    directOperators += stepOps;

    const c = z(opt.capex || 0);
    const inst = z(c * (1 + (DEFAULTS.integrationFrac[key] ?? 0)));
    const annCap = z(inst * crf(p.discountRate, DEFAULTS.lifeYears[key] ?? 8) + c * (DEFAULTS.maintenanceFrac[key] ?? 0.05));
    rawCapex += c;
    installedCapex += inst;
    annualCapital += annCap;

    totalKw += z(opt.kw || 0);
    stationFootprintM2 += z(opt.footprint_m2 || 0);

    if (Number.isFinite(opt.damage_pct) && !step.is_batch) {
      damageSum += opt.damage_pct;
      damageCount += 1;
    }

    if (!step.is_batch && Number.isFinite(opt.rate) && opt.rate > 0) {
      flowRates.push(opt.rate);
    }

    stepDetails.push({
      id: step.id,
      name: step.name,
      phase: step.phase,
      isBatch: Boolean(step.is_batch),
      choice: key,
      reason,
      rate: step.is_batch ? null : z(opt.rate || 0),
      operators: z(stepOps),
      rawRobotOperators: z(step.options.robot.operators || 0),
      capex: z(c),
      kw: z(opt.kw || 0),
      footprintM2: z(opt.footprint_m2 || 0),
      damagePct: z(opt.damage_pct || 0),
      robotTrl: z(rTrl),
      robotViable: Boolean(rTrl >= p.minTrl && !p.forcedHumanStepIds.has(step.id)),
      note: step.options.robot.note || '',
    });
  }

  const supervisorFte = z(directOperators * p.supervisionRatio);
  const techFte = z(robotStepCount * p.techPerRobotStation * p.exceptionScale);
  const totalOperators = z(directOperators + supervisorFte + techFte);

  // Strict binary Dark-Mode HVAC/Lighting Credit cliff:
  // Unlocked ONLY when totalOperators === 0 across EVERY step in the building.
  const isDarkMode = totalOperators === 0;
  const potentialHvacCredit = z(areaM2 * p.hvacCreditPerM2Yr);
  const darkHvacCredit = isDarkMode ? potentialHvacCredit : 0;

  const annualDirectLabor = z((directOperators + supervisorFte) * p.wagePerHr * p.burden * annualHours);
  const annualTechLabor = z(techFte * p.techWagePerHr * p.burden * annualHours);
  const annualLabor = z(annualDirectLabor + annualTechLabor);
  const annualEnergy = z(totalKw * p.energyUsdPerKwh * annualHours);
  const annualRent = z(areaM2 * p.rentPerM2Yr);
  const annualGrossCost = z(annualCapital + annualLabor + annualEnergy + annualRent);
  const annualNetCost = z(annualGrossCost - darkHvacCredit);

  const bottleneckRatePerHr = flowRates.length > 0 ? z(Math.min(...flowRates)) : 0;
  const annualOutputUnits = z(bottleneckRatePerHr * annualHours);
  const costPerUnit = annualOutputUnits > 0 ? z(annualNetCost / annualOutputUnits) : 0;
  const grossCostPerUnit = annualOutputUnits > 0 ? z(annualGrossCost / annualOutputUnits) : 0;
  const usedFootprintM2 = z(stationFootprintM2 * p.circulationFactor);
  const avgDamagePct = damageCount > 0 ? z(damageSum / damageCount) : 0;

  return {
    mode,
    bottleneckRatePerHr: z(bottleneckRatePerHr),
    annualOutputUnits: z(annualOutputUnits),
    totalCapex: z(rawCapex),
    installedCapex: z(installedCapex),
    annualCapital: z(annualCapital),
    directOperators: z(directOperators),
    supervisorFte: z(supervisorFte),
    techFte: z(techFte),
    totalOperators: z(totalOperators),
    activeOperatorSteps,
    humanOnlySteps,
    robotStepCount,
    viableRobotSteps,
    blockedRobotSteps,
    totalKw: z(totalKw),
    usedFootprintM2: z(usedFootprintM2),
    avgDamagePct: z(avgDamagePct),
    annualLabor: z(annualLabor),
    annualEnergy: z(annualEnergy),
    annualRent: z(annualRent),
    potentialHvacCredit: z(potentialHvacCredit),
    darkHvacCredit: z(darkHvacCredit),
    isDarkMode,
    hvacCliffDropped: !isDarkMode && potentialHvacCredit > 0,
    annualGrossCost: z(annualGrossCost),
    annualNetCost: z(annualNetCost),
    costPerUnit: z(costPerUnit),
    grossCostPerUnit: z(grossCostPerUnit),
    steps: stepDetails,
  };
}

/**
 * Evaluate all three canonical building modes side by side: Human, Hybrid, Attempted Dark.
 */
export function evaluateBuilding(building, overrides = {}, baseDefaults = {}) {
  const human = evaluateMode(building, 'human', overrides, baseDefaults);
  const hybrid = evaluateMode(building, 'hybrid', overrides, baseDefaults);
  const dark = evaluateMode(building, 'dark', overrides, baseDefaults);

  const hybridSavingsPct = human.costPerUnit > 0 ? z((human.costPerUnit - hybrid.costPerUnit) / human.costPerUnit) : 0;
  const darkSavingsPct = human.costPerUnit > 0 ? z((human.costPerUnit - dark.costPerUnit) / human.costPerUnit) : 0;
  const darkVsHybridPct = hybrid.costPerUnit > 0 ? z((hybrid.costPerUnit - dark.costPerUnit) / hybrid.costPerUnit) : 0;

  return {
    id: building.id,
    name: building.name,
    category: building.category,
    unit: building.unit,
    areaM2: z(building.facility.area_m2),
    annualHours: z(building.facility.annual_hours),
    stepCount: building.step_count,
    human,
    hybrid,
    dark,
    hybridSavingsPct: z(hybridSavingsPct),
    darkSavingsPct: z(darkSavingsPct),
    darkVsHybridPct: z(darkVsHybridPct),
    darkUnlocked: dark.isDarkMode,
    cliffStatus: dark.isDarkMode
      ? 'unlocked'
      : dark.viableRobotSteps === building.step_count
        ? 'residual-ops-blocked'
        : 'low-trl-blocked',
  };
}

/**
 * Amdahl's Law of Physical Dexterity sweep across steps converted from human -> robot.
 * Steps convert in descending order of robot TRL (most ready first, hardest last).
 */
export function amdahlCurve(building, overrides = {}, baseDefaults = {}) {
  const p = mergeParams(baseDefaults, overrides);
  const ordered = [...building.steps].sort((a, b) => {
    const dt = (b.options.robot.trl || 0) - (a.options.robot.trl || 0);
    if (dt !== 0) return dt;
    const da = (b.options.human.operators || 0) - (b.options.robot.operators || 0);
    if (da !== 0) return da;
    return a.id.localeCompare(b.id);
  });

  const baseEval = evaluateMode(building, 'human', overrides, baseDefaults);
  const fullRobotChoices = {};
  for (const s of ordered) fullRobotChoices[s.id] = 'robot';
  const fullEval = evaluateMode(building, 'dark', { ...overrides, stepChoices: fullRobotChoices }, baseDefaults);
  const speedupCap = baseEval.bottleneckRatePerHr > 0 && fullEval.bottleneckRatePerHr > 0
    ? Math.max(1.05, fullEval.bottleneckRatePerHr / baseEval.bottleneckRatePerHr)
    : 1.5;

  const n = ordered.length;
  const points = [];
  for (let k = 0; k <= n; k += 1) {
    const choices = {};
    for (let i = 0; i < n; i += 1) {
      const s = ordered[i];
      if (i < k && !p.forcedHumanStepIds.has(s.id)) choices[s.id] = 'robot';
      else choices[s.id] = 'human';
    }
    const ev = evaluateMode(building, 'dark', { ...overrides, stepChoices: choices }, baseDefaults);
    const frac = n > 0 ? z(k / n) : 0;
    const humanStepShare = z(1 - frac);
    const amdahlSpeedup = z(1 / ((1 - frac) + frac / speedupCap));
    points.push({
      k,
      n,
      automationFraction: frac,
      humanStepShare,
      stepConverted: k > 0 ? ordered[k - 1].name : 'Baseline (all human)',
      stepTrl: k > 0 ? z(ordered[k - 1].options.robot.trl || 0) : null,
      amdahlSpeedup,
      totalOperators: z(ev.totalOperators),
      isDarkMode: ev.isDarkMode,
      darkHvacCredit: z(ev.darkHvacCredit),
      bottleneckRatePerHr: z(ev.bottleneckRatePerHr),
      costPerUnit: z(ev.costPerUnit),
      annualNetCost: z(ev.annualNetCost),
      annualLabor: z(ev.annualLabor),
      annualRent: z(ev.annualRent),
      annualEnergy: z(ev.annualEnergy),
      annualCapital: z(ev.annualCapital),
    });
  }
  return points;
}

/**
 * Summarize portfolio-wide metrics across all buildings.
 */
export function summarizePortfolio(data, overrides = {}) {
  const results = data.buildings.map((b) => evaluateBuilding(b, overrides, data.defaults));
  const darkUnlockedCount = results.filter((r) => r.darkUnlocked).length;
  const lowTrlBlockedCount = results.filter((r) => r.cliffStatus === 'low-trl-blocked').length;
  const residualOpsBlockedCount = results.filter((r) => r.cliffStatus === 'residual-ops-blocked').length;
  const totalSteps = results.reduce((s, r) => s + r.stepCount, 0);
  const viableSteps = results.reduce((s, r) => s + r.dark.viableRobotSteps, 0);
  const potentialCreditTotal = results.reduce((s, r) => s + r.dark.potentialHvacCredit, 0);
  const unlockedCreditTotal = results.reduce((s, r) => s + r.dark.darkHvacCredit, 0);
  const avgHybridSavingsPct = results.reduce((s, r) => s + r.hybridSavingsPct, 0) / (results.length || 1);
  const avgDarkSavingsPct = results.reduce((s, r) => s + r.darkSavingsPct, 0) / (results.length || 1);

  return {
    buildingCount: results.length,
    totalSteps,
    viableSteps,
    blockedSteps: totalSteps - viableSteps,
    darkUnlockedCount,
    lowTrlBlockedCount,
    residualOpsBlockedCount,
    potentialCreditTotal: z(potentialCreditTotal),
    unlockedCreditTotal: z(unlockedCreditTotal),
    avgHybridSavingsPct: z(avgHybridSavingsPct),
    avgDarkSavingsPct: z(avgDarkSavingsPct),
    results,
  };
}
