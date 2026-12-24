import { useEffect, useRef } from "react";
import { useDesk } from "@/lib/quant/store";

function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return null;
  const pw = Math.floor(w * dpr);
  const ph = Math.floor(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export function FanChart() {
  const ref = useRef<HTMLCanvasElement>(null);
  const fan = useDesk((s) => s.fan);
  const dist = useDesk((s) => s.dist);
  const price = useDesk((s) => s.price);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const box = fit(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const ink = cssVar("--color-ink", "#1c1915");
      const muted = cssVar("--color-muted", "#5e564c");
      const up = cssVar("--color-up", "#157a45");
      const down = cssVar("--color-down", "#b4232c");
      const line = cssVar("--color-line", "#e0d8cc");
      const paper = cssVar("--color-paper-2", "#faf7f1");
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);
      const pad = { l: 8, r: 8, t: 10, b: 16 };
      if (!fan.length || !dist) {
        ctx.fillStyle = muted;
        ctx.font = "12px IBM Plex Sans, sans-serif";
        ctx.fillText("تُبنى المروحة مع أول سعر", 12, 28);
        return;
      }
      let min = dist.q05;
      let max = dist.q95;
      for (const path of fan) {
        for (const v of path) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      min = Math.min(min, dist.reference, price);
      max = Math.max(max, dist.reference, price);
      const span = max - min || 1;
      const xAt = (i: number, n: number) => pad.l + (i / n) * (w - pad.l - pad.r);
      const yAt = (v: number) => pad.t + (1 - (v - min) / span) * (h - pad.t - pad.b);
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g++) {
        const y = pad.t + (g / 3) * (h - pad.t - pad.b);
        ctx.beginPath();
        ctx.moveTo(pad.l, y);
        ctx.lineTo(w - pad.r, y);
        ctx.stroke();
      }
      const n = fan[0].length - 1;
      for (const path of fan) {
        ctx.beginPath();
        path.forEach((v, i) => {
          const x = xAt(i, n);
          const y = yAt(v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        const end = path[path.length - 1] ?? price;
        ctx.strokeStyle = end >= dist.reference ? up : down;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const steps = fan[0].length;
      ctx.beginPath();
      for (let i = 0; i < steps; i++) {
        const col = fan.map((p) => p[i] ?? price).sort((a, b) => a - b);
        const mid = col[Math.floor(col.length / 2)] ?? price;
        const x = xAt(i, n);
        const y = yAt(mid);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      const yRef = yAt(dist.reference);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = muted;
      ctx.beginPath();
      ctx.moveTo(pad.l, yRef);
      ctx.lineTo(w - pad.r, yRef);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(xAt(0, n), yAt(price), 2.5, 0, Math.PI * 2);
      ctx.fill();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [fan, dist, price]);

  return <canvas ref={ref} className="h-44 w-full md:h-52" aria-label="مروحة المسارات السعرية" />;
}

export function EdgeSpark() {
  const series = useDesk((s) => s.edgeSeries);
  const w = 320;
  const h = 72;
  if (series.length < 2) {
    return <p className="text-sm text-muted">تتراكم الحافة مع الشموع.</p>;
  }
  const min = Math.min(-0.08, ...series);
  const max = Math.max(0.08, ...series);
  const span = max - min || 1;
  const d = series
    .map((v, i) => {
      const x = (i / (series.length - 1)) * (w - 8) + 4;
      const y = 4 + (1 - (v - min) / span) * (h - 8);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  const zero = 4 + (1 - (0 - min) / span) * (h - 8);
  const last = series[series.length - 1] ?? 0;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full" role="img" aria-label="مذبذب الحافة">
      <line x1="0" x2={w} y1={zero} y2={zero} stroke="var(--color-line-strong)" strokeDasharray="3 3" />
      <path d={d} fill="none" stroke={last >= 0 ? "var(--color-up)" : "var(--color-down)"} strokeWidth="1.6" />
    </svg>
  );
}

const EMPTY_NODES: { k: number; price: number; prob: number }[] = [];

export function DistBars() {
  const nodes = useDesk((s) => s.dist?.nodes ?? EMPTY_NODES);
  if (!nodes.length) return <p className="text-sm text-muted">لا توزيع بعد.</p>;
  const max = Math.max(...nodes.map((n) => n.prob));
  return (
    <div className="flex h-16 items-end gap-px" aria-hidden="true">
      {nodes.map((n) => (
        <div
          key={n.k}
          className="flex-1 bg-ink"
          style={{ height: `${Math.max(6, (n.prob / max) * 100)}%`, opacity: 0.35 + (n.prob / max) * 0.65 }}
        />
      ))}
    </div>
  );
}

export function Torus() {
  const ref = useRef<HTMLCanvasElement>(null);
  const pRef = useRef(0.5);
  const pUp = useDesk((s) => s.dist?.pUp ?? 0.5);
  useEffect(() => {
    pRef.current = pUp;
  }, [pUp]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let dead = false;
    let raf = 0;
    let theta0 = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = () => {
      if (dead) return;
      const box = fit(canvas);
      if (box) {
        const { ctx, w, h } = box;
        const ink = cssVar("--color-ink", "#1c1915");
        const up = cssVar("--color-up", "#157a45");
        const down = cssVar("--color-down", "#b4232c");
        const paper = cssVar("--color-paper", "#f3efe6");
        ctx.clearRect(0, 0, w, h);
        const cx = w * 0.5;
        const cy = h * 0.52;
        const R = Math.min(w, h) * 0.33;
        const tube = R * 0.42;
        const p = pRef.current;
        const strands = 64;
        for (let s = 0; s < strands; s++) {
          ctx.beginPath();
          const wind = 2 + (s % 5);
          for (let i = 0; i <= 90; i++) {
            const t = theta0 + (i / 90) * Math.PI * 2;
            const phi = s * 0.37 + t * wind;
            const rr = tube * (0.72 + 0.28 * Math.sin(s + t));
            const x = cx + (R + rr * Math.cos(phi)) * Math.cos(t);
            const y = cy + (R + rr * Math.cos(phi)) * Math.sin(t) * 0.58 + rr * Math.sin(phi) * 0.22;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          const bull = s / strands < p;
          ctx.strokeStyle = bull ? up : down;
          ctx.globalAlpha = bull ? 0.45 : 0.28;
          ctx.lineWidth = s % 9 === 0 ? 1.5 : 0.7;
          ctx.stroke();
        }
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, R * 1.05, R * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = paper;
        ctx.beginPath();
        ctx.ellipse(cx, cy, R * 0.46, R * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) theta0 += 0.007;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
  }, []);
  return <canvas ref={ref} className="h-72 w-full md:h-80" aria-label="حلقة السرب" />;
}

export function EntangleMap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const peers = useDesk((s) => s.peers);
  const symbol = useDesk((s) => s.symbol);
  const pUp = useDesk((s) => s.dist?.pUp ?? 0.5);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const box = fit(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const ink = cssVar("--color-ink", "#1c1915");
      const muted = cssVar("--color-muted", "#5e564c");
      const up = cssVar("--color-up", "#157a45");
      const down = cssVar("--color-down", "#b4232c");
      const line = cssVar("--color-line-strong", "#c9bfb0");
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2 + 4;
      const rad = Math.min(w, h) * 0.36;
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      const rows = peers.length ? peers : [{ symbol, price: 0, changePct: (pUp - 0.5) * 10 }];
      const pts = rows.map((row, i) => {
        const ang = -Math.PI / 2 + (i / rows.length) * Math.PI * 2 + row.changePct * 0.05;
        const rr = rad * (0.55 + Math.min(0.4, Math.abs(row.changePct) / 8));
        return { ...row, x: cx + Math.cos(ang) * rr, y: cy + Math.sin(ang) * rr };
      });
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const same = Math.sign(pts[i].changePct) === Math.sign(pts[j].changePct);
          ctx.strokeStyle = same ? up : down;
          ctx.beginPath();
          ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[j].x, pts[j].y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.font = "11px IBM Plex Mono, monospace";
      for (const pt of pts) {
        ctx.fillStyle = pt.changePct >= 0 ? up : down;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.symbol === symbol ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.fillText(pt.symbol.replace("USDT", ""), pt.x + 7, pt.y + 3);
      }
      ctx.fillStyle = muted;
      ctx.font = "11px IBM Plex Sans, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ترابط اللحظة", cx, h - 6);
      ctx.textAlign = "start";
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [peers, symbol, pUp]);

  return <canvas ref={ref} className="h-40 w-full md:h-full md:min-h-40" aria-label="خريطة الترابط" />;
}
