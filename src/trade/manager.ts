import Decimal from 'decimal.js';
import { MexcAPI } from '../api/mexc.js';
import {
  TradingConfig,
  StrategyConfig,
  TradeState,
  SerializedTradeState,
  CompletedTrade,
  MarketSymbol,
} from '../types.js';
import { logger } from '../utils/logger.js';
import { loadJson, saveJson } from '../utils/persistence.js';

const ACTIVE_TRADES_FILE = 'active_trades.json';
const COMPLETED_TRADES_FILE = 'completed_trades.json';

/**
 * Manages trade execution and monitoring with trailing stop-loss
 */
export class TradeManager {
  private activeTrades = new Map<string, TradeState>();
  private monitoringTasks = new Map<string, AbortController>();
  private shuttingDown = false;

  constructor(
    private readonly api: MexcAPI,
    private readonly config: TradingConfig,
    private readonly strategyConfig: StrategyConfig
  ) {}

  private isValidFilledOrder(
    executedQtyRaw: string,
    quoteQtyRaw: string
  ): {
    ok: boolean;
    executedQty: Decimal;
    quoteQty: Decimal;
    reason?: string;
  } {
    const executedQty = new Decimal(executedQtyRaw);
    const quoteQty = new Decimal(quoteQtyRaw);

    if (!executedQty.isFinite() || !quoteQty.isFinite()) {
      return { ok: false, executedQty, quoteQty, reason: 'non-finite fill values' };
    }
    if (executedQty.lte(0) || quoteQty.lte(0)) {
      return { ok: false, executedQty, quoteQty, reason: 'zero/negative fill values' };
    }
    return { ok: true, executedQty, quoteQty };
  }

  /**
   * Serialize TradeState for JSON storage
   */
  private serializeTrade(trade: TradeState): SerializedTradeState {
    return {
      market: trade.market,
      buyPrice: trade.buyPrice.toString(),
      quantity: trade.quantity.toString(),
      investedQuote: trade.investedQuote.toString(),
      currentPrice: trade.currentPrice.toString(),
      highestPrice: trade.highestPrice.toString(),
      trailingStopPrice: trade.trailingStopPrice.toString(),
      stopLossPrice: trade.stopLossPrice.toString(),
      breakEvenArmed: trade.breakEvenArmed,
      profitLockArmed: trade.profitLockArmed,
      scalpModeArmed: trade.scalpModeArmed,
      pyramidEntries: trade.pyramidEntries,
      ...(trade.lastPyramidAt ? { lastPyramidAt: trade.lastPyramidAt } : {}),
      startTime: trade.startTime.toISOString(),
      lastUpdate: trade.lastUpdate.toISOString(),
    };
  }

  /**
   * Deserialize TradeState from JSON
   */
  private deserializeTrade(data: SerializedTradeState): TradeState {
    // For backward compatibility: if investedQuote is missing, calculate from buyPrice * quantity
    let investedQuote: Decimal;
    if (data.investedQuote) {
      investedQuote = new Decimal(data.investedQuote);
    } else {
      // Fallback for old trades without investedQuote field
      investedQuote = new Decimal(data.buyPrice).mul(new Decimal(data.quantity));
      logger.warn(
        `Trade ${data.market} missing investedQuote field - calculated fallback value ${investedQuote.toString()} ` +
          `(buyPrice * quantity). This may be inaccurate if fees were applied. Consider closing and re-opening this trade.`
      );
    }

    return {
      market: data.market as MarketSymbol,
      buyPrice: new Decimal(data.buyPrice),
      quantity: new Decimal(data.quantity),
      investedQuote,
      currentPrice: new Decimal(data.currentPrice),
      highestPrice: new Decimal(data.highestPrice),
      trailingStopPrice: new Decimal(data.trailingStopPrice),
      stopLossPrice: new Decimal(data.stopLossPrice),
      breakEvenArmed: data.breakEvenArmed ?? false,
      profitLockArmed: data.profitLockArmed ?? false,
      scalpModeArmed: data.scalpModeArmed ?? false,
      pyramidEntries: data.pyramidEntries ?? 0,
      ...(data.lastPyramidAt ? { lastPyramidAt: data.lastPyramidAt } : {}),
      startTime: new Date(data.startTime),
      lastUpdate: new Date(data.lastUpdate),
    };
  }

