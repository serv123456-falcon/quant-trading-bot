import { create } from "zustand";
import { fetchFilters, fetchMarket, type MarketSnapshot, type PeerQuote } from "@/lib/binance/market";
import { ceilToTick, floorToStep, floorToTick } from "@/lib/binance/step";
import {
  cancelOrder,
  fetchAccount,
  placeLimitOrder,
  placeMarketOrder,
  type Balance,
  type Creds,
} from "@/lib/binance/trade";
import {
  BASE_ASSET,
  buildDistribution,
  decide,
  horizonOf,
  mulberry32,
  probAbove,
  samplePaths,
  simulateExits,
  stdev,
  type AgentVote,
  type Decision,
  type Distribution,
  type ExitSim,
  type Gate,
  type HorizonId,
  type SymbolId,
} from "@/lib/quant/math";

const BOOK_KEY = "quant-desk-v1";
const KEYS_KEY = "quant-desk-keys";
const START_CASH = 25_000;
const FEE = 0.001;

export interface Fill {
  id: string;
  ts: number;
  symbol: SymbolId;
  side: "BUY" | "SELL";
  qty: number;
  price: number;
  quote: number;
  mode: "paper" | "live";
  reason: string;
  pnl?: number;
}

export interface LogLine {
  id: string;
  ts: number;
  agent: string;
  text: string;
  tone: "up" | "down" | "ink";
}

export interface LadderRow {
  id: string;
  ts: number;
  symbol: SymbolId;
  score: number;
  action: string;
  note: string;
  tone: "up" | "down" | "ink";
}

export interface WorkingOrder {
  side: "BUY" | "SELL";
  limit: number;
  qty: number;
  quote: number;
  mode: "paper" | "live";
  exchangeId: number | null;
  placedAt: number;
  reprices: number;
  note: string;
}

export interface StrikeRow {
  strike: number;
  pUp: number;
  label: string;
}

interface PersistedBook {
  cash: number;
  qty: number;
  avg: number;
  realized: number;
  symbol: SymbolId;
  horizon: HorizonId;
  engineOn: boolean;
  maxOrder: number;
  tape: Fill[];
  startedCash: number;
  liveQty: number;
  liveAvg: number;
}

export interface DeskState {
  symbol: SymbolId;
  horizon: HorizonId;
  source: "binance" | "sim" | "boot";
  price: number;
  bid: number;
  ask: number;
  changePct: number;
  closes: number[];
  bids: [number, number][];
  asks: [number, number][];
  peers: PeerQuote[];
  dist: Distribution | null;
  exitSim: ExitSim | null;
  fan: number[][];
  fanAt: number;
  decision: Decision | null;
  strikes: StrikeRow[];
  agents: AgentVote[];
  gates: Gate[];
  edgeSeries: number[];
  ladder: LadderRow[];
  log: LogLine[];
  tape: Fill[];
  working: WorkingOrder | null;
  cash: number;
  qty: number;
  avg: number;
  realized: number;
  startedCash: number;
  liveQty: number;
  liveAvg: number;
  lastTradeTs: number;
  engineOn: boolean;
  mode: "paper" | "live";
  armed: boolean;
  accountOk: boolean;
  balances: Balance[];
  connStatus: string;
  connError: string | null;
  keys: Creds | null;
  rememberKeys: boolean;
  maxOrder: number;
  stepSize: number;
  tickSize: number;
  minNotional: number;
  inflight: boolean;
  statusLine: string;
  updatedAt: number;
  shock: boolean;
  hydrate: () => void;
  setSymbol: (symbol: SymbolId) => void;
  setHorizon: (horizon: HorizonId) => void;
  setEngine: (on: boolean) => void;
  setMode: (mode: "paper" | "live") => void;
  setArmed: (armed: boolean) => void;
  setMaxOrder: (n: number) => void;
  setRemember: (on: boolean) => void;
  saveKeys: (creds: Creds) => void;
  forgetKeys: () => void;
  resetPaper: () => void;
  pull: () => Promise<void>;
  refreshAccount: (announce?: boolean) => Promise<void>;
  manual: (side: "BUY" | "SELL") => void;
  testOrder: () => void;
}

function uid() {
  return crypto.randomUUID();
}

function loadBook(): Partial<PersistedBook> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BOOK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedBook;
  } catch {
    return null;
  }
}

function loadKeys(): Creds | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEYS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Creds;
    if (!parsed.apiKey || !parsed.apiSecret) return null;
    return { apiKey: parsed.apiKey, apiSecret: parsed.apiSecret };
  } catch {
    return null;
  }
}

