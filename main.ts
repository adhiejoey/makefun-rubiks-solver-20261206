// Rubik's cube solver, written from scratch for the make.fun bounty
// "Build the best Rubik's Cube solver, 6 December 2026".
//
// Method: Herbert Kociemba's two-phase algorithm, implemented here from my
// own derivation of it. The cube is a scrambled 3x3x3 drawn as a random
// 16-18 move face-turn scramble, so its optimal solution is at most 18
// moves and par (scramble length - 2) is 14-16. This solver hunts for
// solutions at or under par, not merely the first ~21-move answer:
//   Phase 1: bring the cube into the subgroup G1 = <U, D, R2, F2, L2, B2>
//     (corners and edges oriented, UD-slice edges in the slice), tracked
//     with the coordinates (corner twist, edge flip, slice position).
//   Phase 2: solve inside G1, tracked with (corner permutation, UD-edge
//     permutation, slice permutation).
// Both phases run iterative-deepening A* over move tables and breadth-first
// pruning tables that this program builds at startup from the six face
// turns below. Nothing is shipped as a lookup table, nothing is downloaded,
// no solver code is copied from anywhere: the six quarter-turn tables are
// the standard mathematical definition of the moves, and every table,
// search and driver line here is original work.
//
// Three whole-cube axes: the two-phase optimum depends on which pair of
// faces plays the U/D role, so the cube is also solved with R/L and with
// F/B as the U/D axis. The rotations are derived at startup from a 3D
// coordinate model of the facelets (see buildRotations), never hardcoded.
// The inverse cube is tried too when budget remains: a two-phase search
// on the inverse often finds a shorter total, and inverting its solution
// solves the original cube.
//
// Determinism: the whole run is budgeted by counted search nodes, never by
// the clock, so two runs write byte-identical answers. No network, no
// dependencies, no clock reads, no randomness.
//
// Usage: node main.ts  (reads /input/<id>/cube.txt, writes
// /output/<id>/solution.txt; MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR
// override the paths, as in the kit's starter.)

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
const faceOf = (m) => (m / 3) | 0;

