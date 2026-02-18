import Decimal from 'decimal.js';
import { MexcAPI } from '../api/mexc.js';
import { KlineData, MarketSymbol, StrategyConfig } from '../types.js';

export interface EntryQualitySnapshot {
  trendPct: Decimal;
  benchmarkTrendPct: Decimal;
  relativeStrengthPct: Decimal;
  atrPct: Decimal;
  spreadBps: Decimal;
  topDepthQuote: Decimal;
}

export interface EntryQualityDecision {
  shouldEnter: boolean;
  score: Decimal;
  reason: string;
  snapshot?: EntryQualitySnapshot;
}

function computeReturnPct(klines: KlineData[]): Decimal | null {
  if (klines.length < 2) {
    return null;
  }
  const first = klines[0];
  const last = klines[klines.length - 1];
  if (!first || !last) {
    return null;
  }
  const firstClose = new Decimal(first[4]);
  const lastClose = new Decimal(last[4]);
  if (firstClose.lte(0)) {
    return null;
  }
  return lastClose.minus(firstClose).div(firstClose).mul(100);
}

function computeAtrPct(klines: KlineData[]): Decimal | null {
  if (klines.length < 2) {
    return null;
  }
  const ranges: Decimal[] = [];
  for (let i = 1; i < klines.length; i++) {
    const current = klines[i];
    const prev = klines[i - 1];
    if (!current || !prev) {
      continue;
    }
    const high = new Decimal(current[2]);
    const low = new Decimal(current[3]);
    const prevClose = new Decimal(prev[4]);
    if (prevClose.lte(0)) {
      continue;
    }
    const tr = Decimal.max(
      high.minus(low).abs(),
      high.minus(prevClose).abs(),
      low.minus(prevClose).abs()
    );
    ranges.push(tr.div(prevClose).mul(100));
  }
  if (ranges.length === 0) {
    return null;
  }
  return ranges.reduce((sum, r) => sum.plus(r), new Decimal(0)).div(ranges.length);
}

function computeOrderBookMetrics(orderBook: {
  bids: [string, string][];
  asks: [string, string][];
}): { spreadBps: Decimal; topDepthQuote: Decimal } | null {
  const bestBid = orderBook.bids[0];
  const bestAsk = orderBook.asks[0];
  if (!bestBid || !bestAsk) {
    return null;
  }
  const bidPrice = new Decimal(bestBid[0]);
  const askPrice = new Decimal(bestAsk[0]);
  const bidQty = new Decimal(bestBid[1]);
  const askQty = new Decimal(bestAsk[1]);
  if (bidPrice.lte(0) || askPrice.lte(0) || bidQty.lte(0) || askQty.lte(0)) {
    return null;
  }
  const mid = bidPrice.plus(askPrice).div(2);
  if (mid.lte(0)) {
    return null;
  }
  const spreadBps = askPrice.minus(bidPrice).div(mid).mul(10000);
  const topDepthQuote = bidPrice.mul(bidQty).plus(askPrice.mul(askQty));
  return { spreadBps, topDepthQuote };
}