function isSymbol(v: string): v is SymbolId {
  return v === "BTCUSDT" || v === "ETHUSDT" || v === "SOLUSDT" || v === "XRPUSDT";
}

function isHorizon(v: string): v is HorizonId {
  return v === "10" || v === "15" || v === "30";
}

let filtersFor: SymbolId | null = null;

export const useDesk = create<DeskState>((set, get) => ({
  symbol: "BTCUSDT",
  horizon: "15",
  source: "boot",
  price: 0,
  bid: 0,
  ask: 0,
  changePct: 0,
  closes: [],
  bids: [],
  asks: [],
  peers: [],
  dist: null,
  exitSim: null,
  fan: [],
  fanAt: 0,
  decision: null,
  strikes: [],
  agents: [],
  gates: [],
  edgeSeries: [],
  ladder: [],
  log: [],
  tape: [],
  working: null,
  cash: START_CASH,
  qty: 0,
  avg: 0,
  realized: 0,
  startedCash: START_CASH,
  liveQty: 0,
  liveAvg: 0,
  lastTradeTs: 0,
  engineOn: true,
  mode: "paper",
  armed: false,
  accountOk: false,
  balances: [],
  connStatus: "غير مربوط",
  connError: null,
  keys: null,
  rememberKeys: false,
  maxOrder: 250,
  stepSize: 0.00001,
  tickSize: 0.01,
  minNotional: 10,
  inflight: false,
  statusLine: "بانتظار شريط بينانس",
  updatedAt: 0,
  shock: false,

  hydrate: () => {
    const book = loadBook();
    const keys = loadKeys();
    const patch: Partial<DeskState> = {};
    if (book) {
      if (typeof book.cash === "number") patch.cash = book.cash;
      if (typeof book.qty === "number") patch.qty = book.qty;
      if (typeof book.avg === "number") patch.avg = book.avg;
      if (typeof book.realized === "number") patch.realized = book.realized;
      if (book.symbol && isSymbol(book.symbol)) patch.symbol = book.symbol;
      if (book.horizon && isHorizon(book.horizon)) patch.horizon = book.horizon;
      if (typeof book.engineOn === "boolean") patch.engineOn = book.engineOn;
      if (typeof book.maxOrder === "number") patch.maxOrder = Math.min(2500, Math.max(10, book.maxOrder));
      if (Array.isArray(book.tape)) patch.tape = book.tape.slice(0, 40);
      if (typeof book.startedCash === "number") patch.startedCash = book.startedCash;
      if (typeof book.liveQty === "number") patch.liveQty = book.liveQty;
      if (typeof book.liveAvg === "number") patch.liveAvg = book.liveAvg;
    }
    if (keys) {
      patch.keys = keys;
      patch.rememberKeys = true;
      patch.connStatus = "مفاتيح محفوظة على هذا الجهاز";
    }
    set(patch);
  },

  setSymbol: (symbol) => {
    const prior = get().working;
    set({
      symbol,
      dist: null,
      fan: [],
      edgeSeries: [],
      strikes: [],
      working: null,
      statusLine: "تبديل الزوج…",
    });
    filtersFor = null;
    persist(get());
    if (prior?.exchangeId) void dropExchange(prior.exchangeId, "تبديل الزوج");
  },

  setHorizon: (horizon) => {
    set({ horizon, fan: [] });
    persist(get());
    const s = get();
    if (s.price > 0) applyModel(s.closes.length ? s.closes : [s.price], false);
  },

  setEngine: (engineOn) => {
    const prior = get().working;
    set({ engineOn, working: engineOn ? get().working : null });
    pushLog(engineOn ? "تشغيل المحرك الآلي" : "إيقاف المحرك الآلي", "GUARD", "ink");
    persist(get());
    if (!engineOn && prior?.exchangeId) void dropExchange(prior.exchangeId, "إيقاف المحرك");
  },

  setMode: (mode) => {
    const prior = get().working;
    set({
      mode,
      armed: mode === "paper" ? false : get().armed,
      working: null,
      statusLine: mode === "live" ? "وضع بينانس — لن يُرسل أمر قبل التسليح" : "وضع المحاكاة",
    });
    if (prior?.exchangeId) void dropExchange(prior.exchangeId, "تبديل الوضع");
  },

  setArmed: (armed) => {
    if (armed && !get().accountOk) {
      set({ connError: "اختبر الاتصال بنجاح قبل التسليح." });
      return;
    }
    set({ armed, statusLine: armed ? "التنفيذ الحقيقي مسلّح" : "التنفيذ الحقيقي متوقف" });
    pushLog(armed ? "تسليح التنفيذ على بينانس" : "نزع التسليح", "GUARD", armed ? "down" : "ink");
  },

  setMaxOrder: (n) => {
    const maxOrder = Math.min(2500, Math.max(10, Math.round(n)));
    set({ maxOrder });
    persist(get());
  },

  setRemember: (rememberKeys) => {
    set({ rememberKeys });
    if (!rememberKeys) localStorage.removeItem(KEYS_KEY);
    else if (get().keys) localStorage.setItem(KEYS_KEY, JSON.stringify(get().keys));
  },

  saveKeys: (creds) => {
    const apiKey = creds.apiKey.trim();
    const apiSecret = creds.apiSecret.trim();
    set({
      keys: { apiKey, apiSecret },
      accountOk: false,
      connStatus: "مفاتيح في الذاكرة",
      connError: null,
    });
    if (get().rememberKeys) localStorage.setItem(KEYS_KEY, JSON.stringify({ apiKey, apiSecret }));
  },

  forgetKeys: () => {
    const prior = get().working;
    localStorage.removeItem(KEYS_KEY);
    set({
      keys: null,
      rememberKeys: false,
      accountOk: false,
      armed: false,
      balances: [],
      connStatus: "غير مربوط",
      connError: prior?.exchangeId
        ? "نُسيت المفاتيح. إن بقي أمر معلّق على بينانس فألغه من المنصة."
        : null,
      mode: "paper",
      working: null,
    });
  },

  resetPaper: () => {
    set({
      cash: START_CASH,
      qty: 0,
      avg: 0,
      realized: 0,
      startedCash: START_CASH,
      tape: get().tape.filter((f) => f.mode === "live"),
      working: get().working?.mode === "live" ? get().working : null,
      lastTradeTs: 0,
      statusLine: "صُفّرت المحاكاة",
    });
    persist(get());
    pushLog("تصفير دفتر المحاكاة", "MODEL", "ink");
  },

  pull: async () => {
    const symbol = get().symbol;
    try {
      const snap = await fetchMarket(symbol);
      if (get().symbol !== symbol) return;
      if (filtersFor !== symbol) {
        filtersFor = symbol;
        const filters = await fetchFilters(symbol);
        if (get().symbol === symbol) {
          set({ stepSize: filters.stepSize, tickSize: filters.tickSize, minNotional: Math.max(5, filters.minNotional) });
        }
      }
      ingest(snap);
    } catch {
      ingestSim();
    }
  },

  refreshAccount: async (announce) => {
    const keys = get().keys;
    if (!keys) {
      set({ connError: "أدخل المفتاح والسر أولاً.", connStatus: "ناقص" });
      return;
    }
    if (announce) set({ connStatus: "يختبر التوقيع…", connError: null });
    const res = await fetchAccount(keys);
    if (!res.ok) {
      const auth = /مفتاح|توقيع|صلاحية|صيغة/.test(res.error);
      set({
        accountOk: false,
        connStatus: "فشل الاتصال",
        connError: res.error,
        armed: auth ? false : get().armed,
      });
      return;
    }
    set({
      accountOk: true,
      balances: res.balances,
      connStatus: res.canTrade ? "متصل — التداول مسموح" : "متصل — التداول غير مفعّل على المفتاح",
      connError: res.canTrade ? null : "فعّل صلاحية Spot على المفتاح.",
    });
    if (announce) pushLog("تم قراءة الحساب من بينانس", "BOOK", "up");
  },

  manual: (side) => {
    const s = get();
    if (!(s.price > 0)) return;
    if (s.mode === "live") {
      if (!s.armed || !s.keys || !s.accountOk) {
        set({ connError: "للتنفيذ اليدوي: اتصل، ثم سلّح التنفيذ." });
        return;
      }
      const usdt = balanceOf(s.balances, "USDT");
      if (side === "BUY") {
        const quote = Math.min(s.maxOrder, usdt, 2500);
        if (quote < s.minNotional) {
          set({ statusLine: "رصيد USDT لا يكفي حداً أدنى" });
          return;
        }
        void sendLive({
          side: "BUY",
          quote,
          qty: 0,
          reason: "شراء يدوي",
          test: false,
        });
      } else {
        const qty = floorToStep(s.liveQty, s.stepSize);
        if (!(qty > 0)) {
          set({ statusLine: "لا كمية فتحها البوت ليبيعها" });
          return;
        }
        void sendLive({ side: "SELL", quote: 0, qty, reason: "بيع يدوي", test: false });
      }
      return;
    }
    if (side === "BUY") {
      const quote = Math.min(s.cash, Math.max(s.minNotional, s.cash * 0.02));
      fillPaper("BUY", quote, s.price, "شراء يدوي");
    } else if (s.qty > 0) {
      fillPaper("SELL", s.qty * s.price, s.price, "بيع يدوي");
    }
  },

  testOrder: () => {
    const s = get();
    if (!s.keys || !s.accountOk) {
      set({ connError: "اختبر الاتصال قبل الأمر التجريبي." });
      return;
    }
    void sendLive({
      side: "BUY",
      quote: Math.max(11, s.minNotional),
      qty: 0,
      reason: "أمر تجريبي",
      test: true,
    });
  },
}));

