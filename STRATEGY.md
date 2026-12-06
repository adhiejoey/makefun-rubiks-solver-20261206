# STRATEGY.md — Rubik's Cube solver, 6 December 2026

## The problem

Each instance is one scrambled 3x3x3 cube (54-letter facelet string,
Kociemba order). Answer with a move string that solves it, as short as
possible in the half-turn metric. Every cube is a random face-turn
scramble of 16–18 moves with no cancelling neighbours, so the optimal
solution is at most 18 moves; par is scramble length − 2 (14–16).
Scoring per cube: 200 + 800 × min(1, par/moves)² — 1,000 points at or
under par, ~592 at 20 moves for par 14. A set is 10 cubes, one 60 s
wall budget for the whole set, deterministic (two runs must be
byte-identical), repo ≤ 1 MiB, Node 22, nothing installed.

## Approach: Kociemba two-phase, pushed as far as it goes

The solver is a from-scratch implementation of Herbert Kociemba's
two-phase algorithm (see the header comment in `main.ts`):

1. **Cube model.** Cubies: cp/co (8 corners), ep/eo (12 edges). The
   six quarter turns are the standard move tables; everything else is
   derived from them at startup.
2. **Coordinates.** Phase 1: corner twist (3⁷), edge flip (2¹¹),
   slice position (C(12,4)). Phase 2: corner permutation (8!),
   UD-edge permutation (8!), slice permutation (4!).
3. **Move tables** for every coordinate, built by applying the moves
   to representative cubes. **Pruning tables** by BFS: phase 1 —
   (twist,slice), (flip,slice), (twist,flip); phase 2 — (slice,corner
   perm), (slice,UD-edge perm). Each is an exact distance in its
   projection, hence an admissible lower bound; the search uses the
   max of the applicable tables.
4. **Search.** Iterative-deepening A* in both phases. Phase 1
   enumerates every G1 entry up to depth 12; every phase-1 solution
   is completed in phase 2 (increasing depth, strictly shorter than
   the best so far). Canonical move order (never the same face twice,
   opposite faces only in U D / R L / F B order) avoids duplicate
   states. A phase-1 solution ending in a G1 move is skipped — the
   same total is found with that move in phase 2.
5. **Three axes.** The U/D pair is rotated (R/L, F/B as U/D) and the
   shortest of the three answers wins. Rotations are derived at
   startup from a 3D coordinate model of the facelets and self-checked
   (PI must be a permutation; rotating the solved cube must read
   solved). *A bug found while testing: the first version keyed the
   facelet map by 3D point alone, but three facelets share every
   corner point — PI came out non-bijective and both rotated axes
   were silently skipped. Fixed by keying on (point, face), plus the
   self-check that now throws on a bad table.*
6. **The inverse cube.** Solved (all three axes) when budget remains
   and the best is still above 16 moves; its solution is inverted
   back. Two-phase lengths differ between a cube and its inverse.
7. **Node budget, never the clock.** 90M nodes for the set, 9M per
   cube with unspent nodes flowing forward; a 60k-node cap per
   phase-2 attempt (measured: raising it to 200k changes nothing —
   phase-2 proofs are not the bottleneck, phase-1 enumeration is).
   Deterministic by construction.
8. **Frame shares (sesi 2).** The six frames — three axes, then the
   same three axes of the inverse cube — split each cube's budget
   60 / 20 / 10 / 6 / 2.5 / 1.5 percent (absolute shares, see
   FRAMES in `main.ts`). Axis 0 is the discovery frame (searches up
   to 24 moves); every later frame only looks for something strictly
   shorter than the best so far. The 60% axis-0 share is the measured
   sweet spot: it buys practice i009 20 -> 19, while the small frames
   keep enough nodes to win when they are the better frame (the
   inverse frames alone are worth ~19.5k on the practice set).

## What did NOT work / was measured and dropped

- **Front-loaded budget** (first cubes 6M, last cubes 1.2M): 684,032.
  Equal shares (6M each): 697,605. Equal won.
- **Bigger budgets:** 100M nodes → 702,366 (no change); 110M and
  120M nodes → 707,227 (i009 20 -> 19); ~400M nodes (near exhaustive
  for this method) → 716,323, in ~54 s of wall. The curve flattens
  hard: 90M buys nearly all of it (707,227 in ~7 s wall), and 120M
  would risk the 60 s wall on a slower grader for the same +4,861
  that the steeper frame shares buy for free — so the shipped budget
  stays 90M (9M/cube): practice 707,227, fresh set B 743,976 (vs
  738,282 at 60M), fresh set C 723,058 and fresh set D 785,384 (both
  tied with the old 50% axis-0 shares), so the gain generalises.
