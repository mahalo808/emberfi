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
import { encodeState, decodeState } from "./lib/share.js";

const MODES = [
  { id: "standard", label: "Standard", blurb: "Portfolio fully funds your spending." },
  { id: "barista", label: "Barista", blurb: "Part-time income covers part of the bills." },
  { id: "expat", label: "Expat", blurb: "Retire where your money goes further." },
  { id: "coast", label: "Coast", blurb: "Stop contributing; let compounding finish." },
];

const EXPAT_COUNTRIES = [
  { name: "Portugal", factor: 0.55 },
  { name: "Mexico", factor: 0.5 },
  { name: "Thailand", factor: 0.4 },
  { name: "Spain", factor: 0.6 },
  { name: "Vietnam", factor: 0.38 },
  { name: "Costa Rica", factor: 0.6 },
  { name: "Greece", factor: 0.58 },
  { name: "Japan", factor: 0.72 },
  { name: "Custom", factor: null },
];

const DEFAULTS = {
  mode: "standard",
  boglehead: false,
  currentAge: 32,
  retireAge: 50,
  startingBalance: 60000,
  annualContribution: 30000,
  annualSpending: 50000,
  baristaIncome: 20000,
  country: "Portugal",
  customFactor: 0.5,
  currency: "USD",
  returnOverride: null,
  inflationAware: false,
  taxRate: 15,
  fromState: "CA",
  toState: "TX",
  taxableIncome: 150000,
  unrealizedGains: 200000,
  theme: "dark",
  streams: [],
};

const tooltipStyle = {
  background: "var(--panel-2)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  color: "var(--text)",
};

function NumberField({ label, value, onChange, prefix, suffix, step = 1000, min = 0 }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <div className="field__input">
        {prefix && <span className="field__affix">{prefix}</span>}
        <input
          type="number"
          value={value}
          min={min}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix && <span className="field__affix">{suffix}</span>}
      </div>
    </label>
  );
}

