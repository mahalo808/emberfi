// EmberFI projection engine — pure functions, no UI dependencies.

export const SAFE_WITHDRAWAL_RATE = 0.04;

// Boglehead default assumptions: a simple, low-cost, broadly diversified
// index portfolio. Slightly more conservative real return and a 3.5% SWR.
export const BOGLEHEAD_PRESET = {
  realReturn: 0.05, // 5% real (after inflation)
  swr: 0.035, // 3.5% withdrawal rate (more conservative)
  expenseRatio: 0.0003, // 0.03% — total-market index funds
};

export const STANDARD_PRESET = {
  realReturn: 0.07,
  swr: 0.04,
  expenseRatio: 0.005,
};

// FIRE number = annual spending / safe withdrawal rate.
export function fireNumber(annualSpending, swr = SAFE_WITHDRAWAL_RATE) {
  if (!annualSpending || swr <= 0) return 0;
  return annualSpending / swr;
}

// Barista FIRE: part-time income covers part of spending, so the portfolio
// only needs to fund the *gap*. We also keep contributing while "baristaing".
export function baristaFireNumber(annualSpending, baristaIncome, swr = SAFE_WITHDRAWAL_RATE) {
  const gap = Math.max(annualSpending - baristaIncome, 0);
  return fireNumber(gap, swr);
}

// Expat FIRE: spending is scaled by a cost-of-living factor for the target
// country (e.g. 0.6 means living costs 60% of your home-country spending).
export function expatFireNumber(annualSpending, colFactor, swr = SAFE_WITHDRAWAL_RATE) {
  return fireNumber(annualSpending * colFactor, swr);
}

// Project net worth year by year until it reaches the target (or maxYears).
// Returns an array of { year, age, balance, contributions, growth }.
export function projectToFire({
  currentAge,
  startingBalance,
  annualContribution,
  annualReturn,
  target,
  maxYears = 70,
}) {
  const series = [];
  let balance = startingBalance;
  let totalContrib = startingBalance;
  let reachedYear = null;

  for (let year = 0; year <= maxYears; year++) {
    series.push({
      year,
      age: currentAge + year,
      balance: Math.round(balance),
      contributed: Math.round(totalContrib),
      target: Math.round(target),
    });

    if (reachedYear === null && balance >= target) {
      reachedYear = year;
    }

    // Grow, then contribute (end-of-year contribution).
    balance = balance * (1 + annualReturn) + annualContribution;
    totalContrib += annualContribution;

    if (reachedYear !== null && year >= reachedYear + 2) break;
  }

  return { series, reachedYear };
}

export function formatCurrency(value, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function formatYears(years) {
  if (years === null || years === undefined) return "—";
  if (years === 0) return "Already there!";
  const whole = Math.floor(years);
  return `${whole} year${whole === 1 ? "" : "s"}`;
}
