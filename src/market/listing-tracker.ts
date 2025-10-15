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
  constructor(
    private readonly api: MexcAPI,
    private readonly config: ListingTrackerConfig
  ) {}

  /**
   * Starts tracking a new listing.
   * @param symbol The market symbol of the new listing.
   */
  async startTracking(symbol: MarketSymbol): Promise<void> {
    logger.info(`Starting to track new listing: ${symbol} for ${this.config.trackingDuration} minutes.`);
    
    const priceData: PriceData[] = [];
    const trackingDurationMs = this.config.trackingDuration * 60 * 1000;
    const trackingIntervalMs = this.config.trackingInterval * 1000;
    const endTime = Date.now() + trackingDurationMs;

    while (Date.now() < endTime) {
      try {
        const ticker = await this.api.getTicker24h(symbol);
        if (ticker && ticker.lastPrice) {
          const price = new Decimal(ticker.lastPrice);
          priceData.push({ timestamp: Date.now(), price });
          logger.debug(`[${symbol}] Tracked price: ${price.toString()}`);
        }
      } catch (error) {
        logger.error(`Error fetching ticker for ${symbol}: ${String(error)}`);
      }
      await new Promise(resolve => setTimeout(resolve, trackingIntervalMs));
    }

    await this.analyzeAndSave(symbol, priceData);
  }

  /**
   * Analyzes the collected price data and saves the results.
   * @param symbol The market symbol.
   * @param priceData The array of collected price data.
   */
  private async analyzeAndSave(symbol: MarketSymbol, priceData: PriceData[]): Promise<void> {
    if (priceData.length === 0) {
      logger.warn(`No price data collected for ${symbol}.`);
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

    logger.info(`Finished tracking ${symbol}. Analysis:`);
    logger.info(`  - Start Price: ${trackedListing.startPrice}`);
    logger.info(`  - End Price:   ${trackedListing.endPrice}`);
    logger.info(`  - High Price:  ${trackedListing.highPrice}`);
    logger.info(`  - Low Price:   ${trackedListing.lowPrice}`);
    logger.info(`  - Change:      ${trackedListing.percentageChange}%`);

    const trackedListings = await loadJson<TrackedListing[]>(TRACKED_LISTINGS_FILE, []);
    trackedListings.push(trackedListing);
    await saveJson(TRACKED_LISTINGS_FILE, trackedListings);
  }
}