export default function App() {
  const initial = useMemo(
    () => ({ ...DEFAULTS, ...decodeState(window.location.search) }),
    []
  );

  const [mode, setMode] = useState(initial.mode);
  const [boglehead, setBoglehead] = useState(initial.boglehead);
  const [theme, setTheme] = useState(initial.theme);

  const [currentAge, setCurrentAge] = useState(initial.currentAge);
  const [retireAge, setRetireAge] = useState(initial.retireAge);
  const [startingBalance, setStartingBalance] = useState(initial.startingBalance);
  const [annualContribution, setAnnualContribution] = useState(initial.annualContribution);
  const [annualSpending, setAnnualSpending] = useState(initial.annualSpending);

  const [baristaIncome, setBaristaIncome] = useState(initial.baristaIncome);
  const [country, setCountry] = useState(initial.country);
  const [customFactor, setCustomFactor] = useState(initial.customFactor);
  const [currency, setCurrency] = useState(initial.currency);

  const [returnOverride, setReturnOverride] = useState(initial.returnOverride);
  const [inflationAware, setInflationAware] = useState(initial.inflationAware);
  const [taxRate, setTaxRate] = useState(initial.taxRate);

  const [streams, setStreams] = useState(initial.streams);

  const [fromState, setFromState] = useState(initial.fromState);
  const [toState, setToState] = useState(initial.toState);
  const [taxableIncome, setTaxableIncome] = useState(initial.taxableIncome);
  const [unrealizedGains, setUnrealizedGains] = useState(initial.unrealizedGains);

  const [showMonteCarlo, setShowMonteCarlo] = useState(false);
  const [copied, setCopied] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);

  const captureRef = useRef(null);

  const preset = boglehead ? BOGLEHEAD_PRESET : STANDARD_PRESET;
  const annualReturn = returnOverride ?? preset.realReturn;
  const swr = preset.swr;

  // Effective tax drag: withdrawals are taxed, so you need a bigger portfolio.
  const taxFactor = inflationAware ? 1 / (1 - taxRate / 100) : 1;

  // Persist theme + sync URL whenever inputs change.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const snapshot = {
      mode, boglehead, currentAge, retireAge, startingBalance, annualContribution,
      annualSpending, baristaIncome, country, customFactor, currency, returnOverride,
      inflationAware, taxRate, fromState, toState, taxableIncome, unrealizedGains,
      theme, streams,
    };
    const qs = encodeState(snapshot);
    window.history.replaceState(null, "", `${window.location.pathname}?${qs}`);
  });

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallEvent(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const colFactor = useMemo(() => {
    const found = EXPAT_COUNTRIES.find((c) => c.name === country);
    if (!found) return 1;
    return found.factor === null ? customFactor : found.factor;
  }, [country, customFactor]);

  const baseSpending = useMemo(() => {
    if (mode === "expat") return annualSpending * colFactor;
    return annualSpending;
  }, [mode, annualSpending, colFactor]);

  const fullTarget = useMemo(() => {
    if (mode === "barista")
      return baristaFireNumber(annualSpending, baristaIncome, swr) * taxFactor;
    if (mode === "expat") return expatFireNumber(annualSpending, colFactor, swr) * taxFactor;
    return fireNumber(annualSpending, swr) * taxFactor;
  }, [mode, annualSpending, baristaIncome, colFactor, swr, taxFactor]);

  // In Coast mode the headline number is how much you need *today* to coast.
  const target = useMemo(() => {
    if (mode === "coast") {
      return coastFireNumber({ fullTarget, currentAge, retireAge, annualReturn });
    }
    return fullTarget;
  }, [mode, fullTarget, currentAge, retireAge, annualReturn]);

  const { series, reachedYear } = useMemo(
    () =>
      projectToFire({
        currentAge,
        startingBalance,
        annualContribution,
        annualReturn,
        target,
        streams,
      }),
    [currentAge, startingBalance, annualContribution, annualReturn, target, streams]
  );

  const mc = useMemo(() => {
    if (!showMonteCarlo) return null;
    const years = Math.min(Math.max((reachedYear ?? 30) + 5, 20), 50);
    return monteCarlo({
      currentAge,
      startingBalance,
      annualContribution,
      meanReturn: annualReturn,
      volatility: preset.volatility,
      target,
      streams,
      years,
    });
  }, [showMonteCarlo, currentAge, startingBalance, annualContribution, annualReturn, preset.volatility, target, streams, reachedYear]);

  const stress = useMemo(
    () =>
      sequenceStressTest({
        currentAge,
        startingBalance,
        annualContribution,
        annualReturn,
        target,
        streams,
      }),
    [currentAge, startingBalance, annualContribution, annualReturn, target, streams]
  );

  const exit = useMemo(
    () =>
      exitTaxEstimate({
        fromCode: fromState,
        toCode: toState,
        taxableIncome,
        unrealizedGains,
        horizonYears: 30,
      }),
    [fromState, toState, taxableIncome, unrealizedGains]
  );

  const fireAge = reachedYear !== null ? currentAge + reachedYear : null;
  const localCur = findCurrency(currency);
  const localTarget = target * localCur.perUsd;
  const progress = target > 0 ? Math.min(startingBalance / target, 1) : 0;

  // ---- streams editing ----
  const addStream = (type) =>
    setStreams((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: type === "income" ? "Side income" : "Big expense",
        type,
        amount: type === "income" ? 12000 : 10000,
        startAge: currentAge + 5,
        endAge: type === "income" ? currentAge + 15 : currentAge + 6,
      },
    ]);
  const updateStream = (id, patch) =>
    setStreams((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const removeStream = (id) => setStreams((prev) => prev.filter((s) => s.id !== id));

  // ---- share / export ----
  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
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

  const reset = () => {
    window.history.replaceState(null, "", window.location.pathname);
    window.location.reload();
  };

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
            <NumberField label="Current age" value={currentAge} onChange={setCurrentAge} step={1} suffix="yrs" />
            <NumberField label="Current savings" value={startingBalance} onChange={setStartingBalance} prefix="$" />
            <NumberField label="Annual contribution" value={annualContribution} onChange={setAnnualContribution} prefix="$" />
            <NumberField label="Annual spending" value={annualSpending} onChange={setAnnualSpending} prefix="$" />
          </div>

          {mode === "barista" && (
            <div className="grid">
              <NumberField label="Part-time / barista income" value={baristaIncome} onChange={setBaristaIncome} prefix="$" />
            </div>
          )}

          {mode === "coast" && (
            <div className="grid">
              <NumberField label="Target retirement age" value={retireAge} onChange={setRetireAge} step={1} suffix="yrs" />
            </div>
          )}

          {mode === "expat" && (
            <div className="grid">
              <label className="field">
                <span className="field__label">Destination</span>
                <div className="field__input">
                  <select value={country} onChange={(e) => setCountry(e.target.value)}>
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
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </label>
              {country === "Custom" && (
                <NumberField label="Cost-of-living factor" value={customFactor} onChange={setCustomFactor} step={0.05} suffix="× US" />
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
            {streams.map((s) => (
              <div className={`stream stream--${s.type}`} key={s.id}>
                <input
                  className="stream__name"
                  value={s.label}
                  onChange={(e) => updateStream(s.id, { label: e.target.value })}
                />
                <div className="stream__fields">
                  <label>
                    <span>$ / yr</span>
                    <input type="number" step="1000" value={s.amount} onChange={(e) => updateStream(s.id, { amount: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span>from age</span>
                    <input type="number" value={s.startAge} onChange={(e) => updateStream(s.id, { startAge: Number(e.target.value) })} />
                  </label>
                  <label>
                    <span>to age</span>
                    <input type="number" value={s.endAge} onChange={(e) => updateStream(s.id, { endAge: Number(e.target.value) })} />
                  </label>
                  <button className="stream__del" onClick={() => removeStream(s.id)} aria-label="Remove">×</button>
                </div>
              </div>
            ))}
          </div>

          <button className="link-reset" onClick={reset}>Reset to defaults</button>
        </section>

        <section className="panel results" ref={captureRef}>
          <div className="stats">
            <div className="stat stat--accent">
              <span className="stat__label">{mode === "coast" ? "Coast FIRE number" : "Your FIRE number"}</span>
              <span className="stat__value">{formatCurrency(target)}</span>
              <span className="stat__hint">
                {mode === "coast"
                  ? `Have this by age ${currentAge}, then coast to ${formatCurrency(fullTarget)}`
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
                  ? `Portfolio funds the gap after ${formatCurrency(baristaIncome)} income`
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
                const hit = startingBalance >= amount;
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
                (age {currentAge + (stress.stressed ?? 0)} instead of {currentAge + (stress.baseline ?? 0)}).</>
            )}
          </div>

          <div className="exittax">
            <div className="exittax__head">
              <span className="field__label">🏝️ State tax escape (exit-tax estimate)</span>
            </div>
            <div className="grid">
              <label className="field">
                <span className="field__label">Leaving</span>
                <div className="field__input">
                  <select value={fromState} onChange={(e) => setFromState(e.target.value)}>
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.name} ({Math.round(s.incomeRate * 1000) / 10}%)</option>
                    ))}
                  </select>
                </div>
              </label>
              <label className="field">
                <span className="field__label">Moving to</span>
                <div className="field__input">
                  <select value={toState} onChange={(e) => setToState(e.target.value)}>
                    {STATES.map((s) => (
                      <option key={s.code} value={s.code}>{s.name} ({Math.round(s.incomeRate * 1000) / 10}%)</option>
                    ))}
                  </select>
                </div>
              </label>
            </div>
            <div className="grid">
              <NumberField label="Taxable income" value={taxableIncome} onChange={setTaxableIncome} prefix="$" />
              <NumberField label="Unrealized gains to sell" value={unrealizedGains} onChange={setUnrealizedGains} prefix="$" />
            </div>
            <div className="exittax__stats">
              <div className="estat">
                <span className="estat__label">One-time exit tax</span>
                <span className="estat__value estat__value--warn">{formatCurrency(exit.oneTimeExitTax)}</span>
                <span className="estat__hint">{exit.from.name} tax on realizing gains before you move</span>
              </div>
              <div className="estat">
                <span className="estat__label">Annual income-tax savings</span>
                <span className="estat__value estat__value--good">{formatCurrency(exit.annualIncomeTaxSavings)}/yr</span>
                <span className="estat__hint">{exit.from.name} {Math.round(exit.from.incomeRate * 1000) / 10}% → {exit.to.name} {Math.round(exit.to.incomeRate * 1000) / 10}%</span>
              </div>
              <div className="estat">
                <span className="estat__label">30-year net savings</span>
                <span className="estat__value estat__value--good">{formatCurrency(exit.lifetimeSavings)}</span>
                <span className="estat__hint">After the one-time exit tax</span>
              </div>
            </div>
            <p className="muted-sm">
              Estimates use simplified top-of-scale state rates. Many high-tax states tax
              capital gains as ordinary income; there is no general &quot;wealth exit
              tax&quot; today, but realizing gains while still a resident is taxed by that
              state. Confirm with a tax professional.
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