  /**
   * Save active trades to disk
   */
  async saveActiveTrades(): Promise<void> {
    const serialized = Array.from(this.activeTrades.values()).map((trade) =>
      this.serializeTrade(trade)
    );
    await saveJson(ACTIVE_TRADES_FILE, serialized);
  }

  /**
   * Restore monitoring for previously active trades
   */
  async restoreMonitoring(): Promise<void> {
    const trades = await loadJson<SerializedTradeState[]>(ACTIVE_TRADES_FILE, []);

    if (trades.length === 0) {
      logger.info('No active trades to restore');
      return;
    }

    logger.info(`Restoring ${trades.length} active trades`);

    for (const serialized of trades) {
      try {
        const trade = this.deserializeTrade(serialized);
        this.activeTrades.set(trade.market, trade);
        await this.startMonitoring(
          trade.market,
          trade.buyPrice,
          trade.quantity,
          trade.investedQuote
        );
        logger.info(`Restored monitoring for ${trade.market}`);
      } catch (error) {
        logger.error(`Failed to restore trade for ${serialized.market}: ${String(error)}`);
      }
    }
  }

  /**
   * Place a market buy order with retry logic
   */
  async placeMarketBuy(
    symbol: MarketSymbol,
    amountUsdt: Decimal,
    maxAttempts: number = 3
  ): Promise<{ avgPrice: Decimal; quantity: Decimal; investedQuote: Decimal } | null> {
    let lastError: string = 'Unknown error';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        logger.info(
          `Placing market buy order: ${symbol} for ${amountUsdt.toString()} USDT (attempt ${attempt}/${maxAttempts})`
        );

        let orderResponse = await this.api.placeOrder({
          symbol,
          side: 'BUY',
          type: 'MARKET',
          quoteOrderQty: amountUsdt.toString(), // Buy with USDT amount
          timestamp: Date.now(),
        });

        if (!orderResponse) {
          lastError = 'Order response was null';
          if (attempt < maxAttempts) {
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
            logger.warn(
              `Buy order attempt ${attempt} failed (null response), retrying in ${delay}ms...`
            );
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          logger.error(`Failed to place buy order for ${symbol} after ${maxAttempts} attempts`);
          return null;
        }

        // If execution details are missing, query the order to get fill information
        if (!orderResponse.executedQty || !orderResponse.cummulativeQuoteQty) {
          logger.info(
            `Initial response missing execution details, querying order ${orderResponse.orderId}`
          );

          // Wait a moment for order to fill
          await new Promise((resolve) => setTimeout(resolve, 1000));

          const orderDetails = await this.api.getOrder(symbol, orderResponse.orderId);
          if (!orderDetails) {
            lastError = 'Failed to query order details';
            if (attempt < maxAttempts) {
              const delay = 2000;
              logger.warn(`Failed to query order details, retrying in ${delay}ms...`);
              await new Promise((resolve) => setTimeout(resolve, delay));
              continue;
            }
            logger.error(
              `Failed to query order details for ${symbol} after ${maxAttempts} attempts`
            );
            return null;
          }

          if (!orderDetails.executedQty || !orderDetails.cummulativeQuoteQty) {
            lastError = `Order not filled: status=${orderDetails.status}`;
            logger.error(
              `Order ${orderResponse.orderId} not filled: status=${orderDetails.status}`,
              { orderDetails }
            );
            return null;
          }

          orderResponse = orderDetails;
        }

        const validation = this.isValidFilledOrder(
          orderResponse.executedQty,
          orderResponse.cummulativeQuoteQty
        );
        if (!validation.ok) {
          lastError = `Invalid buy fill: ${validation.reason}`;
          if (attempt < maxAttempts) {
            const delay = Math.min(1500 * attempt, 5000);
            logger.warn(
              `${symbol} buy fill invalid (${validation.reason}), retrying in ${delay}ms...`,
              {
                executedQty: orderResponse.executedQty,
                cummulativeQuoteQty: orderResponse.cummulativeQuoteQty,
                status: orderResponse.status,
              }
            );
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          logger.error(`Rejected invalid buy fill for ${symbol}: ${validation.reason}`, {
            executedQty: orderResponse.executedQty,
            cummulativeQuoteQty: orderResponse.cummulativeQuoteQty,
            status: orderResponse.status,
          });
          return null;
        }

        const executedQty = validation.executedQty;
        const cumulativeQuoteQty = validation.quoteQty;
        const avgPrice = cumulativeQuoteQty.div(executedQty);

        logger.info(
          `Buy order executed: ${symbol} at avg price ${avgPrice.toString()} (qty: ${executedQty.toString()}, invested: ${cumulativeQuoteQty.toString()} ${this.config.quoteCurrency})`
        );

        return { avgPrice, quantity: executedQty, investedQuote: cumulativeQuoteQty };
      } catch (error) {
        lastError = String(error);
        if (attempt < maxAttempts) {
          const delay = Math.min(2000 * attempt, 5000);
          logger.warn(
            `Error on buy attempt ${attempt}/${maxAttempts}: ${String(error)}, retrying in ${delay}ms...`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        logger.error(
          `Failed to place market buy for ${symbol} after ${maxAttempts} attempts. Last error: ${lastError}`
        );
        return null;
      }
    }

    // Should never reach here, but just in case
    logger.error(
      `Buy order failed after all retry attempts for ${symbol}. Last error: ${lastError}`
    );
    return null;
  }

  /**
   * Place a market sell order with retry logic
   */
  private async placeMarketSell(
    symbol: MarketSymbol,
    quantity: Decimal,
    maxAttempts: number = 3
  ): Promise<Decimal | null> {
    let lastError: string = 'Unknown error';

    // Get symbol precision and round quantity
    const precision = await this.api.getSymbolPrecision(symbol);
    let roundedQuantity: Decimal;

    if (precision === null) {
      logger.warn(
        `Cannot get precision for ${symbol}, attempting sell with full quantity (exchange may reject)`
      );
      roundedQuantity = quantity;
    } else {
      // Round quantity to the correct decimal places
      roundedQuantity = quantity.toDecimalPlaces(precision, Decimal.ROUND_DOWN);
      if (roundedQuantity.isZero()) {
        logger.error(`Rounded quantity is zero for ${symbol}, balance too small to sell`);
        return null;
      }
      logger.info(
        `Selling ${symbol}: quantity ${quantity.toString()} rounded to ${roundedQuantity.toString()} (precision: ${precision})`
      );
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        logger.info(
          `Placing market sell order: ${symbol} for ${roundedQuantity.toString()} units (attempt ${attempt}/${maxAttempts})`
        );

        let orderResponse = await this.api.placeOrder({
          symbol,
          side: 'SELL',
          type: 'MARKET',
          quantity: roundedQuantity.toString(),
          timestamp: Date.now(),
        });

        if (!orderResponse) {
          lastError = 'Order response was null';
          if (attempt < maxAttempts) {
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
            logger.warn(
              `Sell order attempt ${attempt} failed (null response), retrying in ${delay}ms...`
            );
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          logger.error(`Failed to place sell order for ${symbol} after ${maxAttempts} attempts`);
          return null;
        }

        // If execution details are missing, query the order to get fill information
        if (!orderResponse.executedQty || !orderResponse.cummulativeQuoteQty) {
          logger.info(
            `Initial response missing execution details, querying order ${orderResponse.orderId}`
          );

          // Wait a moment for order to fill
          await new Promise((resolve) => setTimeout(resolve, 1000));

          const orderDetails = await this.api.getOrder(symbol, orderResponse.orderId);
          if (!orderDetails) {
            lastError = 'Failed to query order details';
            if (attempt < maxAttempts) {
              const delay = 2000;
              logger.warn(`Failed to query order details, retrying in ${delay}ms...`);
              await new Promise((resolve) => setTimeout(resolve, delay));
              continue;
            }
            logger.error(
              `Failed to query order details for ${symbol} after ${maxAttempts} attempts`
            );
            return null;
          }

          if (!orderDetails.executedQty || !orderDetails.cummulativeQuoteQty) {
            lastError = `Order not filled: status=${orderDetails.status}`;
            logger.error(
              `Order ${orderResponse.orderId} not filled: status=${orderDetails.status}`,
              { orderDetails }
            );
            return null;
          }

          orderResponse = orderDetails;
        }

        const validation = this.isValidFilledOrder(
          orderResponse.executedQty,
          orderResponse.cummulativeQuoteQty
        );
        if (!validation.ok) {
          lastError = `Invalid sell fill: ${validation.reason}`;
          if (attempt < maxAttempts) {
            const delay = Math.min(1500 * attempt, 5000);
            logger.warn(
              `${symbol} sell fill invalid (${validation.reason}), retrying in ${delay}ms...`,
              {
                executedQty: orderResponse.executedQty,
                cummulativeQuoteQty: orderResponse.cummulativeQuoteQty,
                status: orderResponse.status,
              }
            );
            await new Promise((resolve) => setTimeout(resolve, delay));
            continue;
          }
          logger.error(`Rejected invalid sell fill for ${symbol}: ${validation.reason}`, {
            executedQty: orderResponse.executedQty,
            cummulativeQuoteQty: orderResponse.cummulativeQuoteQty,
            status: orderResponse.status,
          });
          return null;
        }

        const executedQty = validation.executedQty;
        const cumulativeQuoteQty = validation.quoteQty;
        const avgPrice = cumulativeQuoteQty.div(executedQty);

        logger.info(`Sell order executed: ${symbol} at avg price ${avgPrice.toString()}`);

        return avgPrice;
      } catch (error) {
        lastError = String(error);
        if (attempt < maxAttempts) {
          const delay = Math.min(2000 * attempt, 5000);
          logger.warn(
            `Error on sell attempt ${attempt}/${maxAttempts}: ${String(error)}, retrying in ${delay}ms...`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        logger.error(
          `Failed to place market sell for ${symbol} after ${maxAttempts} attempts. Last error: ${lastError}`
        );
        return null;
      }
    }

    // Should never reach here, but just in case
    logger.error(
      `Sell order failed after all retry attempts for ${symbol}. Last error: ${lastError}`
    );
    return null;
  }

  /**
   * Start monitoring a trade with trailing stop-loss
   */
  async startMonitoring(
    symbol: MarketSymbol,
    buyPrice: Decimal,
    quantity: Decimal,
    investedQuote: Decimal
  ): Promise<void> {
    // Prevent duplicate monitoring tasks
    if (this.monitoringTasks.has(symbol)) {
      logger.warn(`Already monitoring ${symbol}, skipping duplicate startMonitoring call`);
      return;
    }

    // Initialize trade state
    const stopLossPrice = buyPrice.mul(new Decimal(1).minus(this.config.stopLossPct.div(100)));
    const trailingStopPrice = buyPrice.mul(new Decimal(1).minus(this.config.trailingPct.div(100)));

    const trade: TradeState = {
      market: symbol,
      buyPrice,
      quantity,
      investedQuote,
      currentPrice: buyPrice,
      highestPrice: buyPrice,
      trailingStopPrice,
      stopLossPrice,
      breakEvenArmed: false,
      profitLockArmed: false,
      scalpModeArmed: false,
      pyramidEntries: 0,
      startTime: new Date(),
      lastUpdate: new Date(),
    };

    this.activeTrades.set(symbol, trade);
    await this.saveActiveTrades();

    // Create abort controller for this monitoring task
    const abortController = new AbortController();
    this.monitoringTasks.set(symbol, abortController);

    // Start monitoring loop
    void this.monitorTrade(symbol, abortController.signal);
  }

  /**
   * Monitor trade with trailing stop-loss logic
   */
  private async monitorTrade(symbol: MarketSymbol, signal: AbortSignal): Promise<void> {
    logger.info(`Started monitoring ${symbol}`);

    while (!signal.aborted && !this.shuttingDown) {
      try {
        const trade = this.activeTrades.get(symbol);
        if (!trade) {
          logger.warn(`Trade ${symbol} not found in active trades`);
          break;
        }

        // Get current price
        const priceStr = await this.api.getPrice(symbol);
        if (!priceStr) {
          logger.warn(`Failed to get price for ${symbol}, retrying...`);
          await this.sleep(this.config.checkInterval * 1000, signal);
          continue;
        }

        const currentPrice = new Decimal(priceStr);
        trade.currentPrice = currentPrice;
        trade.lastUpdate = new Date();

        // Update highest price and trailing stop
        if (currentPrice.gt(trade.highestPrice)) {
          trade.highestPrice = currentPrice;
          const trailingPct = trade.scalpModeArmed
            ? this.strategyConfig.scalpTrailingPct
            : trade.profitLockArmed
              ? this.strategyConfig.profitLockTrailingPct
              : this.config.trailingPct;
          trade.trailingStopPrice = currentPrice.mul(new Decimal(1).minus(trailingPct.div(100)));
          logger.info(
            `${symbol} new high: ${currentPrice.toString()}, trailing stop: ${trade.trailingStopPrice.toString()}`
          );
        }

        // Check stop conditions
        const profitPct = trade.currentPrice.minus(trade.buyPrice).div(trade.buyPrice).mul(100);
        const elapsedMinutes = (Date.now() - trade.startTime.getTime()) / 60000;

        // Upgrade stop-loss to break-even once first target is reached
        if (!trade.breakEvenArmed && profitPct.gte(this.strategyConfig.breakEvenActivationPct)) {
          trade.breakEvenArmed = true;
          trade.stopLossPrice = Decimal.max(trade.stopLossPrice, trade.buyPrice);
          logger.info(
            `${symbol} break-even armed at ${profitPct.toFixed(2)}%, stop loss moved to ${trade.stopLossPrice.toString()}`
          );
        }

        // Switch to tighter trailing once stronger profit target is reached
        if (!trade.profitLockArmed && profitPct.gte(this.strategyConfig.profitLockActivationPct)) {
          trade.profitLockArmed = true;
          trade.trailingStopPrice = currentPrice.mul(
            new Decimal(1).minus(this.strategyConfig.profitLockTrailingPct.div(100))
          );
          logger.info(
            `${symbol} profit lock armed at ${profitPct.toFixed(2)}%, trailing stop tightened to ${trade.trailingStopPrice.toString()}`
          );
        }

        // Ultra-aggressive scalp mode to lock large spikes quickly
        if (!trade.scalpModeArmed && profitPct.gte(this.strategyConfig.scalpActivationPct)) {
          trade.scalpModeArmed = true;
          trade.trailingStopPrice = currentPrice.mul(
            new Decimal(1).minus(this.strategyConfig.scalpTrailingPct.div(100))
          );
          logger.info(
            `${symbol} scalp mode armed at ${profitPct.toFixed(2)}%, trailing compressed to ${trade.trailingStopPrice.toString()}`
          );
        }

        // Pyramiding: add to winners in strong trend
        if (this.shouldPyramid(trade, profitPct)) {
          await this.tryPyramid(symbol, trade);
        }

        // Triggered stop loss (loss protection)
        if (currentPrice.lt(trade.stopLossPrice)) {
          logger.warn(
            `${symbol} triggered stop loss at ${currentPrice.toString()} (loss: ${profitPct.toFixed(2)}%)`
          );
          await this.executeSell(symbol, 'stop_loss');
          break;
        }

        // Triggered trailing stop (profit protection)
        if (currentPrice.lt(trade.trailingStopPrice) && currentPrice.gt(trade.buyPrice)) {
          logger.info(
            `${symbol} triggered trailing stop at ${currentPrice.toString()} (P&L: ${profitPct.toFixed(2)}%)`
          );
          await this.executeSell(symbol, 'trailing_stop');
          break;
        }

        // Time-based capital recycling
        if (elapsedMinutes >= this.strategyConfig.maxHoldMinutes) {
          logger.info(
            `${symbol} reached max hold time (${this.strategyConfig.maxHoldMinutes}m), closing position at ${profitPct.toFixed(2)}%`
          );
          await this.executeSell(symbol, 'max_hold');
          break;
        }

        // Save state periodically
        await this.saveActiveTrades();

        // Wait before next check
        await this.sleep(this.config.checkInterval * 1000, signal);
      } catch (error) {
        logger.error(`Error monitoring ${symbol}: ${String(error)}`);
        await this.sleep(this.config.retryDelay * 1000, signal);
      }
    }

    logger.info(`Stopped monitoring ${symbol}`);
  }

  /**
   * Execute sell order and record completed trade
   */
  private async executeSell(
    symbol: MarketSymbol,
    reason: 'stop_loss' | 'trailing_stop' | 'manual' | 'max_hold' | 'slippage_guard'
  ): Promise<void> {
    const trade = this.activeTrades.get(symbol);
    if (!trade) {
      logger.error(`Cannot sell ${symbol}: trade not found`);
      return;
    }

    // Extract base asset from symbol (e.g., NPCUSDT -> NPC)
    const exchangeInfo = await this.api.getExchangeInfo();
    if (!exchangeInfo) {
      logger.error(`Cannot fetch exchange info for ${symbol}`);
      return;
    }

    const symbolInfo = exchangeInfo.symbols.find((s) => s.symbol === symbol);
    if (!symbolInfo) {
      logger.error(`Symbol ${symbol} not found in exchange info`);
      return;
    }

    const baseAsset = symbolInfo.baseAsset;

    // Fetch actual account balance to avoid "Oversold" errors
    const actualBalanceStr = await this.api.getAccountBalance(baseAsset);
    if (!actualBalanceStr) {
      logger.warn(
        `Cannot fetch balance for ${baseAsset} (asset not found or zero balance). Trade may have already been sold.`
      );

      // If balance is zero/not found, assume trade already sold and clean up
      logger.info(`Removing ${symbol} from active trades (no balance to sell)`);
      this.activeTrades.delete(symbol);
      this.monitoringTasks.get(symbol)?.abort();
      this.monitoringTasks.delete(symbol);
      await this.saveActiveTrades();
      return;
    }

    const actualBalance = new Decimal(actualBalanceStr);

    // Check if balance is essentially zero (dust)
    if (actualBalance.lessThan('0.00000001')) {
      logger.info(`Balance for ${baseAsset} is dust (${actualBalance.toString()}), cleaning up trade`);
      this.activeTrades.delete(symbol);
      this.monitoringTasks.get(symbol)?.abort();
      this.monitoringTasks.delete(symbol);
      await this.saveActiveTrades();
      return;
    }

    // Apply safety margin to account for fees, dust, and rounding
    const safetyMargin = new Decimal('0.98');
    const safeQuantity = actualBalance.mul(safetyMargin);

    const sellPrice = await this.placeMarketSell(symbol, safeQuantity);
    if (!sellPrice) {
      logger.error(`Failed to execute sell for ${symbol}`);
      return;
    }

    // Record completed trade
    await this.recordCompletedTrade(symbol, sellPrice, reason);

    // Remove from active trades
    this.activeTrades.delete(symbol);
    this.monitoringTasks.get(symbol)?.abort();
    this.monitoringTasks.delete(symbol);

    await this.saveActiveTrades();
  }

  /**
   * Record a completed trade
   */
  private async recordCompletedTrade(
    symbol: MarketSymbol,
    sellPrice: Decimal,
    reason: 'stop_loss' | 'trailing_stop' | 'manual' | 'max_hold' | 'slippage_guard'
  ): Promise<void> {
    const trade = this.activeTrades.get(symbol);
    if (!trade) return;

    const profitPct = sellPrice.minus(trade.buyPrice).div(trade.buyPrice).mul(100);
    const profitQuote = profitPct.div(100).mul(trade.investedQuote);
    const duration = (Date.now() - trade.startTime.getTime()) / 3600000; // hours

    const completedTrade: CompletedTrade = {
      ...this.serializeTrade(trade),
      sellPrice: sellPrice.toString(),
      sellTime: new Date().toISOString(),
      profitLossPct: profitPct.toFixed(2),
      profitLossQuote: profitQuote.toFixed(4),
      triggerReason: reason,
      durationHours: duration.toFixed(1),
    };

    const completedTrades = await loadJson<CompletedTrade[]>(COMPLETED_TRADES_FILE, []);
    completedTrades.push(completedTrade);
    await saveJson(COMPLETED_TRADES_FILE, completedTrades);

    logger.info(`Recorded completed trade: ${symbol} ${profitPct.toFixed(2)}% (${reason})`);
  }

  /**
   * Stop monitoring a specific trade
   */
  stopMonitoring(symbol: string): void {
    this.monitoringTasks.get(symbol)?.abort();
    this.monitoringTasks.delete(symbol);
    logger.info(`Stopped monitoring ${symbol}`);
  }

  /**
   * Determines whether another pyramid entry is allowed.
   */
  private shouldPyramid(trade: TradeState, profitPct: Decimal): boolean {
    if (!this.strategyConfig.aggressiveMode || !this.strategyConfig.pyramidingEnabled) {
      return false;
    }

    if (trade.pyramidEntries >= this.strategyConfig.maxPyramidEntries) {
      return false;
    }

    if (profitPct.lt(this.strategyConfig.pyramidTriggerPct)) {
      return false;
    }

    if (!trade.lastPyramidAt) {
      return true;
    }

    const lastPyramidMs = new Date(trade.lastPyramidAt).getTime();
    const minWaitMs = this.strategyConfig.minSecondsBetweenPyramids * 1000;
    return Date.now() - lastPyramidMs >= minWaitMs;
  }

  /**
   * Adds to an existing winning position and recomputes weighted average entry.
   */
  private async tryPyramid(symbol: MarketSymbol, trade: TradeState): Promise<void> {
    const addAmount = this.config.maxTradeAmount.mul(this.strategyConfig.pyramidSizePct).div(100);
    logger.info(
      `${symbol} pyramiding attempt ${trade.pyramidEntries + 1}/${this.strategyConfig.maxPyramidEntries} for ${addAmount.toString()} ${this.config.quoteCurrency}`
    );

    const add = await this.placeMarketBuy(symbol, addAmount, 2);
    if (!add) {
      logger.warn(`${symbol} pyramiding buy failed`);
      return;
    }
    if (!add.avgPrice.isFinite() || add.quantity.lte(0) || add.investedQuote.lte(0)) {
      logger.warn(`${symbol} pyramiding returned invalid fill; skipping state update`, {
        avgPrice: add.avgPrice.toString(),
        quantity: add.quantity.toString(),
        investedQuote: add.investedQuote.toString(),
      });
      return;
    }

    const prevQty = trade.quantity;
    const newQty = prevQty.plus(add.quantity);
    if (newQty.lte(0)) {
      return;
    }

    const weightedBuy = trade.buyPrice
      .mul(prevQty)
      .plus(add.avgPrice.mul(add.quantity))
      .div(newQty);

    trade.buyPrice = weightedBuy;
    trade.quantity = newQty;
    trade.investedQuote = trade.investedQuote.plus(add.investedQuote);
    trade.stopLossPrice = trade.buyPrice.mul(
      new Decimal(1).minus(this.config.stopLossPct.div(100))
    );
    trade.pyramidEntries += 1;
    trade.lastPyramidAt = new Date().toISOString();

    logger.info(
      `${symbol} pyramid entry filled: total qty=${trade.quantity.toString()}, new avg=${trade.buyPrice.toString()}, invested=${trade.investedQuote.toString()}`
    );
  }

  /**
   * Force immediate protective exit for an active trade.
   */
  async forceProtectiveExit(symbol: MarketSymbol): Promise<void> {
    await this.executeSell(symbol, 'slippage_guard');
  }

  /**
   * Prepare for shutdown (preserve active trades)
   */
  prepareForShutdown(): void {
    this.shuttingDown = true;
    logger.info('TradeManager preparing for shutdown');
  }

  /**
   * Shutdown all monitoring tasks
   */
  async shutdown(): Promise<void> {
    this.prepareForShutdown();

    // Stop all monitoring tasks
    for (const [symbol, controller] of this.monitoringTasks.entries()) {
      controller.abort();
      logger.info(`Stopped monitoring ${symbol}`);
    }

    // Save active trades
    if (this.activeTrades.size > 0) {
      await this.saveActiveTrades();
      logger.info(`Saved ${this.activeTrades.size} active trades for recovery`);
    }
  }

  /**
   * Get active trades count
   */
  getActiveTradesCount(): number {
    return this.activeTrades.size;
  }

  /**
   * Total quote amount currently at risk across active positions.
   */
  getTotalActiveExposure(): Decimal {
    let total = new Decimal(0);
    for (const trade of this.activeTrades.values()) {
      total = total.plus(trade.investedQuote);
    }
    return total;
  }

  /**
   * Interruptible sleep
   */
  private async sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        reject(new Error('Aborted'));
      });
    });
  }
}
