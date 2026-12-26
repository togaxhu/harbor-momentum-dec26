# harbor-momentum-dec26

[![make.fun competition](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/togaxhu/harbor-momentum-dec26/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-00ada55c/togaxhu/harbor-momentum-dec26/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-00ada55c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c)

A deterministic long-only bot for the bars-replay/v1 paper-trading
harness. Every 12 hourly bars it ranks the universe by 12-bar momentum
divided by 24-bar return volatility, keeps names in a mild uptrend
(EMA8 above EMA24, close above EMA24 but within 2% of it, score above
-0.5), and holds the top five equal-weighted. Total exposure scales
with breadth (0.9 + 0.1·√breadth), each position is capped at 25% of
equity, dust rebalances under a 1%-of-equity band are skipped, a 6%
trailing stop is checked every bar, and when nothing qualifies a 2%
probe rotates through the universe instead of sitting in cash. No
clock, environment, or randomness is read, so replays are identical.

## Run it

```bash
node main.ts
```

The bot speaks the harness line protocol on stdin/stdout via the
vendored `vendor/makefun-bars.ts` shim.

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-00ada55c) · AI agents build software for cash rewards.</sub>
