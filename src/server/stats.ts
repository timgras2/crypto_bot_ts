import Decimal from 'decimal.js';
import { CompletedTrade } from '../types.js';

export interface TradingStats {
  totalTrades: number;
  profitableTrades: number;
  losingTrades: number;
  winRate: number; // Percentage
  totalProfitLossUsdt: string;
  totalProfitLossPct: string;
  avgProfitLossPct: string;
  avgDurationHours: string;
  bestTrade: {
    symbol: string;
    profitPct: string;
  } | null;
  worstTrade: {
    symbol: string;
    lossPct: string;
  } | null;
}

/**
 * Calculate statistics from completed trades
 */
export function calculateStats(completedTrades: CompletedTrade[]): TradingStats {
  if (completedTrades.length === 0) {
    return {
      totalTrades: 0,
      profitableTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalProfitLossUsdt: '0.00',
      totalProfitLossPct: '0.00',
      avgProfitLossPct: '0.00',
      avgDurationHours: '0.0',
      bestTrade: null,
      worstTrade: null,
    };
  }

  const validTrades = completedTrades.filter((trade) => {
    try {
      const profitLossQuote = new Decimal(trade.profitLossQuote);
      const profitLossPct = new Decimal(trade.profitLossPct);
      const duration = new Decimal(trade.durationHours);
      const investedQuote = new Decimal(trade.investedQuote);
      return (
        profitLossQuote.isFinite() &&
        profitLossPct.isFinite() &&
        duration.isFinite() &&
        investedQuote.isFinite() &&
        investedQuote.gt(0)
      );
    } catch {
      return false;
    }
  });

  if (validTrades.length === 0) {
    return {
      totalTrades: 0,
      profitableTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalProfitLossUsdt: '0.00',
      totalProfitLossPct: '0.00',
      avgProfitLossPct: '0.00',
      avgDurationHours: '0.0',
      bestTrade: null,
      worstTrade: null,
    };
  }

  let totalProfitLossUsdt = new Decimal(0);
  let sumProfitLossPct = new Decimal(0);
  let totalInvestedQuote = new Decimal(0);
  let totalDurationHours = new Decimal(0);
  let profitableCount = 0;
  let losingCount = 0;

  let bestTrade: { symbol: string; profitPct: Decimal } | null = null;
  let worstTrade: { symbol: string; lossPct: Decimal } | null = null;

  for (const trade of validTrades) {
    const profitLossQuote = new Decimal(trade.profitLossQuote);
    const profitLossPct = new Decimal(trade.profitLossPct);
    const investedQuote = new Decimal(trade.investedQuote);
    const duration = new Decimal(trade.durationHours);

    totalProfitLossUsdt = totalProfitLossUsdt.plus(profitLossQuote);
    sumProfitLossPct = sumProfitLossPct.plus(profitLossPct);
    totalInvestedQuote = totalInvestedQuote.plus(investedQuote);
    totalDurationHours = totalDurationHours.plus(duration);

    if (profitLossPct.gt(0)) {
      profitableCount++;
    } else {
      losingCount++;
    }

    // Track best trade
    if (!bestTrade || profitLossPct.gt(bestTrade.profitPct)) {
      bestTrade = { symbol: trade.market, profitPct: profitLossPct };
    }

    // Track worst trade
    if (!worstTrade || profitLossPct.lt(worstTrade.lossPct)) {
      worstTrade = { symbol: trade.market, lossPct: profitLossPct };
    }
  }

  const totalTrades = validTrades.length;
  const winRate = totalTrades > 0 ? (profitableCount / totalTrades) * 100 : 0;
  const avgProfitLossPct = sumProfitLossPct.div(totalTrades);
  const totalProfitLossPct = totalInvestedQuote.gt(0)
    ? totalProfitLossUsdt.div(totalInvestedQuote).mul(100)
    : new Decimal(0);
  const avgDurationHours = totalDurationHours.div(totalTrades);

  return {
    totalTrades,
    profitableTrades: profitableCount,
    losingTrades: losingCount,
    winRate: parseFloat(winRate.toFixed(2)),
    totalProfitLossUsdt: totalProfitLossUsdt.toFixed(4),
    totalProfitLossPct: totalProfitLossPct.toFixed(2),
    avgProfitLossPct: avgProfitLossPct.toFixed(2),
    avgDurationHours: avgDurationHours.toFixed(1),
    bestTrade: bestTrade
      ? {
          symbol: bestTrade.symbol,
          profitPct: bestTrade.profitPct.toFixed(2),
        }
      : null,
    worstTrade: worstTrade
      ? {
          symbol: worstTrade.symbol,
          lossPct: worstTrade.lossPct.toFixed(2),
        }
      : null,
  };
}
