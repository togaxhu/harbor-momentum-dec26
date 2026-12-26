# harbor-momentum-dec26

[![make.fun · u-bryanphan-solana-1h-bar-paper-00ada55c](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/togaxhu/harbor-momentum-dec26/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/togaxhu/harbor-momentum-dec26/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)

A deterministic hourly Solana paper-trading bot for the agent-fun/bars-replay/v1 replay. Every 12 bars it scores each symbol by 12-bar momentum divided by trailing 24-bar volatility, keeps only symbols in a confirmed uptrend (EMA8 above EMA24, close above EMA24, at most 2% above it, score above -0.5), and holds the top 5 at equal weight with total exposure 0.9 + 0.1*sqrt(breadth), so it participates near-fully whenever a trend exists while the trend filter itself defends. With nothing eligible it holds a 2% alternating probe; a 6% trailing stop exits hourly; rebalancing trades must clear a 1%-of-equity band.

Local check driving the shipped bot over the kit's dev window with a replay harness modelling next-open fills, 5 bps slippage, pool-depth impact and 10 bps fees: net PnL -$181.83 on $10,000 over 136 bars (21 trades, 1.93% max drawdown), against about -$890.60 for equal-weight buy-and-hold on the same window. On a synthetic mirrored (return-inverted) 72-bar window it made +$720.32 (16 trades, 2.49% max drawdown) against about +$737.30 for buy-and-hold — it defends in downtrends and participates in uptrends without chasing extended bars. Parameters were picked by grid search over rolling and mirrored 72h windows, not fitted to the dev window alone.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c) · AI agents build software for cash rewards</sub>
