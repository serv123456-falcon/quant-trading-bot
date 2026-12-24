export const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT"] as const;

export type SymbolId = (typeof SYMBOLS)[number];

export const BASE_ASSET: Record<SymbolId, string> = {
  BTCUSDT: "BTC",
  ETHUSDT: "ETH",
  SOLUSDT: "SOL",
  XRPUSDT: "XRP",
};

export const HORIZONS = [
  { id: "10", label: "10 د", minutes: 10, n: 10 },
  { id: "15", label: "15 د", minutes: 15, n: 12 },
  { id: "30", label: "30 د", minutes: 30, n: 12 },
] as const;

export type HorizonId = (typeof HORIZONS)[number]["id"];

export function horizonOf(id: HorizonId) {
  return HORIZONS.find((h) => h.id === id) ?? HORIZONS[1];
}

export function clamp(x: number, a: number, b: number) {
  return Math.max(a, Math.min(b, x));
}

export function mean(xs: number[]) {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function stdev(xs: number[]) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(Math.max(0, v));
}

function erf(x: number) {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t *
      Math.exp(-a * a));
  return s * y;
}

export interface TermNode {
  k: number;
  price: number;
  prob: number;
}

export interface Distribution {
  nodes: TermNode[];
  pUp: number;
  mean: number;
  variance: number;
  q05: number;
  q50: number;
  q95: number;
  u: number;
  d: number;
  p: number;
  n: number;
  sigmaStep: number;
  reference: number;
}

export function pathCount(n: number) {
  if (n >= 20) return 2 ** 20;
  return 2 ** n;
}

/** Recombining binomial lattice. S(k) = S0 * u^k * d^(n-k). */
export function buildDistribution(args: {
  s0: number;
  closes: number[];
  n: number;
  dtMin: number;
  reference: number;
}): Distribution {
  const { s0, closes, n, dtMin, reference } = args;
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1];
    const b = closes[i];
    if (a > 0 && b > 0) rets.push(Math.log(b / a));
  }
  const sigMin = stdev(rets);
  const muMin = mean(rets);
  const sigmaStep = Math.max(sigMin * Math.sqrt(Math.max(dtMin, 0.25)), 0.00012);
  const muStep = muMin * dtMin;
  const u = Math.exp(sigmaStep);
  const d = Math.exp(-sigmaStep);
  const sigS = Math.max(sigMin * Math.sqrt(Math.max(dtMin, 0.25)), 1e-8);
  const pNorm = clamp(0.5 * (1 + erf(muStep / (sigS * Math.SQRT2))), 0.02, 0.98);
  let pDrift = (Math.exp(muStep) - d) / (u - d);
  if (!Number.isFinite(pDrift)) pDrift = 0.5;
  const ups = rets.filter((r) => r > 0).length;
  const pEmp = rets.length ? ups / rets.length : 0.5;
  const p = clamp(0.45 * pNorm + 0.35 * clamp(pDrift, 0, 1) + 0.2 * pEmp, 0.04, 0.96);
  const q = 1 - p;
  const nodes: TermNode[] = [];
  let logChoose = 0;
  for (let k = 0; k <= n; k++) {
    if (k > 0) logChoose += Math.log(n - k + 1) - Math.log(k);
    const logProb = logChoose + k * Math.log(p) + (n - k) * Math.log(Math.max(q, 1e-12));
    const price = s0 * u ** k * d ** (n - k);
    nodes.push({ k, price, prob: Math.exp(logProb) });
  }
  const z = nodes.reduce((a, nd) => a + nd.prob, 0) || 1;
  let pUp = 0;
  let meanPx = 0;
  let second = 0;
  for (const nd of nodes) {
    nd.prob /= z;
    meanPx += nd.prob * nd.price;
    second += nd.prob * nd.price * nd.price;
    if (nd.price > reference) pUp += nd.prob;
  }
  const quantile = (qq: number) => {
    let c = 0;
    for (const nd of nodes) {
      c += nd.prob;
      if (c >= qq) return nd.price;
    }
    return nodes[nodes.length - 1]?.price ?? s0;
  };
  return {
    nodes,
    pUp,
    mean: meanPx,
    variance: Math.max(0, second - meanPx * meanPx),
    q05: quantile(0.05),
    q50: quantile(0.5),
    q95: quantile(0.95),
    u,
    d,
    p,
    n,
    sigmaStep,
    reference,
  };
}

