const { simulate, pmt, fmt, sample } = require('../src/engine');
const R = simulate(sample), M = R.monthly, A = R.annual;
console.log('初期自己資金', fmt(R.initialEquity), ' 初回月返済額', fmt(R.firstPayment));
console.log('\n[月次 1ヶ月目]'); const m1 = M[0];
for (const k of ['fullRent','vacancy','arrears','egi','exp','noi','interest','principalPay','payment','cf','balance','dep'])
  console.log(k.padEnd(12), fmt(m1[k]));
console.log('\n[年次]  年 | NOI | 返済 | 税引前CF | 累積CF | 残債 | 償却 | DSCR');
for (const a of A) console.log([a.yr, fmt(a.noi), fmt(a.debt), fmt(a.cf), fmt(a.cum), fmt(a.balance), fmt(a.dep), a.dscr.toFixed(2)].join(' | '));

// ---- 検算 ----
let ok = true; const chk = (n, c, d='') => { console.log((c?'OK  ':'NG  ') + n + ' ' + d); if(!c) ok=false; };
const near = (a,b,t=1e-6)=>Math.abs(a-b)<=t;
// 1) 初月を手計算式で独立検算
const rent=8*55000, vac=rent*0.05, arr=(rent-vac)*0.005, egi=rent+10000-vac-arr;
const exp=egi*0.05+15000+8000+250000/12+60000/12+egi*0.03, noi=egi-exp;
const r=0.02/12, f=Math.pow(1+r,300), P=45e6*r*f/(f-1);
chk('初月NOI(手計算式)', near(M[0].noi, noi)); chk('初月利息=4,500万×2%/12=75,000', near(M[0].interest,75000));
chk('初月CF=NOI-返済', near(M[0].cf, noi-P));
// 2) 60ヶ月目残債 = 閉形式
const b60 = 45e6*Math.pow(1+r,60) - P*(Math.pow(1+r,60)-1)/r;
chk('60ヶ月目残債(閉形式)', near(M[59].balance, b60, 1e-3), fmt(b60));
// 3) 金利変更: 61ヶ月目以降の返済額 = PMT(残債,3%,240)
chk('61ヶ月目返済額=PMT(60ヶ月目残債,3%,240)', near(M[60].payment, pmt(M[59].balance,0.03/12,240),1e-6), fmt(M[60].payment));
// 4) 年次=月次合計、残債の整合
chk('年次CF合計=月次CF合計', near(A.reduce((a,x)=>a+x.cf,0), M.reduce((a,x)=>a+x.cf,0), 1e-4));
chk('借入-元本累計=残債', near(45e6-M.reduce((a,x)=>a+x.principalPay,0), M[119].balance, 1e-4));
// 5) 全期間(25年)で完済
const full = simulate({...sample, holdingYears:25, loan:{...sample.loan, rateChanges:[]}});
chk('25年で残債0・元本合計=4,500万', near(full.monthly[299].balance,0,1e-4) && near(full.monthly.reduce((a,x)=>a+x.principalPay,0),45e6,1e-3));
// 6) 償却: 10年で取得価額-1円、年300万
chk('償却 年300万', near(A[0].dep,3_000_000)); chk('償却累計 10年=2,999,9999', near(A[9].accDep, 30e6-1,1e-6)||near(A[9].accDep,30e6,1e-6), fmt(A[9].accDep));
console.log('\n総合:', ok ? '全検算OK' : '要確認あり');
process.exitCode = ok ? 0 : 1;
