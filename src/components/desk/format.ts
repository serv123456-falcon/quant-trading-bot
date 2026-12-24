export function money(n: number, digits = 2) {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (n > 0) return `+$${abs}`;
  if (n < 0) return `−$${abs}`;
  return `$${abs}`;
}

export function usd(n: number, digits = 2) {
  if (!Number.isFinite(n)) return "—";
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function px(n: number) {
  if (!Number.isFinite(n) || n === 0) return "—";
  return n.toLocaleString("en-US", {
    maximumFractionDigits: n >= 1000 ? 2 : n >= 1 ? 4 : 6,
    minimumFractionDigits: n >= 1000 ? 2 : 2,
  });
}

export function qty(n: number) {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

export function clock(ts: number) {
  return new Date(ts).toISOString().slice(11, 19);
}

export function signedPts(n: number) {
  const v = n * 100;
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}`;
}
