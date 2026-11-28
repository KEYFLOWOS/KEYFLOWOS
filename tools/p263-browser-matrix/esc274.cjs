const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.goto(`${BASE}/${v}.html?mode=basic`); await p.waitForTimeout(500);
    await p.focus("#opener");
    await p.evaluate(() => { H.setWithAuto(true); H.setOpen(true); }); await p.waitForTimeout(400);
    const af = await p.evaluate(() => document.activeElement?.getAttribute("placeholder") ?? document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName);
    await p.evaluate(() => H.setOpen2(true)); await p.waitForTimeout(400);
    await p.keyboard.press("Escape"); await p.waitForTimeout(400);
    const after1 = await p.evaluate(() => ({ log: [...H.log], dialogs: document.querySelectorAll('[role="dialog"]').length }));
    await p.keyboard.press("Escape"); await p.waitForTimeout(600);
    const after2 = await p.evaluate(() => ({ log: [...H.log], dialogs: document.querySelectorAll('[role="dialog"]').length, active: document.activeElement?.id || document.activeElement?.tagName }));
    console.log(v, "autoFocus kept after open frame:", af, "| Escape 1:", JSON.stringify(after1), "| Escape 2:", JSON.stringify(after2));
    await p.close();
  }
  await b.close();
})();
