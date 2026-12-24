import { createServerFn } from "@tanstack/react-start";

const HOSTS = [
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com",
  "https://api3.binance.com",
  "https://api4.binance.com",
];

const PATHS = new Set(["/api/v3/account", "/api/v3/order", "/api/v3/order/test", "/api/v3/openOrders"]);

export interface RelayResult {
  status: number;
  text: string;
}

export const relayBinance = createServerFn({ method: "POST" })
  .validator((input: { method: string; path: string; payload: string; apiKey: string }) => {
    const method = input?.method;
    const path = input?.path;
    const payload = input?.payload;
    const apiKey = input?.apiKey;
    if (method !== "GET" && method !== "POST" && method !== "DELETE") {
      throw new Error("method");
    }
    if (typeof path !== "string" || !PATHS.has(path)) throw new Error("path");
    if (typeof payload !== "string" || payload.length < 12 || payload.length > 4000) {
      throw new Error("payload");
    }
    if (!/^[\w%=&.+\-]+$/.test(payload)) throw new Error("payload");
    if (typeof apiKey !== "string" || !/^[A-Za-z0-9]{10,128}$/.test(apiKey)) throw new Error("key");
    return { method, path, payload, apiKey };
  })
  .handler(async ({ data }): Promise<RelayResult> => {
    let lastStatus = 0;
    let lastText = "";
    for (const host of HOSTS) {
      try {
        const url = `${host}${data.path}?${data.payload}`;
        const res = await fetch(data.method === "POST" ? `${host}${data.path}` : url, {
          method: data.method,
          headers: {
            "X-MBX-APIKEY": data.apiKey,
            ...(data.method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
          },
          body: data.method === "POST" ? data.payload : undefined,
          signal: AbortSignal.timeout(8000),
        });
        const text = await res.text();
        if (res.status === 451) {
          lastStatus = 451;
          lastText = text;
          continue;
        }
        return { status: res.status, text: text.slice(0, 4000) };
      } catch (error) {
        lastStatus = 0;
        lastText = error instanceof Error ? error.message : "network";
      }
    }
    return { status: lastStatus, text: lastText.slice(0, 400) };
  });
