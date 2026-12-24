import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const chrome = "/opt/pw-browsers/chromium-1259/chrome-linux64/chrome";
mkdirSync("/workspace/.grok/brand", { recursive: true });

const browser = await chromium.launch({
  executablePath: chrome,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--font-render-hinting=none"],
});
const page = await browser.newPage({
  viewport: { width: 1280, height: 980 },
  deviceScaleFactor: 2,
});
await page.goto("file:///workspace/.grok/brand/cards.html", { waitUntil: "load" });
await page.waitForFunction(() => document.body.dataset.ready === "1");
const metrics = await page.evaluate(() => document.body.dataset.metrics);
console.log(metrics);
await page.locator("#og").screenshot({ path: "/workspace/.grok/brand/og-2x.png" });
await page.locator("#banner").screenshot({ path: "/workspace/.grok/brand/banner-2x.png" });
await browser.close();
