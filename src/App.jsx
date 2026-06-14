import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import {
  fireNumber,
  baristaFireNumber,
  expatFireNumber,
  coastFireNumber,
  projectToFire,
  formatCurrency,
  formatYears,
  MILESTONES,
  BOGLEHEAD_PRESET,
  STANDARD_PRESET,
} from "./lib/fire.js";
import { monteCarlo, sequenceStressTest } from "./lib/montecarlo.js";
import { STATES, exitTaxEstimate } from "./lib/statetax.js";
import { CURRENCIES, findCurrency } from "./lib/currency.js";
import { buildShareUrl, readStateFromHash } from "./lib/share.js";

const MODES = [
  { id: "standard", label: "Standard", blurb: "Portfolio fully funds your spending." },
  { id: "barista", label: "Barista", blurb: "Part-time income covers part of the bills." },
  { id: "expat", label: "Expat", blurb: "Retire where your money goes further." },
  { id: "coast", label: "Coast", blurb: "Stop contributing; let compounding finish." },
];

// Expat destinations are foreign only — each maps to its local currency so the
// tool never implies "retiring inside the USA / in USD".
const EXPAT_COUNTRIES = [
  { name: "Portugal", factor: 0.55, currency: "EUR" },
  { name: "Mexico", factor: 0.5, currency: "MXN" },
  { name: "Thailand", factor: 0.4, currency: "THB" },
  { name: "Spain", factor: 0.6, currency: "EUR" },
  { name: "Vietnam", factor: 0.38, currency: "VND" },
  { name: "Costa Rica", factor: 0.6, currency: "CRC" },
  { name: "Greece", factor: 0.58, currency: "EUR" },
  { name: "Japan", factor: 0.72, currency: "JPY" },
  { name: "Custom", factor: null, currency: "EUR" },
];

// Example values shown as ghost text (placeholders) and used as a fallback in
// calculations until you type your own. Nothing is prefilled — the page loads
// as a clean slate every time (unless opened from a share link).
const EXAMPLES = {
  currentAge: 32,
  retireAge: 50,
  startingBalance: 60000,
  annualContribution: 30000,
  annualSpending: 50000,
  baristaIncome: 20000,
  customFactor: 0.5,
  taxableIncome: 150000,
  unrealizedGains: 200000,
  residencyDays: 183,
};

const tooltipStyle = {
  background: "var(--panel-2)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  color: "var(--text)",
};

const num = (v, fallback) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

function NumberField({ label, value, onChange, placeholder, prefix, suffix, step = 1000 }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <div className="field__input">
        {prefix && <span className="field__affix">{prefix}</span>}
        <input
          type="number"
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          step={step}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="field__affix">{suffix}</span>}
      </div>
    </label>
  );
}

