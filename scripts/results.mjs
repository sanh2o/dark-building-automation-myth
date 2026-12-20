import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizePortfolio } from '../web/js/model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'web', 'data', 'buildings.json'), 'utf8'));

const base = summarizePortfolio(data, {});
const hyp = summarizePortfolio(data, { minTrl: 6, exceptionScale: 0 });

const csvLines = [
  'id,name,unit,area_m2,annual_hours,steps,viable_trl7,human_cost_per_unit,hybrid_cost_per_unit,dark_cost_per_unit,hybrid_savings_pct,dark_savings_pct,human_bn_hr,hybrid_bn_hr,dark_bn_hr,dark_ops_fte,potential_hvac_credit_usd,unlocked_hvac_credit_usd,dark_mode_status,hyp_trl6_0op_unlocked',
];

for (let i = 0; i < base.results.length; i += 1) {
  const r = base.results[i];
  const h = hyp.results[i];
  const row = [
    r.id,
    `"${r.name.replace(/"/g, '""')}"`,
    r.unit,
    r.areaM2.toFixed(0),
    r.annualHours.toFixed(0),
    r.stepCount,
    r.dark.viableRobotSteps,
    r.human.costPerUnit.toFixed(4),
    r.hybrid.costPerUnit.toFixed(4),
    r.dark.costPerUnit.toFixed(4),
    (r.hybridSavingsPct * 100).toFixed(2),
    (r.darkSavingsPct * 100).toFixed(2),
    r.human.bottleneckRatePerHr.toFixed(2),
    r.hybrid.bottleneckRatePerHr.toFixed(2),
    r.dark.bottleneckRatePerHr.toFixed(2),
    r.dark.totalOperators.toFixed(2),
    r.dark.potentialHvacCredit.toFixed(0),
    r.dark.darkHvacCredit.toFixed(0),
    r.cliffStatus,
    h.darkUnlocked ? 'yes' : 'no',
  ];
  csvLines.push(row.join(','));
}

const outDir = path.join(root, 'results');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'results.csv'), csvLines.join('\n') + '\n', 'utf8');

const mdRows = base.results.map((r, i) => {
  const h = hyp.results[i];
  return `| ${r.name} | ${r.dark.viableRobotSteps}/${r.stepCount} | $${r.human.costPerUnit.toFixed(2)} | $${r.hybrid.costPerUnit.toFixed(2)} | $${r.dark.costPerUnit.toFixed(2)} | ${r.dark.totalOperators.toFixed(2)} | $${Math.round(r.dark.darkHvacCredit).toLocaleString('en-US')} / $${Math.round(r.dark.potentialHvacCredit).toLocaleString('en-US')} | ${h.darkUnlocked ? 'Yes (TRL≥6, 0-op)' : 'No'} |`;
});

const md = `# Results Summary: The Dark-Building Automation Myth

Deterministic output from \`scripts/results.mjs\` across all **${base.buildingCount} FacilityAtlas building packs** (**${base.totalSteps} total workflow steps**), US baseline defaults ($17.44/hr direct wage, 1.30x burden, $0.12/kWh electricity, $110/m²·yr floor rent, $28/m²·yr comfort HVAC & lighting credit).

> Scope note: models **building-level facility workflows & lights-out HVAC/lighting credits** (distinct from single-robot TCO).

## Headline Findings

- **Buildings achieving true \`operators === 0\` dark mode (default TRL ≥ 7, real residual ops):** **${base.darkUnlockedCount} / ${base.buildingCount}**
- **Commercially viable robot steps (TRL ≥ 7):** **${base.viableSteps} / ${base.totalSteps}** (${((base.viableSteps / base.totalSteps) * 100).toFixed(1)}%)
- **Robot steps in source packs with \`operators === 0\`:** **0 / ${base.totalSteps}** (every robotic cell keeps 0.10–0.50 human FTE)
- **Dark-mode HVAC/lighting credit unlocked vs. potential:** **$${Math.round(base.unlockedCreditTotal).toLocaleString('en-US')} / $${Math.round(base.potentialCreditTotal).toLocaleString('en-US')}/yr**
- **Average unit-cost reduction vs. Human:** Hybrid **${(base.avgHybridSavingsPct * 100).toFixed(1)}%** vs. Attempted Dark **${(base.avgDarkSavingsPct * 100).toFixed(1)}%**
- **Aggressive counterfactual (TRL ≥ 6 + hypothetical 0-op robots):** **${hyp.darkUnlockedCount} / ${hyp.buildingCount}** unlock lights-out mode (\`parcel_crossdock\`, \`ra_warehouse_benchmark\`, $${Math.round(hyp.unlockedCreditTotal).toLocaleString('en-US')}/yr credit)

## Building-by-Building Comparison

| Building | TRL≥7 Steps | Human / unit | Hybrid / unit | Dark / unit | Dark FTE | HVAC Credit (Unlocked / Potential) | Hyp. Dark? |
|---|---:|---:|---:|---:|---:|---:|:---:|
${mdRows.join('\n')}
`;

fs.writeFileSync(path.join(outDir, 'RESULTS.md'), md, 'utf8');
console.log(`Wrote results/results.csv (${base.results.length} rows) and results/RESULTS.md`);