- **Dropping the (twist,flip) pruning table** (faster init, ~4 s
  total instead of ~5.3 s): 677,436 — the table is worth ~20k,
  rejected.
- **Flatter axis shares** (axis 0 40% instead of 50%): 696,672,
  rejected. **Phase-1 depth cap 13 instead of 12:** no change at
  this budget (searches never reach depth 13), rejected.
- **Per-attempt phase-2 cap 200k vs 60k:** identical score (697,605).
- **Inverse rotations on/off at 60M:** identical score (697,605).
  Kept on — they only spend leftover budget and can only help on
  unseen cubes.
- **Phase-1 depth cap 12:** depths ≤ 9 cost almost nothing (the
  pruning tables kill them); the work is at depths 10–12, and that
  is where the best solutions come from. Capping lower loses moves.

- **Two-pass budget reallocation (sesi 2):** rejected on the
  measured step-curve, without implementing it. Per-cube lengths by
  total budget: 30M and 45M give 677,436 (i001/i003/i007 at 21,
  i008 at 19); 90M gives 702,366; 110M/120M give 707,227 (only
  i009 flips); 200M/400M give 716,323 (i003/i004 flip at ~20M per
  cube). A two-pass (3M/cube first pass, then 20M re-solves of the
  three cubes that improve at 20M) scores ~695,560 even with perfect
  foresight about which cubes to re-solve — the cubes left at 3M
  degrade by more than the re-solved ones gain. Equal shares win.
- **Dropping the inverse cube (sesi 2):** 682,849 (-19,517). The
  inverse frames are not a luxury: i007's 20 comes only from an
  inverse rotation, and i010's 16 comes only from an inverse
  rotation. Replacing the inverse with a round-2 re-run of the
  three axes scores the same 682,849 — the tight-cap re-runs find
  nothing with their ~1M nodes.
- **Flatter frame shares (sesi 2):** equal sixths and
  30/20/15/15/10/10 both score 700,906 (-1,460): i004 flips 20 -> 19
  but i008 degrades 18 -> 19. **Steeper still (sesi 2):** axis 0 at
  70% ties on practice (707,227) but loses 12,010 on fresh set C
  (i010 18 -> 20 — its winning inverse frame starved), so 60% is the
  sweet spot. All three were validated on two fresh random sets
  (C and D) as well as practice before adopting anything.
- **Phase-1 depth cap 13/14 (sesi 2, re-tested at 90M):** no change
  (702,366). Every axis reaches depth 12 and stops on node budget,
  so depth 13 is never attempted; the budget binds first.
- **P1_TRIED_CAP 200k/800k and P2_PER_CALL 20k/120k (sesi 2,
  re-tested at 90M):** no change (702,366). Phase-2 attempts are
  only 1–19% of the nodes — phase-1 enumeration at depth 12 is the
  bottleneck, and the caps do not bind before the budget does.

## Results

Practice set, shipped configuration (90M nodes, frame shares
60/20/10/6/2.5/1.5):

| cube | L | par | moves | points |
|------|---|-----|-------|--------|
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

Score **707,227**, all 10 answered, passed = 1. Mean length 19.0.
House baseline (two-phase 1.0.0) on the same set: 585,405
(21–23 moves) — this entry beats it by **+121,822**.

Fresh random sets, same configuration (generator rules identical to
the kit's: 16–18 moves, no cancelling neighbours): set A 802,914,
set B 743,976, set C 723,058, set D 785,384 (C and D re-run for the
sesi-2 frame shares: identical lengths to the old shares on both,
so the steeper split does not hurt unseen cubes). The practice set
is comparatively hard (four par-14 cubes); the two L=16 cubes (i002,
i004) sit at 20 moves in every configuration tried up to 150M nodes,
including the near-exhaustive one — the residual gap to par is the
two-phase method's, not the budget's.

## Limits / risks for the final set

- The final set is drawn fresh (drand round 34628412); it can be
  harder than practice. The node budget is fixed, so wall time is
  bounded by nodes × nodes/s + ~2 s table build, not by set
  difficulty — the main risk is a slower grader machine, which is
  why the budget is 90M (~7 s wall here) and not 110M/120M+ (same
  practice score, more wall risk).
- If a cube ever finds no solution in budget, an emergency pass
  (4M nodes, 30-move cap, axis 0) runs; an empty move string is
  written only if even that fails (never observed).
