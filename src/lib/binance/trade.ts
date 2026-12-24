import { ceilToTick, floorToStep, floorToTick } from "@/lib/binance/step";
import { relayBinance } from "@/lib/binance/relay";
import type { SymbolId } from "@/lib/quant/math";

export interface Creds {
  apiKey: string;
  apiSecret: string;
}

export interface Balance {
  asset: string;
  free: number;
}

export type AccountResult =
  | { ok: true; balances: Balance[]; canTrade: boolean }
  | { ok: false; error: string };

export type OrderResult =
  | {
      ok: true;
      test: boolean;
      side: "BUY" | "SELL";
      symbol: SymbolId;
      executedQty: number;
      quoteQty: number;
      price: number;
    }
  | { ok: false; error: string };

export type LimitResult =
  | {
      ok: true;
      orderId: number;
      price: number;
      qty: number;
      filled: boolean;
      executedQty: number;
      quoteQty: number;
    }
  | { ok: false; error: string };

export type CancelResult = { ok: true; gone?: boolean } | { ok: false; error: string };

async function hmacHex(secret: string, message: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const buf = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function explain(status: number, body: string) {
  let code = 0;
  let msg = body.slice(0, 180);
  try {
    const parsed = JSON.parse(body) as { code?: number; msg?: string };
    code = parsed.code ?? 0;
    msg = parsed.msg ?? msg;
  } catch {
    /* text */
  }
  if (status === 451 || code === 0 && /restricted|unavailable|cloudfront/i.test(body)) {
    return "بينانس يحجب عنوان الشبكة هذا (451). افتح التطبيق من شبكة يسمح بها حسابك، أو عطّل تقييد IP إن كان المفتاح مقيداً بعنوان آخر.";
  }
  if (code === -2015) return "المفتاح مرفوض أو بلا صلاحية التداول الفوري. فعّل Spot فقط وعطّل السحب.";
  if (code === -2014) return "صيغة مفتاح API غير صالحة.";
  if (code === -1022) return "التوقيع غير صحيح. تأكد من سر المفتاح كما هو دون مسافات.";
  if (code === -1021) return "فرق التوقيت مع بينانس كبير. أعد المحاولة.";
  if (code === -2010) return "الرصيد لا يكفي أو الأمر مرفوض من المنصة.";
  if (code === -2011) return "الأمر غير موجود على بينانس (ربما نُفّذ أو أُلغي).";
  if (code === -1013) return "الكمية أو القيمة خارج فلاتر بينانس (حد أدنى أو خطوة الكمية).";
  if (status === 0) return "تعذر تمرير الطلب إلى بينانس.";
  if (status === 401 || status === 403) return msg || "رُفض الطلب.";
  return msg || `خطأ بينانس ${status}`;
}

async function signed(
  method: "GET" | "POST" | "DELETE",
  path: string,
  creds: Creds,
  params: Record<string, string>,
) {
  const q = new URLSearchParams({ ...params, recvWindow: "5000", timestamp: String(Date.now()) });
  const query = q.toString();
  const signature = await hmacHex(creds.apiSecret, query);
  const payload = `${query}&signature=${signature}`;
  let relayed: { status: number; text: string };
  try {
    relayed = await relayBinance({
      data: { method, path, payload, apiKey: creds.apiKey },
    });
  } catch {
    return { ok: false as const, error: "تعذر تمرير الطلب الموقَّع.", raw: "" };
  }
  const text = relayed.text;
  if (!relayed.status || relayed.status >= 400) {
    return { ok: false as const, error: explain(relayed.status, text), raw: text };
  }
  if (!text) return { ok: true as const, json: {} as Record<string, unknown> };
  try {
    return { ok: true as const, json: JSON.parse(text) as Record<string, unknown> };
  } catch {
    return { ok: false as const, error: "رد غير مقروء من بينانس.", raw: text };
  }
}

export async function fetchAccount(creds: Creds): Promise<AccountResult> {
  const res = await signed("GET", "/api/v3/account", creds, {});
  if (!res.ok) return { ok: false, error: res.error };
  const balancesRaw = res.json.balances;
  const balances: Balance[] = [];
  if (Array.isArray(balancesRaw)) {
    for (const row of balancesRaw) {
      const item = row as { asset?: string; free?: string };
      const free = Number(item.free ?? 0);
      if (!item.asset || !(free > 0)) continue;
      if (free < 1e-8 && item.asset !== "USDT") continue;
      balances.push({ asset: item.asset, free });
    }
  }
  balances.sort((a, b) => b.free - a.free);
  return { ok: true, balances: balances.slice(0, 12), canTrade: Boolean(res.json.canTrade) };
}

export async function placeMarketOrder(args: {
  creds: Creds;
  symbol: SymbolId;
  side: "BUY" | "SELL";
  quoteOrderQty?: number;
  quantity?: number;
  test: boolean;
  stepSize: number;
}): Promise<OrderResult> {
  const params: Record<string, string> = {
    symbol: args.symbol,
    side: args.side,
    type: "MARKET",
    newOrderRespType: "RESULT",
  };
  if (args.side === "BUY") {
    const quote = Math.min(2500, Math.max(0, args.quoteOrderQty ?? 0));
    if (quote < 5) return { ok: false, error: "قيمة الشراء أقل من الحد الأدنى." };
    params.quoteOrderQty = quote.toFixed(2);
  } else {
    const qty = floorToStep(args.quantity ?? 0, args.stepSize);
    if (!(qty > 0)) return { ok: false, error: "لا توجد كمية صالحة للبيع." };
    params.quantity = String(qty);
  }
  const path = args.test ? "/api/v3/order/test" : "/api/v3/order";
  const res = await signed("POST", path, args.creds, params);
  if (!res.ok) return { ok: false, error: res.error };
  if (args.test) {
    return {
      ok: true,
      test: true,
      side: args.side,
      symbol: args.symbol,
      executedQty: 0,
      quoteQty: Number(params.quoteOrderQty ?? 0),
      price: 0,
    };
  }
  const executedQty = Number(res.json.executedQty ?? 0);
  const quoteQty = Number(res.json.cummulativeQuoteQty ?? 0);
  const price = executedQty > 0 ? quoteQty / executedQty : 0;
  return {
    ok: true,
    test: false,
    side: args.side,
    symbol: args.symbol,
    executedQty,
    quoteQty,
    price,
  };
}

export async function placeLimitOrder(args: {
  creds: Creds;
  symbol: SymbolId;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  stepSize: number;
  tickSize: number;
}): Promise<LimitResult> {
  const qty = floorToStep(args.quantity, args.stepSize);
  const px = args.side === "BUY" ? floorToTick(args.price, args.tickSize) : ceilToTick(args.price, args.tickSize);
  if (!(qty > 0) || !(px > 0)) return { ok: false, error: "سعر أو كمية الأمر المعلّق غير صالحة." };
  const res = await signed("POST", "/api/v3/order", args.creds, {
    symbol: args.symbol,
    side: args.side,
    type: "LIMIT",
    timeInForce: "GTC",
    quantity: String(qty),
    price: String(px),
    newOrderRespType: "RESULT",
    newClientOrderId: `q${Date.now()}`,
  });
  if (!res.ok) return { ok: false, error: res.error };
  const orderId = Number(res.json.orderId ?? 0);
  if (!orderId) return { ok: false, error: "لم يُرجع بينانس رقم الأمر." };
  const status = String(res.json.status ?? "");
  const executedQty = Number(res.json.executedQty ?? 0);
  const quoteQty = Number(res.json.cummulativeQuoteQty ?? 0);
  return {
    ok: true,
    orderId,
    price: px,
    qty,
    filled: status === "FILLED" || executedQty >= qty * 0.98,
    executedQty,
    quoteQty,
  };
}

export async function cancelOrder(creds: Creds, symbol: SymbolId, orderId: number): Promise<CancelResult> {
  const res = await signed("DELETE", "/api/v3/order", creds, {
    symbol,
    orderId: String(orderId),
  });
  if (res.ok) return { ok: true };
  if (res.error.includes("غير موجود")) return { ok: true, gone: true };
  return { ok: false, error: res.error };
}