// ---------------------------------------------------------------- the moves
//
// A cube is four arrays: cp/co (8 corners) and ep/eo (12 edges). Corner
// slots are URF UFL ULB UBR DFR DLF DBL DRB (0..7); edge slots are
// UR UF UL UB DR DF DL DB FR FL BL BR (0..11). A quarter turn Q of a face
// sends the cubie in slot Q.cp[i] to slot i, twisting it by Q.co[i]
// (mod 3), and the edge in slot Q.ep[i] to slot i, flipping it by
// Q.eo[i] (mod 2):
//   cp'[i] = cp[Q.cp[i]], co'[i] = (co[Q.cp[i]] + Q.co[i]) % 3
//   ep'[i] = ep[Q.ep[i]], eo'[i] = (eo[Q.ep[i]] + Q.eo[i]) % 2
// A move is face*3+power (power 0 quarter, 1 half, 2 counter-quarter),
// i.e. 1-4 quarter turns of the face. These six tables are the definition
// of the moves; everything else in this file is derived from them.
const QT = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Apply one quarter turn of face f to the four cubie arrays, in place.
// tmp* are scratch arrays supplied by the caller (no allocation here).
function quarterInto(cp, co, ep, eo, f, tmpCp, tmpCo, tmpEp, tmpEo) {
  const q = QT[f];
  for (let i = 0; i < 8; i++) { tmpCp[i] = cp[q.cp[i]]; tmpCo[i] = (co[q.cp[i]] + q.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { tmpEp[i] = ep[q.ep[i]]; tmpEo[i] = (eo[q.ep[i]] + q.eo[i]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = tmpCp[i]; co[i] = tmpCo[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = tmpEp[i]; eo[i] = tmpEo[i]; }
}

// Apply move m (face*3+power) to the cubie arrays, in place.
function turnInto(cp, co, ep, eo, m, t) {
  const f = faceOf(m);
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) quarterInto(cp, co, ep, eo, f, t.cp, t.co, t.ep, t.eo);
}

function makeScratch() {
  return { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
}

// ---------------------------------------------------------------- facelets
//
// The 54-letter string (Kociemba order, faces U R F D L B, nine facelets
// each, row by row as seen from outside). Corner slot i shows facelets
// CORNER_AT[i]; edge slot i shows EDGE_AT[i]; the colours of a corner
// piece are CORNER_COLOURS[piece], of an edge piece EDGE_COLOURS[piece].
const at = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_AT = [
  [at('U', 9), at('R', 1), at('F', 3)], [at('U', 7), at('F', 1), at('L', 3)],
  [at('U', 1), at('L', 1), at('B', 3)], [at('U', 3), at('B', 1), at('R', 3)],
  [at('D', 3), at('F', 9), at('R', 7)], [at('D', 1), at('L', 9), at('F', 7)],
  [at('D', 7), at('B', 9), at('L', 7)], [at('D', 9), at('R', 9), at('B', 7)],
];
const EDGE_AT = [
  [at('U', 6), at('R', 2)], [at('U', 8), at('F', 2)], [at('U', 4), at('L', 2)], [at('U', 2), at('B', 2)],
  [at('D', 6), at('R', 8)], [at('D', 2), at('F', 8)], [at('D', 4), at('L', 8)], [at('D', 8), at('B', 8)],
  [at('F', 6), at('R', 4)], [at('F', 4), at('L', 6)], [at('B', 6), at('L', 4)], [at('B', 4), at('R', 6)],
];
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The cube a facelet string names, or null when it names no reachable cube.
function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = [0, 1, 2, 3, 4, 5, 6, 7], co = [0, 0, 0, 0, 0, 0, 0, 0];
  const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const seenC = new Set(), seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_AT[i][ori]] !== 'U' && s[CORNER_AT[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c1 = s[CORNER_AT[i][(ori + 1) % 3]], c2 = s[CORNER_AT[i][(ori + 2) % 3]];
    const j = CORNER_COLOURS.findIndex((cc) => cc[0] === s[CORNER_AT[i][ori]] && cc[1] === c1 && cc[2] === c2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_AT[i][0]], b = s[EDGE_AT[i][1]];
    let j = EDGE_COLOURS.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOURS.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// The facelet string of a cubie cube (inverse of cubeFromFacelets).
function faceletsOf(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++)
    out[CORNER_AT[i][(n + c.co[i]) % 3]] = CORNER_COLOURS[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++)
    out[EDGE_AT[i][(n + c.eo[i]) % 2]] = EDGE_COLOURS[c.ep[i]][n];
  return out.join('');
}

// ---------------------------------------------------------------- combinatorics

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
// Binomial coefficients C[n][k] for n up to 12.
const CNK = Array.from({ length: 13 }, (_, n) =>
  Array.from({ length: 13 }, (_, k) => {
    if (k < 0 || k > n) return 0;
    let r = 1;
    for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
    return r;
  }));

// Lehmer code of a permutation array (values 0..n-1), 0..n!-1.
function permIndex(p) {
  let v = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    v = v * (n - i) + cnt;
  }
  return v;
}
// Inverse: index -> permutation of 0..n-1, written into out.
function permFromIndex(idx, n, out) {
  const pool = [];
  for (let i = 0; i < n; i++) pool.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    out[i] = pool[q];
    pool.splice(q, 1);
  }
  return out;
}

// ---------------------------------------------------------------- coordinates

// Corner twist: co[0..6] as a base-3 number, 0..2186 (co[7] is forced by
// the twist sum being 0 mod 3).
function twistOf(co) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + co[i]; return v; }
function twistTo(tw, co) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = tw % 3; sum += co[i]; tw = (tw / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
// Edge flip: eo[0..10] as a binary number, 0..2047 (eo[11] is forced).
function flipOf(eo) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + eo[i]; return v; }
function flipTo(fl, eo) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = fl % 2; sum += eo[i]; fl = (fl / 2) | 0; }
  eo[11] = sum % 2;
}
// Slice: which 4 of the 12 edge slots hold a UD-slice edge (pieces 8..11),
// ranked by combinations, 0..494. The solved cube's slice edges sit in
// slots 8..11, which this ranking numbers 494 (not 0).
const SLICE_SOLVED = 494;
function sliceOf(ep) {
  let idx = 0, k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) { idx += CNK[i][k + 1]; k++; }
  return idx;
}
function sliceTo(sl, ep) {
  const pos = [];
  for (let k = 3; k >= 0; k--) {
    let p = k;
    while (CNK[p + 1][k + 1] <= sl) p++;
    pos[k] = p;
    sl -= CNK[p][k + 1];
  }
  let u = 0, s = 0;
  for (let i = 0; i < 12; i++) {
    if (s < 4 && pos[s] === i) { ep[i] = 8 + s; s++; }
    else { ep[i] = u; u++; }
  }
}
// Phase-2 coordinates: corner permutation (0..40319), UD-edge permutation
// (the permutation of pieces 0..7 in slots 0..7, 0..40319) and slice
// permutation (the permutation of pieces 8..11 in slots 8..11, 0..23).
const cpOf = (cp) => permIndex(cp);
const ep8Of = (ep) => permIndex(ep.slice(0, 8));
const spOf = (ep) => permIndex(ep.slice(8, 12).map((x) => x - 8));

