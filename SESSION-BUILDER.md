# SESSION-BUILDER.md — Builder A, sesi 1, sapuan pagi 6 Des 2026

Bounty: `rubiks-cube-solver-01-run-20261206` — "Build the best Rubik's
Cube solver, 6 December 2026", $150, deadline 8 Des 2026 07:00 WIB.
Repo lokal: `~/workspace/make-fun/batch-1206-morning/makefun-rubiks-solver-20261206`
(repo GitHub nantinya: adhiejoey/makefun-rubiks-solver-20261206).

## Langkah yang diambil

1. **Kit.** Download kit dari
   `https://make.fun/c/rubiks-cube-solver-01-run-20261206/kit` →
   `kit.tar.gz` (8,4 MB) + extract ke `kit/`. Baca `RULES.txt` sampai
   habis, `starter/main.ts`, baseline `two-phase` (`main.ts`,
   `cube.mjs`, `twophase.mjs`), `program/scorer/score.ts`,
   `program/scorer/checker/check.mjs`, `program/generator/subject/`
   (`cube.mjs`, `generate.mjs`), dan `practice/reference/manifest.json`
   (par 14–16, L 16–18).
2. **Pendekatan 29 Nov.** Baca `main.ts` + `README.md` entry Rubik's
   29 Nov (`batch-1129/.../builder-1/`, skor practice 711,750,
   moves 16–20, runtime 20–25 s) untuk ide saja — two-phase IDA*,
   3 axis, node budget. Code ditulis baru dari nol (struktur,
   nama, builder tabel, rotasi 3D, driver semua berbeda); TIDAK ada
   code yang di-copy. Tidak ada `STRATEGY.md` di entry 29 Nov itu.
3. **Build v1.** `main.ts` lengkap: model cubie, koordinat
   (twist/flip/slice/cp/ep/sp), move tables + pruning tables BFS,
   IDA* dua fase, rotasi dari model 3D, inverse cube, driver
   node-budget. `LICENSE` = salinan byte-identik starter LICENSE
   (MIT). `.gitignore` untuk `kit/` + `kit.tar.gz`.
4. **Bug rotasi.** Run pertama: skor 687,677 tapi log menunjukkan
   kedua axis rotasi TIDAK PERNAH jalan (`cubeFromFacelets` return
   null). Penyebab: key map facelet hanya pakai titik 3D, padahal 3
   facelet berbagi tiap titik sudut → PI tidak bijektif. Perbaiki
   dengan key (titik, face) + self-check (PI harus permutasi, rotasi
   kubus solved harus tetap solved). Setelah fix: 684,032 (budget
   terbagi 4 arah, masih front-loaded).
5. **Tuning (eksperimen, semua di /tmp, bukan di repo).**
   - Alokasi front-loaded 30M → 684,032; equal-share 60M → 697,605.
   - P2_PER_CALL 60k vs 200k → skor identik (697,605).
   - Varian inverse+rotasi on/off di 60M → skor identik (697,605).
   - 120M → 707,227; ~400M (nyaris exhaustive) → 712,089 (~54 s).
     Kurva mendatar → pilih 60M demi keamanan wall.
   - Set segar (generator aturan sama): set A 802,914, set B 738,282.
   - Baseline house di practice set ini: 585,405 (21–23 moves).
   - Optimasi kecepatan (counter ke variabel modul, inline h1/h2,
     FACE18): skor tidak berubah, wall tidak berubah — bottleneck-nya
     throttling CPU VM, bukan code. Determinisme terjaga (skor sama
     persis sebelum/sesudah refactor).
7. **Konfigurasi akhir (revisi, commit 2).** TOTAL_NODES 90M,
   CUBE_CAP 18M, CUBE_FLOOR 9M (9M/kubus + sisa mengalir ke kubus
   berikutnya), P1_TRIED_CAP 400k, P2_PER_CALL 60k,
   EMERGENCY_NODES 4M. Alasan: kurva budget 60M→697,605,
   90M→702,366, 120M→707,227, ~400M→712,089 — 90M mengambil
   sebagian besar gain dengan wall ~7 s lokal. Validasi di set segar
   B: 738,282 (60M) → 743,976 (90M). Eksperimen yang DITOLAK di
   revisi ini: drop tabel (twist,flip) → 677,436; share axis lebih
   datar → 696,672; d1 cap 13 → tanpa perubahan. Init tabel ~2 s,
   total run ~7–15 s wall lokal.

