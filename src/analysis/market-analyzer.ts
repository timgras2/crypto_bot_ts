import { MexcAPI } from '../api/mexc.js';
import { KlineData, KlineInterval, ParsedKline } from '../types.js';
import { logger } from '../utils/logger.js';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface AnalysisConfig {
  symbols: string[];
  interval: KlineInterval;
  startTime?: number | undefined;
  endTime?: number | undefined;
  limit?: number | undefined;
  outputDir?: string | undefined;
}

export interface MarketAnalysisResult {
  symbol: string;
  interval: KlineInterval;
  klines: ParsedKline[];
  stats: {
    totalCandles: number;
    firstCandle: Date;
    lastCandle: Date;
    highestPrice: string;
    lowestPrice: string;
    totalVolume: string;
    avgVolume: string;
  };
}

/**
 * Market data analyzer for studying price action of new listings
 */
export class MarketAnalyzer {
  constructor(private api: MexcAPI) {}

  /**
   * Parse raw kline data into structured format
   */
  private parseKline(kline: KlineData): ParsedKline {
    return {
      openTime: new Date(kline[0]),
      open: kline[1],
      high: kline[2],
      low: kline[3],
      close: kline[4],
      volume: kline[5],
      closeTime: new Date(kline[6]),
      quoteVolume: kline[7],
      trades: kline[8],
      takerBuyBaseVolume: kline[9],
      takerBuyQuoteVolume: kline[10],
    };
  }

  /**
   * Calculate statistics for a set of klines
   */
  private calculateStats(klines: ParsedKline[]): MarketAnalysisResult['stats'] {
    if (klines.length === 0) {
      throw new Error('Cannot calculate stats for empty klines array');
    }

    const firstKline = klines[0];
    const lastKline = klines[klines.length - 1];

    if (!firstKline || !lastKline) {
      throw new Error('First or last kline is undefined');
    }

    let highestPrice = parseFloat(firstKline.high);
    let lowestPrice = parseFloat(firstKline.low);
    let totalVolume = 0;

    for (const kline of klines) {
      const high = parseFloat(kline.high);
      const low = parseFloat(kline.low);
      const volume = parseFloat(kline.volume);

      if (high > highestPrice) highestPrice = high;
      if (low < lowestPrice) lowestPrice = low;
      totalVolume += volume;
    }

    return {
      totalCandles: klines.length,
      firstCandle: firstKline.openTime,
      lastCandle: lastKline.closeTime,
      highestPrice: highestPrice.toString(),
      lowestPrice: lowestPrice.toString(),
      totalVolume: totalVolume.toString(),
      avgVolume: (totalVolume / klines.length).toString(),
    };
  }

  /**
   * Fetch and analyze market data for a single symbol
   */
  async analyzeSymbol(
    symbol: string,
    interval: KlineInterval,
    startTime?: number,
    endTime?: number,
    limit = 500
  ): Promise<MarketAnalysisResult | null> {
    logger.info(`Fetching kline data for ${symbol} (${interval})...`);

    const klineData = await this.api.getKlines(symbol, interval, startTime, endTime, limit);

    if (!klineData || klineData.length === 0) {
      logger.error(`Failed to fetch kline data for ${symbol}`);
      return null;
    }

    const parsedKlines = klineData.map((k) => this.parseKline(k));
    const stats = this.calculateStats(parsedKlines);

    logger.info(
      `Fetched ${parsedKlines.length} candles for ${symbol} (${stats.firstCandle.toISOString()} to ${stats.lastCandle.toISOString()})`
    );

    return {
      symbol,
      interval,
      klines: parsedKlines,
      stats,
    };
  }

  /**
   * Analyze multiple symbols and export results
   */
  async analyzeMarkets(config: AnalysisConfig): Promise<MarketAnalysisResult[]> {
    const results: MarketAnalysisResult[] = [];

    for (const symbol of config.symbols) {
      const result = await this.analyzeSymbol(
        symbol,
        config.interval,
        config.startTime,
        config.endTime,
        config.limit
      );

      if (result) {
        results.push(result);
      }

      // Add small delay to avoid rate limiting
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return results;
  }

  /**
   * Export analysis results to JSON
   */
  async exportToJSON(results: MarketAnalysisResult[], outputDir = 'data/analysis'): Promise<void> {
    await fs.mkdir(outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = path.join(outputDir, `market-analysis-${timestamp}.json`);

    await fs.writeFile(filename, JSON.stringify(results, null, 2));
    logger.info(`Analysis results exported to ${filename}`);
  }

  /**
   * Export analysis results to CSV format
   */
  async exportToCSV(results: MarketAnalysisResult[], outputDir = 'data/analysis'): Promise<void> {
    await fs.mkdir(outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    // Export each symbol to its own CSV file
    for (const result of results) {
      const filename = path.join(
        outputDir,
        `${result.symbol}-${result.interval}-${timestamp}.csv`
      );

      const headers = [
        'openTime',
        'open',
        'high',
        'low',
        'close',
        'volume',
        'closeTime',
        'quoteVolume',
        'trades',
        'takerBuyBaseVolume',
        'takerBuyQuoteVolume',
      ];

      const rows = result.klines.map((k) => [
        k.openTime.toISOString(),
        k.open,
        k.high,
        k.low,
        k.close,
        k.volume,
        k.closeTime.toISOString(),
        k.quoteVolume,
        k.trades,
        k.takerBuyBaseVolume,
        k.takerBuyQuoteVolume,
      ]);

      const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

      await fs.writeFile(filename, csv);
      logger.info(`CSV exported to ${filename}`);
    }
  }

  /**
   * Export summary statistics to CSV
   */
  async exportStatsToCSV(
    results: MarketAnalysisResult[],
    outputDir = 'data/analysis'
  ): Promise<void> {
    await fs.mkdir(outputDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = path.join(outputDir, `stats-summary-${timestamp}.csv`);

    const headers = [
      'symbol',
      'interval',
      'totalCandles',
      'firstCandle',
      'lastCandle',
      'highestPrice',
      'lowestPrice',
      'totalVolume',
      'avgVolume',
    ];

    const rows = results.map((r) => [
      r.symbol,
      r.interval,
      r.stats.totalCandles,
      r.stats.firstCandle.toISOString(),
      r.stats.lastCandle.toISOString(),
      r.stats.highestPrice,
      r.stats.lowestPrice,
      r.stats.totalVolume,
      r.stats.avgVolume,
    ]);

    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');

    await fs.writeFile(filename, csv);
    logger.info(`Summary statistics exported to ${filename}`);
  }
}