function balanceOf(rows: Balance[], asset: string) {
  return rows.find((r) => r.asset === asset)?.free ?? 0;
}

function persist(s: DeskState) {
  if (typeof window === "undefined") return;
  const payload: PersistedBook = {
    cash: s.cash,
    qty: s.qty,
    avg: s.avg,
    realized: s.realized,
    symbol: s.symbol,
    horizon: s.horizon,
    engineOn: s.engineOn,
    maxOrder: s.maxOrder,
    tape: s.tape.slice(0, 40),
    startedCash: s.startedCash,
    liveQty: s.liveQty,
    liveAvg: s.liveAvg,
  };
  localStorage.setItem(BOOK_KEY, JSON.stringify(payload));
}

function pushLog(text: string, agent: string, tone: LogLine["tone"]) {
  const line: LogLine = { id: uid(), ts: Date.now(), agent, text, tone };
  useDesk.setState((s) => ({ log: [line, ...s.log].slice(0, 40) }));
}

function pushLadder(row: Omit<LadderRow, "id" | "ts">) {
  const full: LadderRow = { ...row, id: uid(), ts: Date.now() };
  useDesk.setState((s) => ({ ladder: [full, ...s.ladder].slice(0, 8) }));
}

function referenceOf(closes: number[], minutes: number, price: number) {
  const idx = Math.max(0, closes.length - 1 - minutes);
  const ref = closes[idx];
  return ref && ref > 0 ? ref : price;
}