// All six coordinates of a cube at once.
function coordsOf(c) {
  return {
    tw: twistOf(c.co), fl: flipOf(c.eo), sl: sliceOf(c.ep),
    cp: cpOf(c.cp), ep: ep8Of(c.ep), sp: spOf(c.ep),
  };
}

// ---------------------------------------------------------------- move tables

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CP = 40320, N_SP = 24;
// Phase 2's moves only: U U2 U' D D2 D' R2 F2 L2 B2 (the moves that keep a
// cube inside G1).
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const G1_INDEX = new Int8Array(18).fill(-1);
for (let k = 0; k < 10; k++) G1_INDEX[G1_MOVES[k]] = k;
const IS_G1_MOVE = new Uint8Array(18);
for (const m of G1_MOVES) IS_G1_MOVE[m] = 1;

// Moves allowed after a move of face `last` (6 = no previous move): never
// the same face twice running, and opposite faces only in the order
// U D, R L, F B (the other order reaches the same states, so it is
// skipped). NEXT1/NEXT2 list, for each last face, the moves that may
// follow it in phase 1 (all 18) and phase 2 (the 10 G1 moves).
function allowedAfter(moves) {
  const out = [];
  for (let last = 0; last < 7; last++) {
    const arr = [];
    for (const m of moves) {
      const f = faceOf(m);
      if (last !== 6 && (f === last || f === last - 3)) continue;
      arr.push(m);
    }
    out.push(arr);
  }
  return out;
}
const NEXT1 = allowedAfter(Array.from({ length: 18 }, (_, m) => m));
const NEXT2 = allowedAfter(G1_MOVES);

// Build a move table for one coordinate over all 18 moves: for every
// value, set a solved cube to it (everything else solved), apply each
// move in turn, read the coordinate back. `write(i, cp, co, ep, eo)`
// installs value i on a solved cube; `read(cp, co, ep, eo)` reads it back.
function buildCoordTable(size, write, read) {
  const tab = new Uint16Array(size * 18);
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const t = makeScratch();
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < 8; j++) { cp[j] = j; co[j] = 0; }
    for (let j = 0; j < 12; j++) { ep[j] = j; eo[j] = 0; }
    write(i, cp, co, ep, eo);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        quarterInto(cp, co, ep, eo, f, t.cp, t.co, t.ep, t.eo);
        tab[i * 18 + f * 3 + p] = read(cp, co, ep, eo);
      }
      quarterInto(cp, co, ep, eo, f, t.cp, t.co, t.ep, t.eo); // 4th turn restores
    }
  }
  return tab;
}

