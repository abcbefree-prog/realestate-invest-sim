const { simulate, fmt, sample } = require('../src/engine');
const S = require('../src/sale');
let ok = true; const chk = (n, c, d = '') => { console.log((c ? 'OK  ' : 'NG  ') + n + ' ' + d); if (!c) ok = false; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const p = { ...sample, rent: { ...sample.rent, vacancyRate: 0.10, declineRate: 0.01 } };
const s = { directPrice: 0, priceChangeRate: -0.02, otherCosts: 100000, prepayFee: 0, acquisitionExtra: 2500000 };
const t = { otherIncome: 6e6, deductions: 1.5e6, blueDeduction: 100000, capitalizedCosts: 2500000 };
const D = { opt: { vac: -5, dec: -0.5, rate: -0.5, rep: -1, price: 1 }, std: { vac: 0, dec: 0, rate: 0, rep: 0, price: 0 }, bad: { vac: 10, dec: 1, rate: 1, rep: 2, price: -1 } };
const R = {}; for (const k in D) { const q = S.scenarioInputs(p, s, D[k]); R[k] = { q, r: S.runScenario(q.p, q.s, t, simulate) }; }
// 標準 = 差0 → 既存の分析結果(analyze)と完全一致
const base = S.analyze(p, simulate(p), s, simulate, t).base;
chk('標準シナリオ = 通常の計算(総利益・IRR一致)', near(R.std.r.X.base.profitPost, base.profitPost, 1e-6) && near(R.std.r.X.base.irrPost, base.irrPost, 1e-12), fmt(base.profitPost));
// 差の反映を手計算で確認
chk('悲観: 空室率20%・初月EGI=360,240', near(R.bad.q.p.rent.vacancyRate, 0.20) && near(R.bad.r.R.monthly[0].egi, 450000 - 88000 - 1760, 1e-6), fmt(R.bad.r.R.monthly[0].egi));
chk('悲観: 変更後金利4%・61ヶ月目返済=PMT(残債,4%,240)', near(R.bad.r.R.monthly[60].payment, S.irrAnnual ? (() => { const b = R.bad.r.R.monthly[59].balance, r = 0.04 / 12, f = Math.pow(1 + r, 240); return b * r * f / (f - 1); })() : 0, 1e-6), fmt(R.bad.r.R.monthly[60].payment));
chk('悲観: 売却価格 = 5,000万×(1−3%)^10', near(R.bad.r.X.base.S, 5e7 * Math.pow(0.97, 10), 1e-3), fmt(R.bad.r.X.base.S));
chk('楽観: 売却価格 = 5,000万×(1−1%)^10', near(R.opt.r.X.base.S, 5e7 * Math.pow(0.99, 10), 1e-3));
chk('楽観: 空室5%・修繕2%・変更後2.5%', near(R.opt.q.p.rent.vacancyRate, .05) && near(R.opt.q.p.expense.repairRate, .02) && near(R.opt.q.p.loan.rateChanges[0].rate, .025));
chk('元の入力値は変更されない', p.rent.vacancyRate === 0.10 && p.loan.rateChanges[0].rate === 0.03 && s.priceChangeRate === -0.02);
// 順序: 楽観 > 標準 > 悲観
const g = k => R[k].r.X.base;
chk('総利益(税引後) 楽観>標準>悲観', g('opt').profitPost > g('std').profitPost && g('std').profitPost > g('bad').profitPost);
chk('IRR(税引後) 楽観>標準>悲観', g('opt').irrPost > g('std').irrPost && g('std').irrPost > g('bad').irrPost);
chk('初年度税引前CF 楽観>標準>悲観', R.opt.r.R.annual[0].cf > R.std.r.R.annual[0].cf && R.std.r.R.annual[0].cf > R.bad.r.R.annual[0].cf);
// 売却価格を直接指定した場合は (1+差)^年数 を掛ける
const q2 = S.scenarioInputs(p, { ...s, directPrice: 4e7 }, D.bad);
chk('直接指定: 4,000万×(1−1%)^10', near(q2.s.directPrice, 4e7 * Math.pow(0.99, 10), 1e-3));
// 金利変更なしの場合は金利の差が何も起きない
const pn = { ...p, loan: { ...p.loan, rateChanges: [] } };
chk('金利変更なし → 返済額は金利差の影響を受けない', near(S.runScenario(...Object.values(S.scenarioInputs(pn, s, D.bad)).slice(0, 2), t, simulate).R.monthly[0].payment, S.runScenario(pn, s, t, simulate).R.monthly[0].payment, 1e-9));
for (const k in D) { const b = g(k), a = R[k].r.R.annual; console.log(k, '初年度CF', fmt(a[0].cf), '税引後累積', fmt(b.cumAfter), '手取り', fmt(b.net), '総利益(税引後)', fmt(b.profitPost), 'IRR', (b.irrPost * 100).toFixed(2) + '%', '損益分岐空室', (R[k].r.X.breakeven.vacancy * 100).toFixed(1) + '%'); }
console.log('\n総合:', ok ? '全検算OK' : '要確認あり');
process.exitCode = ok ? 0 : 1;
