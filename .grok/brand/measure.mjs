import { chromium } from "playwright";

const chrome = "/opt/pw-browsers/chromium-1259/chrome-linux64/chrome";
const browser = await chromium.launch({
  executablePath: chrome,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
await page.goto("file:///workspace/.grok/brand/cards.html", { waitUntil: "load" });
await page.waitForFunction(() => document.body.dataset.ready === "1");
const report = await page.evaluate(() => {
  function texts(card) {
    const host = card.getBoundingClientRect();
    return [...card.querySelectorAll(".word, .sub, .pnl, .pnl-cap, .mast span, .foot span, .ar")].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        t: el.textContent.trim().slice(0, 40),
        x: Math.round(r.left - host.left),
        y: Math.round(r.top - host.top),
        r: Math.round(r.right - host.left),
        b: Math.round(r.bottom - host.top),
      };
    });
  }
  return {
    og: texts(document.getElementById("og")),
    banner: texts(document.getElementById("banner")),
  };
});
console.log(JSON.stringify(report, null, 2));
const fav = await browser.newPage({ viewport: { width: 280, height: 120 }, deviceScaleFactor: 4 });
await fav.goto("file:///workspace/.grok/brand/favicon-preview.html");
await fav.screenshot({ path: "/workspace/.grok/brand/favicon-preview.png" });
await browser.close();
