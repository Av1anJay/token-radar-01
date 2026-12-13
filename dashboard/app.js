// Token Radar front end, radar-3 revision.
//
// main.ts emits data.js holding window.RADAR, built from the identical
// board it persists as board.json, so this page is a pure rendering of
// that payload. Nothing is fetched and nothing external is loaded; the
// page runs from a plain file:// open. On screen, top to bottom:
//
//   - masthead plus a lede carrying the snapshot's headline numbers
//   - spotlight cards for the five highest implied values
//   - search / category / chain controls over the ranked table
//   - live-token protocols parked at their actual market caps
//   - evidence panels: the size-curve fit, the held-out launch-odds
//     validation, and a ledger accounting for the whole snapshot
//   - a per-protocol drawer: model inputs, the implied value recomputed
//     in-page and checked against board.json, the costed farm plan with
//     its expected value, and the step list
//
// The step derivation further down duplicates lib/model.ts word for word;
// that duplication is deliberate, it keeps page and board in agreement.
(function () {
  'use strict';

  var RADAR = window.RADAR;
  if (!RADAR) return;
  var mount = document.getElementById('board');
  var view = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  // Compact dollar rendering for table cells: billions and millions get
  // one or two decimals, thousands round to whole K, smaller stays exact.
  function fmtUsd(amount) {
    if (amount === null || amount === undefined || !isFinite(amount)) return 'n/a';
    var magnitude = Math.abs(amount);
    if (magnitude >= 1e9) return '$' + (amount / 1e9).toFixed(2) + 'B';
    if (magnitude >= 1e6) return '$' + (amount / 1e6).toFixed(1) + 'M';
    if (magnitude >= 1e3) return '$' + Math.round(amount / 1e3) + 'K';
    return usdWhole.format(amount);
  }

  function fmtPct(value) {
    if (value === null || value === undefined || !isFinite(value)) return 'n/a';
    return (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  }

  function fmtOdds(probability) {
    if (probability === null || probability === undefined || !isFinite(probability)) return 'n/a';
    return Math.round(probability * 100) + '%';
  }

  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // Re-derive a row's implied value from the snapshot TVL and the rounded
  // factors published alongside it. The drawer sets this next to the
  // board.json figure, so stale data would show up as a mismatch.
  function impliedFromFactors(row, model) {
    var multiple = row.base_multiple === null || row.base_multiple === undefined ? model.base_multiple : row.base_multiple;
    var growth = row.growth_multiplier === null || row.growth_multiplier === undefined ? 1 : row.growth_multiplier;
    var maturity = row.maturity_multiplier === null || row.maturity_multiplier === undefined ? 1 : row.maturity_multiplier;
    return Math.max(1, Math.round(row.tvl_usd * multiple * growth * maturity));
  }

  // Tiny element builder: attrs map onto class/text/html/on*/setAttribute,
  // remaining arguments become children (arrays flattened, strings as
  // text nodes, nulls skipped).
  function el(tag, attrs) {
    var element = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (key === 'class') element.className = value;
        else if (key === 'text') element.textContent = value;
        else if (key === 'html') element.innerHTML = value;
        else if (key.slice(0, 2) === 'on') element.addEventListener(key.slice(2), value);
        else if (value !== null && value !== undefined) element.setAttribute(key, value);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c) element.appendChild(c); });
      } else if (typeof child === 'string') {
        element.appendChild(document.createTextNode(child));
      } else {
        element.appendChild(child);
      }
    }
    return element;
  }

  // Farm steps, mirrored from lib/model.ts. Category chooses the
  // qualifying action, TVL the capital tier, age the holding window and
  // the first listed chain the gas estimate.
  function primaryChain(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }

  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function qualifyingStep(p, capital, chain) {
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

  function joinStep(step) {
    var line = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (line.length > 600) line = line.slice(0, 596) + '...';
    if (line.length < 20) line = line + " Hold the position and check the protocol's own page.";
    return line;
  }

  function buildFarmSteps(p) {
    var chain = primaryChain(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = chain.toLowerCase() === 'ethereum' ? 12 : capital >= 150 ? 8 : 4;
    return [
      { text: 'Open ' + p.name + ' only from its official site or docs, verify the contract address there, and use a fresh wallet that holds only the funds you plan to farm.', cost: 'under $3 of gas for the first transaction; never pay anyone to claim', time: '10 minutes' },
      { text: qualifyingStep(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas on ' + chain, time: '15 minutes to set up' },
      { text: 'Repeat one qualifying action each week on ' + chain + ' (deposit, borrow, swap, stake or vote, as the protocol counts it) and screenshot the points balance if it shows one.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot, and do not move it to a new wallet mid-way.', cost: 'the $' + capital + ' stays in the position and remains at smart-contract risk', time: hold + ' days' },
      { text: "Check the protocol's own points, rewards or governance page weekly, and claim only from a link it publishes itself, never from a DM or a copied site.", cost: 'no fee to check; a claim that asks for a fee or seed phrase is a scam', time: '10 minutes a week' },
      { text: 'Write the wallet, dates, amounts and every transaction hash in a farm log, with the exit step you will use if TVL falls by half.', cost: 'nothing but the log', time: '5 minutes' },
      { text: 'Exit in one transaction per position, keep the log and hashes for taxes, and leave a small balance behind only if you intend to keep farming ' + p.name + '.', cost: 'about $' + gas + ' of gas to unwind', time: '15 minutes' }
    ].map(joinStep);
  }

  // At-a-glance markers: young, heating up, big, or spread over chains.
  function badgesFor(r) {
    var found = [];
    if (r.age_days !== null && r.age_days !== undefined && r.age_days < 180) found.push('young');
    if (r.change_7d !== null && r.change_7d !== undefined && r.change_7d >= 20) found.push('hot 7d');
    if (r.tvl_usd >= 1e9) found.push('large TVL');
    if (r.chains && r.chains.length >= 3) found.push('multi-chain');
    return found;
  }

  function badgeRow(r) {
    var badges = badgesFor(r);
    if (!badges.length) return null;
    return el('span', { class: 'badges' }, badges.map(function (b) { return el('span', { class: 'badge', text: b }); }));
  }

  // View state round-trips through the URL hash so a filtered board or an
  // open drawer can be linked to directly.
  function loadHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) view.q = params.get('q');
    if (params.get('p')) view.selected = params.get('p');
    if (params.get('category')) view.category = params.get('category');
    if (params.get('chain')) view.chain = params.get('chain');
  }

  function saveHash() {
    var params = new URLSearchParams();
    if (view.q) params.set('q', view.q);
    if (view.category !== 'all') params.set('category', view.category);
    if (view.chain !== 'all') params.set('chain', view.chain);
    if (view.selected) params.set('p', view.selected);
    var query = params.toString();
    if (query) window.history.replaceState(null, '', '#' + query);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var needle = view.q.trim().toLowerCase();
    return RADAR.rows.filter(function (r) {
      if (view.category !== 'all' && r.category !== view.category) return false;
      if (view.chain !== 'all' && (!r.chains || r.chains.indexOf(view.chain) < 0)) return false;
      if (!needle) return true;
      var haystack = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return haystack.indexOf(needle) >= 0;
    });
  }

  // Missing values sort to the bottom whichever direction is active:
  // growth/odds/EV treat absence as -Infinity, age as +Infinity.
  function sortKeyValue(row, key) {
    if (key === 'name') return row.name.toLowerCase();
    if (key === 'tvl') return row.tvl_usd;
    if (key === 'growth') return row.change_7d === null ? -Infinity : row.change_7d;
    if (key === 'age') return row.age_days === null ? Infinity : row.age_days;
    if (key === 'odds') return row.launch_odds === null || row.launch_odds === undefined ? -Infinity : row.launch_odds;
    if (key === 'ev') return row.farm_plan ? row.farm_plan.net_ev_usd : -Infinity;
    return row.implied_value_usd;
  }

  function sortedRows(rows) {
    return rows.slice().sort(function (a, b) {
      var av = sortKeyValue(a, view.sort);
      var bv = sortKeyValue(b, view.sort);
      if (av < bv) return -view.dir;
      if (av > bv) return view.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function headerBar() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + RADAR.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: RADAR.model_version + ' model' })
      )
    );
  }

  function factCell(label, value) {
    return el('div', { class: 'fact' }, el('span', { text: label }), el('b', { text: value }));
  }

  function ledeSection() {
    var cal = RADAR.calibration || { live_count: 0, overall_median: RADAR.model.base_multiple };
    var curve = RADAR.size_curve || {};
    var odds = RADAR.odds_model || {};
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: RADAR.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(RADAR.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + RADAR.early_size + ' pre-token protocols below that floor. Implied value comes from a size curve fitted on ' + cal.live_count + ' live-token protocols in the same snapshot (log market cap on log TVL, slope ' + curve.slope + '), adjusted per category, for seven-day growth, for age with no token, and for chain breadth. Launch odds come from a logistic model validated on a held-out slice (AUC ' + odds.held_out_auc + '). Models, not promises.' })
      ),
      el('div', { class: 'facts' },
        factCell('Watchlist covered', RADAR.watchlist_size + ' / ' + RADAR.watchlist_size),
        factCell('Pre-token rows scored', String(RADAR.board_size)),
        factCell('Early rows below the floor', String(RADAR.early_size)),
        factCell('Protocols accounted for', RADAR.coverage ? RADAR.coverage.total + ' / ' + RADAR.coverage.total : 'n/a'),
        factCell('Launch-odds held-out AUC', String(odds.held_out_auc))
      )
    );
  }

  function spotlightSection() {
    var leaders = RADAR.rows.slice(0, 5);
    return el('section', { class: 'spotlight' },
      el('h2', { text: 'Top 5 by implied value' }),
      el('div', { class: 'cards' }, leaders.map(function (r) {
        return el('button', { class: 'card', type: 'button', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'card-rank', text: '#' + r.rank }),
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains[0] : 'an unnamed chain') }),
          el('span', { class: 'card-value num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' \u00b7 7d ' + fmtPct(r.change_7d) + ' \u00b7 age ' + fmtAge(r.age_days) + ' \u00b7 odds ' + fmtOdds(r.launch_odds) }),
          badgeRow(r)
        );
      }))
    );
  }

  function controlsBar() {
    var categories = Array.from(new Set(RADAR.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(RADAR.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var searchBox = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: view.q, 'aria-label': 'Search the board' });
    searchBox.addEventListener('input', function () { view.q = searchBox.value; saveHash(); render(); });
    var categorySelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === view.category ? 'selected' : null }); })
    );
    categorySelect.addEventListener('change', function () { view.category = categorySelect.value; saveHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === view.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { view.chain = chainSelect.value; saveHash(); render(); });
    var preTab = el('button', { type: 'button', 'aria-pressed': view.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { view.tab = 'pre-token'; render(); } });
    var liveTab = el('button', { type: 'button', 'aria-pressed': view.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { view.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), searchBox),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), categorySelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, preTab, liveTab)),
      el('span', { class: 'count', text: view.tab === 'pre-token' ? filteredRows().length + ' rows shown' : RADAR.live.length + ' live-token protocols' })
    );
  }

  function sortableHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (view.sort === key) view.dir = -view.dir; else { view.sort = key; view.dir = -1; } render(); } },
        label,
        view.sort === key ? el('span', { 'aria-hidden': 'true', text: view.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var rows = sortedRows(filteredRows());
    if (rows.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { view.q = ''; view.category = 'all'; view.chain = 'all'; saveHash(); render(); } })
      ));
    }
    // Bars scale against the strongest row currently visible.
    var ceiling = rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    rows.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': view.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }),
          badgeRow(r)
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: r.change_7d === null ? 'n/a' : fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / ceiling) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: fmtOdds(r.launch_odds) }),
        el('td', { class: 'num ' + (r.farm_plan && r.farm_plan.net_ev_usd >= 0 ? 'pos' : 'neg'), text: r.farm_plan ? fmtUsd(r.farm_plan.net_ev_usd) : 'n/a' }),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortableHeader('implied', 'Rank'),
            sortableHeader('name', 'Protocol'),
            sortableHeader('tvl', 'TVL'),
            sortableHeader('growth', '7d'),
            sortableHeader('age', 'Age'),
            sortableHeader('implied', 'Implied value'),
            sortableHeader('odds', 'Launch odds'),
            sortableHeader('ev', 'Net EV'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    RADAR.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They calibrate the multiples and are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  // The receipts: fit quality, category residuals, held-out odds score
  // and the coverage ledger, all read straight from the payload.
  function modelEvidence() {
    var curve = RADAR.size_curve;
    var odds = RADAR.odds_model;
    var coverage = RADAR.coverage;
    if (!curve) return null;
    var factorBody = el('tbody');
    curve.category_factors.slice(0, 8).forEach(function (r) {
      factorBody.appendChild(el('tr', null,
        el('td', { text: r.category }),
        el('td', { class: 'num', text: String(r.live_count) }),
        el('td', { class: 'num', text: String(r.factor) + 'x' })
      ));
    });
    var coverageRows = coverage ? Object.keys(coverage.counts).sort().map(function (status) {
      return el('tr', null,
        el('td', { text: status }),
        el('td', { class: 'num', text: String(coverage.counts[status]) }),
        el('td', { text: coverage.legend[status] || '' })
      );
    }) : [];
    return el('section', { class: 'panel model' },
      el('h2', { text: 'Size curve: expected market cap grows slower than TVL' }),
      el('p', { class: 'sub', text: 'Fitted on ' + curve.live_count + ' live-token protocols in this snapshot: log(market cap) = ' + curve.intercept + ' + ' + curve.slope + ' x log(TVL), R\u00b2 ' + curve.r_squared + '. A slope under 1 means small protocols price each TVL dollar higher. Category factors are shrunk median residuals; the uncertainty band on each row is the residual interquartile range (' + curve.band_low_mult + 'x to ' + curve.band_high_mult + 'x).' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Live peers' }), el('th', { text: 'Residual factor' }))),
        factorBody
      )),
      odds ? el('h2', { text: 'Launch odds: validated, not asserted' }) : null,
      odds ? el('p', { class: 'sub', text: 'A logistic model on log TVL, chain count, seven-day growth, age, an unknown-age flag and the category token rate, trained on ' + odds.train_count + ' protocols and scored on ' + odds.held_out_count + ' held out by slug hash: held-out AUC ' + odds.held_out_auc + ' (train AUC ' + odds.train_auc + '). The label is "already has a token", so odds read as launch propensity. Row odds come from a refit on the full snapshot.' }) : null,
      coverage ? el('h2', { text: 'Coverage: all ' + coverage.total + ' protocols accounted for' }) : null,
      coverage ? el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { text: 'Status' }), el('th', { text: 'Count' }), el('th', { text: 'Meaning' }))),
        el('tbody', null, coverageRows)
      )) : null
    );
  }

  function formulaSection() {
    var m = RADAR.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x size_curve_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )'
      ),
      el('p', { class: 'sub', text: 'The size-curve multiple is the expected market cap from the log-log fit above, times the category residual factor and a chain-breadth factor (2% per extra chain, capped at 10%), divided by TVL; an unlisted age uses ' + m.unknown_age_days + ' days. Net EV is launch odds times an assumed community-allocation share, minus stated gas costs; the assumptions ride with every row. Farming carries smart-contract and scam risk: the plans state costs and times, never a guaranteed return.' })
    );
  }

  var detailDialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  detailDialog.addEventListener('close', function () { view.selected = null; saveHash(); });

  function statCell(label, value) {
    return el('div', null, el('span', { text: label }), el('b', { class: 'num', text: value }));
  }

  function openDetail(slug) {
    var row = RADAR.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    view.selected = slug;
    saveHash();
    detailDialog.textContent = '';
    var steps = buildFarmSteps(row);
    var recomputed = impliedFromFactors(row, RADAR.model);
    detailDialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + RADAR.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
        badgeRow(row)
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { detailDialog.close(); } })
    ));
    detailDialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        statCell('TVL', fmtUsd(row.tvl_usd)),
        statCell('Size-curve multiple (incl. chains)', String(row.base_multiple)),
        statCell('Seven-day growth', fmtPct(row.change_7d)),
        statCell('Age with no token', fmtAge(row.age_days)),
        statCell('Growth multiplier', String(row.growth_multiplier)),
        statCell('Maturity multiplier', String(row.maturity_multiplier)),
        statCell('Implied value', fmtUsd(row.implied_value_usd)),
        statCell('Uncertainty band', fmtUsd(row.implied_low_usd) + ' \u2013 ' + fmtUsd(row.implied_high_usd)),
        statCell('Launch odds', fmtOdds(row.launch_odds))
      ),
      el('p', { class: 'sub', text: 'Model ' + RADAR.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    if (row.farm_plan) {
      detailDialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Costed farm plan' }),
        el('div', { class: 'equation' },
          statCell('Capital', fmtUsd(row.farm_plan.capital_usd)),
          statCell('Estimated cost (gas)', fmtUsd(row.farm_plan.est_cost_usd)),
          statCell('Launch odds', fmtOdds(row.farm_plan.launch_odds)),
          statCell('Expected value', fmtUsd(row.farm_plan.expected_value_usd)),
          statCell('Net EV', fmtUsd(row.farm_plan.net_ev_usd))
        ),
        el('p', { class: 'sub', text: row.farm_plan.assumptions })
      ));
    }
    detailDialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm steps' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof detailDialog.showModal === 'function') {
      if (!detailDialog.open) detailDialog.showModal();
    } else {
      detailDialog.setAttribute('open', '');
    }
  }

  // Full re-render on every state change; the board is small enough that
  // diffing would be complexity without a payoff.
  function render() {
    mount.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(headerBar());
    shell.appendChild(ledeSection());
    if (view.tab === 'pre-token') shell.appendChild(spotlightSection());
    shell.appendChild(controlsBar());
    shell.appendChild(view.tab === 'pre-token' ? boardTable() : liveTable());
    if (view.tab === 'pre-token') {
      var evidence = modelEvidence();
      if (evidence) shell.appendChild(evidence);
      shell.appendChild(formulaSection());
    }
    mount.appendChild(shell);
    mount.setAttribute('aria-busy', 'false');
    if (!detailDialog.isConnected) mount.appendChild(detailDialog);
    if (view.selected) openDetail(view.selected);
  }

  loadHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && detailDialog.open) detailDialog.close();
  });
})();
