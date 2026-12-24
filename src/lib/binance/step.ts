export function floorToStep(qty: number, step: number) {
  if (!(qty > 0)) return 0;
  if (!(step > 0)) return qty;
  const decimals = Math.min(8, Math.max(0, Math.round(-Math.log10(step))));
  const n = Math.floor(qty / step + 1e-9) * step;
  return Number(n.toFixed(decimals));
}

export function floorToTick(price: number, tick: number) {
  if (!(price > 0)) return 0;
  if (!(tick > 0)) return price;
  const decimals = Math.min(8, Math.max(0, Math.round(-Math.log10(tick))));
  const n = Math.floor(price / tick + 1e-9) * tick;
  return Number(n.toFixed(decimals));
}

export function ceilToTick(price: number, tick: number) {
  if (!(price > 0)) return 0;
  if (!(tick > 0)) return price;
  const decimals = Math.min(8, Math.max(0, Math.round(-Math.log10(tick))));
  const n = Math.ceil(price / tick - 1e-9) * tick;
  return Number(n.toFixed(decimals));
}
