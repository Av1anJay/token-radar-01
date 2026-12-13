// Radar model, third revision ("radar-3").
//
// One sealed DefiLlama snapshot goes in; one ranked pre-token board comes
// out, plus an accounting of every protocol in the snapshot. Three models
// run side by side, all fitted from the snapshot itself, nothing fetched:
//
// 1. Size-curve valuation. Live-token protocols in the same snapshot trade
//    at a market cap that grows much slower than TVL: a dollar of TVL in a
//    $5M protocol is priced far higher than a dollar in a $5B one. So the
//    expected launch value is a log-log regression of market cap on TVL
//    over the live peers, not one flat mcap/TVL multiple. Each category
//    then gets a residual factor (its peers' median miss, shrunk toward
//    1.0 by sample size), and the residual quartiles give an uncertainty
//    band around every row. Growth and maturity adjustments from radar-2
//    stay: seven-day TVL change at half weight, and a patience ramp over
//    three tokenless years.
//
// 2. Launch odds. A small logistic regression separates protocols that
//    already have a token from pre-token ones using log TVL, chain count,
//    seven-day growth, age, an unknown-age flag, and the category's
//    smoothed token rate. It is trained on four fifths of the snapshot
//    (split by a slug hash, so the split is deterministic) and scored on
//    the held-out fifth; the held-out AUC is reported as-is. The odds a
//    pre-token row carries come from a refit on the full snapshot. The
//    label is "already has a token", so the odds read as launch
//    propensity, not a dated promise.
//
// 3. Costed farm plan. Every row states its capital tier, gas estimate,
//    and an expected value under two labeled assumptions: a community
//    allocation of 10% of the implied value, and a farmer share of that
//    pool proportional to capital over 2% of TVL (capped). EV is odds
//    times that share; net EV subtracts the stated costs. Assumptions,
//    not forecasts.
//
// Every watchlist slug is always on the board; the strongest pre-token
// protocols under the snapshot floor fill the rest. Live-token protocols
// are never ranked. The coverage ledger accounts for all protocols in
// the snapshot: ranked, live, or excluded with the reason. No slug, name
// or category is special-cased.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.205,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

export const MODEL_VERSION = 'radar-3';
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;

// Farm-plan assumptions, stated wherever the numbers appear.
export const COMMUNITY_ALLOCATION = 0.1;
export const ELIGIBLE_TVL_SHARE = 0.02;
export const POOL_SHARE_CAP = 0.001;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface FarmPlan {
  capital_usd: number;
  est_cost_usd: number;
  launch_odds: number;
  expected_value_usd: number;
  net_ev_usd: number;
  assumptions: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  launch_odds: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_plan: FarmPlan;
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  launch_odds: number;
  base_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_plan: FarmPlan;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface CalibrationRow {
  category: string;
  live_count: number;
  median_ratio: number;
  multiple: number;
}

export interface SizeCurve {
  live_count: number;
  intercept: number;
  slope: number;
  r_squared: number;
  band_low_mult: number;
  band_high_mult: number;
  category_factors: { category: string; live_count: number; factor: number }[];
}

export interface OddsModel {
  train_count: number;
  held_out_count: number;
  train_auc: number;
  held_out_auc: number;
  weights: number[];
  feature_names: string[];
}

export interface Coverage {
  total: number;
  counts: Record<string, number>;
  legend: Record<string, string>;
  rows: [string, string][];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  calibration: {
    live_count: number;
    overall_median: number;
    by_category: CalibrationRow[];
  };
  size_curve: SizeCurve;
  odds_model: OddsModel;
  coverage: Coverage;
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 86_400_000;
const RATIO_MIN = 0.01;
const RATIO_MAX = 3;
const MULTIPLE_MIN = 0.05;
const MULTIPLE_MAX = 0.8;
const MIN_PEERS = 4;
const SHRINK_WEIGHT = 4;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function middleValue(values: number[]): number {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  const centre = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 1 ? ordered[centre]! : (ordered[centre - 1]! + ordered[centre]!) / 2;
}

function quantile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.floor(fraction * ordered.length))]!;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / MS_PER_DAY));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED_NAME.test(p.name);
}

function liveRatio(p: SnapshotProtocol): number {
  return clamp(p.mcap_usd! / p.tvl_usd, RATIO_MIN, RATIO_MAX);
}

function isLivePeer(p: SnapshotProtocol): boolean {
  return !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;
}

