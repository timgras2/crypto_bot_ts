#!/usr/bin/env node
import { MexcAPI } from '../api/mexc.js';
import { MarketAnalyzer } from './market-analyzer.js';
import { loadConfig } from '../config.js';
import { logger } from '../utils/logger.js';
import { KlineInterval } from '../types.js';
import * as readline from 'readline/promises';

/**
 * Interactive CLI for analyzing market data
 */
async function main() {
  console.log('='.repeat(60));
  console.log('MEXC Market Data Analyzer');
  console.log('='.repeat(60));
  console.log('');

  // Load configuration
  const config = loadConfig();
  const mexcConfig = config.mexc;

  const api = new MexcAPI(mexcConfig);
  const analyzer = new MarketAnalyzer(api);

  // Test connection
  console.log('Testing connection to MEXC...');
  const canConnect = await api.ping();
  if (!canConnect) {
    logger.error('Failed to connect to MEXC API. Please check your configuration.');
    process.exit(1);
  }
  console.log('✓ Connected to MEXC\n');

  // Create readline interface
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    // Get symbols
    const symbolsInput = await rl.question(
      'Enter trading pairs to analyze (comma-separated, e.g., BTCUSDT,ETHUSDT): '
    );
    const symbols = symbolsInput
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length > 0);

    if (symbols.length === 0) {
      console.log('No symbols provided. Exiting.');
      process.exit(0);
    }

    // Get interval
    const intervalInput = await rl.question(
      'Enter kline interval (1m, 5m, 15m, 30m, 60m, 4h, 1d, 1M) [default: 5m]: '
    );
    const interval = (intervalInput.trim() || '5m') as KlineInterval;

    // Get time range option
    const timeRangeOption = await rl.question(
      'Time range:\n  1. Last N candles (default 500)\n  2. Specific date range\nChoose option [1]: '
    );

    let startTime: number | undefined;
    let endTime: number | undefined;
    let limit = 500;

    if (timeRangeOption.trim() === '2') {
      // Specific date range
      const startInput = await rl.question(
        'Enter start date (YYYY-MM-DD HH:mm) or leave empty for max history: '
      );
      const endInput = await rl.question('Enter end date (YYYY-MM-DD HH:mm) or leave empty for now: ');

      if (startInput.trim()) {
        startTime = new Date(startInput.trim()).getTime();
        if (isNaN(startTime)) {
          console.log('Invalid start date. Exiting.');
          process.exit(1);
        }
      }

      if (endInput.trim()) {
        endTime = new Date(endInput.trim()).getTime();
        if (isNaN(endTime)) {
          console.log('Invalid end date. Exiting.');
          process.exit(1);
        }
      }

      limit = 1000; // Use max limit for date range queries
    } else {
      // Last N candles
      const limitInput = await rl.question('Enter number of candles to fetch [500]: ');
      const parsedLimit = parseInt(limitInput.trim());
      if (!isNaN(parsedLimit) && parsedLimit > 0 && parsedLimit <= 1000) {
        limit = parsedLimit;
      }
    }

    // Get export format
    const formatInput = await rl.question(
      'Export format:\n  1. JSON\n  2. CSV\n  3. Both\nChoose option [3]: '
    );
    const format = formatInput.trim() || '3';

    console.log('\n' + '='.repeat(60));
    console.log('Analysis Configuration:');
    console.log('='.repeat(60));
    console.log(`Symbols: ${symbols.join(', ')}`);
    console.log(`Interval: ${interval}`);
    console.log(`Limit: ${limit} candles`);
    if (startTime) console.log(`Start: ${new Date(startTime).toISOString()}`);
    if (endTime) console.log(`End: ${new Date(endTime).toISOString()}`);
    console.log('='.repeat(60));
    console.log('');

    const confirmInput = await rl.question('Proceed with analysis? [Y/n]: ');
    if (confirmInput.trim().toLowerCase() === 'n') {
      console.log('Analysis cancelled.');
      process.exit(0);
    }

    // Run analysis
    console.log('\nFetching market data...\n');
    const results = await analyzer.analyzeMarkets({
      symbols,
      interval,
      startTime,
      endTime,
      limit,
    });

    if (results.length === 0) {
      console.log('No data fetched. Exiting.');
      process.exit(0);
    }

    // Display summary
    console.log('\n' + '='.repeat(60));
    console.log('Analysis Summary:');
    console.log('='.repeat(60));
    for (const result of results) {
      console.log(`\n${result.symbol} (${result.interval}):`);
      console.log(`  Candles: ${result.stats.totalCandles}`);
      console.log(`  Period: ${result.stats.firstCandle.toISOString()} to ${result.stats.lastCandle.toISOString()}`);
      console.log(`  Price Range: ${result.stats.lowestPrice} - ${result.stats.highestPrice}`);
      console.log(`  Avg Volume: ${result.stats.avgVolume}`);
    }
    console.log('='.repeat(60));
    console.log('');

    // Export results
    console.log('Exporting results...\n');

    if (format === '1' || format === '3') {
      await analyzer.exportToJSON(results);
    }

    if (format === '2' || format === '3') {
      await analyzer.exportToCSV(results);
      await analyzer.exportStatsToCSV(results);
    }

    console.log('\n✓ Analysis complete!');
    console.log('Check the data/analysis/ directory for exported files.\n');
  } catch (error) {
    logger.error(`Analysis failed: ${String(error)}`);
    process.exit(1);
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  logger.error(`Unexpected error: ${String(error)}`);
  process.exit(1);
});
