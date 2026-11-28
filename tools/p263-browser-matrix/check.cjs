const BASE = process.env.HARNESS_URL || "http://127.0.0.1:8763";
// P263 R3 review: real Chromium checks of the commerce SideSheet (R3 vs R2, and R3 with mutant M2).
const chromium = require(process.env.PLAYWRIGHT_MODULE || "playwright")[process.env.ENGINE || "chromium"];
const URL = (v, mode) => `${BASE}/${v}.html?mode=${mode}`;
const DESK = { width: 1200, height: 800 };
const PHONE = { width: 400, height: 800 };
const out = [];
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); out.push(s); console.log(s); };

async function flip(p, to) { await p.setViewportSize(to); await p.waitForTimeout(700); }
const layout = (p) => p.evaluate(() => ((document.querySelector('[role="dialog"]')?.getAttribute("class") ?? "").includes("rounded-t-2xl") ? "phone" : "desktop"));
/** The focused element, and whether it is the very node tagged before the flip. */
const focusInfo = (p, tag) => p.evaluate((tag) => {
  const a = document.activeElement;
  return { tag: a?.tagName, role: a?.getAttribute("role"), placeholder: a?.getAttribute("placeholder"), aria: a?.getAttribute("aria-label"), same: !!a && a.getAttribute("data-rv") === tag, start: a?.selectionStart ?? null, end: a?.selectionEnd ?? null, value: a?.value ?? null };
}, tag);

async function t1RawChromium(b) {
  const p = await b.newPage();
  await p.setContent(`<div id="a"><div id="move"><input id="i" value="Printer toner"></div></div><div id="b"></div>`);
  const r = await p.evaluate(() => {
    const i = document.getElementById("i"); const events = [];
    i.addEventListener("blur", () => events.push("blur")); i.addEventListener("focusout", () => events.push("focusout"));
    i.focus(); i.setSelectionRange(3, 3);
    document.getElementById("b").appendChild(document.getElementById("move"));
    const afterMove = { active: document.activeElement?.id || document.activeElement?.tagName, start: i.selectionStart };
    i.focus();
    const afterRefocus = { active: document.activeElement?.id, start: i.selectionStart, end: i.selectionEnd };
    return { events, afterMove, afterRefocus };
  });
  await p.waitForTimeout(50);
  const later = await p.evaluate(() => (window.__ev = undefined, null));
  log("T1 raw Chromium: appendChild of a focused input's ancestor:", r);
  await p.close();
}

async function t2Expense(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "expense")); await p.waitForTimeout(900);
  const desc = p.getByPlaceholder("What was this expense for?");
  await desc.click(); await p.keyboard.type("Printer toner");
  await p.getByPlaceholder("0.00").fill("125.50");
  await desc.click(); await p.keyboard.press("Home"); for (let k = 0; k < 3; k++) await p.keyboard.press("ArrowRight");
  await p.evaluate(() => { document.activeElement.setAttribute("data-rv", "desc"); window.__blur = 0; document.activeElement.addEventListener("blur", () => window.__blur++); });
  const before = await focusInfo(p, "desc");
  await flip(p, PHONE);
  const l1 = await layout(p); const f1 = await focusInfo(p, "desc");
  const amt1 = await p.getByPlaceholder("0.00").inputValue();
  await p.keyboard.type("X");
  const typed = await desc.inputValue();
  await flip(p, DESK);
  const l2 = await layout(p); const f2 = await focusInfo(p, "desc");
  const blur = await p.evaluate(() => window.__blur);
  log(`T2 ${v} expense sheet: before`, before, `| -> ${l1}`, f1, "amount", amt1, "| typed X at the caret ->", typed, `| -> ${l2}`, f2, "| blur events on the field:", blur);
  await p.close();
}

async function t3Contact(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "contact")); await p.waitForTimeout(900);
  const search = p.getByRole("combobox");
  await search.click(); await p.keyboard.type("Ad");
  await p.evaluate(() => document.activeElement.setAttribute("data-rv", "search"));
  const listBefore = await p.locator('[role="listbox"], [role="option"]').count();
  await flip(p, PHONE);
  const f1 = await focusInfo(p, "search");
  const listAfter = await p.locator('[role="listbox"], [role="option"]').count();
  log(`T3 ${v} ContactSelect search: -> ${await layout(p)}`, { value: await p.getByRole("combobox").inputValue(), focus: f1, optionsBefore: listBefore, optionsAfter: listAfter });
  await flip(p, DESK);
  // Quick Add draft
  const qa = p.getByRole("button", { name: /quick add contact/i });
  if (await qa.count()) {
    await qa.first().click();
    await p.getByPlaceholder("First name *").fill("Kezia");
    const ph = p.getByPlaceholder("Phone"); await ph.click(); await p.keyboard.type("+1868777");
    await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft");
    await p.evaluate(() => document.activeElement.setAttribute("data-rv", "phone"));
    await flip(p, PHONE);
    const open = await p.getByPlaceholder("First name *").count();
    log(`T3 ${v} Quick Add draft: -> ${await layout(p)}`, { formOpen: open > 0, first: open ? await p.getByPlaceholder("First name *").inputValue() : null, phone: open ? await p.getByPlaceholder("Phone").inputValue() : null, focus: await focusInfo(p, "phone") });
  } else log(`T3 ${v}: no Quick Add button visible`);
  await p.close();
}

