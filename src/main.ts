import { loadConfig } from './config.js';
import { MexcAPI } from './api/mexc.js';
import { MarketTracker } from './market/tracker.js';
import { TradeManager } from './trade/manager.js';
import { ListingScheduler } from './scheduler/listing-scheduler.js';
import { logger } from './utils/logger.js';
import { MarketSymbol } from './types.js';
import Decimal from 'decimal.js';
import { ListingTracker } from './market/listing-tracker.js';
import { StrategyEngine } from './strategy/engine.js';
import { calculateMomentumPct } from './strategy/momentum.js';
import { evaluatePullbackSignal } from './strategy/pullback.js';
import { evaluateEntryQualityModel } from './strategy/entry-quality.js';

/**
 * Options for handling new listings
 */
interface HandleListingOptions {
  skipVolumeCheck?: boolean;
}

type EntrySource = 'new_listing' | 'scheduled_listing' | 'pullback';

/**
 * Main trading bot orchestrator
 */
class TradingBot {
  private running = true;
  private previousMarkets: string[] = [];
  private scheduler: ListingScheduler;
  private strategyEngine: StrategyEngine;
  private cooldownUntil = new Map<string, number>();
  private pullbackCursor = 0;
  private recentListings = new Map<MarketSymbol, number>(); // symbol → expiry timestamp

  constructor(
    private readonly api: MexcAPI,
    private readonly marketTracker: MarketTracker,
    private readonly tradeManager: TradeManager,
    private readonly listingTracker: ListingTracker,
    private readonly config: ReturnType<typeof loadConfig>
  ) {
    this.scheduler = new ListingScheduler(config.scheduler);
    this.strategyEngine = new StrategyEngine(config.trading, config.strategy);
    this.setupSignalHandlers();
  }

  /**
   * Setup signal handlers for graceful shutdown
   */
  private setupSignalHandlers(): void {
    process.on('SIGINT', () => this.handleShutdown('SIGINT'));
    process.on('SIGTERM', () => this.handleShutdown('SIGTERM'));
  }

  /**
   * Handle shutdown signals
   */
  private handleShutdown(signal: string): void {
    console.log(`\n🛑 ${signal} received - shutting down gracefully...`);
    logger.info(`Received ${signal}, initiating shutdown`);
    this.running = false;
  }

  /**
   * Perform graceful shutdown
   */
  private async shutdown(): Promise<void> {
    console.log('🔄 Preparing for graceful shutdown...');
    logger.info('Shutting down bot');

    await this.tradeManager.shutdown();
    this.scheduler.cleanup();

    if (this.previousMarkets.length > 0) {
      await this.marketTracker.savePreviousMarkets(this.previousMarkets);
      console.log('💾 Market data saved');
    }

    console.log('✅ Bot shutdown complete');
    logger.info('Bot shutdown complete');
  }