// Build a move table for one phase-2 permutation coordinate over the 10
// G1 moves. `write(i, cp, ep)` installs value i on solved arrays;
// `read(cp, ep)` reads it back. Built on the full 12-edge array where
// needed, because a half turn moves pieces between the UD slots and the
// slice slots mid-turn (only the final state is read back).
function buildPermTable(size, write, read) {
  const tab = new Uint16Array(size * 10);
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const t = makeScratch();
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < 10; k++) {
      for (let j = 0; j < 8; j++) { cp[j] = j; co[j] = 0; }
      for (let j = 0; j < 12; j++) { ep[j] = j; eo[j] = 0; }
      write(i, cp, ep);
      const m = G1_MOVES[k];
      turnInto(cp, co, ep, eo, m, t);
      tab[i * 10 + k] = read(cp, ep);
    }
  }
  return tab;
}

// Breadth-first pruning table over a pair of coordinates: table[a*sizeB+b]
// is the fewest moves taking the pair (a, b) to the solved pair at index
// `start`. tabA/tabB are the two coordinates' move tables, nMoves the
// moves allowed. An exact distance in the projection, hence an admissible
// lower bound for the real search.
function buildPrune(nA, nB, tabA, tabB, nMoves, start) {
  const total = nA * nB;
  const dist = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  dist[start] = 0;
  queue[0] = start;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s] + 1;
    const a = (s / nB) | 0, b = s % nB;
    const baseA = a * nMoves, baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = tabA[baseA + m] * nB + tabB[baseB + m];
      if (dist[ns] === 255) { dist[ns] = d; queue[tail++] = ns; }
    }
  }
  return dist;
}

let TW, FL, SL, CP, EP, SP;           // move tables
let PR_TW_SL, PR_FL_SL, PR_TW_FL;    // phase-1 pruning tables
let PR_SP_CP, PR_SP_EP;              // phase-2 pruning tables

function initTables() {
  TW = buildCoordTable(N_TWIST, (i, cp, co) => twistTo(i, co), (cp, co) => twistOf(co));
  FL = buildCoordTable(N_FLIP, (i, cp, co, ep, eo) => flipTo(i, eo), (cp, co, ep, eo) => flipOf(eo));
  SL = buildCoordTable(N_SLICE, (i, cp, co, ep) => sliceTo(i, ep), (cp, co, ep) => sliceOf(ep));
  CP = buildPermTable(N_CP,
    (i, cp) => permFromIndex(i, 8, cp),
    (cp) => permIndex(cp));
  EP = buildPermTable(N_CP,
    (i, cp, ep) => { permFromIndex(i, 8, ep); ep[8] = 8; ep[9] = 9; ep[10] = 10; ep[11] = 11; },
    (cp, ep) => permIndex(ep.slice(0, 8)));
  SP = buildPermTable(N_SP,
    (i, cp, ep) => { const p = new Array(4); permFromIndex(i, 4, p); for (let s = 0; s < 8; s++) ep[s] = s; for (let s = 0; s < 4; s++) ep[8 + s] = 8 + p[s]; },
    (cp, ep) => permIndex(ep.slice(8, 12).map((x) => x - 8)));
  PR_TW_SL = buildPrune(N_TWIST, N_SLICE, TW, SL, 18, SLICE_SOLVED);
  PR_FL_SL = buildPrune(N_FLIP, N_SLICE, FL, SL, 18, SLICE_SOLVED);
  PR_TW_FL = buildPrune(N_TWIST, N_FLIP, TW, FL, 18, 0);
  PR_SP_CP = buildPrune(N_SP, N_CP, SP, CP, 10, 0);
  PR_SP_EP = buildPrune(N_SP, N_CP, SP, EP, 10, 0);
}

// (The phase-1/phase-2 lower bounds are computed inline in dfs1/dfs2
// from the pruning tables, so no separate heuristic functions are needed.)

