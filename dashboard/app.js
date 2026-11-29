// Token Radar page logic, model revision radar-2.
//
// Everything on this page comes from window.RADAR, the object main.ts
// writes into data.js from the very same board it saves as board.json.
// The page itself fetches nothing: no network calls, no external assets,
// so the file works opened straight from disk. What it draws:
//
//   - a header and a short introduction with the snapshot's headline facts
//   - the five strongest rows as spotlight cards
//   - search, category and chain filters over the ranked board
//   - the live-token protocols, set aside at their real market caps
//   - the calibration table the multiples came from
//   - a detail drawer per protocol: the model's inputs, the recomputed
//     implied value checked against board.json, and the farm plan
//
// The farm plan derivation below mirrors lib/model.ts exactly, string for
// string, so the page and board.json always tell the same story.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var size = Math.abs(n);
    if (size >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (size >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (size >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return currency.format(n);
  }

  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // Recompute one row from its snapshot figures and its own calibrated
  // multiple. The drawer compares this against the value board.json
  // carries, so a stale data file would be visible at a glance.
  function recomputeImplied(row, model) {
    var raw = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, raw));
    var growthFactor = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var multiple = row.base_multiple === null || row.base_multiple === undefined ? model.base_multiple : row.base_multiple;
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthFactor * maturity));
  }

  function node(tag, attrs) {
    var created = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var value = attrs[k];
        if (k === 'class') created.className = value;
        else if (k === 'text') created.textContent = value;
        else if (k === 'html') created.innerHTML = value;
        else if (k.slice(0, 2) === 'on') created.addEventListener(k.slice(2), value);
        else if (value !== null && value !== undefined) created.setAttribute(k, value);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c) created.appendChild(c); });
      } else if (typeof child === 'string') {
        created.appendChild(document.createTextNode(child));
      } else {
        created.appendChild(child);
      }
    }
    return created;
  }

  // Farm plans: one derivation, shared with lib/model.ts. The protocol's
  // category picks the qualifying action; its TVL picks the capital; its
  // age picks the hold; its first chain picks the gas estimate.
  function firstChain(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }

  function capitalTier(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdWindow(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function qualifyingAction(p, capital, chain) {
    var kind = (p.category || '').toLowerCase();
    var name = p.name;
    if (kind.indexOf('lend') >= 0 || kind.indexOf('cdp') >= 0 || kind.indexOf('collateral') >= 0)
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it and repay it the same week.';
    if (kind.indexOf('dex') >= 0 || kind.indexOf('yield') >= 0 || kind.indexOf('leveraged farm') >= 0)
      return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and make one swap through the same pool.';
    if (kind.indexOf('bridge') >= 0)
      return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then use the bridged funds in one app on the destination chain.';
    if (kind.indexOf('staking') >= 0 || kind.indexOf('restak') >= 0)
      return "Stake $" + capital + " of the chain's staking asset through " + name + ', keep the receipt token, and do not unstake in the first week.';
    if (kind.indexOf('perpetual') >= 0 || kind.indexOf('derivative') >= 0)
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small, fully hedged position with a stop.';
    if (kind.indexOf('prediction') >= 0)
      return 'Fund $' + capital + ' and place one small market position on ' + name + ', sized so a total loss is acceptable.';
    if (kind.indexOf('curator') >= 0 || kind.indexOf('allocator') >= 0)
      return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ', keep the shares, and note the vault\'s curator and fee.';
    if (kind.indexOf('stable') >= 0)
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it in the same wallet.';
    if (kind.indexOf('rwa') >= 0)
      return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it; check the issuer and redemption terms first.';
    if (kind.indexOf('insurance') >= 0)
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy document.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  function renderStep(step) {
    var line = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (line.length > 600) line = line.slice(0, 596) + '...';
    if (line.length < 20) line = line + " Hold the position and check the protocol's own page.";
    return line;
  }

  function farmPlan(p) {
    var chain = firstChain(p);
    var capital = capitalTier(p);
    var hold = holdWindow(p.age_days);
    var gas = chain.toLowerCase() === 'ethereum' ? 12 : capital >= 150 ? 8 : 4;
    return [
      { text: 'Open ' + p.name + ' only from its official site or docs, verify the contract address there, and use a fresh wallet that holds only the funds you plan to farm.', cost: 'under $3 of gas for the first transaction; never pay anyone to claim', time: '10 minutes' },
      { text: qualifyingAction(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas on ' + chain, time: '15 minutes to set up' },
      { text: 'Repeat one qualifying action each week on ' + chain + ' (deposit, borrow, swap, stake or vote, as the protocol counts it) and screenshot the points balance if it shows one.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot, and do not move it to a new wallet mid-way.', cost: 'the $' + capital + ' stays in the position and remains at smart-contract risk', time: hold + ' days' },
      { text: "Check the protocol's own points, rewards or governance page weekly, and claim only from a link it publishes itself, never from a DM or a copied site.", cost: 'no fee to check; a claim that asks for a fee or seed phrase is a scam', time: '10 minutes a week' },
      { text: 'Write the wallet, dates, amounts and every transaction hash in a farm log, with the exit step you will use if TVL falls by half.', cost: 'nothing but the log', time: '5 minutes' },
      { text: 'Exit in one transaction per position, keep the log and hashes for taxes, and leave a small balance behind only if you intend to keep farming ' + p.name + '.', cost: 'about $' + gas + ' of gas to unwind', time: '15 minutes' }
    ].map(renderStep);
  }

  function flags(r) {
    var found = [];
    if (r.age_days !== null && r.age_days !== undefined && r.age_days < 180) found.push('young');
    if (r.change_7d !== null && r.change_7d !== undefined && r.change_7d >= 20) found.push('hot 7d');
    if (r.tvl_usd >= 1e9) found.push('large TVL');
    if (r.chains && r.chains.length >= 3) found.push('multi-chain');
    return found;
  }

  function flagSpans(r) {
    var list = flags(r);
    if (!list.length) return null;
    return node('span', { class: 'badges' }, list.map(function (b) { return node('span', { class: 'badge', text: b }); }));
  }

  function readState() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
  }

  function writeState() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function visibleRows() {
    var needle = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (!needle) return true;
      var haystack = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return haystack.indexOf(needle) >= 0;
    });
  }

  function sortValue(row, key) {
    if (key === 'name') return row.name.toLowerCase();
    if (key === 'tvl') return row.tvl_usd;
    if (key === 'growth') return row.change_7d === null ? -Infinity : row.change_7d;
    if (key === 'age') return row.age_days === null ? Infinity : row.age_days;
    return row.implied_value_usd;
  }

  function orderedRows(list) {
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, state.sort);
      var bv = sortValue(b, state.sort);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function topBar() {
    return node('header', { class: 'top' },
      node('div', { class: 'brand' }, node('span', { class: 'mark' }), node('span', { class: 'brand-name', text: 'Token Radar' })),
      node('div', { class: 'top-meta' },
        node('span', { text: 'Snapshot ' + DATA.as_of }),
        node('span', { text: 'DefiLlama protocol index' }),
        node('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function fact(label, value) {
    return node('div', { class: 'fact' }, node('span', { text: label }), node('b', { text: value }));
  }

  function intro() {
    var cal = DATA.calibration || { live_count: 0, overall_median: DATA.model.base_multiple };
    return node('section', { class: 'lede' },
      node('div', null,
        node('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        node('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is calibrated on ' + cal.live_count + ' live-token protocols in the same snapshot (overall median market cap / TVL ' + cal.overall_median + '), then adjusted per category, for seven-day growth, for age with no token, and for chain breadth. It is a model, not a promise.' })
      ),
      node('div', { class: 'facts' },
        fact('Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size),
        fact('Pre-token rows scored', String(DATA.board_size)),
        fact('Early rows below the floor', String(DATA.early_size)),
        fact('Live-token protocols set aside', String(DATA.live_size)),
        fact('Calibration median (mcap/TVL)', String(cal.overall_median))
      )
    );
  }

  function topFive() {
    var leaders = DATA.rows.slice(0, 5);
    return node('section', { class: 'spotlight' },
      node('h2', { text: 'Top 5 by implied value' }),
      node('div', { class: 'cards' }, leaders.map(function (r) {
        return node('button', { class: 'card', type: 'button', onclick: function () { showDetail(r.slug); } },
          node('span', { class: 'card-rank', text: '#' + r.rank }),
          node('b', { text: r.name }),
          node('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains[0] : 'an unnamed chain') }),
          node('span', { class: 'card-value num', text: money(r.implied_value_usd) }),
          node('span', { class: 'sub', text: 'TVL ' + money(r.tvl_usd) + ' \u00b7 7d ' + pct(r.change_7d) + ' \u00b7 age ' + ageLabel(r.age_days) }),
          flagSpans(r)
        );
      }))
    );
  }

  function filterBar() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = node('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeState(); draw(); });
    var categorySelect = node('select', { id: 'category', 'aria-label': 'Filter by category' },
      node('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return node('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    categorySelect.addEventListener('change', function () { state.category = categorySelect.value; writeState(); draw(); });
    var chainSelect = node('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      node('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return node('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeState(); draw(); });
    var preTab = node('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; draw(); } });
    var liveTab = node('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; draw(); } });
    return node('div', { class: 'controls' },
      node('div', { class: 'field' }, node('label', { for: 'q', text: 'Search' }), search),
      node('div', { class: 'field' }, node('label', { for: 'category', text: 'Category' }), categorySelect),
      node('div', { class: 'field' }, node('label', { for: 'chain', text: 'Chain' }), chainSelect),
      node('div', { class: 'field' }, node('span', { class: 'sub', text: 'Token status' }), node('div', { class: 'tabs' }, preTab, liveTab)),
      node('span', { class: 'count', text: state.tab === 'pre-token' ? visibleRows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortCell(key, label) {
    return node('th', { scope: 'col' },
      node('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } draw(); } },
        label,
        state.sort === key ? node('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardPanel() {
    var list = orderedRows(visibleRows());
    if (list.length === 0) {
      return node('div', { class: 'panel' }, node('div', { class: 'empty' },
        node('h2', { text: 'No protocol matches that filter' }),
        node('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        node('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeState(); draw(); } })
      ));
    }
    var ceiling = list[0].implied_value_usd || 1;
    var tbody = node('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var row = node('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { showDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showDetail(r.slug); } }
      },
        node('td', { class: 'num', text: String(r.rank) }),
        node('td', null, node('div', { class: 'name' },
          node('b', { text: r.name }),
          node('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          flagSpans(r)
        )),
        node('td', { class: 'num', text: money(r.tvl_usd) }),
        node('td', { class: 'num ' + growthClass, text: r.change_7d === null ? 'n/a' : pct(r.change_7d) }),
        node('td', { class: 'num', text: ageLabel(r.age_days) }),
        node('td', null, node('div', { class: 'implied' },
          node('div', { class: 'bar', 'aria-hidden': 'true' }, node('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / ceiling) * 100)) + '%' })),
          node('span', { class: 'num', text: money(r.implied_value_usd) })
        )),
        node('td', null, node('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(row);
    });
    return node('div', { class: 'panel' },
      node('div', { class: 'table-wrap' },
        node('table', null,
          node('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          node('thead', null, node('tr', null,
            sortCell('implied', 'Rank'),
            sortCell('name', 'Protocol'),
            sortCell('tvl', 'TVL'),
            sortCell('growth', '7d'),
            sortCell('age', 'Age'),
            sortCell('implied', 'Implied value'),
            node('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function livePanel() {
    var tbody = node('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(node('tr', null,
        node('td', { class: 'num', text: 'live' }),
        node('td', null, node('div', { class: 'name' }, node('b', { text: r.name }), node('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        node('td', { class: 'num', text: money(r.tvl_usd) }),
        node('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }),
        node('td', { class: 'num', text: money(r.mcap_usd) }),
        node('td', null, node('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return node('div', { class: 'panel' },
      node('div', { class: 'table-wrap' },
        node('table', null,
          node('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They calibrate the multiples and are set aside from the pre-token ranking.' }),
          node('thead', null, node('tr', null, node('th', { scope: 'col', text: 'Status' }), node('th', { scope: 'col', text: 'Protocol' }), node('th', { scope: 'col', text: 'TVL' }), node('th', { scope: 'col', text: '7d' }), node('th', { scope: 'col', text: 'Market cap' }), node('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function calibrationSection() {
    var cal = DATA.calibration;
    if (!cal || !cal.by_category) return null;
    var tbody = node('tbody');
    cal.by_category.slice(0, 8).forEach(function (r) {
      tbody.appendChild(node('tr', null,
        node('td', { text: r.category }),
        node('td', { class: 'num', text: String(r.live_count) }),
        node('td', { class: 'num', text: String(r.median_ratio) }),
        node('td', { class: 'num', text: String(r.multiple) })
      ));
    });
    return node('section', { class: 'panel model' },
      node('h2', { text: 'Calibration: what a dollar of TVL is worth when a token already trades' }),
      node('p', { class: 'sub', text: 'From ' + cal.live_count + ' live-token protocols in this snapshot, the overall median market cap / TVL is ' + cal.overall_median + '. Categories with at least four live peers get a multiple shrunk toward that median by sample size, clamped to 0.05\u20130.80; the rest use the overall median. A chain-breadth factor adds 2% per extra chain, capped at 10%.' }),
      node('div', { class: 'table-wrap' }, node('table', null,
        node('thead', null, node('tr', null, node('th', { text: 'Category' }), node('th', { text: 'Live peers' }), node('th', { text: 'Median mcap/TVL' }), node('th', { text: 'Multiple used' }))),
        tbody
      ))
    );
  }

  function modelSection() {
    var m = DATA.model;
    return node('section', { class: 'panel model' },
      node('h2', { text: 'How implied value is computed' }),
      node('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      node('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x chain_mult x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      node('p', { class: 'sub', text: 'The category multiple is calibrated above from live-token peers in this snapshot; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown. Farming carries smart-contract and scam risk: the plans state costs and times, never a guaranteed return.' })
    );
  }

  var dialog = node('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeState(); });

  function equationCell(label, value) {
    return node('div', null, node('span', { text: label }), node('b', { class: 'num', text: value }));
  }

  function showDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeState();
    dialog.textContent = '';
    var steps = farmPlan(row);
    var recomputed = recomputeImplied(row, DATA.model);
    dialog.appendChild(node('div', { class: 'detail-head' },
      node('div', null,
        node('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        node('h2', { id: 'detail-title', text: row.name }),
        node('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
        flagSpans(row)
      ),
      node('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(node('section', { class: 'detail-section' },
      node('h3', { text: 'Implied value' }),
      node('div', { class: 'equation' },
        equationCell('TVL', money(row.tvl_usd)),
        equationCell('Category multiple (incl. chains)', String(row.base_multiple)),
        equationCell('Seven-day growth', pct(row.change_7d)),
        equationCell('Age with no token', ageLabel(row.age_days)),
        equationCell('Growth multiplier', String(row.growth_multiplier)),
        equationCell('Maturity multiplier', String(row.maturity_multiplier)),
        equationCell('Implied value', money(row.implied_value_usd))
      ),
      node('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + money(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(node('section', { class: 'detail-section' },
      node('h3', { text: 'Farm plan' }),
      node('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return node('li', null, node('b', { text: action }), node('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function draw() {
    app.textContent = '';
    var shell = node('div', { class: 'shell' });
    shell.appendChild(topBar());
    shell.appendChild(intro());
    if (state.tab === 'pre-token') shell.appendChild(topFive());
    shell.appendChild(filterBar());
    shell.appendChild(state.tab === 'pre-token' ? boardPanel() : livePanel());
    if (state.tab === 'pre-token') {
      var cal = calibrationSection();
      if (cal) shell.appendChild(cal);
      shell.appendChild(modelSection());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) showDetail(state.selected);
  }

  readState();
  draw();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
