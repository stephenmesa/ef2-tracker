/**
 * Parses Endless Frontier 2 shorthand numbers (e.g. "5.34d", "411ae", "1.5e12", "25000")
 * into a standard positive finite number.
 *
 * Suffix scale:
 *   a = 10^3, b = 10^6, ..., z = 10^78, aa = 10^81, ab = 10^84, ..., ae = 10^93
 */
export function parseEf2Number(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/,/g, '');
  if (!cleaned) return null;

  // Match optional scientific notation or plain number
  if (/^\d+(\.\d+)?(e[+-]?\d+)?$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // Match number + letter suffix (e.g. "5.34d", "411ae")
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*([a-z]{1,2})$/);
  if (!match) return null;

  const mantissa = Number(match[1]);
  const suffix = match[2];
  if (!Number.isFinite(mantissa) || mantissa <= 0) return null;

  let tier = 0;
  for (let i = 0; i < suffix.length; i++) {
    const code = suffix.charCodeAt(i) - 96; // 'a' -> 1, 'z' -> 26
    if (code < 1 || code > 26) return null;
    tier = tier * 26 + code;
  }

  const value = mantissa * Math.pow(10, tier * 3);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function tierToSuffix(tier: number): string {
  if (tier <= 0) return '';
  let n = tier;
  let suffix = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    suffix = String.fromCharCode(97 + rem) + suffix;
    n = Math.floor((n - 1) / 26);
  }
  return suffix;
}

/**
 * Formats a positive number into Endless Frontier 2 shorthand (e.g. 5.34e12 -> "5.34d").
 */
export function formatEf2Number(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value < 1000) {
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
  }

  const tier = Math.floor(Math.log10(value) / 3);
  const scaled = value / Math.pow(10, tier * 3);
  const suffix = tierToSuffix(tier);

  // Use 3 significant-ish digits like the game ("5.34d", "29.5d", "411ae")
  let formatted: string;
  if (scaled >= 100) {
    formatted = scaled.toFixed(0);
  } else if (scaled >= 10) {
    formatted = scaled.toFixed(1).replace(/\.0$/, '');
  } else {
    formatted = scaled.toFixed(2).replace(/\.?0+$/, '');
  }

  return `${formatted}${suffix}`;
}

export function formatPercentDelta(current: number, previous: number): string | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.05) return null;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}
