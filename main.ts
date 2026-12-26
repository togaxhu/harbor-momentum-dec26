// harbor-momentum-dec26 — deterministic long-only bars-replay/v1 strategy.
//
// Every 12 bars the book is rebalanced toward the five strongest symbols by
// 12-bar momentum divided by 24-bar return volatility, keeping only names
// in a mild uptrend (EMA8 above EMA24, close above EMA24 but not stretched
// more than 2% past it). Exposure scales with breadth, each name is capped
// at 25% of equity, a 2% rotating probe keeps the book alive when nothing
// qualifies, and a 6% trailing stop is checked on every bar.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const REBALANCE_EVERY = 12;
const TOP_N = 5;
const MAX_WEIGHT = 0.25;
const PROBE_WEIGHT = 0.02;
const TRAILING_STOP = 0.06;
const HISTORY_KEEP = 64;

interface Track {
  closes: number[];
  ema8: number;
  ema24: number;
  peak: number;
}

const tracks = new Map<string, Track>();
let probeCursor = 0;
let filledCount = 0;
let lastSeq = -1;

function trackFor(symbol: string): Track {
  let t = tracks.get(symbol);
  if (t === undefined) {
    t = { closes: [], ema8: 0, ema24: 0, peak: 0 };
    tracks.set(symbol, t);
  }
  return t;
}

function emaStep(prev: number, value: number, span: number): number {
  if (prev === 0) return value;
  const k = 2 / (span + 1);
  return prev + k * (value - prev);
}

/** Fold this batch's bars into the rolling history and EMA state. */
function observe(state: BarsState, batch: Batch): void {
  for (const fill of batch.fills) {
    if (fill.status === 'filled') filledCount += 1;
  }
  for (const bar of batch.bars) {
    const meta = state.symbols.get(bar.symbol);
    if (meta === undefined) continue;
    const close = Number(BigInt(bar.c)) / 10 ** meta.price_scale;
    if (!Number.isFinite(close) || close <= 0) continue;
    const t = trackFor(bar.symbol);
    t.closes.push(close);
    if (t.closes.length > HISTORY_KEEP) t.closes.shift();
    t.ema8 = emaStep(t.ema8, close, 8);
    t.ema24 = emaStep(t.ema24, close, 24);
    if (state.positions.has(bar.symbol)) {
      t.peak = Math.max(t.peak, close);
    } else {
      t.peak = close;
    }
  }
}

