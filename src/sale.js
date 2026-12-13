// 売却計算・税引後手取り・投資指標(段階4)。simulate() の結果(月次: cf, cum, balance, accDep)を入力とする。
// 税制: 現行税制1パターン(譲渡所得は分離課税: 長期 20.315%+住民税5% / 短期 30.63%+住民税9%)
function floorTo(n, u) { return Math.floor(n / u) * u; }
function brokerage(S) { return (S * 0.03 + 60000) * 1.1; } // 仲介手数料の法定上限(400万円超)+消費税10%

function transferTax(gain, long) {
  if (!(gain > 0)) return { national: 0, resident: 0, total: 0 };
  const T = floorTo(gain, 1000);                       // 課税譲渡所得(千円未満切捨)
  const tax = Math.floor(T * (long ? 0.15 : 0.30));    // 所得税
  const national = floorTo(tax + Math.floor(tax * 0.021), 100); // +復興特別所得税、100円未満切捨
  const resident = Math.floor(T * (long ? 0.05 : 0.09));
  return { national, resident, total: national + resident };
}

function irrAnnual(flows) { // 月次キャッシュフローの月次IRRを二分法で求め年率換算
  const npv = r => { let v = 0; for (let i = 0; i < flows.length; i++) v += flows[i] / Math.pow(1 + r, i); return v; };
  let lo = -0.5, hi = 1, flo = npv(lo), fhi = npv(hi);
  if (!(flo * fhi < 0)) return null;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2, fm = npv(mid); if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return Math.pow(1 + (lo + hi) / 2, 12) - 1;
}


// ---------- 保有中の所得税・住民税(現行税制1パターン) ----------
// 速算表: 国税庁 タックスアンサーNo.2260(所得税の税率)。復興特別所得税は基準所得税額の2.1%。住民税は所得割10%(均等割は含めない)。
const BRACKETS = [[1950000, .05, 0], [3300000, .10, 97500], [6950000, .20, 427500], [9000000, .23, 636000], [18000000, .33, 1536000], [40000000, .40, 2796000], [Infinity, .45, 4796000]];
function incomeTax(T) {
  T = floorTo(T, 1000);
  if (T <= 0) return { national: 0, resident: 0, total: 0 };
  let tax = 0; for (const [lim, r, d] of BRACKETS) { if (T <= lim) { tax = Math.floor(T * r - d); break; } }
  const national = floorTo(tax + Math.floor(tax * 0.021), 100); // 所得税+復興特別所得税(100円未満切捨)
  const resident = Math.floor(T * 0.10);
  return { national, resident, total: national + resident };
}

// 不動産所得を他の所得に合算した場合の税額の増減(= 不動産を持たない場合との差)を年ごとに求める。
// t: { otherIncome(給与所得など), deductions(所得控除合計), blueDeduction(青色申告特別控除), capitalizedCosts(取得費に算入する購入諸費用) }
function holdingTax(p, sim, t) {
  const landRatio = p.price > 0 ? Math.max(0, (p.price - p.depreciation.buildingCost) / p.price) : 0;
  const expensed = Math.max(0, p.closingCosts - t.capitalizedCosts); // 取得費に算入しない分は初年度の必要経費
  let cum = 0; const rows = [];
  sim.annual.forEach((a, i) => {
    const pre = a.egi - a.exp - a.interest - a.dep - (i === 0 ? expensed : 0);
    const blue = Math.min(t.blueDeduction, Math.max(0, pre));
    const re = pre - blue;                                           // 不動産所得
    const allowed = re < 0 ? re + Math.min(-re, a.interest * landRatio) : re; // 赤字のうち土地借入利子相当は通算不可
    const B = Math.max(0, t.otherIncome - t.deductions), W = Math.max(0, t.otherIncome + allowed - t.deductions);
    const b0 = incomeTax(B), b1 = incomeTax(W);
    const delta = { national: b1.national - b0.national, resident: b1.resident - b0.resident };
    delta.total = delta.national + delta.resident;
    const cfAfter = a.cf - delta.total; cum += cfAfter;
    rows.push({ yr: a.yr, re, allowed, taxable: W, delta, cfAfter, cumAfter: cum });
  });
  return { rows, landRatio, expensed };
}

function salePrice(p, s) { return s.directPrice > 0 ? s.directPrice : p.price * Math.pow(1 + s.priceChangeRate, p.holdingYears); }