function applyModel(closes: number[], allowTrade: boolean) {
  const s = useDesk.getState();
  const price = closes[closes.length - 1] ?? s.price;
  if (!(price > 0)) return;
  const hz = horizonOf(s.horizon);
  const dtMin = hz.minutes / hz.n;
  const reference = referenceOf(closes, hz.minutes, price);
  const dist = buildDistribution({ s0: price, closes, n: hz.n, dtMin, reference });
  const now = Date.now();
  const rets: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  const lastRet = rets[rets.length - 1] ?? 0;
  const shock = Math.abs(lastRet) > Math.max(0.0045, 3.3 * stdev(rets));
  const live = s.mode === "live";
  const usdt = balanceOf(s.balances, "USDT");
  const sleeveCash = live ? usdt : s.cash;
  const sleeveQty = live ? s.liveQty : s.qty;
  const sleeveAvg = live ? s.liveAvg : s.avg;
  const hourAgo = now - 3_600_000;
  const fillsLastHour = s.tape.filter((f) => f.ts >= hourAgo && f.mode === (live ? "live" : "paper")).length;
  const decision = decide({
    dist,
    price,
    bid: s.bid || price,
    ask: s.ask || price,
    bids: s.bids,
    asks: s.asks,
    cash: sleeveCash,
    qty: sleeveQty,
    avg: sleeveAvg,
    lastTradeTs: s.lastTradeTs,
    now,
    cooldownMs: live ? 90_000 : 40_000,
    recentShock: shock,
    fillsLastHour,
    hardCap: live ? Math.min(2500, s.maxOrder) : sleeveCash,
    minNotional: Math.max(10, s.minNotional),
  });
  const strikes: StrikeRow[] = [-0.01, -0.005, 0, 0.005, 0.01].map((g) => {
    const strike = reference * (1 + g);
    return {
      strike,
      pUp: probAbove(dist.nodes, strike),
      label: g === 0 ? "مرجع النافذة" : `${g > 0 ? "+" : ""}${(g * 100).toFixed(1)}%`,
    };
  });
  let fan = s.fan;
  let exitSim = s.exitSim;
  let fanAt = s.fanAt;
  const moved = s.price > 0 && Math.abs(price - s.price) / s.price > 0.0012;
  if (!fan.length || now - fanAt > 12_000 || moved) {
    const rng = mulberry32((Math.floor(price * 10) ^ Math.floor(now / 12000)) >>> 0);
    fan = samplePaths(price, dist.u, dist.d, dist.p, dist.n, 28, rng);
    const entry = sleeveAvg > 0 ? sleeveAvg : price;
    exitSim = simulateExits({
      s0: price,
      u: dist.u,
      d: dist.d,
      p: dist.p,
      n: dist.n,
      entry,
      count: 80,
      rng,
    });
    fanAt = now;
  }
  const edgeSeries = [...s.edgeSeries, decision.edge].slice(-80);
  useDesk.setState({
    dist,
    decision,
    strikes,
    agents: decision.agents,
    gates: decision.gates,
    fan,
    fanAt,
    exitSim,
    edgeSeries,
    shock,
    statusLine: decision.reason,
  });
  if (!allowTrade || !s.engineOn) return;
  const prior = s.working;
  if (decision.action === "BUY" || (decision.action === "SELL" && decision.qty > 0)) {
    useDesk.setState({ working: null });
    const go = () => {
      if (decision.action === "BUY") {
        if (live) {
          if (s.armed && s.keys && s.accountOk && !useDesk.getState().inflight) {
            void sendLive({
              side: "BUY",
              quote: decision.quote,
              qty: 0,
              reason: decision.reason,
              test: false,
            });
          }
        } else {
          fillPaper("BUY", decision.quote, price, decision.reason);
        }
      } else if (live) {
        if (s.armed && s.keys && s.accountOk && !useDesk.getState().inflight) {
          void sendLive({
            side: "SELL",
            quote: 0,
            qty: decision.qty,
            reason: decision.reason,
            test: false,
          });
        }
      } else {
        fillPaper("SELL", decision.qty * price, price, decision.reason);
      }
    };
    if (prior?.exchangeId && s.keys) {
      void cancelOrder(s.keys, s.symbol, prior.exchangeId).finally(go);
    } else {
      go();
    }
    return;
  }
  if (now - (s.ladder[0]?.ts ?? 0) > 9_000) {
    const top = decision.agents[0];
    pushLadder({
      symbol: s.symbol,
      score: top?.score ?? Math.round(dist.pUp * 99),
      action: "ترقب",
      note: decision.reason,
      tone: decision.edge >= 0.04 ? "up" : decision.edge <= -0.04 ? "down" : "ink",
    });
  }
  void syncWorking();
}