async function t4CloseDisabled(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.click("#opener"); await p.waitForTimeout(700);
  await p.evaluate(() => window.H.setCloseDisabled(true)); await p.waitForTimeout(100);
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const afterEsc = await p.locator('[role="dialog"]').count();
  await p.mouse.click(40, 400); await p.waitForTimeout(200);
  const afterOverlay = await p.locator('[role="dialog"]').count();
  const closeBtn = p.getByRole("button", { name: "Close" });
  const disabled = await closeBtn.isDisabled(); const ariaDisabled = await closeBtn.getAttribute("aria-disabled");
  await closeBtn.click({ force: true }); await p.waitForTimeout(200);
  const afterClose = await p.locator('[role="dialog"]').count();
  await flip(p, PHONE);
  const phoneDisabled = await p.getByRole("button", { name: "Close" }).isDisabled();
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const phoneEsc = await p.locator('[role="dialog"]').count();
  await p.evaluate(() => window.H.setCloseDisabled(false)); await p.waitForTimeout(100);
  await p.keyboard.press("Escape"); await p.waitForTimeout(900);
  const enabledEsc = await p.locator('[role="dialog"]').count();
  log(`T4 ${v} closeDisabled: open after Escape ${afterEsc}, after overlay ${afterOverlay}, Close disabled ${disabled} aria-disabled ${ariaDisabled}, after Close click ${afterClose}; on phone: Close disabled ${phoneDisabled}, open after Escape ${phoneEsc}; cleared: open after Escape ${enabledEsc}`);
  await p.close();
}

async function t5Animation(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.click("#opener");
  const t0 = await p.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).transform);
  await p.waitForTimeout(900);
  const t1 = await p.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).transform);
  const initialFocus = await p.evaluate(() => document.activeElement?.getAttribute("role"));
  const contentInPanel = await p.evaluate(() => document.querySelector('[role="dialog"]').contains(document.querySelector('input[placeholder="Name"]')));
  await p.keyboard.press("Escape");
  await p.waitForTimeout(60);
  const during = await p.evaluate(() => ({ dialog: !!document.querySelector('[role="dialog"]'), childInDialog: !!document.querySelector('[role="dialog"] input[placeholder="Name"]') }));
  await p.waitForTimeout(1200);
  const after = await p.evaluate(() => ({ dialog: !!document.querySelector('[role="dialog"]'), child: !!document.querySelector('input[placeholder="Name"]'), focus: document.activeElement?.id }));
  log(`T5 ${v} animation/focus: opening transform ${t0} -> ${t1}; initial focus role=${initialFocus}; children inside the panel ${contentInPanel}; 60ms into the exit`, during, "after the exit", after);
  await p.close();
}

async function t6Effects(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.evaluate(() => window.H.setWithAuto(true));
  await p.click("#opener"); await p.waitForTimeout(800);
  const r = await p.evaluate(() => ({ layoutEffectInDoc: window.H.layoutEffect, autoFocusedAtMount: window.H.autoFocused, activeNow: document.activeElement?.getAttribute("placeholder") ?? document.activeElement?.getAttribute("role") }));
  // autoFocus added while open (no panel-focus rAF after it)
  await p.evaluate(() => { window.H.setWithAuto(false); window.H.autoFocused.length = 0; }); await p.waitForTimeout(100);
  await p.evaluate(() => window.H.setWithAuto(true)); await p.waitForTimeout(100);
  const r2 = await p.evaluate(() => ({ autoFocusedWhileOpen: window.H.autoFocused, active: document.activeElement?.getAttribute("placeholder") }));
  log(`T6 ${v} child effects:`, r, r2);
  await p.close();
}

