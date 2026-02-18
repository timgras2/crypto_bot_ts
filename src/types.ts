import Decimal from 'decimal.js';

/**
 * Branded type for market symbols (e.g., "BTCUSDT")
 */
export type MarketSymbol = string & { readonly __brand: 'MarketSymbol' };

/**
 * Trading configuration parameters
 */
export interface TradingConfig {
  stopLossPct: Decimal; // Stop loss percentage (max loss before exit)
  trailingPct: Decimal; // Trailing stop percentage (profit protection)
  maxTradeAmount: Decimal; // Max USDT per trade
  checkInterval: number; // Price check interval (seconds)
  maxRetries: number; // API retry attempts
  retryDelay: number; // Delay between retries (seconds)
  quoteCurrency: string; // Quote currency filter (USDT, USDC, BTC)
}

/**
 * Strategy/risk controls for value-maximizing execution
 */
export interface StrategyConfig {
  enableNewListingTrigger: boolean;
  enablePullbackTrigger: boolean;
  enableV4EntryModel: boolean;
  v4MinScore: Decimal; // 0-100 minimum quality score
  v4BenchmarkSymbol: string; // Relative-strength benchmark, e.g. BTCUSDT
  v4TrendLookbackCandles: number; // 15m candles for trend/RS model
  v4TrendMinPct: Decimal; // Min 15m trend required on target symbol
  v4RelativeStrengthMinPct: Decimal; // Symbol trend minus benchmark trend
  v4AtrLookbackCandles: number; // 1m candles for ATR regime
  v4AtrMinPct: Decimal; // Avoid dead markets
  v4AtrMaxPct: Decimal; // Avoid extreme disorder
  v4MaxSpreadBps: Decimal; // Orderbook spread cap
  v4MinTopDepthMultiplier: Decimal; // (top bid+ask quote depth) / trade amount
  minVolumeMultiplier: Decimal; // Min 24h volume as multiple of maxTradeAmount
  maxConcurrentTrades: number; // Hard cap on simultaneously monitored positions
  cooldownMinutes: number; // Prevent re-entering same market too quickly
  maxHoldMinutes: number; // Force exit to recycle capital
  maxAllowedSlippagePct: Decimal; // Protective guard after entry fill
  reducedSizeNoTickerPct: Decimal; // Position size when ticker is unavailable
  reducedSizeNoTickerCap: Decimal; // Absolute max for no-ticker entries
  dynamicSizingEnabled: boolean;
  lowVolumeSizePct: Decimal; // Position size for low-quality liquidity (0-100)
  mediumVolumeSizePct: Decimal; // Position size for medium-quality liquidity (0-100)
  highVolumeSizePct: Decimal; // Position size for high-quality liquidity (0-100)
  mediumVolumeThresholdMultiplier: Decimal; // Relative to minVolumeMultiplier threshold
  highVolumeThresholdMultiplier: Decimal; // Relative to minVolumeMultiplier threshold
  breakEvenActivationPct: Decimal; // Arm break-even stop once reached
  profitLockActivationPct: Decimal; // Activate tighter trailing once reached
  profitLockTrailingPct: Decimal; // Tighter trailing stop after activation
  aggressiveMode: boolean;
  momentumLookbackMinutes: number;
  minMomentumPct: Decimal;
  scalpActivationPct: Decimal;
  scalpTrailingPct: Decimal;
  pyramidingEnabled: boolean;
  maxPyramidEntries: number;
  pyramidTriggerPct: Decimal;
  pyramidSizePct: Decimal;
  minSecondsBetweenPyramids: number;
  pullbackScanMarketsPerCycle: number;
  pullbackLookbackCandles: number;
  pullbackMinImpulsePct: Decimal;
  pullbackMinRetracePct: Decimal;
  pullbackMaxRetracePct: Decimal;
  pullbackMinBouncePct: Decimal;
}

/**
 * MEXC API configuration
 */
export interface MexcConfig {
  apiKey: string;
  apiSecret: string;
  baseUrl: string;
  rateLimit: number; // Requests per minute
  timeout: number; // Milliseconds
  receiveWindow: number; // Milliseconds
}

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
 * Configuration for the scheduled listing scheduler.
 */
export interface SchedulerConfig {
  /**
   * Maximum seconds to wait after listing time before marking as missed.
   */
  maxWaitAfterListing: number;
  /**
   * Retry interval in milliseconds if trade execution fails.
   */
  retryInterval: number;
}

/**
 * Represents the analysis of a tracked listing.
 */
export interface TrackedListing {
  symbol: MarketSymbol;
  trackingDuration: number; // in minutes
  highPrice: string;
  lowPrice: string;
  startPrice: string;
  endPrice: string;
  percentageChange: string;
  trackedAt: string; // ISO string
}

