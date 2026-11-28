const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
(async () => {
  const b = await chromium.launch();
  for (const v of (process.env.VARIANTS || "head").split(",")) {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await p.goto(`${BASE}/${v}.html?mode=compose`); await p.waitForTimeout(600);
    await p.getByPlaceholder("To").click(); await p.waitForTimeout(50);
    const st = () => p.evaluate(() => ({ nb: H.nativeBlurs, nf: H.nativeFocuses, rb: H.reactBlurs, rf: H.reactFocuses, list: !!document.querySelector('[aria-label="Contacts"]'), active: document.activeElement?.getAttribute("placeholder") ?? document.activeElement?.tagName }));
    console.log(v, "after focus", JSON.stringify(await st()));
    await p.setViewportSize({ width: 400, height: 800 }); await p.waitForTimeout(300);
    console.log(v, "after flip to phone", JSON.stringify(await st()));
    await p.setViewportSize({ width: 1200, height: 800 }); await p.waitForTimeout(300);
    console.log(v, "after flip back", JSON.stringify(await st()));
    await p.close();
  }
  await b.close();
})();