  /**
   * Main bot loop
   */
  async run(): Promise<void> {
    logger.info('Starting trading bot');
    console.log('🤖 Bot is now active and scanning markets...');
    console.log(`💰 Max trade amount: ${this.config.trading.maxTradeAmount.toString()} USDT`);
    console.log(`🔄 Checking every ${this.config.trading.checkInterval} seconds`);
    console.log(
      `📈 Stop loss: ${this.config.trading.stopLossPct.toString()}% | Trailing stop: ${this.config.trading.trailingPct.toString()}%`
    );
    console.log(`💱 Quote currency: ${this.config.trading.quoteCurrency}`);
    console.log(
      `🧠 Strategy v2.0 | Max concurrent: ${this.config.strategy.maxConcurrentTrades} | Max hold: ${this.config.strategy.maxHoldMinutes}m`
    );
    console.log(
      `🎯 Triggers | New listings: ${this.config.strategy.enableNewListingTrigger ? 'ON' : 'OFF'} | Pullback: ${this.config.strategy.enablePullbackTrigger ? 'ON' : 'OFF'}`
    );
    if (this.config.listingTracker.enableListingTracker) {
      console.log(
        `👁️  New listings will be tracked for ${this.config.listingTracker.trackingDuration} minutes.`
      );
    }
    console.log('-'.repeat(60));

    // Initialize scheduler once on startup
    await this.scheduler.initialize();

    // Register trade executor for scheduled listings
    this.scheduler.setTradeExecutor(async (symbol: string, quoteCurrency: string) => {
      const fullSymbol = `${symbol}${quoteCurrency}` as MarketSymbol;

      // Verify symbol exists in current markets
      const currentMarkets = await this.marketTracker.getCurrentMarkets();
      if (!currentMarkets.includes(fullSymbol)) {
        logger.debug(`Scheduled listing ${fullSymbol} not yet available in markets`);
        return false; // Retry
      }

      // Execute the trade with volume check disabled (scheduled listings have 0 volume at start)
      await this.handleEntryOpportunity(fullSymbol, 'scheduled_listing', { skipVolumeCheck: true });
      return true; // Success
    });

    await this.tradeManager.restoreMonitoring();

    // Show next scheduled listing if any
    const nextListing = this.scheduler.getNextListing();
    if (nextListing) {
      const timeStr = new Date(nextListing.listingTime).toLocaleString();
      console.log(`⏰ Next scheduled listing: ${nextListing.symbol} at ${timeStr}`);
    }

    // Load previous markets
    this.previousMarkets = await this.marketTracker.loadPreviousMarkets();

    const isFirstRun = this.previousMarkets.length === 0;
    if (isFirstRun) {
      console.log('🔄 First run detected - establishing market baseline...');
    }

    let scanCount = 0;

    while (this.running) {
      try {
        scanCount++;
        const currentTime = new Date().toLocaleTimeString();

        // Show periodic status
        if (scanCount % 6 === 1) {
          const activeTrades = this.tradeManager.getActiveTradesCount();
          if (activeTrades > 0) {
            console.log(
              `🕐 ${currentTime} | ✅ Bot running | 📊 ${activeTrades} active trades | Scan #${scanCount}`
            );
          } else {
            console.log(
              `🕐 ${currentTime} | ✅ Bot running | 👀 Scanning entry triggers... | Scan #${scanCount}`
            );
          }
        }

        // Reload previous markets from disk (detect manual changes)
        const oldPreviousMarkets = this.previousMarkets;
        this.previousMarkets = await this.marketTracker.loadPreviousMarkets();

        // Check if scheduled listings file changed (only reload if modified)
        const schedulerNeedsReload = await this.scheduler.checkForChanges();
        if (schedulerNeedsReload) {
          logger.info('Scheduled listings file changed, reloading...');
          await this.scheduler.initialize();
        }

        if (
          new Set(oldPreviousMarkets).size !== new Set(this.previousMarkets).size ||
          !oldPreviousMarkets.every((m) => this.previousMarkets.includes(m))
        ) {
          const removed = oldPreviousMarkets.filter((m) => !this.previousMarkets.includes(m));
          const added = this.previousMarkets.filter((m) => !oldPreviousMarkets.includes(m));

          if (removed.length > 0) {
            console.log(`📝 Manual file change detected - Removed pairs: ${removed.join(', ')}`);
            logger.info(`Manual removal detected: ${removed.join(', ')}`);
          }
          if (added.length > 0) {
            console.log(`📝 Manual file change detected - Added pairs: ${added.join(', ')}`);
            logger.info(`Manual additions detected: ${added.join(', ')}`);
          }
        }

        // Detect new listings
        const { newListings, currentMarkets } = await this.marketTracker.detectNewListings(
          this.previousMarkets
        );

        // Update stored markets
        if (currentMarkets.length > 0) {
          await this.marketTracker.savePreviousMarkets(currentMarkets);
          this.previousMarkets = currentMarkets;

          // Handle first run baseline
          if (isFirstRun && scanCount === 1) {
            console.log(`✅ Baseline established: ${currentMarkets.length} existing markets saved`);
            console.log(
              `📊 Monitoring ${this.config.trading.quoteCurrency} markets for configured triggers...`
            );
          } else if (scanCount === 1) {
            console.log(
              `📊 Monitoring ${currentMarkets.length} ${this.config.trading.quoteCurrency} markets for configured triggers`
            );
          }
        }

        // Process naturally detected new listings
        if (this.config.strategy.enableNewListingTrigger) {
          for (const market of newListings) {
            await this.handleEntryOpportunity(market, 'new_listing');
          }
        } else if (newListings.length > 0) {
          logger.info(
            `Skipped ${newListings.length} new listings because ENABLE_NEW_LISTING_TRIGGER=false`
          );
        }

        // Register new listings for priority pullback scanning (60 min window)
        for (const market of newListings) {
          const expiry = Date.now() + 60 * 60 * 1000;
          this.recentListings.set(market, expiry);
          logger.info(`${market} added to priority pullback scan queue for 60 minutes`);
        }

        if (this.config.strategy.enablePullbackTrigger && currentMarkets.length > 0) {
          await this.scanPullbackTriggers(currentMarkets);
        }

        // Normal polling interval (scheduled listings are handled by timers)
        await this.sleep(this.config.trading.checkInterval * 1000);
      } catch (error) {
        console.log(`🚨 ERROR in main loop: ${String(error)}`);
        logger.error(`Error in main loop: ${String(error)}`);
        await this.sleep(this.config.trading.retryDelay * 1000);
      }
    }

    // Perform shutdown
    await this.shutdown();
  }