/**
 * Current state of a trade
 */
export interface TradeState {
  market: MarketSymbol;
  buyPrice: Decimal;
  quantity: Decimal; // Actual quantity bought (base asset)
  investedQuote: Decimal; // Actual quote currency spent on buy order (USDT/USDC/BTC/etc)
  currentPrice: Decimal;
  highestPrice: Decimal;
  trailingStopPrice: Decimal;
  stopLossPrice: Decimal;
  breakEvenArmed: boolean;
  profitLockArmed: boolean;
  scalpModeArmed: boolean;
  pyramidEntries: number;
  lastPyramidAt?: string;
  startTime: Date;
  lastUpdate: Date;
}

/**
 * Serializable version of TradeState for JSON persistence
 */
export interface SerializedTradeState {
  market: string;
  buyPrice: string;
  quantity: string; // Actual quantity bought (base asset)
  investedQuote: string; // Actual quote currency spent on buy order (USDT/USDC/BTC/etc)
  currentPrice: string;
  highestPrice: string;
  trailingStopPrice: string;
  stopLossPrice: string;
  breakEvenArmed?: boolean;
  profitLockArmed?: boolean;
  scalpModeArmed?: boolean;
  pyramidEntries?: number;
  lastPyramidAt?: string;
  startTime: string; // ISO string
  lastUpdate: string; // ISO string
}

/**
 * Completed trade record
 */
export interface CompletedTrade extends SerializedTradeState {
  sellPrice: string;
  sellTime: string; // ISO string
  profitLossPct: string;
  profitLossQuote: string; // Profit/loss in quote currency (USDT/USDC/BTC/etc)
  triggerReason: 'stop_loss' | 'trailing_stop' | 'manual' | 'max_hold' | 'slippage_guard';
  durationHours: string;
}

/**
 * MEXC API order side
 */
export type OrderSide = 'BUY' | 'SELL';

/**
 * MEXC API order type
 */
export type OrderType = 'LIMIT' | 'MARKET' | 'STOP_LOSS' | 'TAKE_PROFIT' | 'LIMIT_MAKER';

/**
 * MEXC API order request
 */
export interface OrderRequest {
  symbol: string;
  side: OrderSide;
  type: OrderType;
  quantity?: string;
  quoteOrderQty?: string; // For market buys with USDT amount
  price?: string;
  recvWindow?: number;
  timestamp: number;
}

/**
 * MEXC API order response
 */
export interface OrderResponse {
  symbol: string;
  orderId: string;
  orderListId: number;
  price: string;
  origQty: string;
  executedQty: string;
  cummulativeQuoteQty: string;
  status: string;
  type: string;
  side: string;
  transactTime: number;
}

/**
 * MEXC API ticker response (24hr)
 */
export interface TickerResponse {
  symbol: string;
  priceChange: string;
  priceChangePercent: string;
  lastPrice: string;
  volume: string;
  quoteVolume: string;
  openTime: number;
  closeTime: number;
}

/**
 * MEXC order book snapshot response
 */
export interface OrderBookSnapshot {
  lastUpdateId: number;
  bids: [string, string][]; // [price, quantity]
  asks: [string, string][]; // [price, quantity]
}

/**
 * MEXC API exchange info response
 */
export interface ExchangeInfo {
  timezone: string;
  serverTime: number;
  symbols: SymbolInfo[];
}

/**
 * MEXC symbol information
 */
export interface SymbolInfo {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  baseAssetPrecision: number;
  quotePrecision: number;
  quoteAssetPrecision: number;
  isSpotTradingAllowed: boolean;
}

/**
 * MEXC API kline (candlestick) interval
 */
export type KlineInterval = '1m' | '5m' | '15m' | '30m' | '60m' | '4h' | '1d' | '1M';

/**
 * MEXC API kline response
 * [openTime, open, high, low, close, volume, closeTime, quoteVolume, trades, takerBuyBaseVolume, takerBuyQuoteVolume, unused]
 */
export type KlineData = [
  number, // Open time
  string, // Open
  string, // High
  string, // Low
  string, // Close
  string, // Volume
  number, // Close time
  string, // Quote asset volume
  number, // Number of trades
  string, // Taker buy base asset volume
  string, // Taker buy quote asset volume
  string, // Unused field
];

/**
 * Parsed kline data for analysis
 */
export interface ParsedKline {
  openTime: Date;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  closeTime: Date;
  quoteVolume: string;
  trades: number;
  takerBuyBaseVolume: string;
  takerBuyQuoteVolume: string;
}

/**
 * Result type for operations that can fail
 */
export type Result<T, E = Error> = { success: true; data: T } | { success: false; error: E };
