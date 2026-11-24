import { HistoricalBalances } from './taxCalculator';

const STORAGE_KEY_BALANCES = 'sat_toolkit_historical_balances';

/**
 * Default initial balances for open-source users.
 * All zero by default to guarantee complete personal privacy.
 * Individual users persist their private balances in localStorage or import from previous reports.
 */
export const DEFAULT_BALANCES_2026: HistoricalBalances = {
  previousIncome: 0.0,
  previousDeductions: 0.0,
  previousWithheldIsr: 0.0,
  previousProvisionalPayments: 0.0,
  previousVatFavorableBalance: 0.0,
};

export function loadHistoricalBalances(): HistoricalBalances {
  if (typeof window === 'undefined') return DEFAULT_BALANCES_2026;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BALANCES);
    if (!raw) return DEFAULT_BALANCES_2026;
    return JSON.parse(raw);
  } catch (e) {
    console.error('Error loading balances from localStorage:', e);
    return DEFAULT_BALANCES_2026;
  }
}

export function saveHistoricalBalances(balances: HistoricalBalances): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_BALANCES, JSON.stringify(balances));
  } catch (e) {
    console.error('Error saving balances to localStorage:', e);
  }
}

export function clearHistoricalBalances(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY_BALANCES);
  } catch (e) {
    console.error('Error clearing balances from localStorage:', e);
  }
}
