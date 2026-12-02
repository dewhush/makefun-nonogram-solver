# Nonogram Solver — probe & search

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

Entry for make.fun's **Build the best nonogram solver** (2 December 2026).

## Approach

- **Exact line solving**: forward/backward DP over block placements settles every cell
  that all valid placements of a line agree on, iterated to a fixed point.
- **Probing**: each unknown cell is tried filled and empty; a value that contradicts
  is ruled out, and cells both trials agree on are forced. This cracks the
  40–50 tier, where line solving alone settles almost nothing.
- **Depth-first search** branching on the most constrained line finishes what probing
  leaves behind.
- All budgets count **line solves (work), never the clock**, so two runs produce
  byte-identical output. Puzzles run smallest-first under one global work budget;
  an unsolved puzzle is answered with its partial grid in valid format.

Practice set: 6 of 10 puzzles solved (score 600,000), ~20 s locally.

## Run

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed.