async function t7Leak(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  const count = () => p.evaluate(() => document.getElementsByTagName("*").length);
  const base = await count();
  for (let i = 0; i < 40; i++) { await p.evaluate(() => window.H.setOpen(true)); await p.waitForTimeout(30); await p.evaluate(() => window.H.setOpen(false)); await p.waitForTimeout(30); }
  await p.waitForTimeout(1500);
  const afterCycles = await count();
  const stray = await p.evaluate(() => document.querySelectorAll('input[placeholder="Name"]').length);
  // unmount while open
  await p.evaluate(() => window.H.setOpen(true)); await p.waitForTimeout(600);
  await p.evaluate(() => window.H.setMounted(false)); await p.waitForTimeout(800);
  const afterUnmount = await p.evaluate(() => ({ nodes: document.getElementsByTagName("*").length, strayInputs: document.querySelectorAll("input,textarea").length, bodyChildren: document.body.children.length }));
  // CDP: detached DOM nodes count
  let dom = "(no CDP in this engine)";
  if ((process.env.ENGINE || "chromium") === "chromium") {
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("HeapProfiler.enable"); await cdp.send("HeapProfiler.collectGarbage");
    dom = await cdp.send("Memory.getDOMCounters").catch(() => null);
  }
  log(`T7 ${v} leak: elements ${base} -> ${afterCycles} after 40 open/close cycles, stray Name inputs ${stray}; after unmount while open`, afterUnmount, "DOM counters after GC", dom);
  await p.close();
}

async function t8Two(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.evaluate(() => { window.H.setOpen(true); window.H.setOpen2(true); }); await p.waitForTimeout(800);
  await p.getByPlaceholder("Name").fill("first sheet");
  const second = p.getByPlaceholder("Second field");
  await second.click({ force: true }); await p.keyboard.type("second sheet");
  await p.evaluate(() => document.activeElement.setAttribute("data-rv", "second"));
  await flip(p, PHONE);
  const r = { dialogs: await p.locator('[role="dialog"]').count(), first: await p.getByPlaceholder("Name").inputValue(), second: await second.inputValue(), focus: await focusInfo(p, "second") };
  await p.keyboard.press("Escape"); await p.waitForTimeout(900);
  const afterEsc = await p.locator('[role="dialog"]').count();
  log(`T8 ${v} two sheets: after a flip`, r, "| dialogs open after one Escape:", afterEsc);
  await p.close();
}

async function t9Bubble(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.evaluate(() => window.H.setOpen(true)); await p.waitForTimeout(800);
  await p.getByRole("button", { name: "Inside button" }).click();
  await p.getByPlaceholder("Name").click();
  const clicks = await p.evaluate(() => window.H.ancestorClicks);
  log(`T9 ${v} a click inside the sheet's children reaches an onClick on an ancestor of <SideSheet>: ${clicks} of 2 clicks`);
  await p.close();
  // the expense sheet, inside a clickable ancestor
  const q = await b.newPage({ viewport: DESK });
  await q.goto(URL(v, "expense")); await q.waitForTimeout(900);
  await q.getByPlaceholder("What was this expense for?").click();
  await q.getByPlaceholder("Vendor name").click();
  log(`T9 ${v} expense sheet: field clicks reaching an ancestor onClick: ${await q.evaluate(() => window.H.ancestorClicks)} of 2`);
  await q.close();
}

async function t10ShellFocus(b, v) {
  const p = await b.newPage({ viewport: DESK });
  await p.goto(URL(v, "basic")); await p.waitForTimeout(500);
  await p.evaluate(() => window.H.setOpen(true)); await p.waitForTimeout(800);
  await p.getByRole("button", { name: "Close" }).focus();
  await flip(p, PHONE);
  const a = await focusInfo(p, "x");
  await p.getByRole("button", { name: "Save basic" }).focus();
  await flip(p, DESK);
  const c = await focusInfo(p, "x");
  log(`T10 ${v} shell focus: Close focused -> after flip`, { tag: a.tag, aria: a.aria }, "| footer Save focused -> after flip", { tag: c.tag, text: await p.evaluate(() => document.activeElement?.textContent) });
  await p.close();
}

(async () => {
  const b = await chromium.launch();
  const vs = (process.env.VARIANTS || "head").split(",");
  for (const v of vs) await t2Expense(b, v);
  for (const v of vs.filter((x) => x !== "r3m2")) {
    await t3Contact(b, v);
    await t4CloseDisabled(b, v);
    await t5Animation(b, v);
    await t6Effects(b, v);
    await t7Leak(b, v);
    await t8Two(b, v);
    await t9Bubble(b, v);
    await t10ShellFocus(b, v);
  }
  await b.close();
  require("fs").writeFileSync((process.env.OUT || __dirname) + "/check-" + (process.env.ENGINE || "chromium") + "-" + (process.env.VARIANTS || "base") + ".out", out.join("\n") + "\n");
})();