// ---------------------------------------------------------------- rotations
//
// Whole-cube rotations, derived at startup from a 3D model of the facelets
// instead of hardcoded tables. Each facelet (face f, row r, col c) sits at
// a 3D point: x right, y up, z toward the viewer (F). With the kit's net
// (F at the bottom of U's picture, F at the top of D's, U up on the side
// faces), the points are:
//   U: (c-1, +1, r-1)   D: (c-1, -1, 1-r)   F: (c-1, 1-r, +1)
//   B: (1-c, 1-r, -1)   R: (+1, 1-r, 1-c)   L: (-1, 1-r, c-1)
// A rotation is a 3x3 integer matrix; the facelet at point v moves to
// point M*v. Two rotations are built: about the F axis (z) by +90 degrees,
// which puts old R on top (R/L becomes the U/D axis), and about the R axis
// (x) by +90 degrees, which puts old B on top (F/B becomes the U/D axis).
// Each rotation yields PI (old facelet index -> new facelet index), RHO
// (old face index -> new face index, the colour relabelling) and RHOINV
// (the face map back, for turning rotated-frame moves into original ones).
function buildRotations() {
  // A facelet is identified by its 3D point AND its face: three facelets
  // share every corner point (one per face meeting there), so the point
  // alone does not name a facelet.
  const keyOf = (x, y, z, f) => (((x + 1) * 3 + (y + 1)) * 3 + (z + 1)) * 6 + f;
  const indexOfFacelet = new Map();
  const faceOfNormal = new Map();
  const normal = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]]; // U R F D L B
  const pointOf = (f, r, c) => {
    if (f === 0) return [c - 1, 1, r - 1];
    if (f === 3) return [c - 1, -1, 1 - r];
    if (f === 2) return [c - 1, 1 - r, 1];
    if (f === 5) return [1 - c, 1 - r, -1];
    if (f === 1) return [1, 1 - r, 1 - c];
    return [-1, 1 - r, c - 1];
  };
  for (let f = 0; f < 6; f++) {
    const n = normal[f];
    faceOfNormal.set((n[0] + 1) * 9 + (n[1] + 1) * 3 + (n[2] + 1), f);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const [x, y, z] = pointOf(f, r, c);
        indexOfFacelet.set(keyOf(x, y, z, f), 9 * f + 3 * r + c);
      }
    }
  }
  // Rotation matrices as [row0, row1, row2] of the image of (x, y, z).
  const matrices = [
    (x, y, z) => [-y, x, z],   // about F (z) +90 deg: new U is old R
    (x, y, z) => [x, -z, y],   // about R (x) +90 deg: new U is old B
  ];
  return matrices.map((rot) => {
    const pi = new Array(54);
    const rho = new Array(6);
    for (let f = 0; f < 6; f++) {
      const n = normal[f];
      const [nx, ny, nz] = rot(n[0], n[1], n[2]);
      rho[f] = faceOfNormal.get((nx + 1) * 9 + (ny + 1) * 3 + (nz + 1));
    }
    for (let p = 0; p < 54; p++) {
      const f = (p / 9) | 0, rem = p % 9, r = (rem / 3) | 0, c = rem % 3;
      const [x, y, z] = pointOf(f, r, c);
      const [nx, ny, nz] = rot(x, y, z);
      pi[p] = indexOfFacelet.get(keyOf(nx, ny, nz, rho[f]));
    }
    const rhoInv = new Array(6);
    for (let f = 0; f < 6; f++) rhoInv[rho[f]] = f;
    // Self-check: PI and RHO must be permutations, and rotating the
    // solved cube must read solved again. A broken rotation would
    // silently poison every solution found through it, so fail loudly.
    const seen = new Uint8Array(54);
    for (let p = 0; p < 54; p++) {
      if (pi[p] === undefined || seen[pi[p]]) throw new Error('bad rotation table');
      seen[pi[p]] = 1;
    }
    if (rotateFacelets('UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB', { pi, rho, rhoInv }) !==
        'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB') throw new Error('bad rotation table');
    return { pi, rho, rhoInv };
  });
}

// The facelet string of the cube rotated by `rot`, relabelled so its
// centres read U, R, F, D, L, B again: new[PI[p]] = RHO[old[p]].
function rotateFacelets(s, rot) {
  const out = new Array(54);
  for (let p = 0; p < 54; p++) out[rot.pi[p]] = FACES[rot.rho[FACES.indexOf(s[p])]];
  return out.join('');
}

// A move list found for the rotated cube, mapped back to the original
// cube: a turn of face F in the rotated frame is a turn of face
// RHOINV[F] in the original frame, same power.
function unrotateMoves(moves, rot) {
  return moves.map((m) => rot.rhoInv[faceOf(m)] * 3 + (m % 3));
}

