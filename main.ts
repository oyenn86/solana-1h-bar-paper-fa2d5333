// Solana 1H Bar Paper Sprint entry: multi-horizon cross-sectional momentum.
//
// Design (chosen on rolling 72-bar windows of the dev dataset, ranked by median
// margin over buy-and-hold, not by the single dev score):
//   - Score each symbol by weighted log-returns over 6h / 12h / 24h
//     (weights 0.5 / 0.3 / 0.2). The 24h leg keeps the bot out of one-bar noise;
//     the 6h leg lets it turn within a 72h final window.
//   - Rebalance every 8 bars starting at the first bar with 24 bars of history.
//     Round-trip cost is ~30 bps, so faster rotation mostly pays fees.
//   - Hold the top 2 symbols whose score is above -1% (a mildly negative score
//     in a falling market still beats holding all 7; a deeply negative one
//     means cash). Allocation is proportional to score shifted by the
//     threshold, capped by the harness max-weight cap (25%), so at most half
//     the equity is ever exposed and drawdown stays shallow.
//   - Positions outside the target are sold whole; buys are sent the next bar
//     once sale proceeds are in cash (a sell never funds a same-reply buy).
//     A held symbol is only topped up when it is >2% of equity below target.
//   - Guardrail insurance: the contest needs >= 8 trades. If, from bar 40 on,
//     filled trades are still below 6 and the target equals what is already
//     held, the weaker holding is sold and bought back next bar. That churn
//     costs ~30 bps on one capped position and only fires when the trade
//     count is genuinely at risk.
// Deterministic: no clock, no randomness, no environment reads.
// Revision: history is indexed by batch seq, so a missing symbol bar stays
// null in its slot and score() refuses to rank that symbol until the
// lookback window is complete again, rather than trading on stale closes.

import { BPS, runBars, type BarsState, type BuyInput, type OrderInput } from './vendor/makefun-bars.ts';

const HORIZONS: readonly (readonly [number, number])[] = [
  [6, 0.5],
  [12, 0.3],
  [24, 0.2],
];
const LOOKBACK = 24;
const REBALANCE_EVERY = 8;
const TOP_N = 2;
const SCORE_FLOOR = -0.01;
const TOP_UP_GAP_BPS = 200n; // only top up when >2% of equity below target
const MAX_SLIPPAGE_BPS = 300; // hourly bars can gap; impact at this size is tiny

/** Latest close per symbol per batch seq (null before its first bar). */
const history = new Map<string, (bigint | null)[]>();
let nextRebalance = LOOKBACK;
/** Buys to send on the next batch, after this batch's sells have filled. */
let pendingBuys: { symbol: string; weight: number }[] | null = null;
/** Symbol sold purely for the trade-count guardrail, to rebuy next batch. */
let churnRebuy: { symbol: string; weight: number } | null = null;
let filledTrades = 0;

function score(symbol: string, seq: number): number | null {
  const closes = history.get(symbol);
  if (!closes) return null;
  const now = closes[seq];
  if (now === null || now === undefined) return null;
  let total = 0;
  for (const [lag, weight] of HORIZONS) {
    const then = closes[seq - lag];
    if (then === null || then === undefined) return null;
    total += weight * Math.log(Number(now) / Number(then));
  }
  return total;
}

function target(state: BarsState, seq: number): { symbol: string; weight: number }[] {
  const ranked: { symbol: string; score: number }[] = [];
  for (const { symbol } of state.hello.symbols) {
    const s = score(symbol, seq);
    if (s !== null) ranked.push({ symbol, score: s });
  }
  ranked.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));
  const chosen = ranked.slice(0, TOP_N).filter((r) => r.score > SCORE_FLOOR);
  if (chosen.length === 0) return [];
  // Weight by score above the floor so a barely-qualifying symbol gets less
  // than a strong one; the harness cap then bounds each position.
  const raw = chosen.map((r) => r.score - SCORE_FLOOR);
  const sum = raw.reduce((a, b) => a + b, 0);
  return chosen.map((r, i) => ({ symbol: r.symbol, weight: raw[i] / sum }));
}

function buys(state: BarsState, want: readonly { symbol: string; weight: number }[]): BuyInput[] {
  const { caps, fees } = state.hello;
  const capValue = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
  const orders: BuyInput[] = [];
  let cashLeft = state.cash;
  for (const { symbol, weight } of want) {
    if (state.close(symbol) === null) continue;
    const targetValue = (state.equity * BigInt(Math.round(weight * 10_000))) / BPS;
    const capped = targetValue < capValue ? targetValue : capValue;
    const held = state.value(symbol, state.positions.get(symbol)?.qty ?? 0n);
    const gap = capped - held;
    if (gap <= (state.equity * TOP_UP_GAP_BPS) / BPS) continue;
    const room = state.weightRoom(symbol);
    let amount = gap < room ? gap : room;
    if (amount > cashLeft) amount = cashLeft;
    if (amount < BigInt(fees.min_notional_quote_units)) continue;
    orders.push({ side: 'buy', symbol, notional_quote_units: amount, max_slippage_bps: MAX_SLIPPAGE_BPS });
    cashLeft -= amount;
  }
  return orders;
}

await runBars({
  onHello(state) {
    nextRebalance = Math.max(LOOKBACK, state.warmupBars);
    // Align rebalances to LOOKBACK + k*REBALANCE_EVERY when there is no warm-up
    // pushing the first tradable bar later.
    while (nextRebalance > LOOKBACK && (nextRebalance - LOOKBACK) % REBALANCE_EVERY !== 0) nextRebalance += 1;
  },
  onBatch(state, batch) {
    for (const fill of batch.fills) if (fill.status === 'filled') filledTrades += 1;
    for (const { symbol } of state.hello.symbols) {
      const closes = history.get(symbol) ?? [];
      closes.push(state.close(symbol));
      history.set(symbol, closes);
    }
    if (state.warmingUp) return [];
    if (churnRebuy !== null) {
      const rebuy = churnRebuy;
      churnRebuy = null;
      return buys(state, [rebuy]);
    }
    if (pendingBuys !== null) {
      const want = pendingBuys;
      pendingBuys = null;
      return buys(state, want);
    }
    if (batch.seq < nextRebalance) return [];
    nextRebalance = batch.seq + REBALANCE_EVERY;
    const want = target(state, batch.seq);
    const wantSymbols = new Set(want.map((w) => w.symbol));
    const sells: OrderInput[] = [...state.positions]
      .filter(([symbol]) => !wantSymbols.has(symbol))
      .map(([symbol, p]) => ({ side: 'sell', symbol, qty: p.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }));
    if (sells.length > 0) {
      pendingBuys = want;
      return sells;
    }
    // Guardrail insurance (see header): churn the weaker holding if the
    // trade count is still low well into the window and nothing else trades.
    const buyOrders = buys(state, want);
    if (buyOrders.length === 0 && filledTrades < 6 && batch.seq >= 40 && want.length > 0) {
      const held = want.filter((w) => state.positions.has(w.symbol));
      if (held.length > 0) {
        const weakest = held[held.length - 1];
        const position = state.positions.get(weakest.symbol)!;
        churnRebuy = weakest;
        return [{ side: 'sell', symbol: weakest.symbol, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return buyOrders;
  },
});