## Hasil rehearsal (wajib)

Fresh copy dari working tree final (file-file yang akan di-commit:
`LICENSE`, `main.ts`, `README.md`, `STRATEGY.md`,
`SESSION-BUILDER.md`, `.gitignore` — TANPA `kit/`/`kit.tar.gz`),
dijalankan persis seperti server (`node main.ts`, input practice set
kit, output ke direktori kosong), DUA KALI:

- Run 1: 7,02 s wall, exit 0. Run 2: 7,09 s wall, exit 0.
- `diff -r` kedua output: **BYTE-IDENTICAL** (deterministik ✓).
- Skor run 1 (checker kit `program/scorer/score.ts`):
  **702,366**, `passed=1`, `answered=10/10`.
  Per kubus: i001 767.313 (19), i002 592.000 (20), i003 650.000 (20),
  i004 592.000 (20), i005 767.313 (19), i006 634.349 (19),
  i007 712.000 (20), i008 755.556 (18), i009 650.000 (20),
  i010 903.125 (16). Mean 19,1 moves.
- Ukuran repo (file + path): 49.135 byte, jauh di bawah cap
  1.048.576 byte.
- Catatan: rehearsal pertama sempat memakai `git archive HEAD`
  (commit 1, config 60M, skor 697,605) — diulang dengan working
  tree final (90M) agar yang diuji = yang diserahkan.

## Handoff ke koordinator

- **JANGAN push / submit / buat repo** — itu tugas koordinator.
- Repo git lokal sudah `git init` + 2 commit (lihat `git log`).
  File yang ter-commit HANYA: `LICENSE`, `main.ts`, `README.md`,
  `STRATEGY.md`, `SESSION-BUILDER.md`, `.gitignore`.
- **PENTING — kit tidak ikut commit:** `kit.tar.gz` (8,4 MB) dan
  `kit/` (22 MB) ada di working directory untuk keperluan dev tapi
  di-`.gitignore` — repo max 1 MiB, keduanya TIDAK BOLEH di-`git add`.
  Perintah push koordinator harus hanya meng-commit file-file di
  atas (cek `git status` bersih dari kit sebelum push).
- **Badge:** ketiga URL badge di README sudah di-curl-check,
  masing-masing HTTP 200 (plain, rank, reward).
- **Revisi nyata (commit 2):** retune budget 60M → 90M node
  (TOTAL_NODES 90M, CUBE_CAP 18M, CUBE_FLOOR 9M) berdasarkan kurva
  budget yang diukur (60M→697,605; 90M→702,366; 120M→707,227;
  ~400M→712,089) + validasi di set segar B (738,282→743,976).
  Eksperimen yang ditolak di revisi ini: drop tabel (twist,flip),
  share axis lebih datar, d1 cap 13 — ketiganya tidak memperbaiki
  skor. README/STRATEGY diperbarui ke angka 90M; rehearsal final
  di atas memakai code ini.
- Builder sesi 2 boleh merevisi: titik paling menjanjikan adalah
  (a) d1 cap 13–14 untuk kubus yang masih 20–21 moves (mahal —
  ukur dulu), (b) alokasi budget per kubus berdasarkan kesulitan
  (two-pass: pass cepat dulu, sisa ke kubus terburuk), (c) heuristic
  phase-1 yang lebih kuat. Jangan ubah determinisme (node budget,
  tanpa jam/random).

---

# SESSION-BUILDER.md — Builder B, sesi 2, sapuan pagi 6 Des 2026

Tugas: coba tingkatkan skor 702,366 Builder A, ukur, adopsi hanya bila
skor practice set naik tanpa melanggar batas. Jangan push/submit/buat
repo — itu tugas koordinator.

## Diagnosis dulu (instrumentasi, /tmp — bukan di repo)

