const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async () => {
  for (const engine of (process.env.ENGINES || process.env.ENGINE || "chromium").split(",")) {
    const b = await pw[engine].launch();
    const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
    await p.goto(`${BASE}/head.html?mode=r7-ui`); await p.waitForTimeout(500);
    await p.focus("#opener"); await p.keyboard.press("Enter"); await p.waitForTimeout(600);
    await p.evaluate(() => H.r7({ busy: true })); await p.waitForTimeout(100);
    const st = await p.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => /Stop\?/.test(x.textContent)); const btn = (n) => [...d.querySelectorAll("button")].find((x) => x.textContent.trim() === n); return { cancelDisabled: btn("Cancel")?.disabled, confirmDisabled: btn("Confirm")?.disabled }; });
    await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    await p.mouse.click(30, 450); await p.waitForTimeout(200);
    const during = await p.evaluate(() => [...H.log]);
    await p.evaluate(() => H.r7({ busy: false })); await p.waitForTimeout(100);
    await p.keyboard.press("Escape"); await p.waitForTimeout(500);
    console.log(`${engine}: inFlight ${JSON.stringify(st)}; Escape and a backdrop click while in flight -> ${JSON.stringify(during)}; after, Escape -> ${JSON.stringify(await p.evaluate(() => [...H.log]))}, focus ${await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName)}`);
    await b.close();
  }
})();
