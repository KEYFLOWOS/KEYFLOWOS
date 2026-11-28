const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.goto(`${BASE}/${v}.html?mode=outer`); await p.waitForTimeout(900);
    const t0 = Date.now();
    await p.evaluate(() => window.H.setShow(false));
    const at = async () => p.evaluate(() => ({ dialog: !!document.querySelector('[role="dialog"]'), save: !!Array.from(document.querySelectorAll("button")).find((x) => x.textContent === "Save outer") }));
    const s0 = await at();
    let clicked = null;
    if (s0.save) { await p.getByRole("button", { name: "Save outer" }).click({ force: true, timeout: 1000 }).catch(() => {}); clicked = await p.evaluate(() => window.H.saves); }
    let gone = null;
    for (let i = 0; i < 40; i++) { const s = await at(); if (!s.dialog && !s.save) { gone = Date.now() - t0; break; } await p.waitForTimeout(50); }
    console.log(v, "outer AnimatePresence removes the sheet: right after", s0, "| Save clicked while lingering ->", clicked, "saves | gone after", gone, "ms");
    await p.close();
  }
  await b.close();
})();
