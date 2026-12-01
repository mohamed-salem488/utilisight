// Ratio, trend and health-flag computations on stored statements.
function g(data, key, year) {
  return data[key] && data[key][year] !== undefined ? data[key][year] : null;
}
function r2(x) { return x === null || x === undefined || isNaN(x) ? null : Math.round(x * 100) / 100; }

function computeRatios(data, years) {
  const out = [];
  years.forEach(y => {
    const rev = g(data, 'revenue', y), cogs = g(data, 'cogs', y), opex = g(data, 'opex', y);
    const ni = g(data, 'netIncome', y), ebit = g(data, 'ebit', y), interest = g(data, 'interest', y);
    const ca = g(data, 'currentAssets', y), cl = g(data, 'currentLiabilities', y);
    const inv = g(data, 'inventory', y), rec = g(data, 'receivables', y), pay = g(data, 'payables', y);
    const ta = g(data, 'totalAssets', y), tl = g(data, 'totalLiabilities', y), eq = g(data, 'equity', y), cash = g(data, 'cash', y);
    const gp = (rev !== null && cogs !== null) ? rev - cogs : null;
    const ebitEff = ebit !== null ? ebit : (gp !== null && opex !== null ? gp - opex : null);

    const set = {
      year: y,
      liquidity: {
        currentRatio: (ca && cl) ? r2(ca / cl) : null,
        quickRatio: (ca && cl && inv !== null) ? r2((ca - inv) / cl) : null,
        cashRatio: (cash !== null && cl) ? r2(cash / cl) : null
      },
      profitability: {
        grossMargin: (gp !== null && rev) ? r2(100 * gp / rev) : null,
        operatingMargin: (ebitEff !== null && rev) ? r2(100 * ebitEff / rev) : null,
        netMargin: (ni !== null && rev) ? r2(100 * ni / rev) : null,
        roa: (ni !== null && ta) ? r2(100 * ni / ta) : null,
        roe: (ni !== null && eq) ? r2(100 * ni / eq) : null
      },
      leverage: {
        debtRatio: (tl !== null && ta) ? r2(100 * tl / ta) : null,
        debtToEquity: (tl !== null && eq) ? r2(tl / eq) : null,
        interestCoverage: (ebitEff !== null && interest) ? r2(ebitEff / interest) : null
      },
      efficiency: {
        assetTurnover: (rev && ta) ? r2(rev / ta) : null,
        inventoryTurnover: (cogs && inv) ? r2(cogs / inv) : null,
        inventoryDays: (cogs && inv) ? r2(365 * inv / cogs) : null,
        receivablesTurnover: (rev && rec) ? r2(rev / rec) : null,
        collectionDays: (rev && rec) ? r2(365 * rec / rev) : null,
        payablesDays: (cogs && pay) ? r2(365 * pay / cogs) : null
      },
      derived: { grossProfit: gp, ebit: ebitEff }
    };
    out.push(set);
  });
  return out;
}

function computeTrends(data, years) {
  const keys = ['revenue', 'cogs', 'opex', 'ebit', 'interest', 'netIncome', 'cash', 'receivables', 'inventory', 'currentAssets', 'totalAssets', 'payables', 'currentLiabilities', 'totalLiabilities', 'equity'];
  const trends = [];
  for (let i = 1; i < years.length; i++) {
    const prev = years[i - 1], cur = years[i];
    keys.forEach(k => {
      const a = g(data, k, prev), b = g(data, k, cur);
      if (a === null || b === null) return;
      trends.push({ key: k, from: prev, to: cur, abs: r2(b - a), pct: a !== 0 ? r2(100 * (b - a) / Math.abs(a)) : null });
    });
  }
  return trends;
}

function healthFlags(ratios) {
  const flags = [];
  for (let i = 1; i < ratios.length; i++) {
    const a = ratios[i - 1], b = ratios[i];
    const cmp = (x, y) => (x !== null && y !== null && x !== undefined && y !== undefined);
    if (cmp(a.profitability.netMargin, b.profitability.netMargin) && b.profitability.netMargin < a.profitability.netMargin)
      flags.push({ type: 'warn', text: 'Net margin fell from ' + a.profitability.netMargin + '% to ' + b.profitability.netMargin + '%.' });
    if (cmp(a.leverage.debtRatio, b.leverage.debtRatio) && b.leverage.debtRatio > a.leverage.debtRatio + 5)
      flags.push({ type: 'warn', text: 'Debt ratio rose from ' + a.leverage.debtRatio + '% to ' + b.leverage.debtRatio + '%.' });
    if (cmp(a.efficiency.collectionDays, b.efficiency.collectionDays) && b.efficiency.collectionDays > a.efficiency.collectionDays + 7)
      flags.push({ type: 'warn', text: 'Customers are paying slower: collection days up from ' + a.efficiency.collectionDays + ' to ' + b.efficiency.collectionDays + '.' });
    if (cmp(a.liquidity.currentRatio, b.liquidity.currentRatio) && b.liquidity.currentRatio < 1)
      flags.push({ type: 'warn', text: 'Current ratio is below 1 — short-term obligations exceed short-term assets.' });
    if (cmp(a.profitability.netMargin, b.profitability.netMargin) && b.profitability.netMargin > a.profitability.netMargin)
      flags.push({ type: 'good', text: 'Net margin improved to ' + b.profitability.netMargin + '%.' });
  }
  if (!flags.length) flags.push({ type: 'good', text: 'No major negative shifts detected year over year.' });
  return flags;
}

module.exports = { computeRatios, computeTrends, healthFlags };
