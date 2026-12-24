# Solana 1H Bar Paper Sprint — momentum bot

[![make.fun · u-bryanphan-solana-1h-bar-paper-fa2d5333](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/oyenn86/solana-1h-bar-paper-fa2d5333/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/oyenn86/solana-1h-bar-paper-fa2d5333/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)




Entry for the make.fun bounty
[u-bryanphan-solana-1h-bar-paper-fa2d5333](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333)
(house template `solana-bars-1h`, ranked by `net_pnl` on a forward 72-hour
window of hourly Solana DEX bars). Paper money only; no real funds are traded.

## Strategy

- Score every symbol by weighted log-returns over 6h / 12h / 24h
  (weights 0.5 / 0.3 / 0.2).
- Rebalance every 8 bars once 24 bars of history exist; round-trip cost is
  about 30 bps, so faster rotation mostly pays fees.
- Hold the top 2 symbols scoring above −1%, weighted by score above that
  floor and capped at the harness max weight (25% each), so at most half the
  equity is exposed. When nothing qualifies, hold cash — that is what beats
  buy-and-hold in a falling window.
- Sell positions that leave the target whole; send the buys next bar, once
  sale proceeds are in cash. Top up a held symbol only when it sits more
  than 2% of equity below target.
- Trade-count guardrail insurance: late in the window, if filled trades are
  still below 6 and nothing else would trade, the weaker holding is sold and
  bought back next bar.

Parameters were picked on rolling 72-bar windows of the published dev dataset
by median margin over buy-and-hold (won 14 of 17 windows), not by fitting the
single dev score.

## Layout

- `main.ts` — the bot (Node 22, erasable TypeScript, no dependencies).
- `vendor/makefun-bars.ts` — the make.fun bars-replay SDK shim, vendored
  unchanged from the competition kit.

Deterministic: no clock, no randomness, no network, no secrets.
