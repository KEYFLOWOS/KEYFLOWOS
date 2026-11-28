const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) for (const which of ["confirm", "finance", "pay"]) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.route("**/*", (r) => { const u = r.request().url(); if (u.startsWith(BASE)) return r.continue(); return r.fulfill({ status: 200, contentType: "application/json", body: "[]" }); });
    await p.goto(`${BASE}/${v}.html?mode=dlg-${which}`); await p.waitForTimeout(600);
    await p.getByRole("button", { name: "Ask" }).click(); await p.waitForTimeout(500);
    await p.keyboard.press("Escape"); await p.waitForTimeout(400);
    const first = await p.evaluate(() => ({ log: [...H.log], sheetOpen: !!document.querySelector('[role="dialog"][aria-labelledby^="sidesheet-title"]') }));
    await p.keyboard.press("Escape"); await p.waitForTimeout(400);
    const second = await p.evaluate(() => [...H.log]);
    console.log(v, which, "Escape 1:", JSON.stringify(first), "| Escape 2:", JSON.stringify(second));
    await p.close();
  }
  await b.close();
})();