  private getPullbackCandidates(markets: string[]): MarketSymbol[] {
    const sorted = [...markets].sort();
    const chunkSize = Math.min(this.config.strategy.pullbackScanMarketsPerCycle, sorted.length);
    const start = this.pullbackCursor % sorted.length;
    const selected: MarketSymbol[] = [];

    for (let i = 0; i < chunkSize; i++) {
      const index = (start + i) % sorted.length;
      const market = sorted[index];
      if (market) {
        selected.push(market as MarketSymbol);
      }
    }

    this.pullbackCursor = (start + chunkSize) % sorted.length;
    return selected;
  }

  private async scanPullbackTriggers(currentMarkets: string[]): Promise<void> {
    // Expire stale recent listings
    const now = Date.now();
    for (const [market, expiry] of this.recentListings) {
      if (now > expiry) {
        this.recentListings.delete(market);
        logger.info(`${market} removed from priority pullback scan queue`);
      }
    }

    // Priority candidates: recently detected listings checked every cycle
    const priorityCandidates = Array.from(this.recentListings.keys()).filter((m) =>
      currentMarkets.includes(m)
    );

    // Regular candidates from cursor rotation
    const regularCandidates = this.getPullbackCandidates(currentMarkets);

    // Deduplicate: priority first, then regular
    const seen = new Set<string>(priorityCandidates);
    const candidates = [
      ...priorityCandidates,
      ...regularCandidates.filter((m) => !seen.has(m)),
    ];

    if (candidates.length === 0) {
      return;
    }

    for (const market of candidates) {
      if (this.tradeManager.getActiveTradesCount() >= this.config.strategy.maxConcurrentTrades) {
        return;
      }

      const cooldownExpiry = this.cooldownUntil.get(market) ?? 0;
      if (cooldownExpiry > Date.now()) {
        continue;
      }

      const klines = await this.api.getKlines(
        market,
        '1m',
        this.config.strategy.pullbackLookbackCandles
      );
      const signal = evaluatePullbackSignal(klines, this.config.strategy);

      if (!signal.shouldEnter) {
        continue;
      }

      if (this.config.strategy.enableV4EntryModel) {
        const quality = await evaluateEntryQualityModel({
          api: this.api,
          symbol: market,
          strategy: this.config.strategy,
          tradeAmount: this.config.trading.maxTradeAmount,
        });
        if (!quality.shouldEnter) {
          logger.info(`${market} ${quality.reason}`);
          continue;
        }
        logger.info(`${market} ${quality.reason}`);
      }

      logger.info(`Pullback trigger matched for ${market}: ${signal.reason}`);
      await this.handleEntryOpportunity(market, 'pullback');
      break;
    }
  }