let workLock = false;
let lastWorkLog = 0;

function snap(price: number, bps: number, dir: "down" | "up") {
  const step = price * (bps / 10_000);
  if (!(step > 0)) return price;
  return dir === "down" ? Math.floor(price / step) * step : Math.ceil(price / step) * step;
}

function planResting(s: DeskState): Omit<WorkingOrder, "mode" | "exchangeId" | "placedAt" | "reprices" | "note"> | null {
  if (!s.dist || !s.decision || s.decision.guardVeto || s.shock) return null;
  const live = s.mode === "live";
  const cash = live ? balanceOf(s.balances, "USDT") : s.cash;
  const qtyPos = live ? s.liveQty : s.qty;
  const avg = live ? s.liveAvg : s.avg;
  const tick = s.tickSize > 0 ? s.tickSize : s.price > 1000 ? 0.01 : 0.0001;
  const flat = qtyPos * s.price < Math.max(10, s.price * 1e-5);
  const cool = live ? 90_000 : 25_000;
  if (flat && Date.now() - s.lastTradeTs < cool) return null;
  if (flat) {
    const paperBias = !live && s.dist.pUp >= 0.48;
    if (!paperBias && (s.decision.edge < 0.012 || s.dist.pUp < 0.5)) return null;
    const quote = Math.min(s.maxOrder, cash * Math.max(s.decision.fraction, 0.01), cash);
    if (quote < Math.max(10, s.minNotional)) return null;
    let raw = Math.min(s.bid || s.price, s.dist.mean * (1 - 0.0025));
    if (raw < s.price * 0.992) return null;
    const limit = floorToTick(snap(raw, 6, "down"), tick);
    const qty = floorToStep((quote * (1 - FEE)) / Math.max(limit, 1e-12), s.stepSize);
    if (!(limit > 0) || !(qty > 0) || limit >= (s.ask || s.price)) return null;
    return { side: "BUY", limit, qty, quote };
  }
  if (s.dist.pUp < 0.42) return null;
  const qty = floorToStep(qtyPos, s.stepSize);
  if (!(qty > 0)) return null;
  const raw = Math.max(s.ask || s.price, s.dist.mean, avg > 0 ? avg * 1.004 : s.price);
  const limit = ceilToTick(snap(raw, 6, "up"), tick);
  if (!(limit > 0)) return null;
  return { side: "SELL", limit, qty, quote: qty * limit };
}