// The inverse cube: undoing a cube's permutation and orientation deltas.
// (cp/co/ep/eo of the cube that, applied after this one, restores solved.)
function invertCube(c) {
  const icp = new Array(8), ico = new Array(8), iep = new Array(12), ieo = new Array(12);
  for (let i = 0; i < 8; i++) { icp[c.cp[i]] = i; ico[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { iep[c.ep[i]] = i; ieo[c.ep[i]] = c.eo[i]; }
  return { cp: icp, co: ico, ep: iep, eo: ieo };
}

// Invert a move list: reverse the order, invert each move (quarter <->
// counter-quarter, half stays).
function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    out[i] = faceOf(m) * 3 + (m % 3 === 1 ? 1 : 2 - (m % 3));
  }
  return out;
}

// Merge a move list into canonical form: drop empty results, combine
// consecutive turns of one face (U U -> U2, U U2 -> U', U U' -> nothing).
// A safety net for the search output; the search itself never emits two
// same-face moves in a row, but phase boundaries and unrotation can.
function canonicalMoves(moves) {
  const out = [];
  for (const m of moves) {
    const f = faceOf(m), p = m % 3;
    const n = out.length;
    if (n > 0 && faceOf(out[n - 1]) === f) {
      const prev = out[n - 1] % 3;
      const total = (prev + 1 + p + 1) % 4; // quarter-turn counts add up
      out.pop();
      if (total === 1) out.push(f * 3);
      else if (total === 2) out.push(f * 3 + 1);
      else if (total === 3) out.push(f * 3 + 2);
    } else {
      out.push(m);
    }
  }
  return out;
}

// ---------------------------------------------------------------- the search
//
// Work budget, in counted search nodes. The whole run is budgeted by
// nodes, never by the clock, so two runs answer byte for byte alike.
// (Tuned on the practice set and two fresh random sets: the search
// below spends roughly 7M nodes per second of CPU time on this VM, so
// these caps keep a 10-cube set near 7-15 s of wall here, inside the
// 60 s wall with room for a harder final set and a slower grader
// machine. Shares are equal per cube (TOTAL_NODES / 10 each); a cube
// whose search finishes early leaves its unspent nodes to the cubes
// after it, through the reserve rule in the driver.)
const TOTAL_NODES = 90000000;   // nodes for the whole set of 10 cubes
const CUBE_CAP = 18000000;      // most nodes any one cube may take
const CUBE_FLOOR = 9000000;     // nodes always reserved for each cube left
const P1_TRIED_CAP = 400000;    // phase-1 solutions tried per phase-1 depth
const P2_PER_CALL = 60000;      // most nodes one phase-2 attempt may take
const EMERGENCY_NODES = 4000000;// extra budget if a cube still has no answer

// Search state, shared by the two depth-first searches below. One
// solveAxis call owns it; nothing here reads the clock or randomness.
// Search state. The counters live in module-level variables (not object
// fields) because the depth-first searches read and write them on every
// node and plain locals are far cheaper than property loads.
let ND = 0;        // nodes spent in this solveAxis call
let NLIM = 0;      // node budget of this call
let NSTOP = false; // the node budget ran out: unwind everything
let P2LIM = 0;     // node cap of the phase-2 attempt in progress
let P2AB = false;  // the phase-2 attempt in progress outgrew its cap
let BLEN = 99;     // length of the best solution found so far
let BEST = null;   // the best solution found so far (move list)
let P1N = 0;       // phase-1 solutions tried at the current phase-1 depth
const SPATH = new Int8Array(48); // the move path under construction
let SSTART = null;  // the start cube's cubie arrays (phase-2 coordinates)
let SSCRATCH = null;
const FACE18 = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];

