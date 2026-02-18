import { describe, it, expect } from '@jest/globals';
import Decimal from 'decimal.js';
import { evaluatePullbackSignal } from './pullback.js';
import type { KlineData, StrategyConfig } from '../types.js';

const strategyConfig = {
  enableNewListingTrigger: true,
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
} satisfies StrategyConfig;

describe('evaluatePullbackSignal', () => {
  it('returns true for impulse, retrace, and bounce with confirmation', () => {
    const klines: KlineData[] = [
      [1, '1.00', '1.05', '0.99', '1.03', '100', 2, '100', 1, '50', '50', '0'],
      [2, '1.03', '1.10', '1.02', '1.08', '100', 3, '100', 1, '50', '50', '0'],
      [3, '1.08', '1.18', '1.07', '1.16', '100', 4, '100', 1, '50', '50', '0'],
      [4, '1.16', '1.22', '1.08', '1.10', '100', 5, '100', 1, '50', '50', '0'],
      [5, '1.10', '1.12', '1.06', '1.08', '100', 6, '100', 1, '50', '50', '0'],
      [6, '1.08', '1.14', '1.07', '1.11', '140', 7, '100', 1, '50', '50', '0'],
    ];

    const signal = evaluatePullbackSignal(klines, strategyConfig);
    expect(signal.shouldEnter).toBe(true);
  });

  it('returns false when retrace is too shallow', () => {
    const klines: KlineData[] = [
      [1, '1.00', '1.05', '0.99', '1.03', '100', 2, '100', 1, '50', '50', '0'],
      [2, '1.03', '1.10', '1.02', '1.08', '100', 3, '100', 1, '50', '50', '0'],
      [3, '1.08', '1.20', '1.07', '1.19', '100', 4, '100', 1, '50', '50', '0'],
      [4, '1.19', '1.22', '1.17', '1.20', '100', 5, '100', 1, '50', '50', '0'],
      [5, '1.20', '1.23', '1.18', '1.21', '100', 6, '100', 1, '50', '50', '0'],
      [6, '1.21', '1.24', '1.20', '1.22', '100', 7, '100', 1, '50', '50', '0'],
    ];

    const signal = evaluatePullbackSignal(klines, strategyConfig);
    expect(signal.shouldEnter).toBe(false);
    expect(signal.reason).toContain('retrace');
  });

  it('returns false when bounce candle volume is weak', () => {
    const klines: KlineData[] = [
      [1, '1.00', '1.05', '0.99', '1.03', '100', 2, '100', 1, '50', '50', '0'],
      [2, '1.03', '1.10', '1.02', '1.08', '100', 3, '100', 1, '50', '50', '0'],
      [3, '1.08', '1.18', '1.07', '1.16', '100', 4, '100', 1, '50', '50', '0'],
      [4, '1.16', '1.22', '1.08', '1.10', '100', 5, '100', 1, '50', '50', '0'],
      [5, '1.10', '1.12', '1.06', '1.08', '100', 6, '100', 1, '50', '50', '0'],
      [6, '1.08', '1.14', '1.07', '1.11', '100', 7, '100', 1, '50', '50', '0'],
    ];

    const signal = evaluatePullbackSignal(klines, strategyConfig);
    expect(signal.shouldEnter).toBe(false);
    expect(signal.reason).toContain('volume');
  });
});
