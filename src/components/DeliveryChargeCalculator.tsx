import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Package,
  RotateCcw,
  Scale,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateFlatDeliveryCharge,
  formatInr,
  formatWeightKg,
} from '../lib/currency';

const QUICK_WEIGHTS = [0.5, 1, 2, 5, 10, 20, 50];
const MAX_WEIGHT_KG = 5000;

export function DeliveryChargeCalculator() {
  const { ratePerKg, startBookingWithCalculator } = useApp();

  const [weightInput, setWeightInput] = useState('1');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [hasCleared, setHasCleared] = useState(false);

  const parsedResult = useMemo(() => {
    const trimmed = weightInput.trim();
    if (!trimmed) {
      return { valid: false as const, weightKg: null, total: null, reason: null as string | null };
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) {
      return {
        valid: false as const,
        weightKg: null,
        total: null,
        reason: 'Please enter a valid numeric weight in KG.',
      };
    }
    if (numeric <= 0) {
      return {
        valid: false as const,
        weightKg: null,
        total: null,
        reason: 'Parcel weight must be greater than 0 KG. Zero or negative weights are not allowed.',
      };
    }
    if (numeric > MAX_WEIGHT_KG) {
      return {
        valid: false as const,
        weightKg: null,
        total: null,
        reason: `Maximum supported parcel weight is ${MAX_WEIGHT_KG.toLocaleString('en-IN')} KG.`,
      };
    }

    const total = calculateFlatDeliveryCharge(numeric, ratePerKg);
    return {
      valid: true as const,
      weightKg: numeric,
      total,
      reason: null as string | null,
    };
  }, [weightInput, ratePerKg]);

  const activeError = validationError || (!hasCleared ? parsedResult.reason : null);
  const showEstimate = parsedResult.valid && parsedResult.total !== null && !hasCleared;

  const handleWeightChange = (value: string) => {
    setWeightInput(value);
    setHasCleared(false);
    setValidationError(null);
  };

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    setHasCleared(false);
    const trimmed = weightInput.trim();
    if (!trimmed) {
      setValidationError('Please enter your parcel weight in KG to calculate charges.');
      return;
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setValidationError('Parcel weight must be greater than 0 KG. Zero or negative values are not allowed.');
      return;
    }
    if (numeric > MAX_WEIGHT_KG) {
      setValidationError(`Maximum supported parcel weight is ${MAX_WEIGHT_KG.toLocaleString('en-IN')} KG.`);
      return;
    }
    setValidationError(null);
  };

  const handleClear = () => {
    setWeightInput('');
    setValidationError(null);
    setHasCleared(true);
  };

  const handleBookParcel = () => {
    if (!parsedResult.valid || parsedResult.weightKg === null || parsedResult.total === null) {
      setValidationError('Enter a valid parcel weight greater than 0 KG before booking.');
      setHasCleared(false);
      return;
    }
    startBookingWithCalculator(parsedResult.weightKg, parsedResult.total);
  };

  const formattedRate = formatInr(ratePerKg);

  return (
    <section
      id="delivery-charge-calculator"
      aria-labelledby="calculator-heading"
      className="overflow-hidden rounded-3xl border border-[#D4E0D9] bg-white shadow-xs"
    >
      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2EAE5] bg-[#064E3B] px-5 py-4 text-white sm:px-7">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-emerald-300">
            <Calculator className="h-5 w-5" />
          </span>
          <div>
            <h2
              id="calculator-heading"
              className="font-display text-lg font-extrabold tracking-tight sm:text-xl"
            >
              Calculate Your Delivery Charges
            </h2>
            <p className="text-xs text-emerald-100/85">
              Only {formattedRate} per KG · No distance, volumetric, or hidden fees
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/50 px-3.5 py-2 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
            Fixed Shipping Rate
          </p>
          <p className="font-mono text-base font-extrabold tabular-nums text-white sm:text-lg">
            {formattedRate}/KG
          </p>
        </div>
      </div>

      {/* Main Two-Column Calculator Body */}
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-12 lg:items-center">
        {/* Left: Weight Input, Quick Presets & Action Controls */}
        <form onSubmit={handleCalculate} className="space-y-4 lg:col-span-7">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label
                htmlFor="calc-parcel-weight"
                className="flex items-center gap-1.5 text-sm font-bold text-[#0F1F18]"
              >
                <Scale className="h-4 w-4 text-[#16A34A]" />
                Parcel Weight
              </label>
              <span className="text-xs font-semibold text-[#15803D]">
                Only {formattedRate} per KG
              </span>
            </div>

            <div
              className={`flex items-stretch overflow-hidden rounded-2xl border bg-[#F7F9F8] transition-colors focus-within:bg-white ${
                activeError
                  ? 'border-red-400 focus-within:border-red-500'
                  : 'border-[#C8D7CE] focus-within:border-[#16A34A]'
              }`}
            >
              <input
                id="calc-parcel-weight"
                type="number"
                inputMode="decimal"
                step="any"
                value={weightInput}
                onChange={(e) => handleWeightChange(e.target.value)}
                placeholder="Enter weight (e.g. 0.5, 1.5, 5)"
                aria-invalid={Boolean(activeError)}
                aria-describedby={activeError ? 'calc-weight-error' : 'calc-rate-hint'}
                className="min-h-[54px] w-full bg-transparent px-4 py-3 font-mono text-lg font-bold tabular-nums text-[#0F1F18] outline-none placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-[#8CA096]"
              />
              <div className="flex shrink-0 items-center border-l border-[#D4E0D9] bg-[#ECFDF5] px-4 font-display text-sm font-extrabold tracking-wide text-[#064E3B]">
                KG
              </div>
            </div>

            {activeError ? (
              <p
                id="calc-weight-error"
                role="alert"
                className="mt-2 text-xs font-semibold text-red-700"
              >
                {activeError}
              </p>
            ) : (
              <p id="calc-rate-hint" className="mt-1.5 text-xs text-[#52685D]">
                Supports decimal weights like 0.5 KG and 1.5 KG. Formula: Parcel Weight (KG) × {formattedRate}.
              </p>
            )}
          </div>

          {/* Quick Weight Selector Buttons */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#52685D]">
              Quick Weight Examples
            </p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {QUICK_WEIGHTS.map((wt) => {
                const isActive = parsedResult.valid && parsedResult.weightKg === wt;
                return (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => handleWeightChange(String(wt))}
                    className={`min-h-[38px] rounded-xl border px-2 text-xs font-bold tabular-nums transition-colors ${
                      isActive
                        ? 'border-[#16A34A] bg-[#16A34A] text-white'
                        : 'border-[#D4E0D9] bg-[#F7F9F8] text-[#0F1F18] hover:border-[#16A34A] hover:bg-[#ECFDF5]'
                    }`}
                  >
                    {wt} KG
                  </button>
                );
              })}
            </div>
          </div>

          {/* Calculate & Clear Buttons */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="submit"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#022C22] active:scale-[0.99]"
            >
              <Calculator className="h-4 w-4" />
              <span>Calculate</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-white px-5 text-sm font-semibold text-[#33463D] transition-colors hover:bg-[#EEF3F0]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Clear</span>
            </button>
          </div>
        </form>

        {/* Right: Large Bold Estimated Charge Display + Book Parcel Button */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#D4E0D9] bg-[#F7FBF8] p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#4A6156]">
                Estimated Delivery Charge
              </span>
              <span className="font-mono text-xs font-bold text-[#15803D]">
                {formattedRate}/KG
              </span>
            </div>

            {showEstimate && parsedResult.weightKg !== null && parsedResult.total !== null ? (
              <div className="mt-3">
                <p
                  data-testid="calculated-delivery-charge"
                  className="font-display text-4xl font-extrabold tracking-tight tabular-nums text-[#064E3B] sm:text-5xl"
                >
                  {formatInr(parsedResult.total)}
                </p>
                <p className="mt-2 font-mono text-xs font-semibold tabular-nums text-[#33463D]">
                  {formatWeightKg(parsedResult.weightKg)} KG × {formattedRate}/KG ={' '}
                  {formatInr(parsedResult.total)}
                </p>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Same {formattedRate}/KG rate applied at checkout</span>
                </div>
              </div>
            ) : (
              <div className="mt-3 py-2">
                <p className="font-display text-3xl font-extrabold tracking-tight tabular-nums text-[#9BB0A5] sm:text-4xl">
                  ₹0
                </p>
                <p className="mt-2 text-xs text-[#52685D]">
                  Enter a parcel weight above 0 KG to see your instant delivery charge.
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!showEstimate}
            onClick={handleBookParcel}
            className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#15803D] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#B8CFC1] disabled:text-white/90"
          >
            <Package className="h-4 w-4" />
            <span>
              {showEstimate && parsedResult.total !== null
                ? `Book Parcel · ${formatInr(parsedResult.total)}`
                : 'Book Parcel'}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
