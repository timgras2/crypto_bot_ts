import Decimal from 'decimal.js';
import { StrategyConfig, TickerResponse, TradingConfig } from '../types.js';

export interface StrategyDecision {
  shouldTrade: boolean;
  tradeAmount: Decimal;
  reason: string;
}

/**
 * Entry decision engine for listing-based momentum strategy.
 */
export class StrategyEngine {
  private readonly minOrderSize = new Decimal(1);

  constructor(
    private readonly tradingConfig: TradingConfig,
    private readonly strategyConfig: StrategyConfig
  ) {}

  decideEntry(params: {
    ticker: TickerResponse | null;
    skipVolumeCheck: boolean;
    activeTradesCount: number;
    onCooldown: boolean;
  }): StrategyDecision {
    const { ticker, skipVolumeCheck, activeTradesCount, onCooldown } = params;

    if (onCooldown) {
      return {
        shouldTrade: false,
        tradeAmount: new Decimal(0),
        reason: 'Skipped: market on cooldown',
      };
    }

    if (activeTradesCount >= this.strategyConfig.maxConcurrentTrades) {
      return {
        shouldTrade: false,
        tradeAmount: new Decimal(0),
        reason: `Skipped: max concurrent trades reached (${this.strategyConfig.maxConcurrentTrades})`,
      };
    }

    const baseThreshold = this.tradingConfig.maxTradeAmount.mul(
      this.strategyConfig.minVolumeMultiplier
    );

    if (!ticker) {
      const reducedByPct = this.tradingConfig.maxTradeAmount
        .mul(this.strategyConfig.reducedSizeNoTickerPct)
        .div(100);
      return {
        shouldTrade: true,
        tradeAmount: Decimal.max(
          this.minOrderSize,
          Decimal.min(reducedByPct, this.strategyConfig.reducedSizeNoTickerCap)
        ),
        reason: 'No ticker yet: reduced entry size',
      };
    }

    const volume = new Decimal(ticker.quoteVolume);
    if (!skipVolumeCheck && volume.lt(baseThreshold)) {
      return {
        shouldTrade: false,
        tradeAmount: new Decimal(0),
        reason: `Skipped: insufficient volume (${volume.toString()} < ${baseThreshold.toString()})`,
      };
    }

    if (!this.strategyConfig.dynamicSizingEnabled) {
      return {
        shouldTrade: true,
        tradeAmount: this.tradingConfig.maxTradeAmount,
        reason: 'Dynamic sizing disabled: using fixed max trade amount',
      };
    }

    const mediumThreshold = baseThreshold.mul(this.strategyConfig.mediumVolumeThresholdMultiplier);
    const highThreshold = baseThreshold.mul(this.strategyConfig.highVolumeThresholdMultiplier);

    let sizePct = this.strategyConfig.lowVolumeSizePct;
    let bucket = 'low';

    if (volume.gte(highThreshold)) {
      sizePct = this.strategyConfig.highVolumeSizePct;
      bucket = 'high';
    } else if (volume.gte(mediumThreshold)) {
      sizePct = this.strategyConfig.mediumVolumeSizePct;
      bucket = 'medium';
    }

    const sizedAmount = this.tradingConfig.maxTradeAmount.mul(sizePct).div(100);

    return {
      shouldTrade: true,
      tradeAmount: Decimal.max(
        this.minOrderSize,
        Decimal.min(sizedAmount, this.tradingConfig.maxTradeAmount)
      ),
      reason: `Dynamic size (${bucket} volume): ${sizePct.toString()}% of max`,
    };
  }
}
