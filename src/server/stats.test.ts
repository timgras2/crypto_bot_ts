import { describe, expect, it } from '@jest/globals';
import type { CompletedTrade } from '../types.js';
import { calculateStats } from './stats.js';

function makeTrade(overrides: Partial<CompletedTrade>): CompletedTrade {
  return {
    market: 'TESTUSDT',
    buyPrice: '1',
    quantity: '10',
    investedQuote: '10',
    currentPrice: '1',
    highestPrice: '1',
    trailingStopPrice: '0.9',
    stopLossPrice: '0.8',
    breakEvenArmed: false,
    profitLockArmed: false,
    scalpModeArmed: false,
    pyramidEntries: 0,
    startTime: new Date('2026-02-18T00:00:00.000Z').toISOString(),
    lastUpdate: new Date('2026-02-18T00:30:00.000Z').toISOString(),
    sellPrice: '1',
    sellTime: new Date('2026-02-18T01:00:00.000Z').toISOString(),
    profitLossPct: '0',
    profitLossQuote: '0',
    triggerReason: 'max_hold',
    durationHours: '1.0',
    ...overrides,
  };
}

describe('calculateStats', () => {
  it('calculates from valid trades only', () => {
    const stats = calculateStats([
      makeTrade({ market: 'WINUSDT', profitLossPct: '10', profitLossQuote: '1.0' }),
      makeTrade({ market: 'LOSSUSDT', profitLossPct: '-5', profitLossQuote: '-0.5' }),
    ]);

    expect(stats.totalTrades).toBe(2);
    expect(stats.profitableTrades).toBe(1);
    expect(stats.losingTrades).toBe(1);
    expect(stats.totalProfitLossUsdt).toBe('0.5000');
    expect(stats.totalProfitLossPct).toBe('2.50');
    expect(stats.bestTrade?.symbol).toBe('WINUSDT');
    expect(stats.worstTrade?.symbol).toBe('LOSSUSDT');
  });

  it('ignores trades with invalid numeric values', () => {
    const stats = calculateStats([
      makeTrade({ market: 'GOODUSDT', profitLossPct: '2.5', profitLossQuote: '0.25' }),
      makeTrade({ market: 'BADUSDT', profitLossPct: 'NaN', profitLossQuote: 'NaN' }),
    ]);

    expect(stats.totalTrades).toBe(1);
    expect(stats.profitableTrades).toBe(1);
    expect(stats.losingTrades).toBe(0);
    expect(stats.totalProfitLossUsdt).toBe('0.2500');
    expect(stats.totalProfitLossPct).toBe('2.50');
    expect(stats.bestTrade?.symbol).toBe('GOODUSDT');
  });

  it('uses weighted return for total P&L percent', () => {
    const stats = calculateStats([
      makeTrade({ market: 'BIGLOSS', investedQuote: '100', profitLossPct: '-10', profitLossQuote: '-10' }),
      makeTrade({ market: 'SMALLWIN', investedQuote: '10', profitLossPct: '50', profitLossQuote: '5' }),
    ]);

    expect(stats.totalProfitLossUsdt).toBe('-5.0000');
    expect(stats.totalProfitLossPct).toBe('-4.55');
    expect(stats.avgProfitLossPct).toBe('20.00');
  });
});
