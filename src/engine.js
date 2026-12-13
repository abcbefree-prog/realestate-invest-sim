'use strict';
// 不動産投資シミュレーション 計算エンジン(段階1〜2: 単一物件・税引前CF・減価償却のみ)
// 内部は小数計算。表示時のみ fmt() で円未満切り捨て。画面(UI)には依存しない。

function pmt(principal, mRate, n) {
  if (n <= 0) return 0;
  if (mRate === 0) return principal / n;
  const f = Math.pow(1 + mRate, n);
  return principal * mRate * f / (f - 1);
}

function simulate(p) {
  const months = p.holdingYears * 12;
  const L = p.loan;
  let balance = L.amount, rate = L.rate, remaining = L.termMonths;
  let payment = pmt(balance, rate / 12, remaining);
  let cash = p.reserveCash, cum = 0, accDep = 0;
  const monthly = [];

  for (let m = 1; m <= months; m++) {
    const yr = Math.ceil(m / 12);

    // 金利変更: 変更時点の残債・残期間で元利均等再計算
    const ch = (L.rateChanges || []).find(c => c.month === m);
    if (ch && balance > 0) { rate = ch.rate; payment = pmt(balance, rate / 12, remaining); }

    // 収入
    const fullRent = p.rent.units * p.rent.unitRent * Math.pow(1 - p.rent.declineRate, yr - 1);
    const other = p.rent.otherIncome;
    const gross = fullRent + other;
    const vacancy = fullRent * p.rent.vacancyRate;
    const arrears = (fullRent - vacancy) * p.rent.arrearsRate;
    const egi = gross - vacancy - arrears;

    // 経費
    const e = p.expense;
    const exp = egi * e.mgmtRate + e.cleaning + e.utilities + e.propertyTaxYear / 12
              + e.insuranceYear / 12 + egi * e.repairRate;
    const noi = egi - exp;

    // 融資
    let interest = 0, principalPay = 0;
    if (balance > 1e-9 && remaining > 0) {
      interest = balance * rate / 12;
      principalPay = remaining === 1 ? balance : Math.min(payment - interest, balance);
      balance -= principalPay; remaining--;
    }
    const debt = interest + principalPay;

    // 減価償却(定額法・備忘価額1円まで)
    const dep = Math.max(0, Math.min(p.depreciation.buildingCost * p.depreciation.rate / 12,
                                      p.depreciation.buildingCost - 1 - accDep));
    accDep += dep;

    const cf = noi - debt;
    cum += cf; cash += cf;
    monthly.push({ m, yr, fullRent, gross, vacancy, arrears, egi, exp, noi, payment: debt,
      interest, principalPay, balance, cf, cum, cash, dep, accDep,
      incomeAfterDep: noi - interest - dep, shortage: cash < 0 });
  }

  const annual = [];
  for (let y = 1; y <= p.holdingYears; y++) {
    const r = monthly.filter(x => x.yr === y), s = k => r.reduce((a, x) => a + x[k], 0), last = r[r.length - 1];
    const noi = s('noi'), debt = s('payment');
    annual.push({ yr: y, fullRent: s('fullRent'), egi: s('egi'), exp: s('exp'), noi, debt,
      interest: s('interest'), principalPay: s('principalPay'), cf: s('cf'), cum: last.cum,
      cash: last.cash, balance: last.balance, dep: s('dep'), accDep: last.accDep,
      incomeAfterDep: s('incomeAfterDep'), dscr: debt > 0 ? noi / debt : null,
      shortage: r.some(x => x.shortage) });
  }
  const initial = p.price + p.closingCosts - L.amount;
  return { monthly, annual, equity: initial, initialEquity: initial, firstPayment: pmt(L.amount, L.rate / 12, L.termMonths) };
}

const fmt = n => Math.floor(n + 1e-9).toLocaleString('ja-JP'); // 円未満切り捨て(表示用)

// ---- 標準サンプル物件(すべて仮定値) ----
const sample = {
  name: '標準サンプル(木造アパート8戸) ※仮定値',
  price: 50_000_000, closingCosts: 3_500_000, reserveCash: 1_000_000, holdingYears: 10,
  loan: { amount: 45_000_000, rate: 0.02, termMonths: 300, rateChanges: [{ month: 61, rate: 0.03 }] },
  rent: { units: 8, unitRent: 55_000, otherIncome: 10_000, vacancyRate: 0.05, arrearsRate: 0.005, declineRate: 0.005 },
  expense: { mgmtRate: 0.05, cleaning: 15_000, utilities: 8_000, propertyTaxYear: 250_000, insuranceYear: 60_000, repairRate: 0.03 },
  depreciation: { buildingCost: 30_000_000, rate: 0.100 } // 木造22年・築15年→簡便法10年→償却率0.100
};

module.exports = { simulate, pmt, fmt, sample };
