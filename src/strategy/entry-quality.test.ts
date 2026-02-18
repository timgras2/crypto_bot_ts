import { describe, expect, it } from '@jest/globals';
import Decimal from 'decimal.js';
import { scoreEntryQuality, type EntryQualitySnapshot } from './entry-quality.js';
import type { StrategyConfig } from '../types.js';

const strategy: StrategyConfig = {
  enableNewListingTrigger: false,
  enablePullbackTrigger: true,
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
  maxConcurrentTrades: 3,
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

function snapshot(overrides: Partial<EntryQualitySnapshot> = {}): EntryQualitySnapshot {
  return {
    trendPct: new Decimal(5.5),
    benchmarkTrendPct: new Decimal(1.2),
    relativeStrengthPct: new Decimal(4.3),
    atrPct: new Decimal(2.2),
    spreadBps: new Decimal(6),
    topDepthQuote: new Decimal(80),
    ...overrides,
  };
}

describe('scoreEntryQuality', () => {
  it('passes strong setup with score above threshold', () => {
    const decision = scoreEntryQuality(snapshot(), strategy, new Decimal(10));
    expect(decision.shouldEnter).toBe(true);
    expect(decision.score.gte(strategy.v4MinScore)).toBe(true);
  });

  it('rejects weak relative strength', () => {
    const decision = scoreEntryQuality(
      snapshot({ relativeStrengthPct: new Decimal(0.05), benchmarkTrendPct: new Decimal(2) }),
      strategy,
      new Decimal(10)
    );
    expect(decision.shouldEnter).toBe(false);
    expect(decision.reason).toContain('relative strength');
  });

  it('rejects high spread', () => {
    const decision = scoreEntryQuality(
      snapshot({ spreadBps: new Decimal(80) }),
      strategy,
      new Decimal(10)
    );
    expect(decision.shouldEnter).toBe(false);
    expect(decision.reason).toContain('spread');
  });
});
