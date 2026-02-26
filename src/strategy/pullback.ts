import Decimal from 'decimal.js';
import { KlineData, StrategyConfig } from '../types.js';

export interface PullbackSignal {
  shouldEnter: boolean;
  reason: string;
}

export function evaluatePullbackSignal(
  klines: KlineData[] | null,
  strategy: StrategyConfig
): PullbackSignal {
  if (!klines || klines.length < 6) {
    return { shouldEnter: false, reason: 'insufficient candle data' };
  }

  const last = klines[klines.length - 1];
  const prev = klines[klines.length - 2];
  if (!last || !prev) {
    return { shouldEnter: false, reason: 'missing last candles' };
  }

  const firstOpen = new Decimal(klines[0]?.[1] ?? '0');
  if (firstOpen.lte(0)) {
    return { shouldEnter: false, reason: 'invalid first open' };
  }

  let peakHigh = new Decimal(0);
  let peakIndex = -1;
  for (let i = 0; i < klines.length - 1; i++) {
    const kline = klines[i];
    if (!kline) {
      continue;
    }
    const high = new Decimal(kline[2]);
    if (high.gt(peakHigh)) {
      peakHigh = high;
      peakIndex = i;
    }
  }

  if (peakIndex < 1) {
    return { shouldEnter: false, reason: 'no meaningful peak found' };
  }

  let postPeakLow = peakHigh;
  for (let i = peakIndex + 1; i < klines.length; i++) {
    const kline = klines[i];
    if (!kline) {
      continue;
    }
    const low = new Decimal(kline[3]);
    if (low.lt(postPeakLow)) {
      postPeakLow = low;
    }
  }

  const lastClose = new Decimal(last[4]);
  const lastOpen = new Decimal(last[1]);
  const prevClose = new Decimal(prev[4]);
  if (lastClose.lte(0) || lastOpen.lte(0) || prevClose.lte(0) || postPeakLow.lte(0)) {
    return { shouldEnter: false, reason: 'invalid recent prices' };
  }

  const impulsePct = peakHigh.minus(firstOpen).div(firstOpen).mul(100);
  const retracePct = peakHigh.minus(lastClose).div(peakHigh).mul(100);
  const bouncePct = lastClose.minus(postPeakLow).div(postPeakLow).mul(100);

  if (impulsePct.lt(strategy.pullbackMinImpulsePct)) {
    return {
      shouldEnter: false,
      reason: `impulse too weak (${impulsePct.toFixed(2)}%)`,
    };
  }

  if (
    retracePct.lt(strategy.pullbackMinRetracePct) ||
    retracePct.gt(strategy.pullbackMaxRetracePct)
  ) {
    return {
      shouldEnter: false,
      reason: `retrace out of range (${retracePct.toFixed(2)}%)`,
    };
  }

  if (bouncePct.lt(strategy.pullbackMinBouncePct)) {
    return {
      shouldEnter: false,
      reason: `bounce too weak (${bouncePct.toFixed(2)}%)`,
    };
  }

  if (!lastClose.gt(prevClose)) {
    return { shouldEnter: false, reason: 'no candle confirmation' };
  }

  // Require a bullish confirmation candle body to avoid weak dead-cat bounces.
  if (!lastClose.gt(lastOpen)) {
    return { shouldEnter: false, reason: 'last candle not bullish' };
  }

  // Require last close above short-term mean to avoid entries below local trend.
  const closes = klines.slice(-5).map((k) => new Decimal(k[4]));
  const sma5 = closes.reduce((sum, c) => sum.plus(c), new Decimal(0)).div(closes.length);
  if (lastClose.lte(sma5)) {
    return { shouldEnter: false, reason: 'below short-term trend mean' };
  }

  // Require bounce participation: last candle volume should be >= 1.1x average of prior 4 candles.
  const lastVolume = new Decimal(last[5]);
  const priorVolumes = klines.slice(-5, -1).map((k) => new Decimal(k[5]));
  const priorAvgVolume = priorVolumes
    .reduce((sum, v) => sum.plus(v), new Decimal(0))
    .div(priorVolumes.length);
  if (priorAvgVolume.gt(0) && lastVolume.lt(priorAvgVolume.mul(1.1))) {
    return { shouldEnter: false, reason: 'bounce volume too weak' };
  }

  return {
    shouldEnter: true,
    reason: `pullback trigger: impulse ${impulsePct.toFixed(2)}%, retrace ${retracePct.toFixed(2)}%, bounce ${bouncePct.toFixed(2)}%`,
  };
}
