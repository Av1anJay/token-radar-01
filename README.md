# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Av1anJay/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Av1anJay/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar (radar-2): a pre-token protocol radar built from one sealed DefiLlama snapshot, ranked by a calibrated implied value, with a farm plan for every protocol on the board.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node.js 22.18 or later, standard library only, no network. This writes `out/board.json` (200 ranked rows), `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library. Open `out/dashboard/index.html` in a browser; the page renders entirely from `data.js`.

## Model (radar-2)

`implied = round(tvl_usd x category_multiple x chain_mult x growth_mult x maturity_mult)`

- The category multiple is calibrated from the snapshot itself: live-token protocols already trade, so the median of their market cap / TVL ratios (overall, and per category with shrinkage toward the overall median for categories with at least four live peers, clamped 0.05-0.80) says what a dollar of TVL is worth as a token.
- Chain breadth adds 2% per extra chain, capped at 10%.
- Growth is seven-day TVL change clamped to [-60, +120] percent at weight 0.5.
- Maturity rises from 0.6 to 1.0 over three years with no token; an unknown listing age uses 365 days.

The board covers every watchlist protocol (the floor) plus the strongest pre-token protocols below the $50M floor. Live-token protocols are shown separately at their real market caps and are never ranked. No protocol name is special-cased.

## Farm plans

Every row carries seven concrete steps derived from the protocol's own category, chains, TVL and age: verify the official site and contract, take the category's qualifying action with a stated capital amount, repeat it weekly, hold for a stated number of days, check only official claim links, log every transaction, and exit. Costs and times are stated per step. Farming carries smart-contract and scam risk; nothing here is a guaranteed return or financial advice.

## License

MIT, see LICENSE.

---

Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards
