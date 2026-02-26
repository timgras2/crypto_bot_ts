# V4 Entry Model (Data Sources)

The v4 model is a pre-entry quality gate used on pullback signals. It only allows entries when market structure and microstructure are acceptable.

## Data Sources

1. Trend (symbol)
- Endpoint: `GET /api/v3/klines`
- Pair: candidate symbol (e.g. `AIVUSDT`)
- Interval: `15m`
- Config: `V4_TREND_LOOKBACK_CANDLES`
- Metric: percent return over lookback (`trendPct`)

2. Relative Strength vs benchmark
- Endpoint: `GET /api/v3/klines`
- Pair: `V4_BENCHMARK_SYMBOL` (default `BTCUSDT`)
- Interval: `15m`
- Config: `V4_TREND_LOOKBACK_CANDLES`
- Metric: `relativeStrengthPct = symbolTrendPct - benchmarkTrendPct`

3. Volatility regime (ATR%)
- Endpoint: `GET /api/v3/klines`
- Pair: candidate symbol
- Interval: `1m`
- Config: `V4_ATR_LOOKBACK_CANDLES`
- Metric: average true range normalized to percent (`atrPct`)

4. Spread + top-of-book depth
- Endpoint: `GET /api/v3/depth`
- Pair: candidate symbol
- Limit: top 5 levels
- Metrics:
  - `spreadBps` from best bid/ask
  - `topDepthQuote` from best bid+ask quote value

## Decision Logic

Hard rejects:
- Trend below `V4_TREND_MIN_PCT`
- Relative strength below `V4_RELATIVE_STRENGTH_MIN_PCT`
- ATR outside `[V4_ATR_MIN_PCT, V4_ATR_MAX_PCT]`
- Spread above `V4_MAX_SPREAD_BPS`
- Top depth below `V4_MIN_TOP_DEPTH_MULTIPLIER * tradeSize`

If all hard checks pass, a score is computed (0-100). Entry passes only when:
- `score >= V4_MIN_SCORE`

## Runtime Integration

- Pullback candidate must pass:
  1. Pullback pattern checks
  2. v4 quality model (if `ENABLE_V4_ENTRY_MODEL=true`)
  3. Existing entry/risk checks (volume sizing, cooldown, slippage, etc.)