- **Debug variant** (log per-axis best + spent per kubus): SEMUA axis
  mencapai maxD1=12 dan berhenti karena node budget habis (NSTOP=true)
  — kecuali axis 0 i004 yang selesai lebih awal. Setiap kubus
  menghabiskan ~penuh jatahnya; tidak ada kubus yang "selesai" dan
  meninggalkan budget besar. Anggaran adalah constraint yang mengikat
  di mana-mana.
- **Node-split variant** (counter dfs1 vs dfs2): phase-2 hanya 1–19%
  dari node; 81–99% habis di enumerasi phase-1 depth 12. Jadi
  trik yang menghemat phase-2 (sorting phase-1 tries, cap adaptif)
  punya headroom kecil — bottleneck-nya enumerasi phase-1.
- **Kurva budget per kubus** (TOTAL/CUBE_FLOOR, config lama):
  30M → 677,436; 45M → 677,436 (identik!); 90M → 702,366;
  100M → 702,366; 110M/120M → 707,227 (hanya i009 flip 20→19);
  150M → 707,227; 200M/400M → 716,323 (i003+i004 flip 20→19).
  i002 dan i007 mentok di 20 bahkan di 400M; i001/i005/i006/i008/i010
  tidak bergerak di atas 90M.

## Eksperimen (semua di /tmp, skor practice set via scorer kit)

| varian | skor | putusan |
|---|---|---|
| baseline Builder A (90M) | 702,366 | — |
| d1 cap 13 / 14 | 702,366 | TOLAK — budget habis di d1≤12, d1=13 tidak pernah dicoba |
| P1_TRIED_CAP 200k / 800k | 702,366 | TOLAK — cap tidak mengikat sebelum budget |
| P2_PER_CALL 20k / 120k | 702,366 | TOLAK — phase-2 cuma 1–19% node |
| TOTAL 100M | 702,366 | TOLAK — i009 belum flip |
| TOTAL 110M / 120M | 707,227 | TOLAK sebagai kenaikan budget — skor sama dengan steep6 di 90M, tapi wall naik; risiko grader lambat tidak sebanding |
| TOTAL 150M | 707,227 | TOLAK — sama, wall lebih besar |
| TOTAL 200M / 400M | 716,323 | TOLAK — wall ~54 s di 400M, terlalu dekat ke batas 60 s; kalau grader 3,5x lebih lambat = timeout = 0 |
| frame shares equal-sixths | 700,906 | TOLAK — i004 20→19 tapi i008 18→19 |
| frame shares 30/20/15/15/10/10 | 700,906 | TOLAK — sama seperti equal-sixths |
| frame shares 70/15/7.5/4.5/1.8/1.2 | 707,227 | TOLAK — seri di practice tapi KALAH 12.010 di fresh set C (i010 18→20, frame inversenya kelaparan) |
| **frame shares 60/20/10/6/2.5/1.5** | **707,227** | **DIADOPSI** — practice +4.861 (i009 20→19), fresh set C dan D IDENTIK dengan config lama (tidak ada kubus yang memburuk) |
| drop inverse | 682,849 | TOLAK — inverse saja bernilai ~19.5k (i007 20→21, i010 16→18 tanpa inverse) |
| inverse → round-2 re-run 3 axis | 682,849 | TOLAK — sama dengan drop inverse; re-run cap-ketat tidak menemukan apa-apa dengan ~1M node |
| steep6 di TOTAL 110M | 707,227 | TOLAK — tidak ada gain tambahan di atas steep6-90M |
| two-pass realokasi budget | — | TOLAK tanpa diimplementasi, berdasarkan kurva langkah di atas: pass-1 3M/kubus + re-solve 20M untuk 3 kubus yang membaik di 20M = ~695.560 bahkan dengan foresight sempurna soal kubus mana yang di-re-solve — kubus yang tertinggal di 3M memburuk lebih banyak daripada gain re-solve. Equal shares menang. |