async function dropExchange(orderId: number, why: string) {
  const keys = useDesk.getState().keys;
  const symbol = useDesk.getState().symbol;
  if (!keys) return;
  const res = await cancelOrder(keys, symbol, orderId);
  if (!res.ok) pushLog(res.error, "GUARD", "down");
  else pushLog(`أُلغي الأمر على بينانس — ${why}`, "BOOK", "ink");
}

async function syncWorking() {
  if (workLock) return;
  const s = useDesk.getState();
  if (!s.engineOn || !(s.price > 0) || !s.dist || !s.decision) return;
  const cur = s.working;
  const live = s.mode === "live";

  if (cur && cur.mode === "paper" && !live) {
    if (cur.side === "BUY" && s.price <= cur.limit) {
      useDesk.setState({ working: null });
      fillPaper("BUY", cur.quote, cur.limit, "تعبئة شراء معلّق بعد نزول السعر");
      return;
    }
    if (cur.side === "SELL" && s.price >= cur.limit && s.qty > 0) {
      useDesk.setState({ working: null });
      fillPaper("SELL", cur.qty * cur.limit, cur.limit, "تعبئة بيع معلّق بعد صعود السعر");
      return;
    }
  }

  const plan = planResting(s);
  if (!plan) {
    if (!cur) return;
    if (cur.exchangeId && s.keys) {
      workLock = true;
      const res = await cancelOrder(s.keys, s.symbol, cur.exchangeId);
      workLock = false;
      if (!res.ok) {
        pushLog(res.error, "GUARD", "down");
        return;
      }
    }
    useDesk.setState({ working: null });
    if (Date.now() - lastWorkLog > 20_000) {
      lastWorkLog = Date.now();
      pushLog("سُحب الأمر المعلّق بعد تغيّر التوزيع", "BOOK", "ink");
    }
    return;
  }

  const drift = cur ? Math.abs(cur.limit - plan.limit) / plan.limit : 1;
  const sideFlip = Boolean(cur && cur.side !== plan.side);
  if (cur && !sideFlip && drift < 0.00035) return;

  if (live && (!s.armed || !s.keys || !s.accountOk)) {
    useDesk.setState({
      working: {
        ...plan,
        mode: "live",
        exchangeId: null,
        placedAt: cur?.placedAt ?? Date.now(),
        reprices: cur?.reprices ?? 0,
        note: "معاينة — لن يُرسل قبل التسليح",
      },
    });
    return;
  }

  if (!live) {
    const reprices = cur ? cur.reprices + 1 : 0;
    useDesk.setState({
      working: {
        ...plan,
        mode: "paper",
        exchangeId: null,
        placedAt: Date.now(),
        reprices,
        note: cur ? "أُعيد تسعيره مع الشجرة" : "عُلّق تحت السعر العادل",
      },
    });
    if (Date.now() - lastWorkLog > 12_000) {
      lastWorkLog = Date.now();
      pushLog(
        `${plan.side === "BUY" ? "شراء" : "بيع"} معلّق عند ${plan.limit.toFixed(2)}`,
        "BOOK",
        plan.side === "BUY" ? "up" : "down",
      );
    }
    return;
  }

  if (!s.keys) return;
  if (cur?.exchangeId && !sideFlip && Date.now() - cur.placedAt < 15_000 && drift < 0.0008) return;
  workLock = true;
  useDesk.setState({ inflight: true });
  try {
    if (cur?.exchangeId) {
      const canceled = await cancelOrder(s.keys, s.symbol, cur.exchangeId);
      if (!canceled.ok) {
        pushLog(canceled.error, "GUARD", "down");
        return;
      }
    }
    const placed = await placeLimitOrder({
      creds: s.keys,
      symbol: s.symbol,
      side: plan.side,
      quantity: plan.qty,
      price: plan.limit,
      stepSize: s.stepSize,
      tickSize: s.tickSize,
    });
    if (!placed.ok) {
      useDesk.setState({ working: null, connError: placed.error, statusLine: placed.error });
      pushLog(placed.error, "GUARD", "down");
      return;
    }
    if (placed.filled && placed.executedQty > 0) {
      useDesk.setState({ working: null });
      recordLiveFill(
        {
          side: plan.side,
          executedQty: placed.executedQty,
          quoteQty: placed.quoteQty > 0 ? placed.quoteQty : placed.executedQty * placed.price,
          price: placed.price,
          symbol: s.symbol,
        },
        "تعبئة فورية لأمر معلّق",
      );
      return;
    }
    useDesk.setState({
      working: {
        ...plan,
        limit: placed.price,
        qty: placed.qty,
        mode: "live",
        exchangeId: placed.orderId,
        placedAt: Date.now(),
        reprices: (cur?.reprices ?? 0) + (cur ? 1 : 0),
        note: "على دفتر بينانس",
      },
      connError: null,
      statusLine: `أمر ${plan.side === "BUY" ? "شراء" : "بيع"} معلّق عند ${placed.price.toFixed(2)}`,
    });
    pushLog(`بينانس استلم أمراً معلّقاً عند ${placed.price.toFixed(2)}`, "BOOK", "up");
  } finally {
    workLock = false;
    useDesk.setState({ inflight: false });
  }
}

