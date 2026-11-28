const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.goto(`${BASE}/${v}.html?mode=basic`); await p.waitForTimeout(500);
    const cdp = await p.context().newCDPSession(p);
    const dom = async () => { for (let i = 0; i < 3; i++) { await cdp.send("HeapProfiler.collectGarbage"); await p.waitForTimeout(80); } const c = await cdp.send("Memory.getDOMCounters"); return `${c.nodes}n/${c.jsEventListeners}l`; };
    const row = [`base ${await dom()}`];
    for (const n of [5, 20, 60]) {
      for (let i = 0; i < n; i++) {
        await p.evaluate(() => window.H.setMounted(true)); await p.waitForTimeout(10);
        await p.evaluate(() => window.H.setOpen(true)); await p.waitForTimeout(250);
        await p.evaluate(() => window.H.setMounted(false)); await p.waitForTimeout(10);
      }
      await p.waitForTimeout(800); row.push(`+${n} mount/open/unmount ${await dom()}`);
    }
    console.log(v, row.join(" | "));
    await p.close();
  }
  await b.close();
})();
