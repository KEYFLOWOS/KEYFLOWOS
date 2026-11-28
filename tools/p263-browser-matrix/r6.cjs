const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
const desc = () => { const a = document.activeElement; return a ? (a.getAttribute("placeholder") || a.getAttribute("role") || a.id || a.tagName) : null; };
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    const go = async (mode, w = 1200) => { const p = await b.newPage({ viewport: { width: w, height: 800 } }); await p.goto(`${BASE}/${v}.html?mode=${mode}`); await p.waitForTimeout(500); return p; };
    // R6-1 at 400 px
    for (const m of ["pm", "pme"]) {
      const p = await go(m, 400); await p.focus("#opener"); await p.evaluate(() => H.setOpen(true)); await p.waitForTimeout(700);
      console.log(v, `R6-1 ${m} at 400px: phone=${await p.evaluate(() => !!document.querySelector('[role="dialog"].rounded-t-2xl'))} focus=${await p.evaluate(desc)}`); await p.close();
    }
    // R6-2 closeDisabled: field focused, click the overlay, then flip
    { const p = await go("cd"); await p.getByPlaceholder("To").click(); const f0 = await p.evaluate(() => H.reactFocuses);
      await p.mouse.click(60, 400); await p.waitForTimeout(100); const afterClick = await p.evaluate(desc);
      await p.setViewportSize({ width: 400, height: 800 }); await p.waitForTimeout(400);
      console.log(v, `R6-2 closeDisabled overlay click: focus after click=${afterClick}, after flip=${await p.evaluate(desc)}, extra focus events=${(await p.evaluate(() => H.reactFocuses)) - f0}`); await p.close(); }
    // R6-3 child moves focus to B in the flip commit
    { const p = await go("move"); await p.getByPlaceholder("A").click(); await p.setViewportSize({ width: 400, height: 800 }); await p.waitForTimeout(400);
      console.log(v, `R6-3 mover: focus=${await p.evaluate(desc)} counts=${JSON.stringify(await p.evaluate(() => ({ aNative: H.aNativeBlurs, aReact: H.aReactBlurs, bFocus: H.bFocuses })))}`); await p.close(); }
    // R6-4 opener removed
    { const p = await go("noop"); await p.focus("#opener"); await p.evaluate(() => H.setOpen(true)); await p.waitForTimeout(500); await p.getByPlaceholder("Field").click();
      await p.evaluate(() => H.setShowOpener(false)); await p.evaluate(() => H.setOpen(false)); await p.waitForTimeout(30);
      const r = await p.evaluate(() => { const d = document.querySelector('[role="dialog"]'); return { exiting: !!d, focusInside: !!d && d.contains(document.activeElement), focus: document.activeElement?.tagName }; });
      await p.keyboard.type("zz"); const typed = await p.evaluate(() => document.querySelector('input[placeholder="Field"]')?.value ?? "(gone)");
      console.log(v, `R6-4 opener removed, right after close: ${JSON.stringify(r)}; typed into the exiting field: ${JSON.stringify(typed)}`); await p.close(); }
    // R6-5 Escape in a handled layer, and ContactSelect's list
    { const p = await go("esc6"); await p.getByPlaceholder("Combo").click(); await p.keyboard.press("Escape"); await p.waitForTimeout(100);
      const a = await p.evaluate(() => [...H.log]);
      if (!(await p.locator('[role="combobox"]').count())) { console.log(v, `R6-5 combo Escape -> ${JSON.stringify(a)}; the sheet closed (no combobox left)`); await p.close(); continue; }
      const box = p.getByRole("combobox"); await box.click(); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(200);
      const exp = await box.getAttribute("aria-expanded"); await p.keyboard.press("Escape"); await p.waitForTimeout(150);
      const after = { expanded: await box.getAttribute("aria-expanded").catch(() => "(gone)"), log: await p.evaluate(() => [...H.log]) };
      await p.keyboard.press("Escape"); await p.waitForTimeout(150);
      console.log(v, `R6-5 combo Escape -> ${JSON.stringify(a)} | list open=${exp}, Escape -> ${JSON.stringify(after)} | next Escape -> ${JSON.stringify(await p.evaluate(() => [...H.log]))}`); await p.close(); }
  }
  await b.close();
})();
