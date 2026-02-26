import { MexcAPI } from '../api/mexc.js';
import { MarketSymbol, TrackedListing } from '../types.js';
import { logger } from '../utils/logger.js';
import { loadJson, saveJson } from '../utils/persistence.js';
import Decimal from 'decimal.js';

const TRACKED_LISTINGS_FILE = 'tracked_listings.json';

/**
 * Configuration for the listing tracker.
 */
export interface ListingTrackerConfig {
  enableListingTracker: boolean;
  /**
   * The duration to track a new listing in minutes.
   */
  trackingDuration: number;
  /**
   * The interval to fetch price data in seconds.
   */
  trackingInterval: number;
}

/**
 * Represents a single price data point.
 */
interface PriceData {
  timestamp: number;
  price: Decimal;
}

/**
 * Tracks new listings and their price behavior.
 */
export class ListingTracker {
  private activeTrackers = new Map<MarketSymbol, AbortController>();

  constructor(
    private readonly api: MexcAPI,
    private readonly config: ListingTrackerConfig
  ) {}

  /**
   * Starts tracking a new listing asynchronously without blocking.
   * @param symbol The market symbol of the new listing.
   */
  async startTracking(symbol: MarketSymbol): Promise<void> {
    // Check if already tracking this symbol
    if (this.activeTrackers.has(symbol)) {
      logger.warn(`Already tracking ${symbol}, skipping duplicate`);
      return;
    }

    logger.info(`Starting to track new listing: ${symbol} for ${this.config.trackingDuration} minutes.`);

    const abortController = new AbortController();
    this.activeTrackers.set(symbol, abortController);

    // Run tracking in background without blocking
    void this.runTracking(symbol, abortController.signal);
  }

  /**
   * Runs the tracking loop for a symbol.
   */
  private async runTracking(symbol: MarketSymbol, signal: AbortSignal): Promise<void> {
    const priceData: PriceData[] = [];
    const trackingDurationMs = this.config.trackingDuration * 60 * 1000;
    const trackingIntervalMs = this.config.trackingInterval * 1000;
    const endTime = Date.now() + trackingDurationMs;
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 5; // Abort after 5 consecutive failures

    try {
      while (Date.now() < endTime && !signal.aborted) {
        try {
          const ticker = await this.api.getTicker24h(symbol);
          if (ticker && ticker.lastPrice) {
            const price = new Decimal(ticker.lastPrice);
            priceData.push({ timestamp: Date.now(), price });
            logger.debug(`[${symbol}] Tracked price: ${price.toString()}`);
            consecutiveErrors = 0; // Reset error count on success
          }
        } catch (error) {
          consecutiveErrors++;
          logger.error(`Error fetching ticker for ${symbol} (${consecutiveErrors}/${maxConsecutiveErrors}): ${String(error)}`);

          if (consecutiveErrors >= maxConsecutiveErrors) {
            logger.error(`Aborting tracking for ${symbol} after ${maxConsecutiveErrors} consecutive errors`);
            break;
          }
        }

        // Sleep with abort signal support
        await this.sleep(trackingIntervalMs, signal);
      }

      if (!signal.aborted) {
        await this.analyzeAndSave(symbol, priceData, consecutiveErrors >= maxConsecutiveErrors);
      } else {
        logger.info(`Tracking for ${symbol} was aborted`);
      }
    } finally {
      this.activeTrackers.delete(symbol);
    }
  }

  /**
   * Sleep with abort signal support.
   */
  private sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Aborted'));
        return;
      }

      const timeout = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(new Error('Aborted'));
      }, { once: true });
    });
  }

  /**
   * Stop tracking a specific symbol.
   */
  stopTracking(symbol: MarketSymbol): void {
    const controller = this.activeTrackers.get(symbol);
    if (controller) {
      controller.abort();
      logger.info(`Stopped tracking ${symbol}`);
    }
  }

  /**
   * Stop all active tracking tasks.
   */
  stopAll(): void {
    logger.info(`Stopping ${this.activeTrackers.size} active tracking tasks`);
    for (const [_symbol, controller] of this.activeTrackers) {
      controller.abort();
    }
    this.activeTrackers.clear();
  }

  /**
   * Analyzes the collected price data and saves the results.
   * @param symbol The market symbol.
   * @param priceData The array of collected price data.
   * @param hadErrors Whether tracking ended due to errors.
   */
  private async analyzeAndSave(symbol: MarketSymbol, priceData: PriceData[], hadErrors: boolean = false): Promise<void> {
    if (priceData.length === 0) {
      logger.warn(`No price data collected for ${symbol}${hadErrors ? ' (tracking aborted due to API errors)' : ''}.`);
      return;
    }

    const firstPrice = priceData[0]?.price;
    const lastPrice = priceData[priceData.length - 1]?.price;

    if (!firstPrice || !lastPrice) {
        logger.warn(`Not enough price data to analyze ${symbol}.`);
        return;
    }

    const highPrice = Decimal.max(...priceData.map(p => p.price));
    const lowPrice = Decimal.min(...priceData.map(p => p.price));
    const percentageChange = lastPrice.sub(firstPrice).div(firstPrice).mul(100);

    const trackedListing: TrackedListing = {
      symbol,
      trackingDuration: this.config.trackingDuration,
      startPrice: firstPrice.toString(),
      endPrice: lastPrice.toString(),
      highPrice: highPrice.toString(),
      lowPrice: lowPrice.toString(),
      percentageChange: percentageChange.toFixed(2),
      trackedAt: new Date().toISOString(),
    };

    logger.info(`Finished tracking ${symbol}${hadErrors ? ' (incomplete due to errors)' : ''}. Analysis:`);
    logger.info(`  - Start Price: ${trackedListing.startPrice}`);
    logger.info(`  - End Price:   ${trackedListing.endPrice}`);
    logger.info(`  - High Price:  ${trackedListing.highPrice}`);
    logger.info(`  - Low Price:   ${trackedListing.lowPrice}`);
    logger.info(`  - Change:      ${trackedListing.percentageChange}%`);
    logger.info(`  - Data Points: ${priceData.length}`);

    const trackedListings = await loadJson<TrackedListing[]>(TRACKED_LISTINGS_FILE, []);
    trackedListings.push(trackedListing);
    await saveJson(TRACKED_LISTINGS_FILE, trackedListings);
  }
}