// Phase 2: iterative-deepening A* inside G1 from the state the phase-1
// moves reached. `depth` is absolute (phase-1 moves occupy path[0..d1)).
// Returns true when a completion of length `target` was written to path.
// A phase-2 attempt that outgrows its per-attempt node cap aborts (sets
// P2AB) instead of eating the whole budget proving one depth: the next
// phase-1 solution is usually a better use of those nodes.
function dfs2(depth, target, cp, ep, sp, last) {
  if (++ND > NLIM) { NSTOP = true; return false; }
  if (ND > P2LIM) { P2AB = true; return false; }
  const a = PR_SP_CP[sp * N_CP + cp];
  const b = PR_SP_EP[sp * N_CP + ep];
  const h = a > b ? a : b;
  if (depth === target) return h === 0;
  if (h > target - depth) return false;
  const next = NEXT2[last];
  const baseCp = cp * 10, baseEp = ep * 10, baseSp = sp * 10;
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    const mi = G1_INDEX[m];
    SPATH[depth] = m;
    if (dfs2(depth + 1, target, CP[baseCp + mi], EP[baseEp + mi], SP[baseSp + mi], FACE18[m])) return true;
    if (NSTOP || P2AB) return false;
  }
  return false;
}

// A phase-1 solution of length d1 was found: try to finish it in phase 2,
// with completions strictly shorter than the best solution so far.
function tryPhase2(d1) {
  P1N++;
  const t = SSCRATCH;
  const cp = SSTART.cp.slice(), co = SSTART.co.slice();
  const ep = SSTART.ep.slice(), eo = SSTART.eo.slice();
  for (let i = 0; i < d1; i++) turnInto(cp, co, ep, eo, SPATH[i], t);
  const c0 = cpOf(cp), e0 = ep8Of(ep), s0 = spOf(ep);
  const last = d1 === 0 ? 6 : FACE18[SPATH[d1 - 1]];
  const a = PR_SP_CP[s0 * N_CP + c0];
  const b = PR_SP_EP[s0 * N_CP + e0];
  const d2min = a > b ? a : b;
  for (let d2 = d2min; d1 + d2 < BLEN && d2 <= 18; d2++) {
    P2AB = false;
    P2LIM = ND + P2_PER_CALL;
    if (dfs2(d1, d1 + d2, c0, e0, s0, last)) {
      BEST = Array.from(SPATH.subarray(0, d1 + d2));
      BLEN = d1 + d2;
      return;
    }
    if (NSTOP || P2AB) return; // out of budget, or this phase-1
    // solution's completion is too expensive to prove: move on to the
    // next phase-1 solution instead of trying a longer completion here.
  }
}

// Phase 1: iterative-deepening A* to the subgroup G1, depth exactly
// `target`. On reaching G1, tryPhase2 is called (unless the phase-1 tail
// ends in a G1 move: that same total solution is found with the move
// counted in phase 2 instead).
function dfs1(depth, target, tw, fl, sl, last) {
  if (++ND > NLIM) { NSTOP = true; return; }
  if (depth === target) {
    if (tw === 0 && fl === 0 && sl === SLICE_SOLVED &&
        (depth === 0 || !IS_G1_MOVE[SPATH[depth - 1]])) tryPhase2(depth);
    return;
  }
  let h = PR_TW_SL[tw * N_SLICE + sl];
  const b = PR_FL_SL[fl * N_SLICE + sl];
  if (b > h) h = b;
  const c = PR_TW_FL[tw * N_FLIP + fl];
  if (c > h) h = c;
  if (h > target - depth) return;
  const next = NEXT1[last];
  const baseTw = tw * 18, baseFl = fl * 18, baseSl = sl * 18;
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    SPATH[depth] = m;
    dfs1(depth + 1, target, TW[baseTw + m], FL[baseFl + m], SL[baseSl + m], FACE18[m]);
    if (NSTOP) return;
    if (P1N > P1_TRIED_CAP) return; // enough phase-1 tries at this depth
  }
}

// Solve one cube (cubie form) with a node budget and a length cap.
// Returns { moves, spent }: moves is the best move list found, or null.
function solveAxis(cube, nodeBudget, maxLen) {
  const coords = coordsOf(cube);
  ND = 0; NLIM = nodeBudget; NSTOP = false;
  P2LIM = nodeBudget; P2AB = false;
  BEST = null; BLEN = maxLen + 1;
  P1N = 0;
  SSTART = cube;
  SSCRATCH = makeScratch();
  for (let d1 = 0; d1 < BLEN && d1 <= 12 && !NSTOP; d1++) {
    P1N = 0;
    dfs1(0, d1, coords.tw, coords.fl, coords.sl, 6);
  }
  const spent = ND;
  const moves = BEST;
  SSTART = null; SSCRATCH = null;
  return { moves, spent };
}

