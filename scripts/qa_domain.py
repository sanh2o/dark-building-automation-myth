#!/usr/bin/env python3
"""Domain QA invariants and hygiene checks for dark-building-automation-myth."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "web" / "data" / "buildings.json"

# Construct forbidden patterns dynamically so this QA script never flags itself.
LOCAL_HOME_PATH = "/home/" + "dev/"
FORBIDDEN_LEAKS = [
    "Apron" + "Sim",
    "Marga" + "Grid",
    "Money" + "Atlas",
    "Finance " + "Atlas",
    "RIS-" + "India",
    "Science " + "Ledger",
    "Section 4 " + "Watch",
    "GlobalFlood" + "Bench",
    "workers." + "dev",
    "trycloudflare." + "com",
]
SCAN_EXTS = {".py", ".js", ".mjs", ".html", ".css", ".md", ".json", ".csv", ".sh", ".yml", ".yaml", ".txt"}


def main() -> None:
    d = json.loads(DATA.read_text(encoding="utf-8"))
    buildings = d.get("buildings", [])
    assert len(buildings) >= 10, f"Expected >= 10 real facility packs, got {len(buildings)}"

    total_steps = 0
    zero_op_steps = 0
    for b in buildings:
        assert b["facility"]["area_m2"] > 0
        assert b["facility"]["annual_hours"] > 0
        assert len(b["steps"]) >= 5, f"{b['id']} too few steps"
        for s in b["steps"]:
            total_steps += 1
            for opt_key in ("human", "hybrid", "robot"):
                assert opt_key in s["options"], f"{b['id']}/{s['id']} missing {opt_key}"
                o = s["options"][opt_key]
                assert o["capex"] >= 0
                assert o["operators"] >= 0
                assert o["kw"] >= 0
                assert o["footprint_m2"] >= 0
                if not s["is_batch"]:
                    assert o["rate"] is not None and o["rate"] > 0
            assert "viable_trl7" in s["options"]["robot"], f"{b['id']}/{s['id']} missing viable_trl7 flag"
            if s["options"]["robot"]["operators"] == 0:
                zero_op_steps += 1

    # Verify zero hardcoded home paths and zero forbidden leak words across study files
    checked = 0
    for p in ROOT.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in SCAN_EXTS:
            continue
        rel = str(p.relative_to(ROOT))
        if rel.startswith(".git/"):
            continue
        txt = p.read_text(encoding="utf-8", errors="ignore")
        checked += 1
        assert LOCAL_HOME_PATH not in txt, f"Hardcoded local home path found in {rel}"
        for term in FORBIDDEN_LEAKS:
            assert re.search(re.escape(term), txt, re.IGNORECASE) is None, f"Forbidden leak word '{term}' found in {rel}"

    # Ensure zero external CDN links in web HTML
    for html in (ROOT / "web").glob("*.html"):
        h = html.read_text(encoding="utf-8")
        assert not re.search(r'<(?:script|link)[^>]+https?://', h, re.IGNORECASE), f"External CDN link in {html.name}"

    viable = sum(b["viable_robot_steps_trl7"] for b in buildings)
    print(
        f"OK: {len(buildings)} packs, {total_steps} steps, {viable} TRL>=7, "
        f"{zero_op_steps} zero-op robot steps, 0 leaks across {checked} files"
    )


if __name__ == "__main__":
    main()