export function scoreEntryQuality(
  snapshot: EntryQualitySnapshot,
  strategy: StrategyConfig,
  tradeAmount: Decimal
): EntryQualityDecision {
  if (snapshot.trendPct.lt(strategy.v4TrendMinPct)) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: `v4 reject: weak trend ${snapshot.trendPct.toFixed(2)}% < ${strategy.v4TrendMinPct.toString()}%`,
      snapshot,
    };
  }
  if (snapshot.relativeStrengthPct.lt(strategy.v4RelativeStrengthMinPct)) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: `v4 reject: weak relative strength ${snapshot.relativeStrengthPct.toFixed(2)}% < ${strategy.v4RelativeStrengthMinPct.toString()}%`,
      snapshot,
    };
  }
  if (snapshot.atrPct.lt(strategy.v4AtrMinPct) || snapshot.atrPct.gt(strategy.v4AtrMaxPct)) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: `v4 reject: ATR regime ${snapshot.atrPct.toFixed(2)}% outside [${strategy.v4AtrMinPct.toString()}%, ${strategy.v4AtrMaxPct.toString()}%]`,
      snapshot,
    };
  }
  if (snapshot.spreadBps.gt(strategy.v4MaxSpreadBps)) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: `v4 reject: spread ${snapshot.spreadBps.toFixed(2)} bps > ${strategy.v4MaxSpreadBps.toString()} bps`,
      snapshot,
    };
  }

  const depthMultiplier = snapshot.topDepthQuote.div(tradeAmount);
  if (depthMultiplier.lt(strategy.v4MinTopDepthMultiplier)) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: `v4 reject: top depth ${depthMultiplier.toFixed(2)}x < ${strategy.v4MinTopDepthMultiplier.toString()}x trade size`,
      snapshot,
    };
  }

  const trendScore = Decimal.min(snapshot.trendPct.div(2), new Decimal(25));
  const rsScore = Decimal.min(snapshot.relativeStrengthPct.mul(5), new Decimal(20));
  const spreadScore = Decimal.max(
    new Decimal(0),
    new Decimal(20).minus(snapshot.spreadBps.div(strategy.v4MaxSpreadBps).mul(12))
  );
  const depthScore = Decimal.min(depthMultiplier.mul(8), new Decimal(20));
  const atrCenter = strategy.v4AtrMinPct.plus(strategy.v4AtrMaxPct).div(2);
  const atrDistance = snapshot.atrPct.minus(atrCenter).abs();
  const atrWidth = strategy.v4AtrMaxPct.minus(strategy.v4AtrMinPct).div(2);
  const atrScore =
    atrWidth.gt(0)
      ? Decimal.max(new Decimal(0), new Decimal(15).minus(atrDistance.div(atrWidth).mul(15)))
      : new Decimal(0);

  const score = trendScore.plus(rsScore).plus(spreadScore).plus(depthScore).plus(atrScore);
  const shouldEnter = score.gte(strategy.v4MinScore);

  return {
    shouldEnter,
    score,
    reason: shouldEnter
      ? `v4 pass: score ${score.toFixed(2)} (trend ${snapshot.trendPct.toFixed(2)}%, rs ${snapshot.relativeStrengthPct.toFixed(2)}%, ATR ${snapshot.atrPct.toFixed(2)}%, spread ${snapshot.spreadBps.toFixed(2)}bps, depth ${(snapshot.topDepthQuote.div(tradeAmount)).toFixed(2)}x)`
      : `v4 reject: score ${score.toFixed(2)} < ${strategy.v4MinScore.toString()}`,
    snapshot,
  };
}

export async function evaluateEntryQualityModel(params: {
  api: MexcAPI;
  symbol: MarketSymbol;
  strategy: StrategyConfig;
  tradeAmount: Decimal;
}): Promise<EntryQualityDecision> {
  const { api, symbol, strategy, tradeAmount } = params;
  const [symbolTrendKlines, benchmarkTrendKlines, atrKlines, orderBook] = await Promise.all([
    api.getKlines(symbol, '15m', undefined, undefined, strategy.v4TrendLookbackCandles),
    api.getKlines(
      strategy.v4BenchmarkSymbol,
      '15m',
      undefined,
      undefined,
      strategy.v4TrendLookbackCandles
    ),
    api.getKlines(symbol, '1m', undefined, undefined, strategy.v4AtrLookbackCandles + 1),
    api.getOrderBook(symbol, 5),
  ]);

  if (!symbolTrendKlines || !benchmarkTrendKlines || !atrKlines || !orderBook) {
    return { shouldEnter: false, score: new Decimal(0), reason: 'v4 reject: missing market data' };
  }

  const trendPct = computeReturnPct(symbolTrendKlines);
  const benchmarkTrendPct = computeReturnPct(benchmarkTrendKlines);
  const atrPct = computeAtrPct(atrKlines);
  const orderBookMetrics = computeOrderBookMetrics(orderBook);

  if (!trendPct || !benchmarkTrendPct || !atrPct || !orderBookMetrics) {
    return {
      shouldEnter: false,
      score: new Decimal(0),
      reason: 'v4 reject: invalid derived market metrics',
    };
  }

  const snapshot: EntryQualitySnapshot = {
    trendPct,
    benchmarkTrendPct,
    relativeStrengthPct: trendPct.minus(benchmarkTrendPct),
    atrPct,
    spreadBps: orderBookMetrics.spreadBps,
    topDepthQuote: orderBookMetrics.topDepthQuote,
  };

  return scoreEntryQuality(snapshot, strategy, tradeAmount);
}
