#!/usr/bin/env bash
# Regenerate the feasibility golden fixtures (src/lib/venture/__tests__/fixtures).
# 1. vitest fills the real template with each case in goldenCases.ts
# 2. an independent Excel formula engine (Python `formulas`) recalculates them
# Requires: python3 with `pip install "formulas[excel]" openpyxl`.
set -euo pipefail
cd "$(dirname "$0")/../.."
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
GOLDEN_WRITE="$WORK" npx vitest run src/lib/venture/__tests__/golden.test.ts
"${PYTHON:-python3}" -I scripts/venture/golden-recalc.py "$WORK" src/lib/venture/__tests__/fixtures
npx vitest run src/lib/venture/__tests__/golden.test.ts
