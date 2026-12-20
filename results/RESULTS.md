# Results Summary: The Dark-Building Automation Myth

Deterministic output from `scripts/results.mjs` across all **10 FacilityAtlas building packs** (**78 total workflow steps**), US baseline defaults ($17.44/hr direct wage, 1.30x burden, $0.12/kWh electricity, $110/m²·yr floor rent, $28/m²·yr comfort HVAC & lighting credit).

> Scope note: models **building-level facility workflows & lights-out HVAC/lighting credits** (distinct from single-robot TCO).

## Headline Findings

- **Buildings achieving true `operators === 0` dark mode (default TRL ≥ 7, real residual ops):** **0 / 10**
- **Commercially viable robot steps (TRL ≥ 7):** **27 / 78** (34.6%)
- **Robot steps in source packs with `operators === 0`:** **0 / 78** (every robotic cell keeps 0.10–0.50 human FTE)
- **Dark-mode HVAC/lighting credit unlocked vs. potential:** **$0 / $324,128/yr**
- **Average unit-cost reduction vs. Human:** Hybrid **30.3%** vs. Attempted Dark **31.8%**
- **Aggressive counterfactual (TRL ≥ 6 + hypothetical 0-op robots):** **2 / 10** unlock lights-out mode (`parcel_crossdock`, `ra_warehouse_benchmark`, $224,000/yr credit)

## Building-by-Building Comparison

| Building | TRL≥7 Steps | Human / unit | Hybrid / unit | Dark / unit | Dark FTE | HVAC Credit (Unlocked / Potential) | Hyp. Dark? |
|---|---:|---:|---:|---:|---:|---:|:---:|
| Fresh produce packhouse | 13/15 | $2.72 | $1.66 | $1.02 | 6.25 | $0 / $67,200 | No |
| Warehouse Fulfillment (Industrial Benchmark) | 5/6 | $0.22 | $0.13 | $0.12 | 1.87 | $0 / $112,000 | Yes (TRL≥6, 0-op) |
| Parcel cross-dock | 4/5 | $0.53 | $0.29 | $0.39 | 2.26 | $0 / $112,000 | Yes (TRL≥6, 0-op) |
| Specialty Coffee Shop (Barista) | 3/7 | $0.81 | $0.43 | $0.41 | 4.82 | $0 / $2,688 | No |
| Bartender & Nightlife Bar | 1/7 | $0.68 | $0.45 | $0.41 | 6.14 | $0 / $4,480 | No |
| Commercial Restaurant Kitchen | 1/8 | $0.49 | $0.34 | $0.34 | 6.97 | $0 / $6,048 | No |
| Elder Care & Assisted Living | 0/8 | $5.65 | $4.59 | $4.59 | 7.92 | $0 / $16,800 | No |
| Haircut & Barbering | 0/7 | $17.85 | $14.81 | $14.81 | 6.93 | $0 / $1,680 | No |
| Laundry (Sorting, Wash/Dry & Folding) | 0/7 | $1.44 | $1.18 | $1.18 | 6.93 | $0 / $672 | No |
| Home Kitchen (Everyday Residential) | 0/8 | $3.79 | $3.31 | $3.31 | 7.92 | $0 / $560 | No |
