// Requested directly: "using the USD as the main price, invoice can be
// issued in any currency, have a section to change currency" — USD plus
// the currencies HMZC actually deals with (Angola and Ghana explicitly
// named, EUR/GBP for other international customers). Matches
// ALLOWED_CURRENCIES in backend-fastapi's schemas/finance.py exactly —
// keep both lists in sync if this ever changes.
export interface CurrencyOption {
  code: string;
  label: string;
  symbol: string;
}

export const CURRENCIES: CurrencyOption[] = [
  { code: "USD", label: "US Dollar", symbol: "$" },
  { code: "EUR", label: "Euro", symbol: "€" },
  { code: "GBP", label: "British Pound", symbol: "£" },
  { code: "AOA", label: "Angolan Kwanza", symbol: "Kz" },
  { code: "GHS", label: "Ghanaian Cedi", symbol: "GH₵" },
];

// Catalog prices are USD, so a non-USD document is only correct with a real
// exchange rate. A rate of 0 or exactly 1 means "not entered" (1 would print
// USD amounts as if they were Kwanza), so the forms refuse to save with it.
export function rateIsMissing(currency: string, rate: number): boolean {
  return currency !== "USD" && !(rate > 0 && rate !== 1);
}

const RATES_KEY = "hmzc-fx-rates";

// The last rate saved for a currency, pre-filled the next time that currency
// is picked. Convenience only: storage can be unavailable, so never throw.
export function rememberedRate(code: string): number {
  try {
    const all = JSON.parse(localStorage.getItem(RATES_KEY) || "{}");
    const r = Number(all[code]);
    return r > 0 ? r : 0;
  } catch {
    return 0;
  }
}

export function rememberRate(code: string, rate: number): void {
  if (code === "USD" || !(rate > 0 && rate !== 1)) return;
  try {
    const all = JSON.parse(localStorage.getItem(RATES_KEY) || "{}");
    all[code] = rate;
    localStorage.setItem(RATES_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function currencySymbol(code: string): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol || code + " ";
}

// Every amount stored on a quotation/invoice (line items, subtotal,
// discount_total, total) is always USD — see models/finance_document.py's
// own comment for why. This is the single place that converts a stored
// USD figure to what should actually be PRINTED, given the document's
// own currency/exchange_rate (units of `currency` per 1 USD).
export function formatMoney(usdAmount: number, currency: string, exchangeRate: number): string {
  const symbol = currencySymbol(currency);
  const converted = usdAmount * (exchangeRate || 1);
  return `${symbol}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
