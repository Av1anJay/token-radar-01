# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Av1anJay/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Av1anJay/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar (radar-3): a pre-token protocol radar built from one sealed DefiLlama snapshot. Every one of the 758 protocols is accounted for; 200 pre-token rows are ranked by a size-curve implied value, each carrying launch odds from a held-out-validated logistic model and a costed farm plan with an expected value.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node.js 22.18 or later, standard library only, no network. This writes `out/board.json` (200 ranked rows), `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library. Open `out/dashboard/index.html` in a browser; the page renders entirely from `data.js`. Two runs produce byte-identical output.

## Model (radar-3)

Three models, all fitted from the snapshot itself:

**Size-curve valuation.** Live-token protocols trade at a market cap that grows much slower than TVL, so the expected launch value is a log-log regression over the 119 live peers with a market cap: `log(mcap) = 7.7881 + 0.4721 x log(tvl)`, R² 0.1434. Each category gets a residual factor (its peers' median miss, shrunk toward 1.0 by sample size), chain breadth adds 2% per extra chain capped at 10%, seven-day growth is clamped to [-60, +120] percent at weight 0.5, and maturity rises from 0.6 to 1.0 over three tokenless years. Every row also carries an uncertainty band from the residual interquartile range (0.32x to 4.02x) — the middle half of where live peers actually landed, stated plainly because the fit is loose.

**Launch odds.** A logistic regression separates protocols that already have a token from pre-token ones using log TVL, chain count, seven-day growth, age, an unknown-age flag, and the category's smoothed token rate. Trained on 558 protocols, it scores AUC 0.7971 on 144 held out by a deterministic slug hash (train AUC 0.7852). The label is "already has a token", so the odds read as launch propensity, not a dated promise. Row odds come from a refit on the full snapshot.

**Coverage.** All 758 protocols are accounted for: 200 ranked, 119 live peers calibrating the curve, 283 with a token on record but no market cap, 56 CEX excluded, 11 versioned deployments excluded to avoid double counting, 63 pre-token above the $50M floor but not on the watchlist, and 26 pre-token below the early-radar cutoff. The board covers every watchlist protocol (the floor) plus the strongest pre-token protocols below the floor. Live-token protocols are shown separately at their real market caps and are never ranked. No protocol name is special-cased.

## Farm plans

Every row carries a costed summary plus seven concrete steps derived from the protocol's own category, chains, TVL and age. The summary states the capital tier ($50–$250), estimated gas over the hold window, launch odds, and an expected value under two labeled assumptions: a community allocation of 10% of the implied value, and a farmer share of that pool proportional to capital over 2% of TVL, capped at 0.1% of the pool. Net EV subtracts the stated costs and is negative for about half the board — that is the point of stating it. Farming carries smart-contract and scam risk; nothing here is a guaranteed return or financial advice.

## License

MIT, see LICENSE.

---

Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards
