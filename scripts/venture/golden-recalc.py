"""Recalculate filled feasibility workbooks with an independent Excel formula
engine (the `formulas` package) and write the golden JSON fixtures.

Usage: python3 golden-recalc.py WORK_DIR FIXTURES_DIR
WORK_DIR holds <case>.xlsx files and cells.json written by golden.test.ts.
"""
import json
import pathlib
import sys

import formulas

work = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
cells = json.loads((work / "cells.json").read_text())


def norm(ref):
    sheet, cell = ref.rsplit("!", 1)
    return sheet.strip("'").upper(), cell.upper()


for xlsx in sorted(work.glob("*.xlsx")):
    model = formulas.ExcelModel().loads(str(xlsx)).finish()
    solution = model.calculate()
    by_key = {}
    for key, value in solution.items():
        # Keys look like "'[file.xlsx]SHEET NAME'!A1" (sheet upper-cased).
        if "]" not in key:
            continue
        sheet_part, cell = key.rsplit("!", 1)
        sheet = sheet_part.split("]", 1)[1].rstrip("'")
        by_key[(sheet.upper(), cell.upper())] = value
    result = {}
    for ref in cells:
        sheet, cell = norm(ref)
        raw = by_key.get((sheet, cell))
        try:
            v = raw.value[0, 0] if raw is not None else None
            result[ref] = float(v) if v is not None and not isinstance(v, str) else None
        except (TypeError, ValueError):
            result[ref] = None
    (out / f"{xlsx.stem}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1))
    print(xlsx.stem, sum(1 for v in result.values() if v is not None), "numeric cells")
