const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
const pw = require(process.env.PLAYWRIGHT_MODULE || "playwright");
(async () => {
  for (const engine of (process.env.ENGINES || process.env.ENGINE || "chromium").split(",")) {
    const b = await pw[engine].launch();
    for (const v of (process.env.CARET_VARIANTS || "head").split(",")) {
      const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
      await p.goto(`${BASE}/${v}.html?mode=basic`); await p.waitForTimeout(500);
      await p.evaluate(() => H.setOpen(true)); await p.waitForTimeout(700);
      const out = [];
      for (const [field, sel] of [["Name", [2, 7]], ["Notes", [1, 4]], ["Name", [5, 5]]]) {
        const loc = p.getByPlaceholder(field);
        await loc.fill(field === "Notes" ? "line one\nline two" : "Printer toner");
        await loc.focus(); await p.evaluate(({ f, s }) => { const el = document.querySelector(`[placeholder="${f}"]`); el.setSelectionRange(s[0], s[1]); }, { f: field, s: sel });
        await p.setViewportSize({ width: 400, height: 900 }); await p.waitForTimeout(400);
        const a = await p.evaluate((f) => { const el = document.activeElement; return { field: el?.getAttribute("placeholder"), sel: [el?.selectionStart, el?.selectionEnd] }; }, field);
        await p.setViewportSize({ width: 1200, height: 900 }); await p.waitForTimeout(400);
        const c = await p.evaluate(() => { const el = document.activeElement; return { field: el?.getAttribute("placeholder"), sel: [el?.selectionStart, el?.selectionEnd] }; });
        out.push(`${field} sel ${JSON.stringify(sel)} -> phone ${a.field} ${JSON.stringify(a.sel)} -> desktop ${c.field} ${JSON.stringify(c.sel)}`);
      }
      console.log(`${engine} ${v}: ${out.join(" | ")}`);
      await p.close();
    }
    await b.close();
  }
})();