  /**
   * Evaluate and execute an entry opportunity.
   */
  private async handleEntryOpportunity(
    market: MarketSymbol,
    source: EntrySource,
    options: HandleListingOptions = {}
  ): Promise<void> {
    const { skipVolumeCheck = false } = options;
    const sourceLabel = source.replace('_', ' ').toUpperCase();
    console.log(`\n🚨 ${sourceLabel} TRIGGER: ${market}`);
    logger.info(`Handling ${sourceLabel} trigger: ${market}`);

    if (source === 'new_listing' && this.config.listingTracker.enableListingTracker) {
      console.log(`👁️  Starting tracking for ${market}...`);
      this.listingTracker.startTracking(market);
      return;
    }

    // Shared entry execution flow
    logger.info(`Attempting to trade trigger for ${market}`);
    console.log(`🔍 Analyzing ${market}...`);

    // Try to get ticker data with retries
    let ticker = await this.api.getTicker24h(market);
    let retries = 0;
    const maxTickerRetries = 3;

    while (!ticker && retries < maxTickerRetries) {
      retries++;
      console.log(
        `⏳ Ticker data not available, retrying in 2 seconds... (attempt ${retries}/${maxTickerRetries})`
      );
      await this.sleep(2000);
      ticker = await this.api.getTicker24h(market);
    }

    if (!ticker) {
      console.log(`⚠️  No ticker data available for ${market} after ${maxTickerRetries} attempts`);
    } else {
      const volume = new Decimal(ticker.quoteVolume);
      console.log(`📊 ${market} | Price: ${ticker.lastPrice} | Volume: ${volume.toString()} USDT`);
    }

    const cooldownExpiry = this.cooldownUntil.get(market) ?? 0;
    const onCooldown = cooldownExpiry > Date.now();

    const decision = this.strategyEngine.decideEntry({
      ticker,
      skipVolumeCheck,
      activeTradesCount: this.tradeManager.getActiveTradesCount(),
      onCooldown,
    });

    if (!decision.shouldTrade) {
      console.log(`⛔ ${decision.reason}`);
      logger.info(`${market} decision: ${decision.reason}`);
      return;
    }

    if (this.config.strategy.aggressiveMode) {
      const momentumPct = await calculateMomentumPct(
        this.api,
        market,
        this.config.strategy.momentumLookbackMinutes
      );
      if (momentumPct !== null) {
        console.log(
          `⚡ Momentum (${this.config.strategy.momentumLookbackMinutes}m): ${momentumPct.toFixed(2)}%`
        );
        if (momentumPct.lt(this.config.strategy.minMomentumPct)) {
          console.log(
            `⛔ Momentum gate blocked entry (${momentumPct.toFixed(2)}% < ${this.config.strategy.minMomentumPct.toString()}%)`
          );
          return;
        }
      } else {
        logger.warn(`Momentum unavailable for ${market}; proceeding with high-risk mode`);
      }
    }

    const tradeAmount = decision.tradeAmount;
    console.log(`🧮 ${decision.reason}`);
    console.log(
      `💼 Active exposure: ${this.tradeManager.getTotalActiveExposure().toFixed(4)} ${this.config.trading.quoteCurrency}`
    );

    // Execute buy order
    console.log(`💸 EXECUTING BUY ORDER: ${tradeAmount.toString()} USDT of ${market}`);
    const buyResult = await this.tradeManager.placeMarketBuy(market, tradeAmount);

    if (buyResult) {
      console.log(
        `✅ BUY SUCCESS: ${market} at ${buyResult.avgPrice.toString()} USDT (qty: ${buyResult.quantity.toString()})`
      );

      // Check for slippage if ticker data is available
      if (ticker) {
        const tickerPrice = new Decimal(ticker.lastPrice);
        const executionPrice = buyResult.avgPrice;
        const slippage = executionPrice.minus(tickerPrice).div(tickerPrice).mul(100);

        if (slippage.abs().gt(5)) {
          const slippageStr = slippage.toFixed(2);
          logger.warn(`High slippage detected on ${market}: ${slippageStr}%`);
          console.log(
            `⚠️  Slippage: ${slippageStr}% (ticker: ${tickerPrice.toString()}, executed: ${executionPrice.toString()})`
          );
          if (slippage.abs().gt(this.config.strategy.maxAllowedSlippagePct)) {
            console.log(
              `🛑 Slippage guard triggered (${slippage.abs().toFixed(2)}% > ${this.config.strategy.maxAllowedSlippagePct.toString()}%) - exiting position`
            );
            await this.tradeManager.startMonitoring(
              market,
              buyResult.avgPrice,
              buyResult.quantity,
              buyResult.investedQuote
            );
            await this.tradeManager.forceProtectiveExit(market);
            return;
          }
        } else {
          logger.info(`Slippage on ${market}: ${slippage.toFixed(2)}%`);
        }
      }

      console.log(`🎯 Starting monitoring with trailing stop-loss...`);
      await this.tradeManager.startMonitoring(
        market,
        buyResult.avgPrice,
        buyResult.quantity,
        buyResult.investedQuote
      );
      this.cooldownUntil.set(market, Date.now() + this.config.strategy.cooldownMinutes * 60 * 1000);
    } else {
      console.log(`❌ BUY FAILED: Could not execute order for ${market}`);
    }
  }

  /**
   * Interruptible sleep
   */
  private async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        if (!this.running) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 100);

      setTimeout(() => {
        clearInterval(checkInterval);
        resolve();
      }, ms);
    });
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  try {
    console.log('🚀 Initializing MEXC Crypto Trading Bot...');

    // Load configuration
    const config = loadConfig();

    // Initialize API client
    const api = new MexcAPI(config.mexc);

    // Test connectivity
    const pingSuccess = await api.ping();
    if (!pingSuccess) {
      throw new Error('Failed to connect to MEXC API');
    }

    console.log('✅ Connected to MEXC API');

    // Sync time with MEXC server to prevent timestamp errors
    await api.syncTime();

    // Validate API credentials by attempting an authenticated request
    console.log('🔐 Validating API credentials...');
    const accountInfo = await api.getAccount();
    if (!accountInfo) {
      throw new Error(
        'Failed to authenticate with MEXC API.\n' +
          'Please check your MEXC_API_KEY and MEXC_API_SECRET in .env file.\n' +
          'Make sure the API key has spot trading permissions enabled.'
      );
    }
    console.log('✅ API credentials validated successfully');

    // Initialize components
    const marketTracker = new MarketTracker(api, config.trading.quoteCurrency);
    const tradeManager = new TradeManager(api, config.trading, config.strategy);
    const listingTracker = new ListingTracker(api, config.listingTracker);

    // Create and run bot
    const bot = new TradingBot(api, marketTracker, tradeManager, listingTracker, config);
    console.log('✅ Bot initialized successfully\n');

    await bot.run();
  } catch (error) {
    console.error(`\n🚨 Fatal error: ${String(error)}`);
    logger.error(`Fatal error: ${String(error)}`);
    process.exit(1);
  }
}

// Run the bot
void main();
