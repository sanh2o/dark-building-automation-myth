#!/usr/bin/env python3
"""Build compact web/data/buildings.json from all 10 offline FacilityAtlas packs.

Reads via Path.home() so no machine-specific paths are hardcoded.
"""
from __future__ import annotations

import json
from pathlib import Path

EXCLUDE = {"_shared.json", "_robotatlas_tasks.json", "custom_process.json"}
DEFAULT_HVAC_CREDIT_PER_M2_YR = 28.0  # USD/m2-yr comfort HVAC + task lighting baseline (editable)


def norm_range(val, ndigits: int = 3):
    """Return [low, mid, high] normalized to (mid, lo, hi)."""
    if val is None:
        return None, None, None
    if isinstance(val, list):
        nums = [float(x) for x in val]
        if len(nums) >= 3:
            lo, mid, hi = nums[0], nums[1], nums[2]
        elif len(nums) == 2:
            lo, mid, hi = nums[0], (nums[0] + nums[1]) / 2.0, nums[1]
        else:
            lo = mid = hi = nums[0]
        return round(mid, ndigits), round(lo, ndigits), round(hi, ndigits)
    v = float(val)
    r = round(v, ndigits)
    return r, r, r


def clean_num(v):
    if v is None:
        return None
    if v == 0:
        return 0
    return int(v) if isinstance(v, (int, float)) and float(v).is_integer() and abs(v) >= 1 else round(float(v), 3)


def extract_opt(opt: dict, fallback_key: str = "") -> dict:
    rate, rate_lo, rate_hi = norm_range(opt.get("rate"), 2)
    hours, hours_lo, hours_hi = norm_range(opt.get("hours"), 2)
    capex, capex_lo, capex_hi = norm_range(opt.get("capex", 0), 0)
    ops, _, _ = norm_range(opt.get("operators", 0), 3)
    kw, _, _ = norm_range(opt.get("kw", 0), 2)
    fp, _, _ = norm_range(opt.get("footprint_m2", 0), 2)
    dmg, dmg_lo, dmg_hi = norm_range(opt.get("damage_pct", 0), 3)
    trl, trl_lo, trl_hi = norm_range(opt.get("trl", 0), 1)
    cons_day, _, _ = norm_range(opt.get("consumable_per_day", 0), 2)

    out = {
        "rate": clean_num(rate),
        "capex": clean_num(capex or 0),
        "operators": clean_num(ops or 0),
        "kw": clean_num(kw or 0),
        "footprint_m2": clean_num(fp or 0),
        "damage_pct": clean_num(dmg or 0),
        "trl": clean_num(trl or 0),
    }
    if hours is not None:
        out["hours"] = clean_num(hours)
    if cons_day:
        out["consumable_per_day"] = clean_num(cons_day)

    ranges = {}
    if rate is not None and rate_lo != rate_hi:
        ranges["rate"] = [clean_num(rate_lo), clean_num(rate_hi)]
    if capex is not None and capex_lo != capex_hi:
        ranges["capex"] = [clean_num(capex_lo), clean_num(capex_hi)]
    if dmg is not None and dmg_lo != dmg_hi:
        ranges["damage_pct"] = [clean_num(dmg_lo), clean_num(dmg_hi)]
    if trl is not None and trl_lo != trl_hi:
        ranges["trl"] = [clean_num(trl_lo), clean_num(trl_hi)]
    if ranges:
        out["range"] = ranges

    if fallback_key == "robot":
        out["viable_trl7"] = bool((trl or 0) >= 7)
        out["zero_op"] = bool((ops or 0) == 0)

    note = str(opt.get("note") or "").strip()
    if note:
        # Keep notes compact and clean without internal metadata bloat
        if len(note) > 180:
            note = note[:177].rstrip() + "..."
        out["note"] = note
    return out


def load_shared_defaults(packs_dir: Path) -> dict:
    shared = json.loads((packs_dir / "_shared.json").read_text(encoding="utf-8"))
    g = shared["globals"]
    us = shared["regions"]["us"]

    def m(entry):
        v = entry["v"]
        return v[1] if isinstance(v, list) and len(v) >= 2 else v

    return {
        "wage_usd_hr": m(us["wage"]),
        "burden": m(us["burden"]),
        "tech_wage_usd_hr": m(us["tech_wage"]),
        "rent_per_m2_yr": m(us["rent"]),
        "energy_usd_kwh": m(us["energy_price"]),
        "hvac_credit_per_m2_yr": DEFAULT_HVAC_CREDIT_PER_M2_YR,
        "discount_rate": m(g["discount_rate"]),
        "life_years": {
            "human": m(g["life_years_human"]),
            "hybrid": m(g["life_years_hybrid"]),
            "robot": m(g["life_years_robot"]),
        },
        "integration_frac": {
            "human": m(g["integration_human"]),
            "hybrid": m(g["integration_hybrid"]),
            "robot": m(g["integration_robot"]),
        },
        "maintenance_frac": {
            "human": m(g["maintenance_human"]),
            "hybrid": m(g["maintenance_hybrid"]),
            "robot": m(g["maintenance_robot"]),
        },
        "availability": {
            "human": m(g["availability_human"]),
            "hybrid": m(g["availability_hybrid"]),
            "robot": m(g["availability_robot"]),
        },
        "supervision_ratio": m(g["supervision_ratio"]),
        "tech_per_robot_station": m(g["tech_per_robot_station"]),
        "circulation_factor": m(g["circulation_factor"]),
        "cold_cost_per_m2": m(g["cold_cost_per_m2"]),
        "min_trl_default": 7,
        "source_note": "FacilityAtlas _shared.json (US baseline, BLS SOC 53-7064 median wage $17.44/hr, engineering estimates)",
    }