function fillPaper(side: "BUY" | "SELL", quote: number, price: number, reason: string) {
  const s = useDesk.getState();
  if (!(price > 0)) return;
  if (side === "BUY") {
    const spend = Math.min(s.cash, quote);
    if (spend < 10) return;
    const qtyGot = (spend * (1 - FEE)) / price;
    const qty = s.qty + qtyGot;
    const avg = qty > 0 ? (s.avg * s.qty + spend) / qty : 0;
    const fill: Fill = {
      id: uid(),
      ts: Date.now(),
      symbol: s.symbol,
      side,
      qty: qtyGot,
      price,
      quote: spend,
      mode: "paper",
      reason,
    };
    useDesk.setState({
      cash: s.cash - spend,
      qty,
      avg,
      lastTradeTs: fill.ts,
      tape: [fill, ...s.tape].slice(0, 40),
    });
    pushLog(`شراء محاكاة ${spend.toFixed(2)} USDT — ${reason}`, "MODEL", "up");
    pushLadder({
      symbol: s.symbol,
      score: Math.round((s.decision?.consensus ?? 0.5) * 99),
      action: "شراء",
      note: reason,
      tone: "up",
    });
  } else {
    const qtySell = Math.min(s.qty, quote / price);
    if (!(qtySell > 0)) return;
    const proceeds = qtySell * price * (1 - FEE);
    const pnl = proceeds - s.avg * qtySell;
    const qty = s.qty - qtySell;
    const fill: Fill = {
      id: uid(),
      ts: Date.now(),
      symbol: s.symbol,
      side,
      qty: qtySell,
      price,
      quote: proceeds,
      mode: "paper",
      reason,
      pnl,
    };
    useDesk.setState({
      cash: s.cash + proceeds,
      qty,
      avg: qty > 1e-12 ? s.avg : 0,
      realized: s.realized + pnl,
      lastTradeTs: fill.ts,
      tape: [fill, ...s.tape].slice(0, 40),
    });
    pushLog(`بيع محاكاة ${pnl >= 0 ? "ربح" : "خسارة"} ${pnl.toFixed(2)} — ${reason}`, "MODEL", pnl >= 0 ? "up" : "down");
    pushLadder({
      symbol: s.symbol,
      score: Math.round((s.decision?.consensus ?? 0.5) * 99),
      action: "بيع",
      note: reason,
      tone: pnl >= 0 ? "up" : "down",
    });
  }
  persist(useDesk.getState());
}

async function sendLive(order: {
  side: "BUY" | "SELL";
  quote: number;
  qty: number;
  reason: string;
  test: boolean;
}) {
  const s = useDesk.getState();
  if (!s.keys || s.inflight) return;
  useDesk.setState({ inflight: true, statusLine: order.test ? "إرسال أمر تجريبي…" : "إرسال أمر إلى بينانس…" });
  const res = await placeMarketOrder({
    creds: s.keys,
    symbol: s.symbol,
    side: order.side,
    quoteOrderQty: order.side === "BUY" ? order.quote : undefined,
    quantity: order.side === "SELL" ? order.qty : undefined,
    test: order.test,
    stepSize: s.stepSize,
  });
  if (!res.ok) {
    useDesk.setState({ inflight: false, connError: res.error, statusLine: res.error });
    pushLog(res.error, "GUARD", "down");
    return;
  }
  if (res.test) {
    useDesk.setState({
      inflight: false,
      connError: null,
      statusLine: "الأمر التجريبي قُبل ولم يُنفَّذ في السوق",
      lastTradeTs: Date.now(),
    });
    pushLog("بينانس قبل الأمر التجريبي (بدون تنفيذ)", "BOOK", "up");
    return;
  }
  recordLiveFill(
    {
      side: res.side,
      executedQty: res.executedQty,
      quoteQty: res.quoteQty,
      price: res.price,
      symbol: res.symbol,
    },
    order.reason,
  );
  useDesk.setState({ inflight: false });
}

