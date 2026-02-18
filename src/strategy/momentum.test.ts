import { describe, it, expect, jest } from '@jest/globals';
import { calculateMomentumPct } from './momentum.js';
import { MexcAPI } from '../api/mexc.js';
import type { KlineData, MarketSymbol } from '../types.js';

jest.mock('../utils/logger.js', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('calculateMomentumPct', () => {
  it('returns percentage move from first open to last close', async () => {
    const klines: KlineData[] = [
      [1, '1.00', '1.10', '0.90', '1.05', '10', 2, '10', 10, '5', '5', '0'],
      [2, '1.05', '1.20', '1.00', '1.15', '20', 3, '20', 20, '10', '10', '0'],
      [3, '1.15', '1.25', '1.10', '1.30', '30', 4, '30', 30, '15', '15', '0'],
    ];

    const api = {
      getKlines: async () => klines,
    } as unknown as MexcAPI;

    const momentum = await calculateMomentumPct(api, 'TESTUSDT' as MarketSymbol, 3);
    expect(momentum?.toFixed(2)).toBe('30.00');
  });

  it('returns null when data is missing', async () => {
    const api = {
      getKlines: async () => null,
    } as unknown as MexcAPI;

    const momentum = await calculateMomentumPct(api, 'TESTUSDT' as MarketSymbol, 3);
    expect(momentum).toBeNull();
  });
});