// Solve one cube across axes and (when budget remains) its inverse,
// keeping the shortest solution found. `budget` is the node budget for
// this cube; the return is { moves, spent }.
//
// Frames: the cube is tried in six frames - the three whole-cube axes,
// then the same three axes of the inverse cube (a two-phase search on
// the inverse often finds a shorter total, and inverting its solution
// solves the original). Each frame gets its FRAMES share of the budget
// and only looks for something strictly shorter than the best so far
// (the first frame, axis 0, searches up to 24 moves to establish it).
// Shares are absolute fractions of the cube budget, so the split is
// explicit and comparable across variants. The split itself is tuned,
// not guessed: axis 0 at 60% (up from 50%) lets the discovery frame
// reach one move shorter on cubes whose best frame is axis 0 (practice
// i009: 20 -> 19), while the small frames keep enough nodes to win
// when they are the better frame - the inverse frames alone are worth
// ~19.5k on the practice set (dropping them loses i007 and i010).
// Flatter splits (equal sixths, or 30/20/15/15/10/10) lose ~1.5k on
// practice; steeper still (axis 0 at 70%) ties on practice but loses
// 12k on a fresh random set, so 60% is the measured sweet spot (see
// SESSION-BUILDER.md, sesi 2). Total budget stays 90M nodes.
const FRAMES = [
  { rot: 0, inv: false, frac: 0.6, first: true },
  { rot: 1, inv: false, frac: 0.2 },
  { rot: 2, inv: false, frac: 0.1 },
  { rot: 0, inv: true, frac: 0.06 },
  { rot: 1, inv: true, frac: 0.025 },
  { rot: 2, inv: true, frac: 0.015 },
];
function solveCube(cube, facelets, budget, rotations) {
  let spent = 0;
  let best = null;
  let bestLen = 25;
  const inv = invertCube(cube);
  const invFacelets = faceletsOf(inv);
  for (const fr of FRAMES) {
    if (spent >= budget) break;
    if (fr.inv && bestLen <= 16) continue;
    let target = fr.inv ? inv : cube;
    let targetFacelets = fr.inv ? invFacelets : facelets;
    if (fr.rot !== 0) {
      const rot = rotations[fr.rot - 1];
      const rc = cubeFromFacelets(rotateFacelets(targetFacelets, rot));
      if (rc === null) continue;
      target = rc;
    }
    const share = Math.min(Math.floor(fr.frac * budget), budget - spent);
    if (share < 50000) break;
    const r = solveAxis(target, share, fr.first ? 24 : bestLen - 1);
    spent += r.spent;
    if (r.moves !== null) {
      let m = r.moves;
      if (fr.rot !== 0) m = unrotateMoves(m, rotations[fr.rot - 1]);
      if (fr.inv) m = invertMoves(m);
      best = m;
      bestLen = m.length;
    }
  }
  return { moves: best, spent };
}
// ---------------------------------------------------------------- driver

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();
const rotations = buildRotations();
const ids = readdirSync(INPUT).sort();
let budgetLeft = TOTAL_NODES;
for (let i = 0; i < ids.length; i++) {
  const id = ids[i];
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  const cube = cubeFromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const reserve = (ids.length - 1 - i) * CUBE_FLOOR;
  const cubeBudget = Math.min(CUBE_CAP, Math.max(CUBE_FLOOR, budgetLeft - reserve));
  let { moves, spent } = solveCube(cube, facelets, cubeBudget, rotations);
  budgetLeft -= spent;
  if (moves === null) {
    // No answer within budget: one emergency pass, longer cap, axis 0.
    const r = solveAxis(cube, EMERGENCY_NODES, 30);
    budgetLeft -= r.spent;
    moves = r.moves;
  }
  moves = canonicalMoves(moves ?? []);
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
