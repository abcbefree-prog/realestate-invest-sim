const { simulate, fmt, sample } = require('../src/engine');
const S = require('../src/sale');
let ok = true; const chk = (n, c, d = '') => { console.log((c ? 'OK  ' : 'NG  ') + n + ' ' + d); if (!c) ok = false; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
// --- 譲渡税・IRR(前回分) ---
chk('譲渡税 長期1,000万円=2,031,500', S.transferTax(1e7, true).total === 2031500);
chk('譲渡税 短期1,000万円=3,963,000', S.transferTax(1e7, false).total === 3963000);
const f = [-100, ...Array(11).fill(0), 110]; chk('IRR 年率10%', near(S.irrAnnual(f), 0.10, 1e-6));
// --- 所得税: 国税庁の速算表で手計算 ---
chk('課税所得300万円 → 所得税等206,700(10%-97,500+復興)+住民税300,000', S.incomeTax(3e6).national === 206700 && S.incomeTax(3e6).resident === 300000);
chk('課税所得400万円 → 380,300', S.incomeTax(4e6).national === 380300);
chk('課税所得600万円 → 788,700', S.incomeTax(6e6).national === 788700);
chk('課税所得800万円 → 1,229,200', S.incomeTax(8e6).national === 1229200);
chk('課税所得0以下 → 0', S.incomeTax(-1).total === 0);
// --- サンプル ---
const p = { ...sample, rent: { ...sample.rent, vacancyRate: 0.10, declineRate: 0.01 } };
const sim = simulate(p);
const s = { directPrice: 0, priceChangeRate: -0.02, otherCosts: 100000, prepayFee: 0, acquisitionExtra: 2500000 };
const t = { otherIncome: 6e6, deductions: 1.5e6, blueDeduction: 100000, capitalizedCosts: 2500000 };
const ht = S.holdingTax(p, sim, t); const r1 = ht.rows[0], a1 = sim.annual[0];
// 初年度の不動産所得を独立に手計算: 収入−経費−利息−償却−初年度経費化(100万円)
const pre1 = a1.egi - a1.exp - a1.interest - a1.dep - 1000000;
console.log('初年度 不動産所得', fmt(r1.re), '通算対象', fmt(r1.allowed), '税の増減', fmt(r1.delta.total), '税引後CF', fmt(r1.cfAfter));
chk('初年度の不動産所得(手計算式)', near(r1.re, pre1 - Math.min(100000, Math.max(0, pre1)), 1e-6));
const landInt = a1.interest * 0.4;
chk('赤字なら土地利子相当を通算不可', r1.re >= 0 || near(r1.allowed, r1.re + Math.min(-r1.re, landInt), 1e-6), (r1.re < 0 ? '赤字' : '黒字'));
const exp1 = S.incomeTax(Math.max(0, 6e6 + r1.allowed - 1.5e6)).total - S.incomeTax(4.5e6).total;
chk('初年度の税増減 = 税(課税所得)−税(不動産なし)', near(r1.delta.total, exp1) && near(r1.cfAfter, a1.cf - exp1, 1e-6), fmt(exp1));
chk('累積税引後CF = 税引前CF累計 − 税累計', near(ht.rows[9].cumAfter, sim.annual[9].cum - ht.rows.slice(0, 10).reduce((a, r) => a + r.delta.total, 0), 1e-6));
// 他の所得が0なら黒字でも課税(控除超過分は0)、赤字は還付なし
const ht0 = S.holdingTax(p, sim, { ...t, otherIncome: 0 }); chk('他の所得0・控除150万: 赤字年の税増減=0', ht0.rows[0].re >= 0 || ht0.rows[0].delta.total === 0);
// --- 売却・指標 ---
const X = S.analyze(p, sim, s, simulate, t), b = X.base;
console.log('保有中の累積税', fmt(b.taxHold), '譲渡税', fmt(b.tax.total), '手取り', fmt(b.net));
console.log('総利益 税引前/税引後', fmt(b.profitPre), fmt(b.profitPost), 'ROI', (b.roiPre * 100).toFixed(1), (b.roiPost * 100).toFixed(1), 'IRR 税引前/税引後', (b.irrPre * 100).toFixed(2), (b.irrPost * 100).toFixed(2));
console.log('翌年CF 税引前/税引後', fmt(X.hold.nextCF), fmt(X.hold.nextCFAfter));
X.scenarios.forEach(c => console.log(c.label, '手取り', fmt(c.net), '総利益(税引後)', fmt(c.profitPost), 'IRR(税引後)', (c.irrPost * 100).toFixed(2) + '%'));
console.log('年次: ', ht.rows.map(r => r.yr + ':' + fmt(r.re) + '/' + fmt(r.delta.total)).join('  '));
chk('総利益(税引後) = 累積税引後CF+手取り−自己資金', near(b.profitPost, b.cumAfter + b.net - b.equity, 1e-6));
chk('総利益(税引前) = 累積CF+手取り+譲渡税−自己資金', near(b.profitPre, b.cum + b.net + b.tax.total - b.equity, 1e-6));
chk('税引後の総利益 = 税引前 − 保有税累計 − 譲渡税', near(b.profitPost, b.profitPre - b.taxHold - b.tax.total, 1e-6));
const flows = [-b.equity, ...sim.monthly.map(x => x.cf)]; ht.rows.forEach((r, i) => flows[12 * (i + 1)] -= r.delta.total); flows[120] += b.net;
const rm = Math.pow(1 + b.irrPost, 1 / 12) - 1; const npv = flows.reduce((a, v, i) => a + v / Math.pow(1 + rm, i), 0);
chk('税引後IRRでNPV≈0', Math.abs(npv) < 1, npv.toFixed(6));
chk('税引後IRR < 税引前IRR', b.irrPost < b.irrPre);
console.log('\n総合:', ok ? '全検算OK' : '要確認あり');
process.exitCode = ok ? 0 : 1;
