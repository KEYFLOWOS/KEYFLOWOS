const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.ENGINE || "chromium";
(async () => {
  const b = await pw[engine].launch();
  const go = async (v, mode, path = "/app/harness") => { const p = await b.newPage({ viewport: { width: 1200, height: 900 } }); await p.goto(`${BASE}/${v}.html?mode=${mode}&path=${encodeURIComponent(path)}`); await p.waitForTimeout(500); return p; };
  const who = (p) => p.evaluate(() => { const a = document.activeElement; return a === document.body ? "BODY" : (a?.getAttribute("role") || a?.tagName) + (a?.textContent ? `:${a.textContent.slice(0, 20)}` : ""); });
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    // A6: a sheet and a dialog opened in one commit
    for (const d of ["ui", "fin"]) {
      const p = await go(v, `r8-a6${d}`); await p.click("#opener"); await p.waitForTimeout(700);
      console.log(engine, v, `A6 ${d}: focus after the sheet's open frame -> ${await who(p)}`); await p.close();
    }
    // F5: Confirm pressed puts the dialog in flight; Cancel focused when it goes in flight
    for (const d of ["ui", "fin"]) {
      const p = await go(v, `r8-f5${d}`); await p.click("#opener"); await p.waitForTimeout(500);
      await p.getByRole("button", { name: "Confirm" }).click(); await p.waitForTimeout(300);
      const a = await who(p);
      await p.evaluate(() => H.r8({ busy: false })); await p.waitForTimeout(100);
      await p.getByRole("button", { name: "Cancel" }).focus(); await p.evaluate(() => H.r8({ busy: true })); await p.waitForTimeout(300);
      console.log(engine, v, `F5 ${d}: after Confirm (in flight) focus -> ${a} | Cancel focused, then in flight -> ${await who(p)}`); await p.close();
    }
    // F7: clicks on finance's dialog while it animates out
    { const p = await go(v, "r8-f7"); await p.click("#opener"); await p.waitForTimeout(600);
      const c = await p.getByRole("button", { name: "Cancel" }).boundingBox(); const k = await p.getByRole("button", { name: "Confirm" }).boundingBox();
      await p.evaluate(() => { H.overlay = document.querySelector('[role="dialog"]').parentElement; H.close(); });
      await p.evaluate(() => H.overlay.click()); // the backdrop (no stylesheet here: it has no area of its own), an untrusted click
      await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.mouse.click(k.x + k.width / 2, k.y + k.height / 2);
      const still = await p.evaluate(() => !!document.querySelector('[role="dialog"]'));
      await p.waitForTimeout(600);
      console.log(engine, v, `F7: dialog present during the clicks ${still}; log after closing -> ${JSON.stringify(await p.evaluate(() => [...H.log]))}`); await p.close(); }
    // F8: kf:escape (the back gesture) with a confirm open, in flight, and with nothing open
    for (const d of ["ui", "fin"]) {
      const p = await go(v, `r8-f8${d === "fin" ? "fin" : ""}`, "/app/expenses/exp_1"); await p.click("#opener"); await p.waitForTimeout(600);
      await p.evaluate(() => H.r8({ busy: true })); await p.evaluate(() => H.back()); await p.waitForTimeout(400);
      const held = await p.evaluate(() => ({ log: [...H.log], pushes: [...H.pushes], open: !!document.querySelector('[role="dialog"]') }));
      await p.evaluate(() => H.r8({ busy: false })); await p.evaluate(() => H.back()); await p.waitForTimeout(600);
      const one = await p.evaluate(() => ({ log: [...H.log], pushes: [...H.pushes], open: !!document.querySelector('[role="dialog"]') }));
      await p.evaluate(() => H.back()); await p.waitForTimeout(300);
      console.log(engine, v, `F8 ${d}: back in flight -> ${JSON.stringify(held)} | back -> ${JSON.stringify(one)} | back, nothing open -> ${JSON.stringify(await p.evaluate(() => [...H.pushes]))}`); await p.close();
    }
    // IME: Escape during a composition in a sheet's field (Chromium only: CDP Input.imeSetComposition)
    if (engine === "chromium") {
      const p = await go(v, "r8-ime"); await p.waitForTimeout(300);
      await p.evaluate(() => { H.keys = []; document.addEventListener("keydown", (e) => H.keys.push({ key: e.key, isComposing: e.isComposing, keyCode: e.keyCode }), true); });
      await p.getByPlaceholder("Body").click();
      const s = await p.context().newCDPSession(p);
      await s.send("Input.imeSetComposition", { text: "ka", selectionStart: 2, selectionEnd: 2 });
      await p.keyboard.press("Escape"); await p.waitForTimeout(300);
      const r = await p.evaluate(() => ({ keys: [...H.keys], log: [...H.log] }));
      console.log(engine, v, `IME: Escape during a composition -> ${JSON.stringify(r)}`); await p.close();
    }
  }
  await b.close();
})();
