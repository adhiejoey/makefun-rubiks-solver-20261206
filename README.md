# Rubik's Cube Solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![make.fun rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/adhiejoey/makefun-rubiks-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![make.fun reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/adhiejoey/makefun-rubiks-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A from-scratch Rubik's cube solver for the make.fun bounty
**"Build the best Rubik's Cube solver, 6 December 2026"**.
It reads ten scrambled 3x3x3 cubes and answers each with a short move
string in the half-turn metric.

## Method

Herbert Kociemba's two-phase algorithm, implemented here from scratch
(no solver code copied from anywhere — the six quarter-turn tables are
the standard mathematical definition of the moves, and every table,
search and driver line here is original work):

- **Phase 1** brings the cube into the subgroup
  G1 = ⟨U, D, R2, F2, L2, B2⟩ (all corners and edges oriented, the four
  UD-slice edges in the slice), tracked with the coordinates
  (corner twist, edge flip, slice position).
- **Phase 2** solves inside G1, tracked with (corner permutation,
  UD-edge permutation, slice permutation).

Both phases run iterative-deepening A* over move tables and
breadth-first pruning tables that this program builds at startup from
the six face turns — nothing is shipped as a lookup table and nothing
is downloaded.

**What makes it stronger than a plain two-phase solver:**

- **Three axes.** The two-phase optimum depends on which pair of faces
  plays the U/D role, so the cube is also solved with R/L and with F/B
  as the U/D axis. The whole-cube rotations are derived at startup
  from a 3D coordinate model of the facelets (see `buildRotations` in
  `main.ts`), never hardcoded, and self-checked (a bad rotation table
  throws instead of silently poisoning solutions).
- **The inverse cube.** A two-phase search on the inverse cube often
  finds a shorter total; inverting its solution solves the original.
  All three axes are tried for the inverse too, when budget remains
  and the best is still above par.
- **Budget by nodes, not by the clock.** The whole run is capped at
  90M counted search nodes, shared equally per cube (9M each, with
  unspent nodes flowing to later cubes). Each cube's budget is split
  across six frames — the three axes, then the three axes of the
  inverse cube — 60 / 20 / 10 / 6 / 2.5 / 1.5 percent (see
  `STRATEGY.md` for why 60% on the discovery axis is the measured
  sweet spot). A per-attempt cap keeps any single phase-2 search
  from eating the budget proving one depth. No clock reads, no
  randomness — two runs write byte-identical answers.

## Results (practice set)

| cube | scramble L | par | moves | points |
|------|-----------|-----|-------|--------|
| i001 | 18 | 16 | 19 | 767.313 |
| i002 | 16 | 14 | 20 | 592.000 |
| i003 | 17 | 15 | 20 | 650.000 |
| i004 | 16 | 14 | 20 | 592.000 |
| i005 | 18 | 16 | 19 | 767.313 |
| i006 | 16 | 14 | 19 | 634.349 |
| i007 | 18 | 16 | 20 | 712.000 |
| i008 | 17 | 15 | 18 | 755.556 |
| i009 | 17 | 15 | 19 | 698.615 |
| i010 | 17 | 15 | 16 | 903.125 |

| | mean points | score | moves |
|---|---|---|---|
| House baseline (two-phase 1.0.0) | 585.4 | 585,405 | 21–23 |
| This solver | 707.2 | **707,227** | 16–20 |

Mean solution length 19.0 moves (par is 14–16). On four fresh
randomly generated sets of the same shape (16–18-move scrambles, same
generator rules), the same configuration scores **802,914**,
**743,976**, **723,058** and **785,384** — the practice set is on
the hard side (four cubes with par 14). A near-unlimited budget run
(400M nodes) reaches only 716,323 on practice, so most of the
remaining gap is the two-phase method itself, not the budget.

Runtime for a set of 10 is about 7–15 seconds of wall locally
(~2 s of it building the pruning tables), inside the 60-second wall
budget with room for a harder final set and a slower grader machine.

## Running it

```sh
node main.ts
```

It reads `/input/<id>/cube.txt` for each instance and writes
`/output/<id>/solution.txt` (one move string, e.g.
`R U' F2 D2 ...`). `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR`
override the paths, as in the kit's starter. Node 22, no install step.

## Layout

- `main.ts` — the whole solver: cube model, coordinates, move tables,
  pruning tables, 3D-derived rotations, two-phase search over three
  axes plus the inverse cube, node-budgeted driver.
- `STRATEGY.md` — the solver's approach and the full experiment log.
- `SESSION-BUILDER.md` — how this entry was built and rehearsed.
- `LICENSE` — MIT.

## License

MIT — see `LICENSE`.
