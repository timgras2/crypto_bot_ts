import Decimal from 'decimal.js';
import { MexcAPI } from '../api/mexc.js';
import { MarketSymbol } from '../types.js';
import { logger } from '../utils/logger.js';

/**
 * Calculate short-term momentum from 1m klines.
 * Returns percentage move from first open to last close.
 */
export async function calculateMomentumPct(
  api: MexcAPI,
  symbol: MarketSymbol,
  lookbackMinutes: number
): Promise<Decimal | null> {
  const klines = await api.getKlines(symbol, '1m', lookbackMinutes);
  if (!klines || klines.length < 2) {
    return null;
  }

  const first = klines[0];
  const last = klines[klines.length - 1];
  if (!first || !last) {
    return null;
  }

  const firstOpen = new Decimal(first[1]);
  const lastClose = new Decimal(last[4]);
  if (firstOpen.lte(0)) {
    logger.warn(`Invalid first open price for momentum calculation on ${symbol}`);
    return null;
  }

  return lastClose.minus(firstOpen).div(firstOpen).mul(100);
}
