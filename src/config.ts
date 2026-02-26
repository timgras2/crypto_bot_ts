import { config } from 'dotenv';
import { z } from 'zod';
import Decimal from 'decimal.js';
import {
  TradingConfig,
  MexcConfig,
  ListingTrackerConfig,
  SchedulerConfig,
  StrategyConfig,
} from './types.js';
import { logger } from './utils/logger.js';

// Load environment variables
config();

/**
 * Zod schema for trading configuration with validation ranges
 */
const tradingConfigSchema = z.object({
  stopLossPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(50), {
      message: 'STOP_LOSS_PCT must be between 0.1 and 50',
    }),
  trailingPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(20), {
      message: 'TRAILING_PCT must be between 0.1 and 20',
    }),
  maxTradeAmount: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(10000), {
      message: 'MAX_TRADE_AMOUNT must be between 1 and 10000',
    }),
  checkInterval: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 300, {
      message: 'CHECK_INTERVAL must be between 1 and 300 seconds',
    }),
  maxRetries: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 10, {
      message: 'MAX_RETRIES must be between 1 and 10',
    }),
  retryDelay: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 60, {
      message: 'RETRY_DELAY must be between 1 and 60 seconds',
    }),
  quoteCurrency: z.string().refine((val) => ['USDT', 'USDC', 'BTC', 'BUSD'].includes(val), {
    message: 'QUOTE_CURRENCY must be one of: USDT, USDC, BTC, BUSD',
  }),
});

/**
 * Zod schema for MEXC API configuration
 */
const mexcConfigSchema = z.object({
  apiKey: z
    .string()
    .min(16, 'MEXC_API_KEY appears to be invalid (too short)')
    .refine((val) => /^[a-zA-Z0-9_-]+$/.test(val), {
      message: 'MEXC_API_KEY contains invalid characters',
    }),
  apiSecret: z
    .string()
    .min(16, 'MEXC_API_SECRET appears to be invalid (too short)')
    .refine((val) => /^[a-zA-Z0-9_-]+$/.test(val), {
      message: 'MEXC_API_SECRET contains invalid characters',
    }),
  baseUrl: z
    .string()
    .url()
    .refine((val) => val.startsWith('https://'), {
      message: 'MEXC_BASE_URL must use HTTPS',
    }),
  rateLimit: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 10 && val <= 5000, {
      message: 'MEXC_RATE_LIMIT must be between 10 and 5000',
    }),
  timeout: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 5000 && val <= 120000, {
      message: 'API_TIMEOUT must be between 5000 and 120000 milliseconds',
    }),
  receiveWindow: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1000 && val <= 60000, {
      message: 'RECEIVE_WINDOW must be between 1000 and 60000 milliseconds',
    }),
});

/**
 * Zod schema for listing tracker configuration
 */
const listingTrackerConfigSchema = z.object({
  enableListingTracker: z.string().transform((val) => val === 'true'),
  trackingDuration: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 1440, {
      // 1 minute to 24 hours
      message: 'TRACKING_DURATION must be between 1 and 1440 minutes',
    }),
  trackingInterval: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 10 && val <= 600, {
      // 10 seconds to 10 minutes
      message: 'TRACKING_INTERVAL must be between 10 and 600 seconds',
    }),
});

/**
 * Zod schema for scheduler configuration
 */
const schedulerConfigSchema = z.object({
  maxWaitAfterListing: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 10 && val <= 600, {
      // 10 seconds to 10 minutes
      message: 'SCHEDULER_MAX_WAIT_AFTER_LISTING must be between 10 and 600 seconds',
    }),
  retryInterval: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 50 && val <= 5000, {
      // 50ms to 5 seconds
      message: 'SCHEDULER_RETRY_INTERVAL must be between 50 and 5000 milliseconds',
    }),
});

/**
 * Zod schema for strategy/risk controls
 */
