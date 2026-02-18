# Preset Comparison

This quick reference compares the three high-risk profiles:

- `.env.aggressive` (least extreme)
- `.env.hyper` (middle)
- `.env.degen` (most extreme)

All three presets are configured for pullback entries (not new listings):

- `ENABLE_NEW_LISTING_TRIGGER=false`
- `ENABLE_PULLBACK_TRIGGER=true`

## Core Differences

| Setting | Aggressive | Hyper | Degen | Effect |
|---|---:|---:|---:|---|
| `MAX_TRADE_AMOUNT` | 20 | 40 | 75 | Position size per trade |
| `MAX_CONCURRENT_TRADES` | 4 | 6 | 10 | Portfolio leverage / spread |
| `CHECK_INTERVAL` (sec) | 8 | 6 | 3 | Reaction speed |
| `COOLDOWN_MINUTES` | 60 | 20 | 0 | Re-entry frequency |
| `MAX_ALLOWED_SLIPPAGE_PCT` | 10 | 14 | 25 | Fill quality tolerance |

## Pullback Trigger Sensitivity

| Setting | Aggressive | Hyper | Degen | Interpretation |
|---|---:|---:|---:|---|
| `PULLBACK_SCAN_MARKETS_PER_CYCLE` | 40 | 60 | 100 | Opportunity search breadth |
| `PULLBACK_LOOKBACK_CANDLES` | 20 | 18 | 15 | Pattern horizon (1m candles) |
| `PULLBACK_MIN_IMPULSE_PCT` | 5.0 | 4.5 | 3.0 | Required prior run-up |
| `PULLBACK_MIN_RETRACE_PCT` | 2.0 | 1.8 | 1.0 | Minimum dip depth |
| `PULLBACK_MAX_RETRACE_PCT` | 16 | 20 | 25 | Maximum dip depth allowed |
| `PULLBACK_MIN_BOUNCE_PCT` | 0.6 | 0.5 | 0.3 | Confirmation strength |

## Pyramiding Pressure

| Setting | Aggressive | Hyper | Degen | Effect |
|---|---:|---:|---:|---|
| `MAX_PYRAMID_ENTRIES` | 2 | 3 | 5 | Adds per winner |
| `PYRAMID_TRIGGER_PCT` | 16 | 14 | 10 | Add-on trigger threshold |
| `PYRAMID_SIZE_PCT` | 80 | 110 | 150 | Add-on size vs base trade |
| `MIN_SECONDS_BETWEEN_PYRAMIDS` | 40 | 30 | 20 | Add-on cadence |

## Practical Guidance

- Start with `aggressive` for live validation.
- Move to `hyper` once you are satisfied with fills and drawdowns.
- Use `degen` only if you accept very high volatility and rapid capital swings.
