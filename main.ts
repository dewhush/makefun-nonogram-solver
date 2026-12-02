// Nonogram solver for make.fun nonogram-solver-01 (2 Dec 2026).
// Exact line solving (forward/backward DP over block placements) to a fixed point,
// then probing (each unknown cell tried both ways; contradictions and agreements are
// forced), then depth-first search branching on the most constrained line.
// All budgets count line solves (work), never the clock, so two runs agree byte for byte.
// Puzzles are attempted smallest-first under one global work budget; an unsolved puzzle
// is answered with its partial grid (unknown cells empty), which is valid format.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

type Puzzle = { width: number; height: number; rows: number[][]; cols: number[][] };

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.split(' ').map(Number);
  const clue = (l: string) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return {
    width: width!,
    height: height!,
    rows: lines.slice(1, 1 + height!).map(clue),
    cols: lines.slice(1 + height!, 1 + height! + width!).map(clue),
  };
}

function lineClueOf(cells: ArrayLike<number>): number[] {
  const out: number[] = [];
  let run = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === FILLED) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}

function verify(p: Puzzle, grid: Int8Array): boolean {
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < p.height; y++) if (!same(lineClueOf(grid.subarray(y * p.width, (y + 1) * p.width)), p.rows[y]!)) return false;
  const col = new Int8Array(p.height);
  for (let x = 0; x < p.width; x++) {
    for (let y = 0; y < p.height; y++) col[y] = grid[y * p.width + x]!;
    if (!same(lineClueOf(col), p.cols[x]!)) return false;
  }
  return true;
}

// Exact line solver: writes into `out` the cells every valid placement of `clue` on `line` agrees on.
// Returns false when no placement fits (contradiction).
function solveLine(line: Int8Array, clue: number[], out: Int8Array): boolean {
  const L = line.length;
  const k = clue.length;
  const emptyPre = new Int32Array(L + 1);
  const filledPre = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyPre[i + 1] = emptyPre[i]! + (line[i] === EMPTY ? 1 : 0);
    filledPre[i + 1] = filledPre[i]! + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number) => emptyPre[b]! - emptyPre[a]! === 0;
  const noFilled = (a: number, b: number) => filledPre[b]! - filledPre[a]! === 0;
  // fwd[j*(L+1)+i]: first j blocks fit in [0,i). bwd[j*(L+2)+i]: blocks j..k-1 fit in [i,L).
  const W1 = L + 1;
  const fwd = new Uint8Array((k + 1) * W1);
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;
  const W2 = L + 2;
  const bwd = new Uint8Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }
  const canEmpty = new Uint8Array(L);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) { canEmpty[c] = 1; break; }
    }
  }
  const fillMark = new Int32Array(L + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]!++;
      fillMark[e]!--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c]!;
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

type LSResult = { status: 'solved' | 'stuck' | 'contradiction'; work: number };

function lineSolve(p: Puzzle, grid: Int8Array, budget: number, dirtyRows?: Uint8Array | null, dirtyCols?: Uint8Array | null): LSResult {
  const W = p.width, H = p.height;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const rowBuf = new Int8Array(W), rowOut = new Int8Array(W);
  const colBuf = new Int8Array(H), colOut = new Int8Array(H);
  let work = 0;
  for (let more = true; more;) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) { rowBuf[x] = grid[y * W + x]!; if (rowBuf[x] === UNKNOWN) unknown++; }
      if (unknown === 0) continue;
      if (++work > budget) return { status: 'stuck', work };
      if (!solveLine(rowBuf, p.rows[y]!, rowOut)) return { status: 'contradiction', work };
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) { grid[y * W + x] = rowOut[x]!; colDirty[x] = 1; more = true; }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) { colBuf[y] = grid[y * W + x]!; if (colBuf[y] === UNKNOWN) unknown++; }
      if (unknown === 0) continue;
      if (++work > budget) return { status: 'stuck', work };
      if (!solveLine(colBuf, p.cols[x]!, colOut)) return { status: 'contradiction', work };
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) { grid[y * W + x] = colOut[y]!; rowDirty[y] = 1; more = true; }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return { status: 'stuck', work };
  return { status: verify(p, grid) ? 'solved' : 'contradiction', work };
}

function trial(p: Puzzle, grid: Int8Array, cell: number, value: number, budget: number): { grid: Int8Array; status: string; work: number } {
  const g = grid.slice();
  g[cell] = value;
  const dr = new Uint8Array(p.height);
  const dc = new Uint8Array(p.width);
  dr[(cell / p.width) | 0] = 1;
  dc[cell % p.width] = 1;
  const r = lineSolve(p, g, budget, dr, dc);
  return { grid: g, status: r.status, work: r.work };
}

