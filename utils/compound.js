/**
 * 复利计算 — 0.4% 日利率
 */
var RATE = 0.004

function dailyInterest(balance) {
  if (balance <= 0) return 0
  return Math.round(balance * RATE * 100) / 100
}

function compoundValue(principal, days) {
  return Math.round(principal * Math.pow(1 + RATE, days) * 100) / 100
}

module.exports = { DAILY_RATE: RATE, dailyInterest: dailyInterest, compoundValue: compoundValue }