/** 12-bar momentum over 24-bar log-return volatility; null without history. */
function score(t: Track): number | null {
  const n = t.closes.length;
  if (n < 25) return null;
  // A single non-positive or NaN close would poison every return after it.
  for (let i = n - 25; i < n; i++) {
    const c = t.closes[i]!;
    if (!Number.isFinite(c) || c <= 0) return null;
  }
  if (!Number.isFinite(t.ema8) || !Number.isFinite(t.ema24) || t.ema24 <= 0) {
    return null;
  }
  const last = t.closes[n - 1]!;
  const momentum = last / t.closes[n - 13]! - 1;
  const returns: number[] = [];
  for (let i = n - 24; i < n; i++) {
    returns.push(Math.log(t.closes[i]! / t.closes[i - 1]!));
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((a, r) => a + (r - mean) ** 2, 0) / returns.length;
  const vol = Math.sqrt(variance);
  if (!Number.isFinite(momentum) || !Number.isFinite(vol) || vol <= 0) {
    return null;
  }
  return momentum / vol;
}

function isEligible(t: Track, s: number | null): boolean {
  if (s === null || s <= -0.5) return false;
  const close = t.closes[t.closes.length - 1]!;
  return t.ema8 > t.ema24 && close > t.ema24 && close <= 1.02 * t.ema24;
}

/** Slippage budget: modelled impact plus headroom, clamped to sane bounds. */
function slippageBps(state: BarsState, symbol: string, amount: bigint): number {
  const impact = state.impactBps(symbol, amount);
  const base = impact === null ? 300 : Number(impact) + 300;
  return Math.max(300, Math.min(3000, Math.floor(base)));
}

function positionValue(state: BarsState, symbol: string): number {
  const pos = state.positions.get(symbol);
  if (pos === undefined) return 0;
  return Number(state.value(symbol, pos.qty));
}

function sellOrder(
  state: BarsState,
  symbol: string,
  fraction: number,
): OrderInput | null {
  const pos = state.positions.get(symbol);
  if (pos === undefined || pos.qty === 0n) return null;
  const qty =
    fraction >= 1
      ? pos.qty
      : (pos.qty * BigInt(Math.floor(fraction * 1_000_000))) / 1_000_000n;
  if (qty === 0n) return null;
  const value = state.value(symbol, qty);
  if (value < BigInt(state.hello.fees.min_notional_quote_units)) return null;
  return {
    side: 'sell',
    symbol,
    qty,
    max_slippage_bps: slippageBps(state, symbol, value),
  };
}

function onBatch(state: BarsState, batch: Batch): OrderInput[] {
  if (batch.seq === lastSeq) return [];
  lastSeq = batch.seq;
  observe(state, batch);
  if (state.warmingUp || state.equity === 0n) return [];

  const equity = Number(state.equity);
  if (!Number.isFinite(equity) || equity <= 0 || state.symbols.size === 0) {
    return [];
  }
  const orders: OrderInput[] = [];
  const stopped = new Set<string>();

  // Trailing stop first, checked every bar before any rebalance logic.
  for (const symbol of [...state.positions.keys()].sort()) {
    const t = tracks.get(symbol);
    if (t === undefined || t.closes.length === 0 || t.peak <= 0) continue;
    const close = t.closes[t.closes.length - 1]!;
    if (close <= (1 - TRAILING_STOP) * t.peak) {
      const order = sellOrder(state, symbol, 1);
      if (order !== null) {
        orders.push(order);
        stopped.add(symbol);
        t.peak = close;
      }
    }
  }

  const tradableSeq = batch.seq - state.warmupBars;
  if (tradableSeq % REBALANCE_EVERY !== 0) return capOrders(state, orders);

  // Rank the eligible universe by score, symbol name breaking ties.
  const ranked: { symbol: string; s: number }[] = [];
  for (const symbol of [...state.symbols.keys()].sort()) {
    const t = tracks.get(symbol);
    if (t === undefined) continue;
    const s = score(t);
    if (isEligible(t, s)) ranked.push({ symbol, s: s! });
  }
  ranked.sort((a, b) => b.s - a.s || (a.symbol < b.symbol ? -1 : 1));

  const targets = new Map<string, number>();
  if (ranked.length === 0) {
    // Nothing qualifies: rotate a small probe through the universe so the
    // book keeps a live position instead of sitting entirely in cash.
    const universe = [...state.symbols.keys()].sort();
    const probe = universe[probeCursor % universe.length]!;
    probeCursor += 1;
    if (tracks.has(probe)) targets.set(probe, PROBE_WEIGHT);
  } else {
    const breadth = ranked.length / state.symbols.size;
    const exposure = 0.9 + 0.1 * Math.sqrt(breadth);
    const cap = Math.min(
      MAX_WEIGHT,
      state.hello.caps.max_weight_bps / 10_000,
    );
    const held = ranked.slice(
      0,
      Math.min(TOP_N, state.hello.caps.max_open_positions),
    );
    const each = Math.min(cap, exposure / held.length);
    for (const { symbol } of held) targets.set(symbol, each);
  }

  // Rebalance band: ignore dust trades under 1% of equity; the band
  // shrinks while few orders have filled so early sizing still lands.
  const band = (filledCount < 8 ? 0.002 : 0.01) * equity;
  const minNotional = Number(state.hello.fees.min_notional_quote_units);

  const buys: { symbol: string; amount: number }[] = [];
  const symbols = new Set<string>([
    ...state.positions.keys(),
    ...targets.keys(),
  ]);
  for (const symbol of [...symbols].sort()) {
    if (stopped.has(symbol)) continue;
    const want = (targets.get(symbol) ?? 0) * equity;
    const have = positionValue(state, symbol);
    const diff = want - have;
    if (Math.abs(diff) < band) continue;
    if (diff < 0) {
      const order = sellOrder(state, symbol, have > 0 ? -diff / have : 1);
      if (order !== null) orders.push(order);
    } else if (diff >= minNotional) {
      buys.push({ symbol, amount: diff });
    }
  }

  // Sell proceeds do not fund buys in the same reply, so scale buys to cash.
  let cashLeft = Number(state.cash) * 0.999;
  const buyTotal = buys.reduce((a, b) => a + b.amount, 0);
  const scale = buyTotal > cashLeft && buyTotal > 0 ? cashLeft / buyTotal : 1;
  for (const buy of buys) {
    const room = Number(state.weightRoom(buy.symbol));
    const amount = Math.floor(Math.min(buy.amount * scale, room));
    if (amount < minNotional || amount <= 0) continue;
    cashLeft -= amount;
    orders.push({
      side: 'buy',
      symbol: buy.symbol,
      notional_quote_units: BigInt(amount),
      max_slippage_bps: slippageBps(state, buy.symbol, BigInt(amount)),
    });
  }

  return capOrders(state, orders);
}

function capOrders(state: BarsState, orders: OrderInput[]): OrderInput[] {
  return orders.slice(0, state.hello.caps.max_orders_per_bar);
}

await runBars({ onBatch });
