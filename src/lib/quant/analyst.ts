import { createServerFn } from "@tanstack/react-start";

export interface AnalystBrief {
  symbol: string;
  price: number;
  reference: number;
  pUp: number;
  p: number;
  mean: number;
  edge: number;
  action: string;
  reason: string;
  u: number;
  d: number;
  n: number;
  limit: number;
  side: string;
}

export type AnalystResult = { ok: true; text: string } | { ok: false; error: string };

function num(v: unknown, name: string) {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(name);
  return n;
}

export const explainBook = createServerFn({ method: "POST" })
  .validator((input: AnalystBrief) => {
    const symbol = String(input?.symbol ?? "BTCUSDT").slice(0, 16);
    const action = String(input?.action ?? "HOLD").slice(0, 8);
    const reason = String(input?.reason ?? "").slice(0, 180);
    const side = String(input?.side ?? "").slice(0, 8);
    return {
      symbol,
      price: num(input?.price, "price"),
      reference: num(input?.reference, "reference"),
      pUp: num(input?.pUp, "pUp"),
      p: num(input?.p, "p"),
      mean: num(input?.mean, "mean"),
      edge: num(input?.edge, "edge"),
      action,
      reason,
      u: num(input?.u, "u"),
      d: num(input?.d, "d"),
      n: Math.max(1, Math.min(40, Math.round(num(input?.n, "n")))),
      limit: num(input?.limit, "limit"),
      side,
    };
  })
  .handler(async ({ data }): Promise<AnalystResult> => {
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) {
      return { ok: false, error: "التفسير اللغوي غير متاح هنا. المحرك الكمي يعمل من دونه." };
    }
    const prompt = [
      `الزوج ${data.symbol}`,
      `السعر ${data.price}`,
      `مرجع النافذة ${data.reference}`,
      `احتمال فوق المرجع ${(data.pUp * 100).toFixed(1)}%`,
      `احتمال خطوة الصعود ${(data.p * 100).toFixed(1)}%`,
      `السعر العادل ${data.mean}`,
      `الحافة مقابل الدفتر ${(data.edge * 100).toFixed(2)} نقطة`,
      `معاملا الشجرة u=${data.u.toFixed(5)} d=${data.d.toFixed(5)} على ${data.n} خطوة`,
      `الحكم ${data.action}: ${data.reason}`,
      data.limit > 0 ? `أمر معلّق ${data.side} عند ${data.limit}` : "لا أمر معلّق",
    ].join("\n");
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        max_tokens: 220,
        temperature: 0.3,
        messages: [
          {
            role: "system",
            content:
              "أنت محلل مخاطر كمي. اشرح بالعربية الفصحى المبسطة حكم شجرة ثنائية. لا تعد بربح ولا تخترع أرقاماً. ثلاث جمل: ماذا يقول التوزيع، هل الحافة تكفي للدخول، وما الخطر الأبرز.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { ok: false, error: `تعذر التفسير (${res.status})` };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return { ok: false, error: "عاد التفسير فارغاً." };
    return { ok: true, text };
  });
