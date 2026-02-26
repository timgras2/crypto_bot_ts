import { describe, it, expect } from '@jest/globals';
import Decimal from 'decimal.js';
import { StrategyEngine } from './engine.js';
import type { TradingConfig, StrategyConfig, TickerResponse } from '../types.js';

const tradingConfig: TradingConfig = {
  stopLossPct: new Decimal(20),
  trailingPct: new Decimal(10),
  maxTradeAmount: new Decimal(10),
  checkInterval: 5,
  maxRetries: 3,
  retryDelay: 1,
  quoteCurrency: 'USDT',
};

const strategyConfig: StrategyConfig = {
  enableNewListingTrigger: true,
  enablePullbackTrigger: false,
  enableV4EntryModel: true,
  v4MinScore: new Decimal(65),
  v4BenchmarkSymbol: 'BTCUSDT',
  v4TrendLookbackCandles: 12,
  v4TrendMinPct: new Decimal(0.6),
  v4RelativeStrengthMinPct: new Decimal(0.2),
  v4AtrLookbackCandles: 14,
  v4AtrMinPct: new Decimal(0.25),
  v4AtrMaxPct: new Decimal(6),
  v4MaxSpreadBps: new Decimal(45),
  v4MinTopDepthMultiplier: new Decimal(1.2),
  minVolumeMultiplier: new Decimal(10),
  maxConcurrentTrades: 2,
  cooldownMinutes: 120,
  maxHoldMinutes: 240,
  maxAllowedSlippagePct: new Decimal(8),
  reducedSizeNoTickerPct: new Decimal(40),
  reducedSizeNoTickerCap: new Decimal(5),
  dynamicSizingEnabled: true,
  lowVolumeSizePct: new Decimal(50),
  mediumVolumeSizePct: new Decimal(80),
  highVolumeSizePct: new Decimal(100),
  mediumVolumeThresholdMultiplier: new Decimal(3),
  highVolumeThresholdMultiplier: new Decimal(8),
  breakEvenActivationPct: new Decimal(8),
  profitLockActivationPct: new Decimal(20),
  profitLockTrailingPct: new Decimal(6),
  aggressiveMode: true,
  momentumLookbackMinutes: 3,
  minMomentumPct: new Decimal(0.3),
  scalpActivationPct: new Decimal(35),
  scalpTrailingPct: new Decimal(2.5),
  pyramidingEnabled: true,
  maxPyramidEntries: 2,
  pyramidTriggerPct: new Decimal(18),
  pyramidSizePct: new Decimal(70),
  minSecondsBetweenPyramids: 45,
  pullbackScanMarketsPerCycle: 30,
  pullbackLookbackCandles: 20,
  pullbackMinImpulsePct: new Decimal(6),
  pullbackMinRetracePct: new Decimal(2.5),
  pullbackMaxRetracePct: new Decimal(18),
  pullbackMinBouncePct: new Decimal(0.8),
};

function tickerWithVolume(volume: string): TickerResponse {
  return {
    symbol: 'TESTUSDT',
    priceChange: '0',
    priceChangePercent: '0',
    lastPrice: '1',
    volume: '1000',
    quoteVolume: volume,
    openTime: Date.now() - 1000,
    closeTime: Date.now(),
  };
}

describe('StrategyEngine', () => {
  it('skips when at max concurrent trades', () => {
    const engine = new StrategyEngine(tradingConfig, strategyConfig);
    const decision = engine.decideEntry({
      ticker: tickerWithVolume('100000'),
      skipVolumeCheck: false,
      activeTradesCount: 2,
      onCooldown: false,
    });

    expect(decision.shouldTrade).toBe(false);
  });

  it('uses reduced size when ticker is missing', () => {
    const engine = new StrategyEngine(tradingConfig, strategyConfig);
    const decision = engine.decideEntry({
      ticker: null,
      skipVolumeCheck: false,
      activeTradesCount: 0,
      onCooldown: false,
    });

    expect(decision.shouldTrade).toBe(true);
    expect(decision.tradeAmount.toString()).toBe('4');
  });

  it('applies dynamic sizing buckets', () => {
    const engine = new StrategyEngine(tradingConfig, strategyConfig);

    const medium = engine.decideEntry({
      ticker: tickerWithVolume('350'),
      skipVolumeCheck: false,
      activeTradesCount: 0,
      onCooldown: false,
    });

    const high = engine.decideEntry({
      ticker: tickerWithVolume('900'),
      skipVolumeCheck: false,
      activeTradesCount: 0,
      onCooldown: false,
    });

    expect(medium.tradeAmount.toString()).toBe('8');
    expect(high.tradeAmount.toString()).toBe('10');
  });
});