export default function App() {
  // Clean slate on load; only hydrate if a share link is present in the hash.
  const shared = useMemo(() => readStateFromHash() || {}, []);
  const s = (key, fallback) =>
    shared[key] !== undefined && shared[key] !== null ? shared[key] : fallback;
  const sStr = (key) =>
    shared[key] !== undefined && shared[key] !== null && shared[key] !== ""
      ? String(shared[key])
      : "";

  const [mode, setMode] = useState(s("mode", "standard"));
  const [boglehead, setBoglehead] = useState(s("boglehead", false));
  const [theme, setTheme] = useState(s("theme", "dark"));

  const [currentAge, setCurrentAge] = useState(sStr("currentAge"));
  const [retireAge, setRetireAge] = useState(sStr("retireAge"));
  const [startingBalance, setStartingBalance] = useState(sStr("startingBalance"));
  const [annualContribution, setAnnualContribution] = useState(sStr("annualContribution"));
  const [annualSpending, setAnnualSpending] = useState(sStr("annualSpending"));

  const [baristaIncome, setBaristaIncome] = useState(sStr("baristaIncome"));
  const [country, setCountry] = useState(s("country", "Portugal"));
  const [customFactor, setCustomFactor] = useState(sStr("customFactor"));
  const [currencyOverride, setCurrencyOverride] = useState(s("currency", null));

  const [returnOverride, setReturnOverride] = useState(s("returnOverride", null));
  const [inflationAware, setInflationAware] = useState(s("inflationAware", false));
  const [taxRate, setTaxRate] = useState(s("taxRate", 15));

  const [streams, setStreams] = useState(Array.isArray(shared.streams) ? shared.streams : []);

  const [fromState, setFromState] = useState(s("fromState", "CA"));
  const [toState, setToState] = useState(s("toState", "TX"));
  const [taxableIncome, setTaxableIncome] = useState(sStr("taxableIncome"));
  const [unrealizedGains, setUnrealizedGains] = useState(sStr("unrealizedGains"));
  const [residencyDays, setResidencyDays] = useState(sStr("residencyDays"));
  const [sellBeforeMove, setSellBeforeMove] = useState(s("sellBeforeMove", false));

  const [showMonteCarlo, setShowMonteCarlo] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);

  const captureRef = useRef(null);

  const preset = boglehead ? BOGLEHEAD_PRESET : STANDARD_PRESET;
  const annualReturn = returnOverride ?? preset.realReturn;
  const swr = preset.swr;
  const taxFactor = inflationAware ? 1 / (1 - taxRate / 100) : 1;

  // Resolved numeric values: your input, or the ghost-text example as fallback.
  const currentAgeN = num(currentAge, EXAMPLES.currentAge);
  const retireAgeN = num(retireAge, EXAMPLES.retireAge);
  const startingBalanceN = num(startingBalance, EXAMPLES.startingBalance);
  const annualContributionN = num(annualContribution, EXAMPLES.annualContribution);
  const annualSpendingN = num(annualSpending, EXAMPLES.annualSpending);
  const baristaIncomeN = num(baristaIncome, EXAMPLES.baristaIncome);
  const customFactorN = num(customFactor, EXAMPLES.customFactor);
  const taxableIncomeN = num(taxableIncome, EXAMPLES.taxableIncome);
  const unrealizedGainsN = num(unrealizedGains, EXAMPLES.unrealizedGains);
  const residencyDaysN = num(residencyDays, EXAMPLES.residencyDays);

  const countryMeta = useMemo(
    () => EXPAT_COUNTRIES.find((c) => c.name === country) ?? EXPAT_COUNTRIES[0],
    [country]
  );
  const currency = currencyOverride ?? countryMeta.currency;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Strip a share hash after loading so a plain refresh is a clean slate.
  useEffect(() => {
    if (window.location.hash.includes("s=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const colFactor = countryMeta.factor === null ? customFactorN : countryMeta.factor;
  const baseSpending = mode === "expat" ? annualSpendingN * colFactor : annualSpendingN;

  const fullTarget = useMemo(() => {
    if (mode === "barista")
      return baristaFireNumber(annualSpendingN, baristaIncomeN, swr) * taxFactor;
    if (mode === "expat") return expatFireNumber(annualSpendingN, colFactor, swr) * taxFactor;
    return fireNumber(annualSpendingN, swr) * taxFactor;
  }, [mode, annualSpendingN, baristaIncomeN, colFactor, swr, taxFactor]);

  const target = useMemo(() => {
    if (mode === "coast") {
      return coastFireNumber({ fullTarget, currentAge: currentAgeN, retireAge: retireAgeN, annualReturn });
    }
    return fullTarget;
  }, [mode, fullTarget, currentAgeN, retireAgeN, annualReturn]);

  const { series, reachedYear } = useMemo(
    () =>
      projectToFire({
        currentAge: currentAgeN,
        startingBalance: startingBalanceN,
        annualContribution: annualContributionN,
        annualReturn,
        target,
        streams,
      }),
    [currentAgeN, startingBalanceN, annualContributionN, annualReturn, target, streams]
  );

  const mc = useMemo(() => {
    if (!showMonteCarlo) return null;
    const years = Math.min(Math.max((reachedYear ?? 30) + 5, 20), 50);
    return monteCarlo({
      currentAge: currentAgeN,
      startingBalance: startingBalanceN,
      annualContribution: annualContributionN,
      meanReturn: annualReturn,
      volatility: preset.volatility,
      target,
      streams,
      years,
    });
  }, [showMonteCarlo, currentAgeN, startingBalanceN, annualContributionN, annualReturn, preset.volatility, target, streams, reachedYear]);

  const stress = useMemo(
    () =>
      sequenceStressTest({
        currentAge: currentAgeN,
        startingBalance: startingBalanceN,
        annualContribution: annualContributionN,
        annualReturn,
        target,
        streams,
      }),
    [currentAgeN, startingBalanceN, annualContributionN, annualReturn, target, streams]
  );

  const exit = useMemo(
    () =>
      exitTaxEstimate({
        fromCode: fromState,
        toCode: toState,
        taxableIncome: taxableIncomeN,
        unrealizedGains: sellBeforeMove ? unrealizedGainsN : 0,
        realizeBeforeMove: true,
        horizonYears: 30,
      }),
    [fromState, toState, taxableIncomeN, unrealizedGainsN, sellBeforeMove]
  );

  const residencyOk = residencyDaysN >= 183;
  const fireAge = reachedYear !== null ? currentAgeN + reachedYear : null;
  const localCur = findCurrency(currency);
  const localTarget = target * localCur.perUsd;
  const progress = target > 0 ? Math.min(startingBalanceN / target, 1) : 0;

  // ---- streams editing ----
  const addStream = (type) =>
    setStreams((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: type === "income" ? "Side income" : "Big expense",
        type,
        amount: type === "income" ? 12000 : 10000,
        startAge: currentAgeN + 5,
        endAge: type === "income" ? currentAgeN + 15 : currentAgeN + 6,
      },
    ]);
  const updateStream = (id, patch) =>
    setStreams((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const removeStream = (id) => setStreams((prev) => prev.filter((x) => x.id !== id));

  // ---- share / export ----
  const snapshot = () => ({
    mode, boglehead, theme,
    currentAge, retireAge, startingBalance, annualContribution, annualSpending,
    baristaIncome, country, customFactor, currency: currencyOverride,
    returnOverride, inflationAware, taxRate,
    fromState, toState, taxableIncome, unrealizedGains, residencyDays, sellBeforeMove,
    streams,
  });

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(snapshot()));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const exportPng = async () => {
    if (!captureRef.current) return;
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(captureRef.current, {
      backgroundColor: theme === "dark" ? "#0a0f16" : "#f7f9fc",
      scale: 2,
    });
    const link = document.createElement("a");
    link.download = "emberfi-plan.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const exportPdf = () => window.print();

  const triggerInstall = async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  const reset = () => window.location.reload();

  return (
    <div className="app">
      <header className="hero">
        <div className="hero__row">
          <div className="hero__brand">
            <img src="/flame.svg" alt="" width="34" height="34" />
            <h1>
              Ember<span>FI</span>
            </h1>
          </div>
          <div className="hero__actions">
            <button className="ghost" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? "☀ Light" : "🌙 Dark"}
            </button>
            {installEvent && (
              <button className="ghost" onClick={triggerInstall}>⤓ Install</button>
            )}
            <button className="ghost" onClick={copyShareLink}>
              {copied ? "✓ Copied" : "🔗 Share"}
            </button>
          </div>
        </div>
        <p className="hero__tag">
          A free, no-signup FIRE calculator — Standard, Barista, Expat &amp; Coast, with
          Boglehead mode, Monte Carlo, and a state-tax escape planner.
        </p>
      </header>

      <div className="layout">
        <section className="panel inputs">
          <div className="modes">
            {MODES.map((m) => (
              <button
                key={m.id}
                className={`mode ${mode === m.id ? "mode--active" : ""}`}
                onClick={() => setMode(m.id)}
              >
                <strong>{m.label}</strong>
                <span>{m.blurb}</span>
              </button>
            ))}
          </div>

          <label className="toggle">
            <input
              type="checkbox"
              checked={boglehead}
              onChange={(e) => {
                setBoglehead(e.target.checked);
                setReturnOverride(null);
              }}
            />
            <span className="toggle__track" aria-hidden="true">
              <span className="toggle__thumb" />
            </span>
            <span className="toggle__text">
              <strong>Boglehead mode</strong>
              <small>
                Low-cost index assumptions: {Math.round(BOGLEHEAD_PRESET.realReturn * 100)}%
                real return, {(BOGLEHEAD_PRESET.swr * 100).toFixed(1)}% withdrawal rate.
              </small>
            </span>
          </label>

          <div className="grid">
            <NumberField label="Current age" value={currentAge} onChange={setCurrentAge} placeholder={`${EXAMPLES.currentAge}`} step={1} suffix="yrs" />
            <NumberField label="Current savings" value={startingBalance} onChange={setStartingBalance} placeholder={`${EXAMPLES.startingBalance}`} prefix="$" />
            <NumberField label="Annual contribution" value={annualContribution} onChange={setAnnualContribution} placeholder={`${EXAMPLES.annualContribution}`} prefix="$" />
            <NumberField label="Annual spending" value={annualSpending} onChange={setAnnualSpending} placeholder={`${EXAMPLES.annualSpending}`} prefix="$" />
          </div>

          {mode === "barista" && (
            <div className="grid">
              <NumberField label="Part-time / barista income" value={baristaIncome} onChange={setBaristaIncome} placeholder={`${EXAMPLES.baristaIncome}`} prefix="$" />
            </div>
          )}

          {mode === "coast" && (
            <div className="grid">
              <NumberField label="Target retirement age" value={retireAge} onChange={setRetireAge} placeholder={`${EXAMPLES.retireAge}`} step={1} suffix="yrs" />
            </div>
          )}

          {mode === "expat" && (
            <div className="grid">
              <label className="field">
                <span className="field__label">Destination (abroad)</span>
                <div className="field__input">
                  <select value={country} onChange={(e) => { setCountry(e.target.value); setCurrencyOverride(null); }}>
                    {EXPAT_COUNTRIES.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                        {c.factor !== null ? ` (${Math.round(c.factor * 100)}% of US)` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
              <label className="field">
                <span className="field__label">Display currency</span>
                <div className="field__input">
                  <select value={currency} onChange={(e) => setCurrencyOverride(e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
              {country === "Custom" && (
                <NumberField label="Cost-of-living factor" value={customFactor} onChange={setCustomFactor} placeholder={`${EXAMPLES.customFactor}`} step={0.05} suffix="× US" />
              )}
            </div>
          )}

          <label className="field">
            <span className="field__label">
              Expected real return: {(annualReturn * 100).toFixed(1)}%
            </span>
            <input
              className="slider"
              type="range"
              min="2"
              max="10"
              step="0.5"
              value={annualReturn * 100}
              onChange={(e) => setReturnOverride(Number(e.target.value) / 100)}
            />
          </label>

          <label className="toggle toggle--sm">
            <input
              type="checkbox"
              checked={inflationAware}
              onChange={(e) => setInflationAware(e.target.checked)}
            />
            <span className="toggle__track" aria-hidden="true">
              <span className="toggle__thumb" />
            </span>
            <span className="toggle__text">
              <strong>Account for withdrawal taxes</strong>
              <small>Inflate your FIRE number so after-tax income covers spending.</small>
            </span>
          </label>

          {inflationAware && (
            <label className="field">
              <span className="field__label">Effective tax on withdrawals: {taxRate}%</span>
              <input
                className="slider"
                type="range"
                min="0"
                max="35"
                step="1"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
              />
            </label>
          )}

          <div className="streams">
            <div className="streams__head">
              <span className="field__label">Extra income &amp; expense streams</span>
              <div className="streams__btns">
                <button className="chip chip--income" onClick={() => addStream("income")}>+ Income</button>
                <button className="chip chip--expense" onClick={() => addStream("expense")}>+ Expense</button>
              </div>
            </div>
            {streams.length === 0 && (
              <p className="muted-sm">
                Add pensions, Social Security, rental income, or one-off big expenses with
                their own start/end ages.
              </p>
            )}
            {streams.map((x) => (
              <div className={`stream stream--${x.type}`} key={x.id}>
                <input
                  className="stream__name"
                  value={x.label}
                  onChange={(e) => updateStream(x.id, { label: e.target.value })}
                />
                <div className="stream__fields">
                  <label>
                    <span>$ / yr</span>
                    <input type="number" step="1000" value={x.amount} onChange={(e) => updateStream(x.id, { amount: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span>from age</span>
                    <input type="number" value={x.startAge} onChange={(e) => updateStream(x.id, { startAge: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span>to age</span>
                    <input type="number" value={x.endAge} onChange={(e) => updateStream(x.id, { endAge: Number(e.target.value) })} />
                  </label>
                  <button className="stream__del" onClick={() => removeStream(x.id)} aria-label="Remove">×</button>
                </div>
              </div>
            ))}
          </div>

          <button className="link-reset" onClick={reset}>Reset to a clean slate</button>
        </section>

        <section className="panel results" ref={captureRef}>
          <div className="stats">
            <div className="stat stat--accent">
              <span className="stat__label">{mode === "coast" ? "Coast FIRE number" : "Your FIRE number"}</span>
              <span className="stat__value">{formatCurrency(target)}</span>
              <span className="stat__hint">
                {mode === "coast"
                  ? `Have this by age ${currentAgeN}, then coast to ${formatCurrency(fullTarget)}`
                  : `at a ${(swr * 100).toFixed(1)}% withdrawal rate`}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">Years to FIRE</span>
              <span className="stat__value">{formatYears(reachedYear)}</span>
              <span className="stat__hint">
                {fireAge !== null ? `Around age ${fireAge}` : "Increase savings to reach it"}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">{mode === "expat" ? "Local FIRE number" : "Spending covered"}</span>
              <span className="stat__value">
                {mode === "expat"
                  ? formatCurrency(localTarget, localCur.code)
                  : `${formatCurrency(baseSpending)}/yr`}
              </span>
              <span className="stat__hint">
                {mode === "barista"
                  ? `Portfolio funds the gap after ${formatCurrency(baristaIncomeN)} income`
                  : mode === "expat"
                  ? `${country} at ${Math.round(colFactor * 100)}% of US costs`
                  : "Funded by your portfolio"}
              </span>
            </div>
          </div>

          <div className="milestones">
            <div className="progress">
              <div className="progress__bar" style={{ width: `${progress * 100}%` }} />
            </div>
            <div className="milestones__row">
              {MILESTONES.map((m) => {
                const amount = (baseSpending / swr) * m.factor * taxFactor;
                const hit = startingBalanceN >= amount;
                return (
                  <div className="milestone" key={m.key}>
                    <span className="milestone__dot" style={{ background: m.color, opacity: hit ? 1 : 0.4 }} />
                    <span className="milestone__label">{m.label}</span>
                    <span className="milestone__val">{formatCurrency(amount)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="chart">
            <div className="chart__head">
              <span className="field__label">
                {showMonteCarlo ? "Monte Carlo projection (10th / median / 90th)" : "Portfolio growth"}
              </span>
              <label className="mc-toggle">
                <input type="checkbox" checked={showMonteCarlo} onChange={(e) => setShowMonteCarlo(e.target.checked)} />
                <span>Monte Carlo</span>
              </label>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              {showMonteCarlo && mc ? (
                <LineChart data={mc.bands} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--grid)" />
                  <XAxis dataKey="age" stroke="var(--muted)" tickMargin={8} />
                  <YAxis stroke="var(--muted)" width={70} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(v)} labelFormatter={(a) => `Age ${a}`} />
                  <ReferenceLine y={target} stroke="#f97316" strokeDasharray="4 4" label={{ value: "FIRE", fill: "#f97316", position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="p90" stroke="#22c55e" strokeWidth={1.5} dot={false} name="Lucky (90th)" />
                  <Line type="monotone" dataKey="p50" stroke="#fbbf24" strokeWidth={3} dot={false} name="Median" />
                  <Line type="monotone" dataKey="p10" stroke="#ef4444" strokeWidth={1.5} dot={false} name="Unlucky (10th)" />
                </LineChart>
              ) : (
                <LineChart data={series} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--grid)" />
                  <XAxis dataKey="age" stroke="var(--muted)" tickMargin={8} />
                  <YAxis stroke="var(--muted)" width={70} tickFormatter={(v) => `$${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatCurrency(v)} labelFormatter={(a) => `Age ${a}`} />
                  <ReferenceLine y={target} stroke="#f97316" strokeDasharray="4 4" label={{ value: "FIRE", fill: "#f97316", position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="balance" stroke="#fbbf24" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="contributed" stroke="#3b82f6" strokeWidth={1.5} dot={false} />
                </LineChart>
              )}
            </ResponsiveContainer>
            <div className="legend">
              {showMonteCarlo && mc ? (
                <span className="legend__prob">
                  Success probability: <strong>{Math.round(mc.successProbability * 100)}%</strong> of simulated paths reach your FIRE number.
                </span>
              ) : (
                <>
                  <span><i style={{ background: "#fbbf24" }} /> Portfolio value</span>
                  <span><i style={{ background: "#3b82f6" }} /> Total contributed</span>
                  <span><i style={{ background: "#f97316" }} /> FIRE target</span>
                </>
              )}
            </div>
          </div>

          <div className="callout">
            <strong>Sequence-of-returns stress test.</strong>{" "}
            {stress.delay === null ? (
              <>A 20% crash in the first 3 years still doesn&apos;t reach FIRE within the horizon — boost contributions.</>
            ) : stress.delay === 0 ? (
              <>Even a 20% crash in your first 3 years wouldn&apos;t delay your FIRE date. Resilient plan.</>
            ) : (
              <>A 20% market crash in your first 3 years would delay FIRE by about{" "}
                <strong>{stress.delay} year{stress.delay === 1 ? "" : "s"}</strong>{" "}
                (age {currentAgeN + (stress.stressed ?? 0)} instead of {currentAgeN + (stress.baseline ?? 0)}).</>
            )}
          </div>

          <div className="exittax">
            <div className="exittax__head">
              <span className="field__label">🏝️ State tax escape (change of residency)</span>
            </div>
            <div className="grid">
              <label className="field">
                <span className="field__label">Leaving</span>
                <div className="field__input">
                  <select value={fromState} onChange={(e) => setFromState(e.target.value)}>
                    {STATES.map((st) => (
                      <option key={st.code} value={st.code}>{st.name} ({Math.round(st.incomeRate * 1000) / 10}%)</option>
                    ))}
                  </select>
                </div>
              </label>
              <label className="field">
                <span className="field__label">Moving to</span>
                <div className="field__input">
                  <select value={toState} onChange={(e) => setToState(e.target.value)}>
                    {STATES.map((st) => (
                      <option key={st.code} value={st.code}>{st.name} ({Math.round(st.incomeRate * 1000) / 10}%)</option>
                    ))}
                  </select>
                </div>
              </label>
            </div>
            <div className="grid">
              <NumberField label="Taxable income" value={taxableIncome} onChange={setTaxableIncome} placeholder={`${EXAMPLES.taxableIncome}`} prefix="$" />
              <NumberField label="Days/yr in new state" value={residencyDays} onChange={setResidencyDays} placeholder={`${EXAMPLES.residencyDays}`} step={1} suffix="days" />
            </div>

            <div className={`residency ${residencyOk ? "residency--ok" : "residency--warn"}`}>
              {residencyOk ? (
                <>✓ At {residencyDaysN} days you generally clear the <strong>183-day rule</strong> to
                establish residency in {exit.to.name} and break {exit.from.name} residency.</>
              ) : (
                <>⚠ {residencyDaysN} days likely isn&apos;t enough. Most states use a{" "}
                <strong>183-day rule</strong>; spend fewer and {exit.from.name} may still tax you as a
                resident. Sever ties too (license, voter reg, home).</>
              )}
            </div>

            <label className="toggle toggle--sm">
              <input
                type="checkbox"
                checked={sellBeforeMove}
                onChange={(e) => setSellBeforeMove(e.target.checked)}
              />
              <span className="toggle__track" aria-hidden="true">
                <span className="toggle__thumb" />
              </span>
              <span className="toggle__text">
                <strong>I&apos;ll sell appreciated assets before moving</strong>
                <small>Optional — only then does {exit.from.name} tax those gains. It isn&apos;t automatic.</small>
              </span>
            </label>

            {sellBeforeMove && (
              <div className="grid">
                <NumberField label="Unrealized gains to sell" value={unrealizedGains} onChange={setUnrealizedGains} placeholder={`${EXAMPLES.unrealizedGains}`} prefix="$" />
              </div>
            )}

            <div className="exittax__stats">
              <div className="estat">
                <span className="estat__label">Annual income-tax savings</span>
                <span className="estat__value estat__value--good">{formatCurrency(exit.annualIncomeTaxSavings)}/yr</span>
                <span className="estat__hint">{exit.from.name} {Math.round(exit.from.incomeRate * 1000) / 10}% → {exit.to.name} {Math.round(exit.to.incomeRate * 1000) / 10}%</span>
              </div>
              <div className="estat">
                <span className="estat__label">One-time tax if you sell first</span>
                <span className="estat__value estat__value--warn">{formatCurrency(exit.oneTimeExitTax)}</span>
                <span className="estat__hint">{sellBeforeMove ? `${exit.from.name} tax on realized gains` : "Off — gains not sold as a resident"}</span>
              </div>
              <div className="estat">
                <span className="estat__label">30-year net savings</span>
                <span className="estat__value estat__value--good">{formatCurrency(exit.lifetimeSavings)}</span>
                <span className="estat__hint">After any one-time tax</span>
              </div>
            </div>
            <p className="muted-sm">
              Estimates use simplified top-of-scale state rates. There is no general
              &quot;wealth exit tax&quot; for leaving a state — what matters is tax on income
              or gains you earn/realize <em>while still a resident</em>, so residency timing
              (the 183-day rule) drives this. Confirm with a tax professional.
            </p>
          </div>

          <div className="exports">
            <button className="ghost" onClick={exportPng}>🖼 Export PNG</button>
            <button className="ghost" onClick={exportPdf}>🧾 Export PDF</button>
            <button className="ghost" onClick={copyShareLink}>{copied ? "✓ Copied" : "🔗 Copy share link"}</button>
          </div>
        </section>
      </div>

      <footer className="footer">
        <p>
          EmberFI is an educational tool, not financial or tax advice. Projections assume
          steady real returns and constant contributions — markets don&apos;t actually
          work that smoothly.
        </p>
      </footer>
    </div>
  );
}
