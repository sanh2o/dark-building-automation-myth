# The Dark-Building Automation Myth

An open, reproducible building-level simulation across **10 FacilityAtlas workflow packs (78 steps)** testing whether real facilities can actually turn off comfort HVAC and lighting.

> **Scope note:** Models **building-level facility workflows & lights-out HVAC/lighting credits** (distinct from single-robot TCO).

## Headline Findings (US Baseline)

- **0 / 10 buildings** achieve true zero-operator (`operators === 0`) dark mode under real FacilityAtlas parameters (TRL ≥ 7, full residual robot FTE).
- **27 / 78 workflow steps (34.6%)** have commercially viable autonomous robot options (TRL ≥ 7); **0 / 78** robot options have zero human operators.
- **$0 / $324,128 per year** in dark-mode comfort HVAC & lighting credits unlocked (strictly binary cliff: even 1 human-only or residual operator step drops the credit to `$0`).
- **Average unit-cost savings vs. Human:** Best Hybrid (Cobot) **30.3%** vs. Attempted Dark **31.8%**. In `parcel_crossdock`, Hybrid (**$0.29/parcel**) beats Attempted Dark (**$0.39/parcel**) outright.
- Even under an aggressive counterfactual (**TRL ≥ 6 + hypothetical 0-op robots**), only **2 / 10 buildings** (`parcel_crossdock`, `ra_warehouse_benchmark`) unlock lights-out mode while 8 remain lit.

**Live app:** https://sanh2o.github.io/dark-building-automation-myth/

## Reproduce Locally

```bash
python3 scripts/build_data.py
node --test tests/model.test.mjs
python3 scripts/qa_domain.py
node scripts/results.mjs
```

## License

MIT (see [LICENSE](LICENSE)).