const strategyConfigSchema = z.object({
  enableNewListingTrigger: z.string().transform((val) => val === 'true'),
  enablePullbackTrigger: z.string().transform((val) => val === 'true'),
  enableV4EntryModel: z.string().transform((val) => val === 'true'),
  v4MinScore: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0) && val.lte(100), {
      message: 'V4_MIN_SCORE must be between 0 and 100',
    }),
  v4BenchmarkSymbol: z
    .string()
    .min(6)
    .max(20)
    .regex(/^[A-Z0-9]+$/, 'V4_BENCHMARK_SYMBOL must be uppercase alphanumeric'),
  v4TrendLookbackCandles: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 4 && val <= 200, {
      message: 'V4_TREND_LOOKBACK_CANDLES must be between 4 and 200',
    }),
  v4TrendMinPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(-50) && val.lte(300), {
      message: 'V4_TREND_MIN_PCT must be between -50 and 300',
    }),
  v4RelativeStrengthMinPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(-50) && val.lte(300), {
      message: 'V4_RELATIVE_STRENGTH_MIN_PCT must be between -50 and 300',
    }),
  v4AtrLookbackCandles: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 5 && val <= 200, {
      message: 'V4_ATR_LOOKBACK_CANDLES must be between 5 and 200',
    }),
  v4AtrMinPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0) && val.lte(100), {
      message: 'V4_ATR_MIN_PCT must be between 0 and 100',
    }),
  v4AtrMaxPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(500), {
      message: 'V4_ATR_MAX_PCT must be between 0.1 and 500',
    }),
  v4MaxSpreadBps: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.5) && val.lte(1000), {
      message: 'V4_MAX_SPREAD_BPS must be between 0.5 and 1000',
    }),
  v4MinTopDepthMultiplier: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'V4_MIN_TOP_DEPTH_MULTIPLIER must be between 0.1 and 1000',
    }),
  minVolumeMultiplier: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'MIN_VOLUME_MULTIPLIER must be between 1 and 100',
    }),
  maxConcurrentTrades: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 20, {
      message: 'MAX_CONCURRENT_TRADES must be between 1 and 20',
    }),
  cooldownMinutes: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 0 && val <= 1440, {
      message: 'COOLDOWN_MINUTES must be between 0 and 1440',
    }),
  maxHoldMinutes: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 10080, {
      message: 'MAX_HOLD_MINUTES must be between 1 and 10080',
    }),
  maxAllowedSlippagePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(50), {
      message: 'MAX_ALLOWED_SLIPPAGE_PCT must be between 0.1 and 50',
    }),
  reducedSizeNoTickerPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'REDUCED_SIZE_NO_TICKER_PCT must be between 1 and 100',
    }),
  reducedSizeNoTickerCap: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(10000), {
      message: 'REDUCED_SIZE_NO_TICKER_CAP must be between 1 and 10000',
    }),
  dynamicSizingEnabled: z.string().transform((val) => val === 'true'),
  lowVolumeSizePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'LOW_VOLUME_SIZE_PCT must be between 1 and 100',
    }),
  mediumVolumeSizePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'MEDIUM_VOLUME_SIZE_PCT must be between 1 and 100',
    }),
  highVolumeSizePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'HIGH_VOLUME_SIZE_PCT must be between 1 and 100',
    }),
  mediumVolumeThresholdMultiplier: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'MEDIUM_VOLUME_THRESHOLD_MULTIPLIER must be between 1 and 100',
    }),
  highVolumeThresholdMultiplier: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(100), {
      message: 'HIGH_VOLUME_THRESHOLD_MULTIPLIER must be between 1 and 100',
    }),
  breakEvenActivationPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'BREAK_EVEN_ACTIVATION_PCT must be between 0.1 and 1000',
    }),
  profitLockActivationPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'PROFIT_LOCK_ACTIVATION_PCT must be between 0.1 and 1000',
    }),
  profitLockTrailingPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(50), {
      message: 'PROFIT_LOCK_TRAILING_PCT must be between 0.1 and 50',
    }),
  aggressiveMode: z.string().transform((val) => val === 'true'),
  momentumLookbackMinutes: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 120, {
      message: 'MOMENTUM_LOOKBACK_MINUTES must be between 1 and 120',
    }),
  minMomentumPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(-50) && val.lte(1000), {
      message: 'MIN_MOMENTUM_PCT must be between -50 and 1000',
    }),
  scalpActivationPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'SCALP_ACTIVATION_PCT must be between 0.1 and 1000',
    }),
  scalpTrailingPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(30), {
      message: 'SCALP_TRAILING_PCT must be between 0.1 and 30',
    }),
  pyramidingEnabled: z.string().transform((val) => val === 'true'),
  maxPyramidEntries: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 0 && val <= 10, {
      message: 'MAX_PYRAMID_ENTRIES must be between 0 and 10',
    }),
  pyramidTriggerPct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'PYRAMID_TRIGGER_PCT must be between 0.1 and 1000',
    }),
  pyramidSizePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(300), {
      message: 'PYRAMID_SIZE_PCT must be between 1 and 300',
    }),
  minSecondsBetweenPyramids: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 86400, {
      message: 'MIN_SECONDS_BETWEEN_PYRAMIDS must be between 1 and 86400',
    }),
  pullbackScanMarketsPerCycle: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 1 && val <= 500, {
      message: 'PULLBACK_SCAN_MARKETS_PER_CYCLE must be between 1 and 500',
    }),
  pullbackLookbackCandles: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((val) => val >= 6 && val <= 120, {
      message: 'PULLBACK_LOOKBACK_CANDLES must be between 6 and 120',
    }),
  pullbackMinImpulsePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(1000), {
      message: 'PULLBACK_MIN_IMPULSE_PCT must be between 0.1 and 1000',
    }),
  pullbackMinRetracePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(95), {
      message: 'PULLBACK_MIN_RETRACE_PCT must be between 0.1 and 95',
    }),
  pullbackMaxRetracePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(1) && val.lte(99), {
      message: 'PULLBACK_MAX_RETRACE_PCT must be between 1 and 99',
    }),
  pullbackMinBouncePct: z
    .string()
    .transform((val) => new Decimal(val))
    .refine((val) => val.gte(0.1) && val.lte(100), {
      message: 'PULLBACK_MIN_BOUNCE_PCT must be between 0.1 and 100',
    }),
});