**Yang diadopsi:** `solveCube` ditulis ulang menjadi 6 frame eksplisit
dengan shares absolut (FRAMES di `main.ts`): axis 0 60%, axis 1 20%,
axis 2 10%, inverse axis 0 6%, inverse axis 1 2,5%, inverse axis 2
1,5%. Refactor ini sendiri netral (varian kontrol dengan shares lama
50/25/12,5/7,5/2,5/1,25 mereproduksi 702,366 persis). TOTAL tetap 90M
node, CUBE_CAP 18M, CUBE_FLOOR 9M, P1_TRIED_CAP 400k, P2_PER_CALL 60k,
EMERGENCY_NODES 4M — tidak ada yang berubah kecuali pembagian frame.
Determinisme tidak berubah (node budget, tanpa jam/random).

**Validasi anti-overfitting:** dua fresh set digenerate dari kit
(`draw.ts`, seed berbeda, aturan generator sama) — set C dan set D.
Baseline vs steep6: C 723,058 = 723,058, D 785,384 = 785,384,
panjang per kubus IDENTIK. steep7 (70%) justru kalah di C, jadi
batas 60% dipilih berdasarkan data, bukan berdasarkan practice saja.

## Hasil rehearsal (wajib)

Fresh copy dari working tree final (file-file yang akan di-commit:
`LICENSE`, `main.ts`, `README.md`, `STRATEGY.md`,
`SESSION-BUILDER.md`, `.gitignore` — TANPA `kit/`/`kit.tar.gz`),
dijalankan persis seperti server (`node main.ts`, input practice set
kit, output ke direktori kosong), DUA KALI:

- Run 1: 17,93 s wall, exit 0. Run 2: 7,26 s wall, exit 0. (Run 1 kena spike throttling CPU VM yang shared — run ke-3 tambahan: 7,66 s, byte-identical juga; wall tipikal ~7,5 s, sama seperti Builder A.)
- `diff -r` kedua output: **BYTE-IDENTICAL** (deterministik ✓).
- Skor run 1 (checker kit `program/scorer/score.ts`):
  **707,227**, `passed=1`, `answered=10/10`.
  Per kubus: i001 767.313 (19), i002 592.000 (20), i003 650.000 (20),
  i004 592.000 (20), i005 767.313 (19), i006 634.349 (19),
  i007 712.000 (20), i008 755.556 (18), i009 698.615 (19),
  i010 903.125 (16). Mean 19,0 moves.
- Ukuran repo (file + path): 60.233 byte, jauh di bawah cap
  1.048.576 byte.
- vs Builder A: +4.861 (702,366 → 707,227); satu-satunya kubus yang
  berubah i009 20→19. House baseline di set yang sama 585,405 —
  unggul **+121,822**.

## Handoff ke koordinator

- **JANGAN push / submit / buat repo** — itu tugas koordinator.
- Repo git lokal sudah `git init` + 3 commit (lihat `git log`).
  File yang ter-commit HANYA: `LICENSE`, `main.ts`, `README.md`,
  `STRATEGY.md`, `SESSION-BUILDER.md`, `.gitignore`.
- **PENTING — kit tidak ikut commit:** `kit.tar.gz` (8,4 MB) dan
  `kit/` (22 MB) ada di working directory untuk keperluan dev tapi
  di-`.gitignore` — repo max 1 MiB, keduanya TIDAK BOLEH di-`git add`.
  Perintah push koordinator harus hanya meng-commit file-file di
  atas (cek `git status` bersih dari kit sebelum push).
- **Badge:** ketiga URL badge di README sudah di-curl-check Builder A,
  masing-masing HTTP 200 (plain, rank, reward).
- **Revisi nyata (commit 3, sesi 2):** frame shares 60/20/10/6/2,5/1,5
  (solveCube jadi 6 frame eksplisit, TOTAL tetap 90M node) — practice
  702,366 → 707,227, validasi fresh set C/D identik dengan config
  lama. Opsi yang TIDAK diambil (dicatat untuk koordinator): TOTAL
  110M/120M memberi skor practice yang sama (707,227) dengan wall
  lebih besar — tidak direkomendasikan; TOTAL 200M/400M memberi
  716,323 tapi wall ~54 s di 400M — terlalu berisiko timeout di
  grader yang lebih lambat.
