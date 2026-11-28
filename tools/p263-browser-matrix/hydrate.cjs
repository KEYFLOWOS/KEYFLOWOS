const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.HV || "head").split(",")) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    const errs = [];
    p.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 200)));
    p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(m.type() + ": " + m.text().slice(0, 200)); });
    await p.goto(`${BASE}/${v}h.html?mode=hydrate`); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => ({
      recoverable: window.H?.recoverable,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      fieldInDialog: !!document.querySelector('[role="dialog"] input[placeholder="SSR field"]'),
      probeConnectedAtLayoutEffect: globalThis.__ssrProbe,
    }));
    if (r.fieldInDialog) { await p.getByPlaceholder("SSR field").fill("typed after hydrate"); }
    const typed = r.fieldInDialog ? await p.getByPlaceholder("SSR field").inputValue() : null;
    await p.setViewportSize({ width: 400, height: 800 }); await p.waitForTimeout(700);
    const afterFlip = await p.evaluate(() => document.querySelector('input[placeholder="SSR field"]')?.value ?? null);
    console.log(v, "hydrateRoot of a sheet rendered open on the server:", JSON.stringify({ ...r, typed, afterFlip, errors: errs.length, firstErrors: errs.slice(0, 3) }));
    await p.close();
  }
  await b.close();
})();