def extract_building(path: Path) -> dict:
    d = json.loads(path.read_text(encoding="utf-8"))
    fac = d["defaults"]["facility"]
    area_m2 = round(float(fac["length_m"]) * float(fac["width_m"]), 1)
    shifts = float(fac.get("shifts", 1))
    hps = float(fac.get("hours_per_shift", 8))
    dpy = float(fac.get("days_per_year", 300))
    annual_hours = round(shifts * hps * dpy, 1)
    demand_daily = round(sum(float(v) for v in d["defaults"]["demand"].values()), 1)

    steps = []
    for s in d["steps"]:
        opts = s["options"]
        steps.append({
            "id": s["id"],
            "name": s["name"],
            "phase": s.get("phase", ""),
            "is_batch": opts["human"].get("rate") is None,
            "options": {
                "human": extract_opt(opts["human"], "human"),
                "hybrid": extract_opt(opts["hybrid"], "hybrid"),
                "robot": extract_opt(opts["robot"], "robot"),
            },
        })

    viable_trl7 = sum(1 for s in steps if s["options"]["robot"]["viable_trl7"])
    zero_op_robot = sum(1 for s in steps if s["options"]["robot"]["zero_op"])
    robot_trls = [s["options"]["robot"]["trl"] for s in steps]
    env_type = d.get("environment_type") or ("industrial_cold" if "cold" in d["id"] or "produce" in d["id"] else "industrial")
    category = d.get("category") or "FacilityAtlas · Industrial Core"
    limits = [str(x).strip() for x in (d.get("limits") or [])[:2]]

    return {
        "id": d["id"],
        "name": d["name"],
        "category": category,
        "environment_type": env_type,
        "unit": d.get("unit", "unit"),
        "description": str(d.get("description", "")).strip(),
        "facility": {
            "length_m": clean_num(fac["length_m"]),
            "width_m": clean_num(fac["width_m"]),
            "height_m": clean_num(fac.get("height_m", 6)),
            "area_m2": clean_num(area_m2),
            "shifts": clean_num(shifts),
            "hours_per_shift": clean_num(hps),
            "days_per_year": clean_num(dpy),
            "annual_hours": clean_num(annual_hours),
            "demand_daily": clean_num(demand_daily),
        },
        "step_count": len(steps),
        "flow_step_count": sum(1 for s in steps if not s["is_batch"]),
        "batch_step_count": sum(1 for s in steps if s["is_batch"]),
        "viable_robot_steps_trl7": viable_trl7,
        "blocked_robot_steps_trl7": len(steps) - viable_trl7,
        "zero_op_robot_steps": zero_op_robot,
        "robot_trl_min": clean_num(min(robot_trls)),
        "robot_trl_max": clean_num(max(robot_trls)),
        "has_cold_zone": d["id"] in {"fresh_produce", "ra_restaurant_kitchen"},
        "limits": limits,
        "steps": steps,
    }


def main() -> None:
    packs_dir = Path.home() / "projects" / "FacilityAtlas" / "main" / "packs"
    out_path = Path(__file__).resolve().parent.parent / "web" / "data" / "buildings.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    pack_files = sorted(p for p in packs_dir.glob("*.json") if p.name not in EXCLUDE)
    if len(pack_files) < 10:
        raise SystemExit(f"Expected >= 10 facility packs, found {len(pack_files)}")

    defaults = load_shared_defaults(packs_dir)
    buildings = [extract_building(p) for p in pack_files]
    # Sort industrial/most-automated first for readable editorial presentation
    buildings.sort(key=lambda b: (-b["viable_robot_steps_trl7"] / b["step_count"], -b["facility"]["area_m2"], b["id"]))

    total_steps = sum(b["step_count"] for b in buildings)
    viable_steps = sum(b["viable_robot_steps_trl7"] for b in buildings)
    zero_op_steps = sum(b["zero_op_robot_steps"] for b in buildings)

    payload = {
        "schema_version": 1,
        "study": "dark-building-automation-myth",
        "scope_note": "Building-level facility workflows & lights-out HVAC/lighting credits (distinct from single-robot TCO).",
        "defaults": defaults,
        "summary": {
            "building_count": len(buildings),
            "total_steps": total_steps,
            "flow_steps": sum(b["flow_step_count"] for b in buildings),
            "batch_steps": sum(b["batch_step_count"] for b in buildings),
            "viable_robot_steps_trl7": viable_steps,
            "blocked_robot_steps_trl7": total_steps - viable_steps,
            "zero_op_robot_steps": zero_op_steps,
            "dark_buildings_raw": sum(1 for b in buildings if b["zero_op_robot_steps"] == b["step_count"]),
        },
        "buildings": buildings,
    }

    out_path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    sz_kb = out_path.stat().st_size / 1024
    print(f"Built {out_path.name}: {len(buildings)} buildings, {total_steps} steps, {viable_steps} TRL>=7, {zero_op_steps} zero-op ({sz_kb:.1f} KB)")


if __name__ == "__main__":
    main()
