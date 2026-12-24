import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, Power, Radio, Shield, Sparkles } from "lucide-react";
import { DistBars, EdgeSpark, EntangleMap, FanChart, Torus } from "@/components/desk/charts";
import { clock, money, px, qty, signedPts, usd } from "@/components/desk/format";
import { explainBook } from "@/lib/quant/analyst";
import { BASE_ASSET, HORIZONS, pathCount, SYMBOLS, type HorizonId, type SymbolId } from "@/lib/quant/math";
import { useDesk } from "@/lib/quant/store";

function Panel({
  area,
  kicker,
  title,
  right,
  children,
}: {
  area: string;
  kicker: string;
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section style={{ gridArea: area }} className="panel flex min-w-0 flex-col">
      <header className="flex items-start justify-between gap-2 border-b border-line px-3 py-2">
        <div className="min-w-0">
          <p className="font-mono text-xs tracking-widest text-muted">{kicker}</p>
          <h2 className="truncate text-sm font-medium">{title}</h2>
        </div>
        {right ? <div className="shrink-0 font-mono text-xs text-muted">{right}</div> : null}
      </header>
      <div className="min-w-0 flex-1 p-3">{children}</div>
    </section>
  );
}

function TopBar() {
  const symbol = useDesk((s) => s.symbol);
  const price = useDesk((s) => s.price);
  const changePct = useDesk((s) => s.changePct);
  const peers = useDesk((s) => s.peers);
  const dist = useDesk((s) => s.dist);
  const source = useDesk((s) => s.source);
  const engineOn = useDesk((s) => s.engineOn);
  const mode = useDesk((s) => s.mode);
  const inflight = useDesk((s) => s.inflight);
  const statusLine = useDesk((s) => s.statusLine);
  const decision = useDesk((s) => s.decision);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const n = dist?.n ?? 12;
  const verdict = !dist ? "انتظار" : dist.pUp >= 0.56 ? "صعود" : dist.pUp <= 0.44 ? "هبوط" : "حياد";
  const verdictClass = verdict === "صعود" ? "text-up" : verdict === "هبوط" ? "text-down" : "text-ink";

  return (
    <header className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center bg-ink font-mono text-sm text-paper">Q</span>
          <div>
            <p className="font-mono text-xs tracking-widest text-muted">QUANT // TRADING SYSTEM</p>
            <h1 className="text-base font-medium">نظام التداول الكمي</h1>
          </div>
        </div>
        <p className="font-mono text-xs text-muted">
          {n} خطوات · {pathCount(n).toLocaleString("en-US")} مساراً · 6 وكلاء · حكم واحد
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <button type="button" className="btn" onClick={() => useDesk.getState().setEngine(!engineOn)}>
            <Power className="size-4" aria-hidden="true" />
            {engineOn ? "المحرك يعمل" : "المحرك متوقف"}
          </button>
          <button
            type="button"
            className={mode === "live" ? "btn btn-down" : "btn"}
            onClick={() => useDesk.getState().setMode(mode === "live" ? "paper" : "live")}
          >
            <Shield className="size-4" aria-hidden="true" />
            {mode === "live" ? "بينانس" : "محاكاة"}
          </button>
          <a href="#connect" className="btn">
            <KeyRound className="size-4" aria-hidden="true" />
            ربط الحساب
          </a>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line px-3 py-3">
        <div>
          <p className="font-mono text-xs text-muted">{symbol}</p>
          <p className="num text-3xl font-medium leading-none">{price > 0 ? px(price) : "…"}</p>
          <p className={`num mt-1 text-sm ${changePct >= 0 ? "text-up" : "text-down"}`}>
            {price > 0 ? `${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%` : "—"} · 24س
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted">الحكم اللحظي</p>
          <p className={`text-2xl font-medium ${verdictClass}`}>{verdict}</p>
          <p className="max-w-xs text-sm text-muted" aria-live="polite">
            {inflight ? "إرسال أمر…" : statusLine}
            {decision ? ` · حافة ${signedPts(decision.edge)}` : ""}
          </p>
        </div>
        <div className="text-end">
          <p className="inline-flex items-center gap-1 font-mono text-xs text-muted">
            <Radio className="size-3" aria-hidden="true" />
            {source === "binance" ? "بيانات بينانس" : source === "sim" ? "تقدير محلي" : "اتصال"}
          </p>
          <p className="num text-sm">{now ? `${clock(now)} UTC` : "—"}</p>
          <div className="mt-1 flex flex-wrap justify-end gap-2 font-mono text-xs text-muted">
            {peers.map((p) => (
              <span key={p.symbol}>
                {p.symbol.replace("USDT", "")} {px(p.price)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}

function SymbolBar() {
  const symbol = useDesk((s) => s.symbol);
  const horizon = useDesk((s) => s.horizon);
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {SYMBOLS.map((id) => (
        <button
          key={id}
          type="button"
          className={id === symbol ? "btn btn-ink" : "btn"}
          onClick={() => useDesk.getState().setSymbol(id)}
        >
          {id.replace("USDT", "")}
        </button>
      ))}
      <span className="mx-1 hidden w-px bg-line sm:block" aria-hidden="true" />
      {HORIZONS.map((h) => (
        <button
          key={h.id}
          type="button"
          className={h.id === horizon ? "btn btn-ink" : "btn"}
          onClick={() => useDesk.getState().setHorizon(h.id as HorizonId)}
        >
          نافذة {h.label}
        </button>
      ))}
    </div>
  );
}

function Wallet() {
  const cash = useDesk((s) => s.cash);
  const qtyPos = useDesk((s) => s.qty);
  const avg = useDesk((s) => s.avg);
  const price = useDesk((s) => s.price);
  const realized = useDesk((s) => s.realized);
  const started = useDesk((s) => s.startedCash);
  const symbol = useDesk((s) => s.symbol);
  const mode = useDesk((s) => s.mode);
  const liveQty = useDesk((s) => s.liveQty);
  const liveAvg = useDesk((s) => s.liveAvg);
  const balances = useDesk((s) => s.balances);
  const equity = cash + qtyPos * price;
  const pnl = equity - started;
  const up = pnl >= 0;
  return (
    <Panel area="wallet" kicker="WALLET · دفتر" title={mode === "live" ? "كم بينانس" : "محاكاة الورق"}>
      <p className={`num text-3xl font-medium ${up ? "text-up" : "text-down"}`}>{money(pnl)}</p>
      <p className="mt-1 text-xs text-muted">ربح الجلسة عن رصيد ابتدائي {usd(started, 0)}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted">النقد</dt>
          <dd className="num">{usd(cash, 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">المحقق</dt>
          <dd className="num">{money(realized)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">كمية {BASE_ASSET[symbol]}</dt>
          <dd className="num">{qty(qtyPos)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">متوسط</dt>
          <dd className="num">{avg > 0 ? px(avg) : "—"}</dd>
        </div>
      </dl>
      {mode === "live" ? (
        <p className="mt-3 text-sm">
          كمّ البوت الحي: <span className="num">{qty(liveQty)}</span>
          {liveAvg > 0 ? ` @ ${px(liveAvg)}` : ""} · علامة {money((price - liveAvg) * liveQty)}
        </p>
      ) : null}
      {balances.length > 0 ? (
        <ul className="mt-2 space-y-1 font-mono text-xs text-muted">
          {balances.slice(0, 4).map((b) => (
            <li key={b.asset}>
              {b.asset} {qty(b.free)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-up" onClick={() => useDesk.getState().manual("BUY")}>
          شراء
        </button>
        <button type="button" className="btn btn-down" onClick={() => useDesk.getState().manual("SELL")}>
          بيع
        </button>
        <button type="button" className="btn" onClick={() => useDesk.getState().resetPaper()}>
          تصفير الورق
        </button>
      </div>
    </Panel>
  );
}

function EdgePanel() {
  const decision = useDesk((s) => s.decision);
  const dist = useDesk((s) => s.dist);
  return (
    <Panel
      area="edge"
      kicker="EDGE OSCILLATOR"
      title="مذبذب الحافة · النموذج مقابل الدفتر"
      right={decision ? signedPts(decision.edge) : "—"}
    >
      <EdgeSpark />
      <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <Stat label="P صعود" value={dist ? `${(dist.pUp * 100).toFixed(1)}%` : "—"} />
        <Stat label="P سوق" value={decision ? `${(decision.pMkt * 100).toFixed(1)}%` : "—"} />
        <Stat label="إجماع" value={decision ? `${Math.round(decision.consensus * 100)}` : "—"} />
      </div>
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="num text-sm">{value}</p>
    </div>
  );
}

function ExitPanel() {
  const exitSim = useDesk((s) => s.exitSim);
  const dist = useDesk((s) => s.dist);
  return (
    <Panel area="exit" kicker="FAN · MONTE CARLO" title="المروحة السعرية · 3 حواجز خروج">
      <FanChart />
      <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <Stat label="جني" value={exitSim ? `${(exitSim.tpHit * 100).toFixed(0)}%` : "—"} />
        <Stat label="وقف" value={exitSim ? `${(exitSim.slHit * 100).toFixed(0)}%` : "—"} />
        <Stat label="زمن" value={exitSim ? `${(exitSim.timeHit * 100).toFixed(0)}%` : "—"} />
      </div>
      {dist ? (
        <p className="mt-2 font-mono text-xs leading-relaxed text-muted">
          Sₖ = S₀ × {dist.u.toFixed(5)}ᵏ × {dist.d.toFixed(5)}
          <sup>{dist.n}−k</sup>
          {" · "}p = {(dist.p * 100).toFixed(1)}%
        </p>
      ) : null}
      <Resting />
    </Panel>
  );
}

function Resting() {
  const working = useDesk((s) => s.working);
  const price = useDesk((s) => s.price);
  const pUp = useDesk((s) => s.dist?.pUp);
  if (!working) {
    const why =
      pUp === undefined
        ? "بانتظار الشجرة."
        : pUp < 0.48
          ? "التوزيع تحت المرجع، فلا يُعلَّق شراء. إذا مالت الشجرة للصعود يوضع أمر تحت السعر العادل ويُعاد تسعيره مع كل تحديث."
          : "التهدئة أو الحارس يمنع التعليق الآن. يُعاد الفحص مع كل سعر.";
    return <p className="mt-2 text-xs leading-relaxed text-muted">{why}</p>;
  }
  const bps = price > 0 ? ((working.limit - price) / price) * 1e4 : 0;
  return (
    <p className="mt-2 text-sm" aria-live="polite">
      <span className={working.side === "BUY" ? "text-up" : "text-down"}>
        {working.side === "BUY" ? "شراء معلّق" : "بيع معلّق"}
      </span>{" "}
      <span className="num">{px(working.limit)}</span>
      <span className="text-muted">
        {" "}
        · {bps >= 0 ? "+" : ""}
        {bps.toFixed(1)} bp · إعادة تسعير {working.reprices} · {working.note}
      </span>
    </p>
  );
}

function MapPanel() {
  return (
    <Panel area="map" kicker="ENTANGLEMENT" title="خريطة الترابط">
      <EntangleMap />
    </Panel>
  );
}

function TorusPanel() {
  const dist = useDesk((s) => s.dist);
  const decision = useDesk((s) => s.decision);
  return (
    <Panel
      area="torus"
      kicker="MIROFISH · FAIR-P TORUS"
      title="سرب المسارات"
      right={dist ? `${pathCount(dist.n).toLocaleString("en-US")} مسار` : ""}
    >
      <div className="relative">
        <Torus />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center">
            <p className="font-mono text-xs text-muted">P فوق المرجع</p>
            <p className="num text-3xl font-medium">{dist ? `${(dist.pUp * 100).toFixed(1)}` : "—"}</p>
            <p className="text-xs text-muted">{decision?.reason ?? "بناء الشجرة"}</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Ladder() {
  const ladder = useDesk((s) => s.ladder);
  const agents = useDesk((s) => s.agents);
  return (
    <Panel area="ladder" kicker="SCORE LADDER" title="سلّم القرار · أين يهبط كل حكم">
      <ul className="space-y-2">
        {agents.map((a) => (
          <li key={a.id} className="grid grid-cols-[2.5rem_4.5rem_1fr] items-center gap-2 text-sm">
            <span
              className={`num grid h-8 place-items-center text-xs ${
                a.bias === "UP" ? "bg-up-soft text-up" : a.bias === "DOWN" ? "bg-down-soft text-down" : "bg-paper text-ink"
              }`}
            >
              {a.score}
            </span>
            <span className="font-mono text-xs">{a.name}</span>
            <span className="truncate text-muted">{a.note}</span>
          </li>
        ))}
      </ul>
      {ladder.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-line pt-2">
          {ladder.slice(0, 4).map((row) => (
            <li key={row.id} className="flex items-baseline justify-between gap-2 text-xs">
              <span className={row.tone === "up" ? "text-up" : row.tone === "down" ? "text-down" : "text-ink"}>
                {row.action} · {row.score}
              </span>
              <span className="truncate text-muted">{row.note}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

function Payoff() {
  const strikes = useDesk((s) => s.strikes);
  const dist = useDesk((s) => s.dist);
  return (
    <Panel area="payoff" kicker="PAYOFF" title="احتمال تجاوز المستوى">
      <ul className="space-y-2">
        {strikes.map((row) => (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span>{row.label}</span>
              <span className="num">{(row.pUp * 100).toFixed(1)}%</span>
            </div>
            <div className="mt-1 h-1.5 bg-paper">
              <div className="h-full bg-ink" style={{ width: `${Math.round(row.pUp * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {dist ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          P(فوق المرجع) = مجموع C(n,k) · pᵏ · (1−p)ⁿ⁻ᵏ للمسارات التي تنتهي فوق {px(dist.reference)}. العادل{" "}
          {px(dist.mean)}.
        </p>
      ) : (
        <p className="text-sm text-muted">بانتظار السعر.</p>
      )}
    </Panel>
  );
}

function Book() {
  const bids = useDesk((s) => s.bids);
  const asks = useDesk((s) => s.asks);
  const max = Math.max(1, ...bids.map(([, q]) => q), ...asks.map(([, q]) => q));
  return (
    <Panel area="book" kicker="BOOK" title="دفتر الأوامر">
      <div className="grid grid-cols-2 gap-3">
        <Side name="طلب" rows={bids} max={max} tone="up" />
        <Side name="عرض" rows={asks} max={max} tone="down" />
      </div>
    </Panel>
  );
}

function Side({
  name,
  rows,
  max,
  tone,
}: {
  name: string;
  rows: [number, number][];
  max: number;
  tone: "up" | "down";
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted">{name}</p>
      <ul className="space-y-1">
        {rows.slice(0, 6).map(([p, q]) => (
          <li key={`${name}-${p}`} className="relative font-mono text-xs">
            <span
              className={`absolute inset-y-0 start-0 ${tone === "up" ? "bg-up-soft" : "bg-down-soft"}`}
              style={{ width: `${(q / max) * 100}%` }}
            />
            <span className="relative flex justify-between gap-2 px-1">
              <span>{px(p)}</span>
              <span>{q.toFixed(3)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Metrics() {
  const dist = useDesk((s) => s.dist);
  const gates = useDesk((s) => s.gates);
  const shock = useDesk((s) => s.shock);
  return (
    <Panel area="metrics" kicker="QUANT METRICS" title="معاملات الشجرة والبوابات">
      <DistBars />
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <Stat label="u صعود" value={dist ? dist.u.toFixed(5) : "—"} />
        <Stat label="d هبوط" value={dist ? dist.d.toFixed(5) : "—"} />
        <Stat label="σ الخطوة" value={dist ? dist.sigmaStep.toFixed(5) : "—"} />
        <Stat label="الصدمة" value={shock ? "نعم" : "لا"} />
      </div>
      <ul className="mt-3 flex flex-wrap gap-1">
        {gates.map((g) => (
          <li
            key={g.id}
            className={`rounded-full px-2 py-1 text-xs ${g.ok ? "bg-up-soft text-up" : "bg-down-soft text-down"}`}
          >
            {g.label}: {g.detail}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Agents() {
  const log = useDesk((s) => s.log);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask() {
    const s = useDesk.getState();
    if (!s.dist || !s.decision || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await explainBook({
        data: {
          symbol: s.symbol,
          price: s.price,
          reference: s.dist.reference,
          pUp: s.dist.pUp,
          p: s.dist.p,
          mean: s.dist.mean,
          edge: s.decision.edge,
          action: s.decision.action,
          reason: s.decision.reason,
          u: s.dist.u,
          d: s.dist.d,
          n: s.dist.n,
          limit: s.working?.limit ?? 0,
          side: s.working?.side ?? "",
        },
      });
      if (!res.ok) setErr(res.error);
      else setNote(res.text);
    } catch {
      setErr("تعذر طلب التفسير.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel area="agents" kicker="AGENT LOG" title="سجل الوكلاء">
      <button type="button" className="btn mb-3" onClick={() => void ask()} disabled={busy}>
        <Sparkles className="size-4" aria-hidden="true" />
        {busy ? "يُفسَّر…" : "فسّر الحكم بالذكاء الاصطناعي"}
      </button>
      {note ? <p className="mb-3 text-sm leading-relaxed">{note}</p> : null}
      {err ? <p className="mb-3 text-sm text-down">{err}</p> : null}
      <ul className="max-h-56 space-y-2 overflow-auto">
        {log.length === 0 ? <li className="text-sm text-muted">لا أحداث بعد. المحرك يراقب الحافة ويعيد تسعير الأمر المعلّق.</li> : null}
        {log.map((line) => (
          <li key={line.id} className="text-sm">
            <span className="font-mono text-xs text-muted">
              {clock(line.ts)} {line.agent}
            </span>
            <p className={line.tone === "up" ? "text-up" : line.tone === "down" ? "text-down" : "text-ink"}>
              {line.text}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Tape() {
  const tape = useDesk((s) => s.tape);
  return (
    <Panel area="tape" kicker="TRADE TAPE" title="شريط الصفقات">
      {tape.length === 0 ? (
        <p className="text-sm text-muted">لا صفقات. الشراء الآلي ينتظر حافة واضحة وربع كيلي وعمق دفتر كافٍ.</p>
      ) : (
        <ul className="divide-y divide-line">
          {tape.map((f) => (
            <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm">
              <span className={f.side === "BUY" ? "text-up" : "text-down"}>
                {f.side === "BUY" ? "شراء" : "بيع"} · {f.mode === "live" ? "حي" : "ورق"}
              </span>
              <span className="num">{px(f.price)}</span>
              <span className="num text-muted">{qty(f.qty)}</span>
              <span className="num">{f.pnl === undefined ? money(f.quote, 0) : money(f.pnl)}</span>
              <span className="min-w-0 flex-1 truncate text-muted">{f.reason}</span>
              <span className="font-mono text-xs text-muted">{clock(f.ts)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Connect() {
  const keys = useDesk((s) => s.keys);
  const remember = useDesk((s) => s.rememberKeys);
  const status = useDesk((s) => s.connStatus);
  const error = useDesk((s) => s.connError);
  const armed = useDesk((s) => s.armed);
  const accountOk = useDesk((s) => s.accountOk);
  const maxOrder = useDesk((s) => s.maxOrder);
  const mode = useDesk((s) => s.mode);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");

  useEffect(() => {
    if (keys && !apiKey) setApiKey(keys.apiKey);
  }, [keys, apiKey]);

  return (
    <Panel area="link" kicker="BINANCE LINK" title="ربط حساب بينانس الرسمي">
      <p className="max-w-3xl text-sm leading-relaxed text-muted">
        من بينانس: إدارة API، أنشئ مفتاحاً بصلاحية التداول الفوري فقط، وعطّل السحب. الصق المفتاح والسر هنا. التوقيع
        يتم داخل متصفحك، وسر المفتاح لا يُخزَّن على الخادم. الطلب الموقَّع يمر عبر التطبيق لأن بينانس يمنع اتصال
        المتصفح المباشر. لا يبدأ التنفيذ الحقيقي إلا بعد اختبار الاتصال ثم تسليح صريح. كل أمر آلي محدود بربع كيلي
        وبسقف 2% وبحد أقصى تضبطه (حتى 2500 USDT). التداول الآلي قد يخسر رأس المال.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block text-sm">
          مفتاح API
          <input
            className="field mt-1"
            value={apiKey}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          سر المفتاح
          <input
            className="field mt-1"
            type="password"
            value={apiSecret}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setApiSecret(e.target.value)}
          />
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => useDesk.getState().setRemember(e.target.checked)}
        />
        تذكّر المفاتيح على هذا الجهاز (أقل أماناً)
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-ink"
          onClick={() => {
            if (apiKey.trim().length < 10 || apiSecret.trim().length < 10) {
              useDesk.setState({ connError: "المفتاح أو السر أقصر من المتوقع." });
              return;
            }
            useDesk.getState().saveKeys({ apiKey, apiSecret });
            void useDesk.getState().refreshAccount(true);
          }}
        >
          اختبار الاتصال
        </button>
        <button type="button" className="btn" onClick={() => useDesk.getState().testOrder()} disabled={!accountOk}>
          أمر تجريبي
        </button>
        <button
          type="button"
          className={armed ? "btn btn-down" : "btn"}
          onClick={() => {
            if (!armed) {
              const ok = window.confirm(
                "تسليح التنفيذ يرسل أوامر شراء وبيع حقيقية إلى بينانس ضمن السقف. قد تخسر المال. هل تريد المتابعة؟",
              );
              if (!ok) return;
              useDesk.getState().setMode("live");
              useDesk.getState().setArmed(true);
            } else {
              useDesk.getState().setArmed(false);
            }
          }}
        >
          {armed ? "نزع التسليح" : "تسليح التنفيذ الحقيقي"}
        </button>
        <button type="button" className="btn" onClick={() => useDesk.getState().forgetKeys()}>
          نسيان المفاتيح
        </button>
      </div>
      <label className="mt-4 block max-w-sm text-sm">
        سقف الأمر الواحد: {maxOrder} USDT
        <input
          className="mt-2 w-full accent-ink"
          type="range"
          min={10}
          max={2500}
          step={10}
          value={maxOrder}
          onChange={(e) => useDesk.getState().setMaxOrder(Number(e.target.value))}
        />
      </label>
      <p className="mt-3 text-sm">
        الحالة: {status}
        {mode === "live" ? " · وضع بينانس" : " · وضع المحاكاة"}
      </p>
      {error ? <p className="mt-1 text-sm text-down">{error}</p> : null}
      <p className="mt-3 text-xs leading-relaxed text-muted">
        البوت لا يبيع إلا الكمية التي اشتراها هو في هذه الجلسة، لا رصيدك القديم. لا تقيّد المفتاح بعنوان IP، أو اترك
        التقييد مطفأً، لأن الطلب يخرج من خادم التطبيق لا من متصفحك. يلزم أن يغطي حجم الأمر حد بينانس الأدنى (حوالي 10
        دولارات) وإلا امتنع الدخول.
      </p>
    </Panel>
  );
}

function Rules() {
  const text =
    "تُعاد الشجرة مع كل سعر · يُعدَّل الأمر المعلّق مع التوزيع · الدخول الفوري = العادل فوق الطلب · ربع كيلي · ≤ 2% · فيتو الحارس · سبريد ضيق · خذ عندما يلحق الدفتر · أوقف عندما ينقلب النموذج";
  return (
    <div className="mt-3 overflow-hidden border border-line bg-paper-2 py-2">
      <div className="ticker-track font-mono text-xs text-muted">
        <span className="px-6">{text}</span>
        <span className="px-6">{text}</span>
      </div>
    </div>
  );
}

export function Desk() {
  const symbol = useDesk((s) => s.symbol);
  const mode = useDesk((s) => s.mode);
  const accountOk = useDesk((s) => s.accountOk);

  useEffect(() => {
    useDesk.getState().hydrate();
  }, []);

  useEffect(() => {
    let stop = false;
    let busy = false;
    const tick = async () => {
      if (busy || stop) return;
      busy = true;
      try {
        await useDesk.getState().pull();
      } finally {
        busy = false;
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [symbol]);

  useEffect(() => {
    if (mode !== "live" || !accountOk) return;
    const id = window.setInterval(() => void useDesk.getState().refreshAccount(), 25000);
    return () => window.clearInterval(id);
  }, [mode, accountOk]);

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-3 md:px-4 md:py-4">
      <TopBar />
      <SymbolBar />
      {mode === "live" ? (
        <p className="mt-3 border border-down bg-down-soft px-3 py-2 text-sm text-down">
          وضع بينانس. الأوامر الحقيقية لا تخرج إلا والمحرك يعمل والتسليح مفعّل.
        </p>
      ) : (
        <p className="mt-3 text-sm text-muted">
          المحاكاة على سعر بينانس الحقيقي. الشجرة الثنائية تُبنى كل بضع ثوانٍ، والأمر المعلّق يُعاد تسعيره إذا تغيّر
          التوزيع. لا يُرسل شيء إلى حسابك حتى تربط المفتاح وتسلّح التنفيذ.
        </p>
      )}
      <div className="desk mt-3">
        <Wallet />
        <EdgePanel />
        <ExitPanel />
        <MapPanel />
        <Payoff />
        <TorusPanel />
        <Ladder />
        <Book />
        <Metrics />
        <Agents />
        <Tape />
        <Connect />
      </div>
      <Rules />
    </div>
  );
}


