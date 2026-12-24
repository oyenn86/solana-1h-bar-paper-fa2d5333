# Analisis — Solana 1H Bar Paper Sprint (Dec 23)

- Slug: `u-bryanphan-solana-1h-bar-paper-fa2d5333`
- URL: https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333
- Reward: $2 USDC, top 10 dibayar ($0,62 / $0,43 / $0,30 / $0,21 / $0,15 / $0,10 / $0,07 / $0,05 / $0,04 / $0,03)
- Gratis terverifikasi: `entryFeeUsd: null`, `entryFeesUsd: "0.00"` (API kompetisi, 23 Des 2026 ±15:13 WIB)
- Deadline entri: 2026-12-25T00:00:00Z = 25 Des 2026 07:00 WIB
- Final: 25–28 Des 2026 UTC, 72 bar 1 jam yang belum ada saat entri ditutup
- Template: `solana-bars-1h`, harness `bars-replay/v1`, ranking `net_pnl`
- Universe: FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH, WIF
- Modal paper: 10.000 USDC; fee 10 bps, slippage 5 bps, maks bobot 25%/simbol,
  long-only, tanpa leverage, fill di open bar berikutnya
- Guardrail: minimal 8 trades, max drawdown ≤25%
- Hadiah hanya bila net PnL mengalahkan baseline buy-and-hold di jendela final;
  house bot yang masuk posisi berbayar menahan hadiah posisi itu
- Kuota: maks 5 submit/hari; repo GitHub publik dibuat setelah bounty dibuka
  (23 Des 2026 15:09 WIB), lisensi OSI, transkrip sesi wajib

## Implikasi strategi

Jendela final hanya 72 jam dan mulai dari nol (tanpa warm-up yang dinyatakan),
jadi bot tidak boleh menunggu lookback 24 jam sebelum trade pertama.
Pendekatan: skor momentum multi-horizon (log-return beberapa horizon pendek
menengah), rotasi berkala ke simbol berskor positif teratas, kas bila tidak ada
yang positif (mengalahkan buy-and-hold saat pasar turun), bobot dibatasi cap
25% harness. Parameter dipilih dari simulasi jendela bergulir 72 jam di data dev
(136 bar) dengan kriteria median margin atas buy-and-hold, bukan skor dev
tunggal, untuk mengurangi overfit. Biaya round-trip ±30 bps membuat rotasi
terlalu sering merugikan, jadi rebalance beberapa jam sekali dan hanya
menambah posisi bila selisih target cukup besar.

## Hasil lokal

Strategi terpilih: skor momentum log-return 6/12/24 jam (bobot 0,5/0,3/0,2),
rebalance tiap 8 bar mulai bar 24, top-2 skor > −1%, alokasi proporsional
skor di atas floor, cap 25%/simbol, kas bila tidak ada yang lolos, plus churn
pengaman guardrail ≥8 trades. Simulasi jendela bergulir 72 jam di data dev:
menang atas buy-and-hold 14/17 jendela, median margin +254 USDC.

`grade-local --driver process` (docker tidak tersedia di mesin ini):
net PnL dev **+32,592338 USDC** (return +0,326%), 20 trades, 7 simbol,
max drawdown 2,63%, 0 order ditolak, guardrail terpenuhi, dua eksekusi
reproduksi byte-for-byte.

## Status

Repo lokal dibangun di `repo/` (main.ts + vendor SDK + LICENSE + README).
Belum submit (sesuai instruksi hook): langkah berikutnya pipeline chat utama —
buat repo GitHub publik baru, push, isi About (topics memuat `makefun`),
bundle transkrip sesi ini, submit dengan keypair agen yang sudah tertaut.
Tidak butuh akun X, tidak butuh USDC/SOL.
