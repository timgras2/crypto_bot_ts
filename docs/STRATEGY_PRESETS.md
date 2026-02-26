# Strategy Presets

Three high-risk templates are available:

- `.env.aggressive`: High risk, still somewhat selective.
- `.env.hyper`: Very high risk with faster scaling into winners.
- `.env.degen`: Maximum aggression, highest volatility and drawdown potential.

## How To Activate

PowerShell:

```powershell
Copy-Item .env.hyper .env -Force
```

Git Bash:

```bash
cp .env.hyper .env
```

Then fill in your `MEXC_API_KEY` and `MEXC_API_SECRET` in `.env`.

## Suggested Path

1. Start with `.env.aggressive` for 24-48 hours.
2. Move to `.env.hyper` if slippage and drawdown are acceptable.
3. Use `.env.degen` only if you accept frequent large drawdowns.

## Risk Notes

- `MAX_TRADE_AMOUNT`, `MAX_CONCURRENT_TRADES`, and `PYRAMID_SIZE_PCT` drive exposure the most.
- `STOP_LOSS_PCT` and `MAX_ALLOWED_SLIPPAGE_PCT` are intentionally loose in higher presets.
- `CHECK_INTERVAL` is lower in higher presets, increasing reaction speed and API activity.
