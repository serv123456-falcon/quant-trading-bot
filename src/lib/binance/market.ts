import { SYMBOLS, type SymbolId } from "@/lib/quant/math";

const DATA = "https://data-api.binance.vision";

export interface PeerQuote {
  symbol: SymbolId;
  price: number;
  changePct: number;
}

export interface MarketSnapshot {
  ok: true;
  symbol: SymbolId;
  price: number;
  bid: number;
  ask: number;
  changePct: number;
  closes: number[];
  bids: [number, number][];
  asks: [number, number][];
  peers: PeerQuote[];
  serverTime: number;
}

export interface SymbolFilters {
  stepSize: number;
  tickSize: number;
  minQty: number;
  minNotional: number;
}

function asNum(v: unknown) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function levels(rows: unknown): [number, number][] {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 12).map((row) => {
    const pair = row as [unknown, unknown];
    return [asNum(pair[0]), asNum(pair[1])] as [number, number];
  });
}

export async function fetchMarket(symbol: SymbolId): Promise<MarketSnapshot> {
  const symbols = encodeURIComponent(JSON.stringify([...SYMBOLS]));
  const [tickerRes, klineRes, depthRes, peersRes] = await Promise.all([
    fetch(`${DATA}/api/v3/ticker/24hr?symbol=${symbol}`),
    fetch(`${DATA}/api/v3/klines?symbol=${symbol}&interval=1m&limit=120`),
    fetch(`${DATA}/api/v3/depth?symbol=${symbol}&limit=20`),
    fetch(`${DATA}/api/v3/ticker/24hr?symbols=${symbols}`),
  ]);
  if (!tickerRes.ok || !klineRes.ok || !depthRes.ok) {
    throw new Error("تعذر جلب سوق بينانس");
  }
  const ticker = (await tickerRes.json()) as {
    lastPrice?: string;
    bidPrice?: string;
    askPrice?: string;
    priceChangePercent?: string;
  };
  const klines = (await klineRes.json()) as unknown[];
  const depth = (await depthRes.json()) as { bids?: unknown; asks?: unknown };
  const price = asNum(ticker.lastPrice);
  if (!(price > 0)) throw new Error("سعر غير صالح");
  const closes = klines
    .map((row) => asNum((row as unknown[])[4]))
    .filter((n) => n > 0);
  let bid = asNum(ticker.bidPrice);
  let ask = asNum(ticker.askPrice);
  const bids = levels(depth.bids);
  const asks = levels(depth.asks);
  if (!(bid > 0) && bids[0]) bid = bids[0][0];
  if (!(ask > 0) && asks[0]) ask = asks[0][0];
  if (!(bid > 0)) bid = price;
  if (!(ask > 0)) ask = price;
  let peers: PeerQuote[] = [];
  if (peersRes.ok) {
    const raw = (await peersRes.json()) as {
      symbol?: string;
      lastPrice?: string;
      priceChangePercent?: string;
    }[];
    if (Array.isArray(raw)) {
      peers = raw
        .filter((row): row is { symbol: SymbolId; lastPrice?: string; priceChangePercent?: string } =>
          SYMBOLS.includes(row.symbol as SymbolId),
        )
        .map((row) => ({
          symbol: row.symbol,
          price: asNum(row.lastPrice),
          changePct: asNum(row.priceChangePercent),
        }));
    }
  }
  return {
    ok: true,
    symbol,
    price,
    bid,
    ask,
    changePct: asNum(ticker.priceChangePercent),
    closes: closes.length ? closes : [price],
    bids,
    asks,
    peers,
    serverTime: Date.now(),
  };
}

export async function fetchFilters(symbol: SymbolId): Promise<SymbolFilters> {
  const res = await fetch(`${DATA}/api/v3/exchangeInfo?symbol=${symbol}`);
  if (!res.ok) {
    return { stepSize: 0.00001, tickSize: 0.01, minQty: 0.00001, minNotional: 10 };
  }
  const json = (await res.json()) as {
    symbols?: {
      filters?: {
        filterType?: string;
        stepSize?: string;
        minQty?: string;
        minNotional?: string;
        notional?: string;
        tickSize?: string;
      }[];
    }[];
  };
  const filters = json.symbols?.[0]?.filters ?? [];
  const lot = filters.find((f) => f.filterType === "LOT_SIZE");
  const price = filters.find((f) => f.filterType === "PRICE_FILTER");
  const notion = filters.find((f) => f.filterType === "NOTIONAL" || f.filterType === "MIN_NOTIONAL");
  const stepSize = asNum(lot?.stepSize) || 0.00001;
  const minQty = asNum(lot?.minQty) || stepSize;
  const tickSize = asNum(price?.tickSize) || 0.01;
  const minNotional = Math.max(5, asNum(notion?.minNotional ?? notion?.notional) || 5);
  return { stepSize, tickSize, minQty, minNotional };
}