// Probing: try every unknown cell both ways; force contradictions' opposites and agreements. Iterates to a fixed point.
function probe(p: Puzzle, grid: Int8Array, budget: number): LSResult {
  let work = 0;
  let r = lineSolve(p, grid, budget);
  work += r.work;
  if (r.status !== 'stuck' || work > budget) return { status: r.status, work };
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      const a = trial(p, grid, cell, FILLED, budget - work);
      work += a.work;
      if (a.status === 'solved') { grid.set(a.grid); return { status: 'solved', work }; }
      const b = trial(p, grid, cell, EMPTY, budget - work);
      work += b.work;
      if (work > budget) return { status: 'stuck', work };
      if (b.status === 'solved' && a.status === 'contradiction') { grid.set(b.grid); return { status: 'solved', work }; }
      if (a.status === 'contradiction' && b.status === 'contradiction') return { status: 'contradiction', work };
      let changed = false;
      if (a.status === 'contradiction') { grid.set(b.grid); changed = true; }
      else if (b.status === 'contradiction') { grid.set(a.grid); changed = true; }
      else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) { grid[i] = a.grid[i]!; changed = true; }
        }
        if (changed) {
          r = lineSolve(p, grid, budget - work);
          work += r.work;
          if (r.status !== 'stuck') return { status: r.status, work };
        }
      }
      if (changed) moved = true;
    }
  }
  return { status: 'stuck', work };
}

// Branch cell: first unknown cell of the line (row or column) with the fewest unknown cells.
function branchCell(p: Puzzle, grid: Int8Array): number {
  const W = p.width, H = p.height;
  let best = -1, bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  for (let x = 0; x < W; x++) {
    let n = 0, first = -1;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) { n++; if (first < 0) first = y * W + x; }
    if (n > 0 && n < bestCount) { bestCount = n; best = first; }
  }
  return best;
}

// Value order for a branch cell: the value its row still needs more of first (deterministic).
function valueOrder(p: Puzzle, grid: Int8Array, cell: number): number[] {
  const W = p.width;
  const y = (cell / W) | 0;
  const need = p.rows[y]!.reduce((a, b) => a + b, 0);
  let filled = 0, unknown = 0;
  for (let x = 0; x < W; x++) {
    const v = grid[y * W + x]!;
    if (v === FILLED) filled++;
    else if (v === UNKNOWN) unknown++;
  }
  const frac = unknown > 0 ? (need - filled) / unknown : 0;
  return frac >= 0.5 ? [FILLED, EMPTY] : [EMPTY, FILLED];
}

// Depth-first search over line solving. Returns a solved grid or null; work counts line solves spent.
function dfs(p: Puzzle, start: Int8Array, budget: number): { grid: Int8Array | null; work: number } {
  let work = 0;
  let out = false;
  const visit = (grid: Int8Array): Int8Array | null => {
    if (out) return null;
    const r = lineSolve(p, grid, budget - work);
    work += r.work;
    if (work > budget) { out = true; return null; }
    if (r.status === 'contradiction') return null;
    if (r.status === 'solved') return grid;
    const cell = branchCell(p, grid);
    if (cell < 0) return null;
    for (const v of valueOrder(p, grid, cell)) {
      const g = grid.slice();
      g[cell] = v;
      const s = visit(g);
      if (s) return s;
      if (out) return null;
    }
    return null;
  };
  const grid = visit(start.slice());
  return { grid, work };
}

function solvePuzzle(p: Puzzle, budget: number): { grid: Int8Array; work: number; solved: boolean } {
  const grid = new Int8Array(p.width * p.height);
  let work = 0;
  const pr = probe(p, grid, budget);
  work += pr.work;
  if (pr.status === 'solved') return { grid, work, solved: true };
  if (pr.status === 'contradiction' || work >= budget) return { grid, work, solved: false };
  const d = dfs(p, grid, budget - work);
  work += d.work;
  if (d.grid) return { grid: d.grid, work, solved: true };
  return { grid, work, solved: false };
}

function gridText(p: Puzzle, grid: Int8Array): string {
  const out: string[] = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    out.push(row);
  }
  return out.join('\n') + '\n';
}

// Global work budget (line solves) for the whole set, calibrated to stay well inside the 60 s wall.
const GLOBAL_BUDGET = 550000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(I).sort();
const puzzles = ids.map((id) => ({ id, puzzle: readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8')) }));
// Smallest first, so easy puzzles are solved before hard ones spend the budget.
puzzles.sort((a, b) => a.puzzle.width * a.puzzle.height - b.puzzle.width * b.puzzle.height || (a.id < b.id ? -1 : 1));
let remaining = GLOBAL_BUDGET;
for (const { id, puzzle } of puzzles) {
  const area = puzzle.width * puzzle.height;
  const cap = area <= 900 ? 60000 : area <= 2600 ? 250000 : 150000;
  const budget = Math.max(0, Math.min(cap, remaining));
  const { grid, work } = solvePuzzle(puzzle, budget);
  remaining -= work;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