/**
 * Load and validate configuration from environment variables
 */
export function loadConfig(): {
  trading: TradingConfig;
  mexc: MexcConfig;
  listingTracker: ListingTrackerConfig;
  scheduler: SchedulerConfig;
  strategy: StrategyConfig;
} {
  try {
    // Support backward compatibility with deprecated MIN_PROFIT_PCT
    const stopLossPct = process.env.STOP_LOSS_PCT || process.env.MIN_PROFIT_PCT || '5.0';

    if (process.env.MIN_PROFIT_PCT && !process.env.STOP_LOSS_PCT) {
      logger.warn('MIN_PROFIT_PCT is deprecated. Please use STOP_LOSS_PCT instead.');
    }

    // Validate trading configuration
    const tradingConfig = tradingConfigSchema.parse({
      stopLossPct,
      trailingPct: process.env.TRAILING_PCT || '3.0',
      maxTradeAmount: process.env.MAX_TRADE_AMOUNT || '10.0',
      checkInterval: process.env.CHECK_INTERVAL || '10',
      maxRetries: process.env.MAX_RETRIES || '3',
      retryDelay: process.env.RETRY_DELAY || '5',
      quoteCurrency: process.env.QUOTE_CURRENCY || 'USDT',
    });

    // Validate MEXC API configuration
    if (!process.env.MEXC_API_KEY || !process.env.MEXC_API_SECRET) {
      throw new Error(
        'MEXC_API_KEY and MEXC_API_SECRET are required. Please set them in your .env file.'
      );
    }

    const mexcConfig = mexcConfigSchema.parse({
      apiKey: process.env.MEXC_API_KEY,
      apiSecret: process.env.MEXC_API_SECRET,
      baseUrl: process.env.MEXC_BASE_URL || 'https://api.mexc.com',
      rateLimit: process.env.MEXC_RATE_LIMIT || '1200',
      timeout: process.env.API_TIMEOUT || '30000',
      receiveWindow: process.env.RECEIVE_WINDOW || '5000',
    });

    // Validate listing tracker configuration
    const listingTrackerConfig = listingTrackerConfigSchema.parse({
      enableListingTracker: process.env.ENABLE_LISTING_TRACKER || 'false',
      trackingDuration: process.env.TRACKING_DURATION || '60', // 60 minutes
      trackingInterval: process.env.TRACKING_INTERVAL || '60', // 60 seconds
    });

    // Validate scheduler configuration
    const schedulerConfig = schedulerConfigSchema.parse({
      maxWaitAfterListing: process.env.SCHEDULER_MAX_WAIT_AFTER_LISTING || '180', // 3 minutes
      retryInterval: process.env.SCHEDULER_RETRY_INTERVAL || '100', // 100ms
    });

    const strategyConfig = strategyConfigSchema.parse({
      enableNewListingTrigger: process.env.ENABLE_NEW_LISTING_TRIGGER || 'true',
      enablePullbackTrigger: process.env.ENABLE_PULLBACK_TRIGGER || 'false',
      enableV4EntryModel: process.env.ENABLE_V4_ENTRY_MODEL || 'true',
      v4MinScore: process.env.V4_MIN_SCORE || '65',
      v4BenchmarkSymbol: process.env.V4_BENCHMARK_SYMBOL || 'BTCUSDT',
      v4TrendLookbackCandles: process.env.V4_TREND_LOOKBACK_CANDLES || '12',
      v4TrendMinPct: process.env.V4_TREND_MIN_PCT || '0.6',
      v4RelativeStrengthMinPct: process.env.V4_RELATIVE_STRENGTH_MIN_PCT || '0.2',
      v4AtrLookbackCandles: process.env.V4_ATR_LOOKBACK_CANDLES || '14',
      v4AtrMinPct: process.env.V4_ATR_MIN_PCT || '0.25',
      v4AtrMaxPct: process.env.V4_ATR_MAX_PCT || '6',
      v4MaxSpreadBps: process.env.V4_MAX_SPREAD_BPS || '45',
      v4MinTopDepthMultiplier: process.env.V4_MIN_TOP_DEPTH_MULTIPLIER || '1.2',
      minVolumeMultiplier: process.env.MIN_VOLUME_MULTIPLIER || '10',
      maxConcurrentTrades: process.env.MAX_CONCURRENT_TRADES || '3',
      cooldownMinutes: process.env.COOLDOWN_MINUTES || '120',
      maxHoldMinutes: process.env.MAX_HOLD_MINUTES || '240',
      maxAllowedSlippagePct: process.env.MAX_ALLOWED_SLIPPAGE_PCT || '8',
      reducedSizeNoTickerPct: process.env.REDUCED_SIZE_NO_TICKER_PCT || '40',
      reducedSizeNoTickerCap: process.env.REDUCED_SIZE_NO_TICKER_CAP || '5',
      dynamicSizingEnabled: process.env.DYNAMIC_SIZING_ENABLED || 'true',
      lowVolumeSizePct: process.env.LOW_VOLUME_SIZE_PCT || '50',
      mediumVolumeSizePct: process.env.MEDIUM_VOLUME_SIZE_PCT || '80',
      highVolumeSizePct: process.env.HIGH_VOLUME_SIZE_PCT || '100',
      mediumVolumeThresholdMultiplier: process.env.MEDIUM_VOLUME_THRESHOLD_MULTIPLIER || '3',
      highVolumeThresholdMultiplier: process.env.HIGH_VOLUME_THRESHOLD_MULTIPLIER || '8',
      breakEvenActivationPct: process.env.BREAK_EVEN_ACTIVATION_PCT || '8',
      profitLockActivationPct: process.env.PROFIT_LOCK_ACTIVATION_PCT || '20',
      profitLockTrailingPct: process.env.PROFIT_LOCK_TRAILING_PCT || '6',
      aggressiveMode: process.env.AGGRESSIVE_MODE || 'true',
      momentumLookbackMinutes: process.env.MOMENTUM_LOOKBACK_MINUTES || '3',
      minMomentumPct: process.env.MIN_MOMENTUM_PCT || '0.3',
      scalpActivationPct: process.env.SCALP_ACTIVATION_PCT || '35',
      scalpTrailingPct: process.env.SCALP_TRAILING_PCT || '2.5',
      pyramidingEnabled: process.env.PYRAMIDING_ENABLED || 'true',
      maxPyramidEntries: process.env.MAX_PYRAMID_ENTRIES || '2',
      pyramidTriggerPct: process.env.PYRAMID_TRIGGER_PCT || '18',
      pyramidSizePct: process.env.PYRAMID_SIZE_PCT || '70',
      minSecondsBetweenPyramids: process.env.MIN_SECONDS_BETWEEN_PYRAMIDS || '45',
      pullbackScanMarketsPerCycle: process.env.PULLBACK_SCAN_MARKETS_PER_CYCLE || '30',
      pullbackLookbackCandles: process.env.PULLBACK_LOOKBACK_CANDLES || '20',
      pullbackMinImpulsePct: process.env.PULLBACK_MIN_IMPULSE_PCT || '6',
      pullbackMinRetracePct: process.env.PULLBACK_MIN_RETRACE_PCT || '2.5',
      pullbackMaxRetracePct: process.env.PULLBACK_MAX_RETRACE_PCT || '18',
      pullbackMinBouncePct: process.env.PULLBACK_MIN_BOUNCE_PCT || '0.8',
    });
    if (strategyConfig.pullbackMinRetracePct.gte(strategyConfig.pullbackMaxRetracePct)) {
      throw new Error('PULLBACK_MIN_RETRACE_PCT must be lower than PULLBACK_MAX_RETRACE_PCT');
    }
    if (strategyConfig.v4AtrMinPct.gte(strategyConfig.v4AtrMaxPct)) {
      throw new Error('V4_ATR_MIN_PCT must be lower than V4_ATR_MAX_PCT');
    }

    logger.info('Configuration loaded and validated successfully');

    return {
      trading: tradingConfig,
      mexc: mexcConfig,
      listingTracker: listingTrackerConfig,
      scheduler: schedulerConfig,
      strategy: strategyConfig,
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      logger.error('Configuration validation failed:');
      error.errors.forEach((err) => {
        logger.error(`  - ${err.path.join('.')}: ${err.message}`);
      });
      throw new Error('Invalid configuration. Please check your .env file.');
    }
    throw error;
  }
}