export function probAbove(nodes: TermNode[], strike: number) {
  return nodes.reduce((a, nd) => a + (nd.price > strike ? nd.prob : 0), 0);
}

export function samplePaths(
  s0: number,
  u: number,
  d: number,
  p: number,
  n: number,
  count: number,
  rng: () => number,
) {
  const paths: number[][] = [];
  for (let i = 0; i < count; i++) {
    const path = [s0];
    let s = s0;
    for (let t = 0; t < n; t++) {
      s *= rng() < p ? u : d;
      path.push(s);
    }
    paths.push(path);
  }
  return paths;
}

export interface ExitSim {
  pnls: number[];
  tpHit: number;
  slHit: number;
  timeHit: number;
  meanPnl: number;
  tp: number;
  sl: number;
}

export function simulateExits(args: {
  s0: number;
  u: number;
  d: number;
  p: number;
  n: number;
  entry: number;
  count: number;
  rng: () => number;
}): ExitSim {
  const { s0, u, d, p, n, entry, count, rng } = args;
  const sigmaH = Math.max(args.d > 0 ? Math.abs(Math.log(u)) * Math.sqrt(n) : 0.004, 0.003);
  const tp = entry * (1 + Math.max(0.004, 1.6 * sigmaH));
  const sl = entry * (1 - Math.max(0.003, 1.05 * sigmaH));
  const pnls: number[] = [];
  let tpHit = 0;
  let slHit = 0;
  let timeHit = 0;
  for (let i = 0; i < count; i++) {
    let s = s0;
    let kind: "tp" | "sl" | "time" = "time";
    for (let t = 0; t < n; t++) {
      s *= rng() < p ? u : d;
      if (s >= tp) {
        kind = "tp";
        break;
      }
      if (s <= sl) {
        kind = "sl";
        break;
      }
    }
    if (kind === "tp") tpHit += 1;
    else if (kind === "sl") slHit += 1;
    else timeHit += 1;
    pnls.push(entry > 0 ? (s - entry) / entry : 0);
  }
  const c = Math.max(1, count);
  return {
    pnls,
    tpHit: tpHit / c,
    slHit: slHit / c,
    timeHit: timeHit / c,
    meanPnl: mean(pnls),
    tp,
    sl,
  };
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Gate {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface AgentVote {
  id: string;
  name: string;
  ar: string;
  score: number;
  bias: "UP" | "DOWN" | "FLAT";
  note: string;
  veto?: boolean;
}

export interface Decision {
  action: "BUY" | "SELL" | "HOLD";
  reason: string;
  quote: number;
  qty: number;
  gates: Gate[];
  kelly: number;
  fraction: number;
  edge: number;
  pMkt: number;
  guardVeto: boolean;
  consensus: number;
  agents: AgentVote[];
  stop: number;
  target: number;
}

function biasOf(score: number, mid = 50): AgentVote["bias"] {
  if (score >= mid + 8) return "UP";
  if (score <= mid - 8) return "DOWN";
  return "FLAT";
}

export function bookImbalance(bids: [number, number][], asks: [number, number][]) {
  const bidN = bids.slice(0, 8).reduce((a, [, q]) => a + q, 0);
  const askN = asks.slice(0, 8).reduce((a, [, q]) => a + q, 0);
  const den = bidN + askN;
  return { bidN, askN, imb: den > 0 ? (bidN - askN) / den : 0 };
}

export function decide(input: {
  dist: Distribution;
  price: number;
  bid: number;
  ask: number;
  bids: [number, number][];
  asks: [number, number][];
  cash: number;
  qty: number;
  avg: number;
  lastTradeTs: number;
  now: number;
  cooldownMs: number;
  recentShock: boolean;
  fillsLastHour: number;
  hardCap: number;
  minNotional: number;
}): Decision {
  const { dist, price, bid, ask, cash, qty, avg } = input;
  const spread = Math.max(0, ask - bid);
  const spreadBps = price > 0 ? (spread / price) * 1e4 : 0;
  const { bidN, askN, imb } = bookImbalance(input.bids, input.asks);
  const pMkt = clamp(0.5 + 0.22 * imb + 0.18 * (dist.p - 0.5), 0.05, 0.95);
  const edge = dist.pUp - pMkt;
  const muH = price > 0 ? dist.mean / price - 1 : 0;
  const varH = price > 0 ? dist.variance / (price * price) : 0;
  const kellyRaw = varH > 1e-12 ? muH / varH : 0;
  const fraction = clamp(0.25 * Math.max(0, kellyRaw), 0, 0.02);
  const bank = Math.max(0, cash + qty * price);
  const quoteWanted = Math.min(bank * fraction, input.hardCap, cash);
  const sigmaH = dist.sigmaStep * Math.sqrt(dist.n);
  const overTrade = input.fillsLastHour >= 8;
  const guardVeto = input.recentShock || spreadBps > 12 || overTrade;
  const flat = qty * price < Math.max(10, price * 1e-5);
  const cooldownOk = input.now - input.lastTradeTs >= input.cooldownMs;
  const askDepth = askN * price;
  const bidDepth = bidN * price;
  const stop = avg > 0 ? avg * (1 - Math.max(0.004, 1.15 * sigmaH)) : 0;
  const target = avg > 0 ? avg * (1 + Math.max(0.006, 1.8 * sigmaH)) : 0;

  const modelScore = Math.round(clamp(dist.pUp, 0, 1) * 99);
  const edgeScore = Math.round(clamp(0.5 + edge * 2.2, 0, 1) * 99);
  const bookScore = Math.round(clamp(0.5 + imb * 0.85, 0, 1) * 99);
  const tailScore = Math.round(clamp(1 - (price > 0 ? (price - dist.q05) / price : 0) * 4, 0.05, 0.95) * 99);
  const swarmScore = Math.round(clamp(dist.p, 0, 1) * 99);
  const guardScore = guardVeto ? 18 : 76;

  const agents: AgentVote[] = [
    {
      id: "model",
      name: "MODEL",
      ar: "النموذج",
      score: modelScore,
      bias: biasOf(modelScore),
      note: `P(فوق المرجع) ${(dist.pUp * 100).toFixed(1)}%`,
    },
    {
      id: "edge",
      name: "EDGE",
      ar: "الحافة",
      score: edgeScore,
      bias: biasOf(edgeScore),
      note: `الحافة ${(edge * 100).toFixed(1)} نقطة مقابل الدفتر`,
    },
    {
      id: "book",
      name: "BOOK",
      ar: "الدفتر",
      score: bookScore,
      bias: biasOf(bookScore),
      note: imb >= 0 ? "الطلب أثقل من العرض" : "العرض أثقل من الطلب",
    },
    {
      id: "tail",
      name: "TAIL",
      ar: "الذيل",
      score: tailScore,
      bias: biasOf(tailScore),
      note: `ذيل 5% عند ${dist.q05.toFixed(2)}`,
    },
    {
      id: "swarm",
      name: "SWARM",
      ar: "السرب",
      score: swarmScore,
      bias: biasOf(swarmScore),
      note: `احتمال الخطوة ${(dist.p * 100).toFixed(1)}%`,
    },
    {
      id: "guard",
      name: "GUARD",
      ar: "الحارس",
      score: guardScore,
      bias: guardVeto ? "DOWN" : "UP",
      note: guardVeto ? "فيتو: صدمة أو سبريد أو كثرة صفقات" : "لا فيتو",
      veto: guardVeto,
    },
  ];
  const consensus = mean(agents.map((a) => a.score)) / 99;

  const gates: Gate[] = [
    {
      id: "edge",
      label: "حافة ≥ 4",
      ok: edge >= 0.04,
      detail: `${(edge * 100).toFixed(1)} نقطة`,
    },
    {
      id: "fair",
      label: "عادل > طلب",
      ok: dist.mean > ask,
      detail: dist.mean.toFixed(2),
    },
    {
      id: "kelly",
      label: "ربع كيلي",
      ok: fraction >= 0.001,
      detail: `${(fraction * 100).toFixed(2)}%`,
    },
    {
      id: "cap",
      label: "≤ 2% وسقف",
      ok: quoteWanted + 1e-6 >= Math.min(input.minNotional, cash) || flat === false,
      detail: quoteWanted.toFixed(2),
    },
    {
      id: "spread",
      label: "سبريد ضيق",
      ok: spreadBps <= 8,
      detail: `${spreadBps.toFixed(2)} bp`,
    },
    {
      id: "depth",
      label: "العمق يكفي",
      ok: flat ? askDepth >= Math.max(quoteWanted, input.minNotional) : bidDepth >= qty * price * 0.2,
      detail: `${Math.round(flat ? askDepth : bidDepth)}`,
    },
    {
      id: "shock",
      label: "بلا صدمة",
      ok: !input.recentShock,
      detail: input.recentShock ? "حادة" : "هادئة",
    },
    {
      id: "cool",
      label: "التهدئة",
      ok: cooldownOk,
      detail: cooldownOk ? "جاهز" : "انتظار",
    },
    {
      id: "guard",
      label: "الحارس",
      ok: !guardVeto,
      detail: guardVeto ? "فيتو" : "سماح",
    },
    {
      id: "min",
      label: "حد المنصة",
      ok: quoteWanted >= input.minNotional || !flat,
      detail: `${input.minNotional.toFixed(0)} USDT`,
    },
  ];

  let action: Decision["action"] = "HOLD";
  let reason = "لا إشارة";
  if (!flat) {
    if (stop > 0 && price <= stop) {
      action = "SELL";
      reason = "وقف الخسارة";
    } else if (target > 0 && price >= target) {
      action = "SELL";
      reason = "جني عند حاجز المروحة";
    } else if (dist.pUp < 0.45 && edge < -0.03) {
      action = "SELL";
      reason = "انقلاب النموذج";
    } else if (input.recentShock && guardVeto) {
      action = "SELL";
      reason = "فيتو الحارس بعد صدمة";
    } else {
      reason = "الإبقاء — النموذج لم ينقلب";
    }
  } else {
    const buyOk =
      edge >= 0.04 &&
      dist.mean > ask &&
      fraction >= 0.001 &&
      quoteWanted >= input.minNotional &&
      spreadBps <= 8 &&
      askDepth >= quoteWanted &&
      !input.recentShock &&
      !guardVeto &&
      cooldownOk &&
      consensus >= 0.52 &&
      cash >= quoteWanted;
    if (buyOk) {
      action = "BUY";
      reason = "دخول: العادل فوق الطلب ضمن ربع كيلي";
    } else if (edge < 0.04) reason = "الحافة أضيق من 4 نقاط";
    else if (dist.mean <= ask) reason = "السعر العادل لم يتجاوز الطلب";
    else if (guardVeto) reason = overTrade ? "كثرة صفقات — الحارس أوقف" : "الحارس أوقف الدخول";
    else if (!cooldownOk) reason = "تهدئة بين الصفقات";
    else if (quoteWanted < input.minNotional) reason = "حجم 2% أقل من حد المنصة";
    else if (askDepth < quoteWanted) reason = "عمق العرض لا يغطي الحجم";
    else reason = "الإجماع أو الرصيد غير كافٍ";
  }

  return {
    action,
    reason,
    quote: action === "BUY" ? quoteWanted : 0,
    qty: action === "SELL" ? qty : 0,
    gates,
    kelly: kellyRaw,
    fraction,
    edge,
    pMkt,
    guardVeto,
    consensus,
    agents,
    stop,
    target,
  };
}