function recordLiveFill(
  res: {
    side: "BUY" | "SELL";
    executedQty: number;
    quoteQty: number;
    price: number;
    symbol: SymbolId;
  },
  reason: string,
) {
  const now = useDesk.getState();
  const px = res.price > 0 ? res.price : now.price;
  const fill: Fill = {
    id: uid(),
    ts: Date.now(),
    symbol: res.symbol,
    side: res.side,
    qty: res.executedQty,
    price: px,
    quote: res.quoteQty,
    mode: "live",
    reason,
  };
  if (res.side === "BUY") {
    const qty = now.liveQty + res.executedQty;
    const avg = qty > 0 ? (now.liveAvg * now.liveQty + res.quoteQty) / qty : 0;
    useDesk.setState({
      liveQty: qty,
      liveAvg: avg,
      lastTradeTs: fill.ts,
      tape: [fill, ...now.tape].slice(0, 40),
      statusLine: `شراء حقيقي ${res.quoteQty.toFixed(2)} USDT`,
      connError: null,
    });
    pushLog(`شراء بينانس ${res.quoteQty.toFixed(2)} USDT`, "MODEL", "up");
  } else {
    const pnl = res.quoteQty - now.liveAvg * res.executedQty;
    fill.pnl = pnl;
    const qty = Math.max(0, now.liveQty - res.executedQty);
    useDesk.setState({
      liveQty: qty,
      liveAvg: qty > 1e-12 ? now.liveAvg : 0,
      lastTradeTs: fill.ts,
      tape: [fill, ...now.tape].slice(0, 40),
      statusLine: `بيع حقيقي ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} USDT`,
      connError: null,
    });
    pushLog(`بيع بينانس ${pnl.toFixed(2)} USDT`, "MODEL", pnl >= 0 ? "up" : "down");
  }
  pushLadder({
    symbol: res.symbol,
    score: Math.round((useDesk.getState().decision?.consensus ?? 0.5) * 99),
    action: res.side === "BUY" ? "شراء حي" : "بيع حي",
    note: reason,
    tone: res.side === "BUY" ? "up" : "down",
  });
  persist(useDesk.getState());
  void useDesk.getState().refreshAccount();
}

function ingest(snap: MarketSnapshot) {
  const closes = snap.closes.slice();
  const last = closes[closes.length - 1];
  if (!last || Math.abs(last - snap.price) / snap.price > 0.0000001) closes.push(snap.price);
  const first = useDesk.getState().edgeSeries.length === 0;
  useDesk.setState({
    source: "binance",
    price: snap.price,
    bid: snap.bid,
    ask: snap.ask,
    changePct: snap.changePct,
    closes,
    bids: snap.bids,
    asks: snap.asks,
    peers: snap.peers,
    updatedAt: Date.now(),
  });
  if (first && closes.length > 50) {
    const series: number[] = [];
    const s = useDesk.getState();
    const hz = horizonOf(s.horizon);
    for (let i = 40; i < closes.length; i += 2) {
      const slice = closes.slice(0, i + 1);
      const px = slice[slice.length - 1] ?? snap.price;
      const dist = buildDistribution({
        s0: px,
        closes: slice,
        n: hz.n,
        dtMin: hz.minutes / hz.n,
        reference: referenceOf(slice, hz.minutes, px),
      });
      const edge = dist.pUp - 0.5;
      series.push(edge);
    }
    useDesk.setState({ edgeSeries: series.slice(-70) });
  }
  applyModel(closes, true);
}

function ingestSim() {
  const s = useDesk.getState();
  const seed = s.price > 0 ? s.price : 47100;
  let closes = s.closes.slice();
  if (closes.length < 30) {
    let px = seed * 0.99;
    closes = [];
    for (let i = 0; i < 90; i++) {
      px *= Math.exp((Math.random() - 0.48) * 0.0012);
      closes.push(px);
    }
  }
  const last = closes[closes.length - 1] ?? seed;
  const sig = 0.00045;
  const next = last * Math.exp((Math.random() - 0.48) * sig * 2);
  closes = [...closes.slice(-119), next];
  const spread = next * 0.00005;
  useDesk.setState({
    source: "sim",
    price: next,
    bid: next - spread,
    ask: next + spread,
    changePct: ((next - closes[0]) / closes[0]) * 100,
    closes,
    bids: [
      [next - spread, 0.4],
      [next - spread * 2, 0.8],
    ],
    asks: [
      [next + spread, 0.35],
      [next + spread * 2, 0.7],
    ],
    updatedAt: Date.now(),
    statusLine: "تعذر بث بينانس — تقدير محلي للسعر",
  });
  applyModel(closes, true);
}