function sellAt(p, sim, s, S, ht) {
  const n = p.holdingYears * 12, last = sim.monthly[n - 1];
  const bro = brokerage(S), other = s.otherCosts, costs = bro + other;
  const payoff = last.balance + s.prepayFee;
  const acq = p.price + s.acquisitionExtra - last.accDep;  // 取得費 = 取得価額+算入諸費用−減価償却累計
  const gain = S - acq - costs;
  const long = n > 60;                                      // 簡易判定: 保有60ヶ月超を長期
  const tax = transferTax(gain, long);
  const net = S - costs - payoff - tax.total;
  const equity = sim.equity, cumAfter = ht.rows[p.holdingYears - 1].cumAfter;
  const profitPre = last.cum + net + tax.total - equity;   // 税引前(保有中の税・譲渡税とも除く)
  const profitPost = cumAfter + net - equity;               // 税引後(保有中の税・譲渡税とも反映)
  const flows = [-equity]; for (let i = 0; i < n; i++) flows.push(sim.monthly[i].cf);
  const fPre = flows.slice(); fPre[n] += net + tax.total;
  const fPost = flows.slice(); ht.rows.forEach((r, i) => { fPost[12 * (i + 1)] -= r.delta.total; }); fPost[n] += net; // 保有中の税は各年末に納付
  return { S, brokerage: bro, other, costs, payoff, prepayFee: s.prepayFee, acq, gain, long, tax, net, cum: last.cum, cumAfter, equity,
    taxHold: last.cum - cumAfter, profitPre, profitPost, roiPre: equity > 0 ? profitPre / equity : null, roiPost: equity > 0 ? profitPost / equity : null,
    irrPre: irrAnnual(fPre), irrPost: irrAnnual(fPost), balance: last.balance };
}

function solve(fn, lo, hi) { // fn(lo) と fn(hi) の符号が逆のとき根を返す。なければ null
  let flo = fn(lo), fhi = fn(hi);
  if (flo === 0) return lo; if (fhi === 0) return hi; if (flo * fhi > 0) return null;
  for (let k = 0; k < 100; k++) { const mid = (lo + hi) / 2, fm = fn(mid); if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
  return (lo + hi) / 2;
}

function breakeven(p, simulateFn) { // 初年度の税引前CFがちょうど0になる空室率・家賃
  const cf1 = q => simulateFn({ ...q, holdingYears: 1 }).annual[0].cf;
  const byVac = v => cf1({ ...p, rent: { ...p.rent, vacancyRate: v } });
  const byRent = f => cf1({ ...p, rent: { ...p.rent, unitRent: p.rent.unitRent * f } });
  const vac = byVac(0) < 0 ? null : (byVac(1) >= 0 ? 1 : solve(byVac, 0, 1));
  const f = solve(byRent, 0, 3);
  return { vacancy: vac, rentFactor: f, unitRent: f == null ? null : p.rent.unitRent * f };
}

function analyze(p, sim, s, simulateFn, t) {
  const ht = holdingTax(p, sim, t), base = salePrice(p, s);
  const mk = (label, mult) => ({ label, mult, ...sellAt(p, sim, s, base * mult, ht) });
  const scenarios = [mk('弱気(売却価格 −10%)', 0.9), mk('中立', 1), mk('強気(売却価格 +10%)', 1.1)];
  const p2 = { ...p, holdingYears: p.holdingYears + 1 }, sim2 = simulateFn(p2), ht2 = holdingTax(p2, sim2, t);
  const nextCF = sim2.annual[p.holdingYears].cf, nextCFAfter = ht2.rows[p.holdingYears].cfAfter;
  return { base: scenarios[1], scenarios, ht, breakeven: breakeven(p, simulateFn),
    hold: { nextCF, nextCFAfter, ratio: scenarios[1].net > 0 ? nextCFAfter / scenarios[1].net : null } };
}

// ---------- シナリオ(楽観・標準・悲観): 標準の入力値との差で作る ----------
// d: { vac(空室率pt), dec(家賃下落率pt), rate(変更後金利pt), rep(修繕費率pt), price(売却価格の年間変動率pt) }
function scenarioInputs(p, s, d) {
  const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const q = { ...p,
    rent: { ...p.rent, vacancyRate: cl(p.rent.vacancyRate + d.vac / 100, 0, 1), declineRate: Math.max(0, p.rent.declineRate + d.dec / 100) },
    loan: { ...p.loan, rateChanges: (p.loan.rateChanges || []).map(c => ({ ...c, rate: Math.max(0, c.rate + d.rate / 100) })) },
    expense: { ...p.expense, repairRate: Math.max(0, p.expense.repairRate + d.rep / 100) } };
  const sc = { ...s, priceChangeRate: s.priceChangeRate + d.price / 100,
    directPrice: s.directPrice > 0 ? s.directPrice * Math.pow(1 + d.price / 100, p.holdingYears) : 0 };
  return { p: q, s: sc };
}
function runScenario(p, s, tx, simulateFn) {
  const n = p.holdingYears, sim = simulateFn({ ...p, holdingYears: Math.max(30, n) });
  const R = { monthly: sim.monthly.slice(0, n * 12), annual: sim.annual.slice(0, n), equity: sim.equity };
  return { R, X: analyze(p, R, s, simulateFn, tx), htFull: holdingTax(p, sim, tx), annualFull: sim.annual };
}
if (typeof module !== 'undefined') module.exports = { transferTax, irrAnnual, brokerage, sellAt, analyze, breakeven, salePrice, incomeTax, holdingTax, scenarioInputs, runScenario };
