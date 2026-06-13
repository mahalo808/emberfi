import React, { useMemo, useState } from "react";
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
  projectToFire,
  formatCurrency,
  formatYears,
  BOGLEHEAD_PRESET,
  STANDARD_PRESET,
} from "./lib/fire.js";

const MODES = [
  { id: "standard", label: "Standard FIRE", blurb: "Portfolio fully funds your spending." },
  { id: "barista", label: "Barista FIRE", blurb: "Part-time income covers part of the bills." },
  { id: "expat", label: "Expat FIRE", blurb: "Retire where your money goes further." },
];

// A few illustrative cost-of-living factors vs. a US baseline (1.0).
const EXPAT_COUNTRIES = [
  { name: "Portugal", factor: 0.55 },
  { name: "Mexico", factor: 0.5 },
  { name: "Thailand", factor: 0.4 },
  { name: "Spain", factor: 0.6 },
  { name: "Vietnam", factor: 0.38 },
  { name: "Costa Rica", factor: 0.6 },
  { name: "Greece", factor: 0.58 },
  { name: "Custom", factor: null },
];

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
  const [mode, setMode] = useState("standard");
  const [boglehead, setBoglehead] = useState(false);

  const [currentAge, setCurrentAge] = useState(32);
  const [startingBalance, setStartingBalance] = useState(60000);
  const [annualContribution, setAnnualContribution] = useState(30000);
  const [annualSpending, setAnnualSpending] = useState(50000);

  const [baristaIncome, setBaristaIncome] = useState(20000);
  const [country, setCountry] = useState("Portugal");
  const [customFactor, setCustomFactor] = useState(0.5);

  const preset = boglehead ? BOGLEHEAD_PRESET : STANDARD_PRESET;
  const [returnOverride, setReturnOverride] = useState(null);
  const annualReturn = returnOverride ?? preset.realReturn;
  const swr = preset.swr;

  const colFactor = useMemo(() => {
    const found = EXPAT_COUNTRIES.find((c) => c.name === country);
    if (!found) return 1;
    return found.factor === null ? customFactor : found.factor;
  }, [country, customFactor]);

  const target = useMemo(() => {
    if (mode === "barista") return baristaFireNumber(annualSpending, baristaIncome, swr);
    if (mode === "expat") return expatFireNumber(annualSpending, colFactor, swr);
    return fireNumber(annualSpending, swr);
  }, [mode, annualSpending, baristaIncome, colFactor, swr]);

  const { series, reachedYear } = useMemo(
    () =>
      projectToFire({
        currentAge,
        startingBalance,
        annualContribution,
        annualReturn,
        target,
      }),
    [currentAge, startingBalance, annualContribution, annualReturn, target]
  );

  const fireAge = reachedYear !== null ? currentAge + reachedYear : null;
  const effectiveSpending =
    mode === "expat" ? annualSpending * colFactor : annualSpending;

  return (
    <div className="app">
      <header className="hero">
        <div className="hero__brand">
          <img src="/flame.svg" alt="" width="34" height="34" />
          <h1>
            Ember<span>FI</span>
          </h1>
        </div>
        <p className="hero__tag">
          A free, no-signup FIRE calculator — Standard, Barista &amp; Expat, with a
          Boglehead mode.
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
              <NumberField
                label="Part-time / barista income"
                value={baristaIncome}
                onChange={setBaristaIncome}
                prefix="$"
              />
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
              {country === "Custom" && (
                <NumberField
                  label="Cost-of-living factor"
                  value={customFactor}
                  onChange={setCustomFactor}
                  step={0.05}
                  suffix="× US"
                />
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
        </section>

        <section className="panel results">
          <div className="stats">
            <div className="stat stat--accent">
              <span className="stat__label">Your FIRE number</span>
              <span className="stat__value">{formatCurrency(target)}</span>
              <span className="stat__hint">
                at a {(swr * 100).toFixed(1)}% withdrawal rate
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">Years to FIRE</span>
              <span className="stat__value">{formatYears(reachedYear)}</span>
              <span className="stat__hint">
                {fireAge !== null ? `Retire around age ${fireAge}` : "Increase savings to reach it"}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">Spending covered</span>
              <span className="stat__value">{formatCurrency(effectiveSpending)}/yr</span>
              <span className="stat__hint">
                {mode === "barista"
                  ? `Portfolio funds the gap after ${formatCurrency(baristaIncome)} income`
                  : mode === "expat"
                  ? `${country} at ${Math.round(colFactor * 100)}% of US costs`
                  : "Fully funded by your portfolio"}
              </span>
            </div>
          </div>

          <div className="chart">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={series} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#26313f" />
                <XAxis dataKey="age" stroke="#7d8da3" tickMargin={8} />
                <YAxis
                  stroke="#7d8da3"
                  width={70}
                  tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    background: "#0f1722",
                    border: "1px solid #26313f",
                    borderRadius: 10,
                    color: "#e6edf6",
                  }}
                  formatter={(v) => formatCurrency(v)}
                  labelFormatter={(age) => `Age ${age}`}
                />
                <ReferenceLine
                  y={target}
                  stroke="#f97316"
                  strokeDasharray="4 4"
                  label={{ value: "FIRE", fill: "#f97316", position: "insideTopRight" }}
                />
                <Line type="monotone" dataKey="balance" stroke="#fbbf24" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="contributed" stroke="#3b82f6" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
            <div className="legend">
              <span><i style={{ background: "#fbbf24" }} /> Portfolio value</span>
              <span><i style={{ background: "#3b82f6" }} /> Total contributed</span>
              <span><i style={{ background: "#f97316" }} /> FIRE target</span>
            </div>
          </div>
        </section>
      </div>

      <footer className="footer">
        <p>
          EmberFI is an educational tool, not financial advice. Projections assume
          steady real returns and constant contributions — markets don&apos;t actually
          work that smoothly.
        </p>
      </footer>
    </div>
  );
}
