const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  const go = async (v, mode, path = "/app/harness") => { const p = await b.newPage({ viewport: { width: 1200, height: 900 } }); await p.goto(`${BASE}/${v}.html?mode=${mode}&path=${encodeURIComponent(path)}`); await p.waitForTimeout(500); return p; };
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    // R7-1: open A and a nested layer in one commit, then one trusted Escape
    for (const nested of ["ui", "finance", "quick", "sheet"]) {
      const p = await go(v, `r7-${nested}`);
      await p.click("#opener"); await p.waitForTimeout(600);
      await p.keyboard.press("Escape"); await p.waitForTimeout(500);
      const one = await p.evaluate(() => [...H.log]);
      await p.keyboard.press("Escape"); await p.waitForTimeout(500);
      console.log(v, `R7-1 ${nested}: Escape 1 -> ${JSON.stringify(one)} | Escape 2 -> ${JSON.stringify(await p.evaluate(() => [...H.log]))}`); await p.close();
    }
    // R7-2: Escape in ContactSelect's Quick Add
    { const p = await go(v, "r7-contact"); await p.click("#opener"); await p.waitForTimeout(500);
      const box = p.getByRole("combobox"); await box.click(); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(200);
      await p.getByRole("button", { name: /quick add contact/i }).click(); await p.waitForTimeout(200);
      await p.getByPlaceholder("First name *").click(); await p.keyboard.type("Kez"); await p.keyboard.press("Escape"); await p.waitForTimeout(400);
      const r = await p.evaluate(() => ({ log: [...H.log], sheetOpen: !!document.querySelector('[role="dialog"]'), quickAdd: !!document.querySelector('input[placeholder="First name *"]'), draft: document.querySelector('input[placeholder="Draft"]')?.value }));
      console.log(v, `R7-2 Escape in Quick Add: ${JSON.stringify(r)}`); await p.close(); }
    // R7-4: the app's Escape shortcut on a detail route, with a confirm open over the sheet
    { const p = await go(v, "r7-ui", "/app/expenses/exp_1"); await p.click("#opener"); await p.waitForTimeout(600);
      await p.keyboard.press("Escape"); await p.waitForTimeout(400);
      const r1 = await p.evaluate(() => ({ log: [...H.log], pushes: [...H.pushes] }));
      await p.keyboard.press("Escape"); await p.waitForTimeout(500);
      const r2 = await p.evaluate(() => ({ log: [...H.log], pushes: [...H.pushes] }));
      await p.keyboard.press("Escape"); await p.waitForTimeout(400);
      console.log(v, `R7-4 on /app/expenses/exp_1: Escape 1 -> ${JSON.stringify(r1)} | 2 -> ${JSON.stringify(r2)} | 3 (nothing open) -> ${JSON.stringify(await p.evaluate(() => [...H.pushes]))}`); await p.close(); }
    // R7-3 finance loading, R7-5 finance a11y and focus
    { const p = await go(v, "r7-finance"); await p.focus("#opener"); await p.keyboard.press("Enter"); await p.waitForTimeout(600);
      const a = await p.evaluate(() => { const d = document.querySelector('[aria-labelledby][role="dialog"]:not([aria-labelledby^="sidesheet"])'); return d ? { modal: d.getAttribute("aria-modal"), label: document.getElementById(d.getAttribute("aria-labelledby"))?.textContent, desc: document.getElementById(d.getAttribute("aria-describedby"))?.textContent, focusIn: d.contains(document.activeElement), focus: document.activeElement?.textContent } : null; });
      await p.evaluate(() => H.r7({ busy: true })); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
      const busyLog = await p.evaluate(() => [...H.log]);
      await p.evaluate(() => H.r7({ busy: false })); await p.keyboard.press("Escape"); await p.waitForTimeout(700);
      console.log(v, `R7-5 finance dialog: ${JSON.stringify(a)} | R7-3 Escape while loading -> ${JSON.stringify(busyLog)} | after loading, Escape -> ${JSON.stringify(await p.evaluate(() => [...H.log]))}, focus now ${await p.evaluate(() => document.activeElement?.getAttribute("placeholder") || document.activeElement?.id || document.activeElement?.getAttribute("role") || document.activeElement?.tagName)}`); await p.close(); }
  }
  await b.close();
})();