/** Median market-cap/TVL of the snapshot's live tokens, overall and per category. */
export function calibrate(snapshot: Snapshot): RadarData['calibration'] {
  const peers = snapshot.protocols.filter(isLivePeer);
  const allRatios = peers.map(liveRatio).filter((r) => Number.isFinite(r) && r > 0);
  const overall = allRatios.length > 0 ? middleValue(allRatios) : MODEL.base_multiple;

  const grouped = new Map<string, number[]>();
  for (const peer of peers) {
    const bucket = peer.category ?? 'Other';
    const list = grouped.get(bucket);
    if (list === undefined) grouped.set(bucket, [liveRatio(peer)]);
    else list.push(liveRatio(peer));
  }

  const by_category: CalibrationRow[] = [...grouped.entries()]
    .map(([category, values]) => {
      const med = middleValue(values);
      const estimate =
        values.length >= MIN_PEERS ? (values.length * med + SHRINK_WEIGHT * overall) / (values.length + SHRINK_WEIGHT) : overall;
      return {
        category,
        live_count: values.length,
        median_ratio: round4(med),
        multiple: round4(clamp(estimate, MULTIPLE_MIN, MULTIPLE_MAX)),
      };
    })
    .sort((a, b) => b.live_count - a.live_count || (a.category < b.category ? -1 : 1));

  return { live_count: peers.length, overall_median: round4(overall), by_category };
}

/**
 * Log-log size curve: log(mcap) = intercept + slope * log(tvl), fitted by
 * least squares over the live peers. Category factors are the peers'
 * median log-residual per category, shrunk toward zero by sample size.
 * The band multipliers are the residual quartiles, so a row's low/high
 * implied values are the middle half of where live peers actually landed.
 */
export function fitSizeCurve(snapshot: Snapshot): SizeCurve {
  const peers = snapshot.protocols.filter(isLivePeer);
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const meanX = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const meanY = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < xs.length; i++) {
    cov += (xs[i]! - meanX) * (ys[i]! - meanY);
    varX += (xs[i]! - meanX) ** 2;
    varY += (ys[i]! - meanY) ** 2;
  }
  const slope = varX > 0 ? cov / varX : 1;
  const intercept = meanY - slope * meanX;
  const residuals = peers.map((p, i) => ys[i]! - (intercept + slope * xs[i]!));
  const ssRes = residuals.reduce((a, r) => a + r * r, 0);
  const rSquared = varY > 0 ? 1 - ssRes / varY : 0;

  const grouped = new Map<string, number[]>();
  peers.forEach((p, i) => {
    const bucket = p.category ?? 'Other';
    const list = grouped.get(bucket);
    if (list === undefined) grouped.set(bucket, [residuals[i]!]);
    else list.push(residuals[i]!);
  });
  const category_factors = [...grouped.entries()]
    .map(([category, values]) => {
      const shrunk = (values.length / (values.length + SHRINK_WEIGHT)) * middleValue(values);
      return { category, live_count: values.length, factor: round4(clamp(Math.exp(shrunk), 0.25, 4)) };
    })
    .sort((a, b) => b.live_count - a.live_count || (a.category < b.category ? -1 : 1));

  return {
    live_count: peers.length,
    intercept: round4(intercept),
    slope: round4(slope),
    r_squared: round4(rSquared),
    band_low_mult: round4(Math.exp(quantile(residuals, 0.25))),
    band_high_mult: round4(Math.exp(quantile(residuals, 0.75))),
    category_factors,
  };
}

function breadthFactor(p: SnapshotProtocol): number {
  const extraChains = clamp(p.chains.length - 1, 0, 5);
  return 1 + extraChains * 0.02;
}

function categoryFactor(p: SnapshotProtocol, curve: SizeCurve): number {
  const hit = curve.category_factors.find((r) => r.category === (p.category ?? 'Other'));
  return hit === undefined ? 1 : hit.factor;
}

/** Expected launch market cap from the size curve, before growth/maturity. */
export function expectedMcap(p: SnapshotProtocol, curve: SizeCurve): number {
  const base = Math.exp(curve.intercept + curve.slope * Math.log(Math.max(1, p.tvl_usd)));
  return base * categoryFactor(p, curve) * breadthFactor(p);
}

// --- Launch odds -------------------------------------------------------

