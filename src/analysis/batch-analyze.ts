#!/usr/bin/env node
import { MexcAPI } from '../api/mexc.js';
import { MarketAnalyzer } from './market-analyzer.js';
import { loadConfig } from '../config.js';
import { logger } from '../utils/logger.js';
import { KlineInterval } from '../types.js';

/**
 * Batch analyze multiple symbols with pre-configured settings
 * Usage: tsx src/analysis/batch-analyze.ts SYMBOL1 SYMBOL2 SYMBOL3
 */
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log('Usage: npm run analyze:batch SYMBOL1 SYMBOL2 ...');
    console.log('Example: npm run analyze:batch BTCUSDT ETHUSDT');
    process.exit(1);
  }

  const symbols = args.map((s) => s.toUpperCase());
  const interval: KlineInterval = '5m'; // Default to 5-minute candles
  const limit = 288; // Last 24 hours of 5-minute candles

  console.log('='.repeat(60));
  console.log('MEXC Batch Market Analysis');
  console.log('='.repeat(60));
  console.log(`Symbols: ${symbols.join(', ')}`);
  console.log(`Interval: ${interval}`);
  console.log(`Candles: ${limit} (last 24 hours)`);
  console.log('='.repeat(60));
  console.log('');

  // Load configuration
  const config = loadConfig();
  const api = new MexcAPI(config.mexc);
  const analyzer = new MarketAnalyzer(api);

  // Test connection
  console.log('Testing connection to MEXC...');
  const canConnect = await api.ping();
  if (!canConnect) {
    logger.error('Failed to connect to MEXC API');
    process.exit(1);
  }
  console.log('✓ Connected\n');

  // Fetch data
  console.log('Fetching market data...\n');
  const results = await analyzer.analyzeMarkets({
    symbols,
    interval,
    limit,
  });

  if (results.length === 0) {
    console.log('No data fetched.');
    process.exit(0);
  }

  // Display summary
  console.log('\n' + '='.repeat(60));
  console.log('Analysis Results:');
  console.log('='.repeat(60));

  for (const result of results) {
    console.log(`\n${result.symbol}:`);
    console.log(`  Period: ${result.stats.firstCandle.toISOString()} → ${result.stats.lastCandle.toISOString()}`);
    console.log(`  Candles: ${result.stats.totalCandles}`);
    console.log(`  Price Range: ${result.stats.lowestPrice} - ${result.stats.highestPrice}`);

    // Calculate price change
    const firstCandle = result.klines[0];
    const lastCandle = result.klines[result.klines.length - 1];
    if (firstCandle && lastCandle) {
      const openPrice = parseFloat(firstCandle.open);
      const closePrice = parseFloat(lastCandle.close);
      const priceChange = ((closePrice - openPrice) / openPrice) * 100;
      console.log(`  Price Change: ${priceChange.toFixed(2)}% (${firstCandle.open} → ${lastCandle.close})`);
    }

    console.log(`  Total Volume: ${result.stats.totalVolume}`);
    console.log(`  Avg Volume: ${result.stats.avgVolume}`);
  }

  console.log('\n' + '='.repeat(60));
  console.log('');

  // Export
  console.log('Exporting results...\n');
  await analyzer.exportToJSON(results);
  await analyzer.exportToCSV(results);
  await analyzer.exportStatsToCSV(results);

  console.log('✓ Analysis complete! Check data/analysis/ directory.\n');
}

main().catch((error) => {
  logger.error(`Batch analysis failed: ${String(error)}`);
  process.exit(1);
});