const ODDS_FEATURES = [
  'intercept',
  'log10_tvl_minus_7',
  'chains_capped_over_5',
  'change_7d_clamped_over_100',
  'age_years_capped_5',
  'age_unknown',
  'category_token_rate',
];

/** Deterministic slug hash (FNV-1a) so the held-out split never moves. */
function slugHash(slug: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function categoryTokenRates(rows: SnapshotProtocol[]): Map<string, number> {
  const tally = new Map<string, [number, number]>();
  for (const p of rows) {
    const bucket = p.category ?? 'Other';
    const entry = tally.get(bucket) ?? [0, 0];
    entry[1] += 1;
    if (!isPreToken(p)) entry[0] += 1;
    tally.set(bucket, entry);
  }
  const rates = new Map<string, number>();
  for (const [bucket, [live, total]] of tally) rates.set(bucket, (live + 2) / (total + 4));
  return rates;
}

function oddsFeatures(p: SnapshotProtocol, asOf: string, rates: Map<string, number>): number[] {
  const age = ageDays(asOf, p.listed_at);
  return [
    1,
    Math.log10(Math.max(1, p.tvl_usd)) - 7,
    Math.min(p.chains.length, 10) / 5,
    clamp(numOr(p.change_7d, 0), -60, 120) / 100,
    age === null ? 1 : Math.min(age, 1825) / 365,
    age === null ? 1 : 0,
    rates.get(p.category ?? 'Other') ?? 0.5,
  ];
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

function trainLogistic(rows: SnapshotProtocol[], asOf: string, rates: Map<string, number>): number[] {
  const xs = rows.map((p) => oddsFeatures(p, asOf, rates));
  const ys = rows.map((p) => (isPreToken(p) ? 0 : 1));
  const weights = new Array(ODDS_FEATURES.length).fill(0);
  const epochs = 3000;
  const rate = 0.5;
  const l2 = 0.01;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = new Array(ODDS_FEATURES.length).fill(0);
    for (let i = 0; i < xs.length; i++) {
      const z = weights.reduce((sum, w, j) => sum + w * xs[i]![j]!, 0);
      const err = sigmoid(z) - ys[i]!;
      for (let j = 0; j < weights.length; j++) grad[j] += err * xs[i]![j]!;
    }
    for (let j = 0; j < weights.length; j++) {
      weights[j] -= rate * (grad[j] / Math.max(1, xs.length) + (j > 0 ? l2 * weights[j] : 0));
    }
  }
  return weights;
}

function aucScore(rows: SnapshotProtocol[], asOf: string, rates: Map<string, number>, weights: number[]): number {
  const scored = rows.map((p) => ({
    score: weights.reduce((sum, w, j) => sum + w * oddsFeatures(p, asOf, rates)[j]!, 0),
    label: isPreToken(p) ? 0 : 1,
  }));
  const pos = scored.filter((s) => s.label === 1).map((s) => s.score);
  const neg = scored.filter((s) => s.label === 0).map((s) => s.score);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

export interface OddsFit {
  model: OddsModel;
  score: (p: SnapshotProtocol) => number;
}

/**
 * Fit the odds model with an honest held-out read: train on the four
 * fifths whose slug hash is not 0 mod 5, report AUC on the held-out
 * fifth, then refit on everything for the odds rows carry.
 */
export function fitOdds(snapshot: Snapshot): OddsFit {
  const rows = snapshot.protocols.filter((p) => p.category !== 'CEX');
  const train = rows.filter((p) => slugHash(p.slug) % 5 !== 0);
  const heldOut = rows.filter((p) => slugHash(p.slug) % 5 === 0);
  const trainRates = categoryTokenRates(train);
  const splitWeights = trainLogistic(train, snapshot.as_of, trainRates);
  const fullRates = categoryTokenRates(rows);
  const fullWeights = trainLogistic(rows, snapshot.as_of, fullRates);
  return {
    model: {
      train_count: train.length,
      held_out_count: heldOut.length,
      train_auc: round4(aucScore(train, snapshot.as_of, trainRates, splitWeights)),
      held_out_auc: round4(aucScore(heldOut, snapshot.as_of, trainRates, splitWeights)),
      weights: fullWeights.map(round4),
      feature_names: ODDS_FEATURES,
    },
    score: (p) =>
      round4(sigmoid(fullWeights.reduce((sum, w, j) => sum + w * oddsFeatures(p, snapshot.as_of, fullRates)[j]!, 0))),
  };
}

// --- Board -------------------------------------------------------------

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  curve: SizeCurve,
): { implied: number; low: number; high: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; multiple: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = clamp(numOr(protocol.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const expected = expectedMcap(protocol, curve);
  // Round the factors first and build the implied value from the rounded
  // numbers, so the dashboard's recomputation lands on the same dollar.
  const growthRounded = round4(growthMult);
  const maturityRounded = round4(maturityMult);
  const multiple = Math.round((expected / Math.max(1, protocol.tvl_usd)) * 1e6) / 1e6;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthRounded * maturityRounded));
  const low = Math.max(1, Math.round(implied * curve.band_low_mult));
  const high = Math.max(low, Math.round(implied * curve.band_high_mult));
  return { implied, low, high, growthPct, growthMult: growthRounded, maturityMult: maturityRounded, age, multiple };
}

function slugIndex(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  const index = new Map<string, SnapshotProtocol>();
  for (const p of protocols) index.set(p.slug, p);
  return index;
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const curve = fitSizeCurve(snapshot);
  const odds = fitOdds(snapshot);
  const index = slugIndex(snapshot.protocols);

  const picked = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) picked.set(slug, p);
  }

  const early = snapshot.protocols
    .filter((p) => !picked.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) picked.set(p.slug, p);

  const scored = [...picked.values()].map((p) => ({
    p,
    ...impliedValue(p, snapshot.as_of, model, curve),
    odds: odds.score(p),
  }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_low_usd: s.low,
    implied_high_usd: s.high,
    launch_odds: s.odds,
    model: {
      base_multiple: s.multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_plan: farmPlan(s.p, s.age, s.implied, s.odds),
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** Account for every protocol in the snapshot, ranked or not. */
export function buildCoverage(snapshot: Snapshot, board: BoardRow[]): Coverage {
  const ranked = new Set(board.map((r) => r.slug));
  const watchlist = new Set(snapshot.watchlist);
  const legend: Record<string, string> = {
    ranked: 'on the pre-token board',
    'live-peer': 'token already trades with a market cap; calibrates the size curve, never ranked',
    'live-no-mcap': 'token on record but no market cap in the snapshot; set aside, never ranked',
    cex: 'centralized exchange; excluded from ranking and calibration',
    'versioned-name': 'pre-token but a versioned deployment of a parent protocol; excluded to avoid double counting',
    'below-early-cutoff': 'pre-token under the floor but below the early-radar TVL cutoff for this board',
    'above-floor-not-watchlist': 'pre-token at or above the floor but not on the watchlist',
  };
  const counts: Record<string, number> = {};
  const rows: [string, string][] = snapshot.protocols.map((p) => {
    let status: string;
    if (ranked.has(p.slug)) status = 'ranked';
    else if (p.category === 'CEX') status = 'cex';
    else if (!isPreToken(p)) status = isLivePeer(p) ? 'live-peer' : 'live-no-mcap';
    else if (VERSIONED_NAME.test(p.name)) status = 'versioned-name';
    else if (p.tvl_usd >= snapshot.floor_usd && !watchlist.has(p.slug)) status = 'above-floor-not-watchlist';
    else status = 'below-early-cutoff';
    counts[status] = (counts[status] ?? 0) + 1;
    return [p.slug, status];
  });
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { total: snapshot.protocols.length, counts, legend, rows };
}

export function stepText(step: FarmStep): string {
  let line = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (line.length > 600) line = `${line.slice(0, 596)}...`;
  if (line.length < 20) line = `${line} Hold the position and check the protocol's own page.`;
  return line;
}

function firstChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalTier(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdWindow(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function gasEstimate(p: SnapshotProtocol, capital: number): number {
  const chain = firstChain(p);
  return chain.toLowerCase() === 'ethereum' ? 12 : capital >= 150 ? 8 : 4;
}

/**
 * The costed summary behind the farm steps: capital at risk, gas over the
 * hold window, and expected value under the two labeled assumptions at
 * the top of this file. Net EV can be negative; that is the point of
 * stating it.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null, implied: number, odds: number): FarmPlan {
  const capital = capitalTier(p);
  const hold = holdWindow(age);
  const weeks = Math.ceil(hold / 7);
  const gas = gasEstimate(p, capital);
  const estCost = Math.round((3 + gas + 2 * weeks + gas) * 100) / 100;
  const poolShare = Math.min(POOL_SHARE_CAP, capital / Math.max(1, ELIGIBLE_TVL_SHARE * p.tvl_usd));
  const expected = Math.round(odds * implied * COMMUNITY_ALLOCATION * poolShare * 100) / 100;
  return {
    capital_usd: capital,
    est_cost_usd: estCost,
    launch_odds: odds,
    expected_value_usd: expected,
    net_ev_usd: Math.round((expected - estCost) * 100) / 100,
    assumptions:
      `Assumes a community allocation of ${COMMUNITY_ALLOCATION * 100}% of the implied value and a farmer share of that pool ` +
      `proportional to $${capital} over ${ELIGIBLE_TVL_SHARE * 100}% of TVL, capped at ${POOL_SHARE_CAP * 100}% of the pool. ` +
      `Costs are gas only; the $${capital} capital stays at smart-contract risk. An assumption, not a forecast.`,
  };
}

function qualifyingAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const kind = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (kind.includes('lend') || kind.includes('cdp') || kind.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it and repay it the same week.`;
  if (kind.includes('dex') || kind.includes('yield') || kind.includes('leveraged farm'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and make one swap through the same pool.`;
  if (kind.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds in one app on the destination chain.`;
  if (kind.includes('staking') || kind.includes('restak'))
    return `Stake $${capital} of the chain's staking asset through ${name}, keep the receipt token, and do not unstake in the first week.`;
  if (kind.includes('perpetual') || kind.includes('derivative'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small, fully hedged position with a stop.`;
  if (kind.includes('prediction')) return `Fund $${capital} and place one small market position on ${name}, sized so a total loss is acceptable.`;
  if (kind.includes('curator') || kind.includes('allocator'))
    return `Deposit $${capital} into a ${name} vault on ${chain}, keep the shares, and note the vault's curator and fee.`;
  if (kind.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the same wallet.`;
  if (kind.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it; check the issuer and redemption terms first.`;
  if (kind.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy document.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = capitalTier(p);
  const hold = holdWindow(age);
  const action = qualifyingAction(p, capital, chain);
  const gas = gasEstimate(p, capital);
  return [
    {
      text: `Open ${p.name} only from its official site or docs, verify the contract address there, and use a fresh wallet that holds only the funds you plan to farm.`,
      cost: 'under $3 of gas for the first transaction; never pay anyone to claim',
      time: '10 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas on ${chain}`,
      time: '15 minutes to set up',
    },
    {
      text: `Repeat one qualifying action each week on ${chain} (deposit, borrow, swap, stake or vote, as the protocol counts it) and screenshot the points balance if it shows one.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, and do not move it to a new wallet mid-way.`,
      cost: `the $${capital} stays in the position and remains at smart-contract risk`,
      time: `${hold} days`,
    },
    {
      text: `Check the protocol's own points, rewards or governance page weekly, and claim only from a link it publishes itself, never from a DM or a copied site.`,
      cost: 'no fee to check; a claim that asks for a fee or seed phrase is a scam',
      time: '10 minutes a week',
    },
    {
      text: `Write the wallet, dates, amounts and every transaction hash in a farm log, with the exit step you will use if TVL falls by half.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Exit in one transaction per position, keep the log and hashes for taxes, and leave a small balance behind only if you intend to keep farming ${p.name}.`,
      cost: `about $${gas} of gas to unwind`,
      time: '15 minutes',
    },
  ];
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    launch_odds: row.launch_odds,
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_plan: row.farm_plan,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: { ...model, base_multiple: calibration.overall_median },
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    calibration,
    size_curve: fitSizeCurve(snapshot),
    odds_model: fitOdds(snapshot).model,
    coverage: buildCoverage(snapshot, board),
  };
  return { board, radar };
}

function readProtocol(v: unknown, i: number): SnapshotProtocol {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
  const p = v as Record<string, unknown>;
  if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
    throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
  }
  return {
    slug: p.slug,
    name: p.name,
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: p.tvl_usd,
    change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
    symbol: typeof p.symbol === 'string' ? p.symbol : null,
  };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0)
    throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string'))
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols: o.protocols.map(readProtocol),
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.launch_odds >= 0 && r.launch_odds <= 1)) return `${r.slug} has launch odds ${r.launch_odds}`;
    if (r.implied_low_usd > r.implied_value_usd || r.implied_high_usd < r.implied_value_usd)
      return `${r.slug} has an uncertainty band that misses its implied value`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
