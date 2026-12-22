import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { test, expect } from "@playwright/test";

/**
 * V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03; docs/reconstruction/rnd/RND-SETTINGS-ROOT-SCROLL.md, section 5.1 step 6):
 * the shell root never scrolls, and the page scrolls in data-scroll-root, which is also the containing block for page
 * content.
 *
 * At the base, Settings > Business profile held an always-present, empty `<p role="status" class="sr-only">`. No
 * ancestor inside the scroll root was positioned, so it was laid out against the shell (`flex h-full relative`), outside
 * the scroll root, and grew the shell root's scrollable area (1495px on a 900px screen). The shell root is
 * `overflow-hidden`, which stops the wheel but not a script: a `scrollIntoView({ block: "center" })`, the app's own
 * scroll to a refused save among them, slid the whole shell up.
 *
 * This case measures the real classes with the real stylesheet, in every CI run (the mocked job), with no API server
 * and no tenant:
 *   - the classes of the shell root, of every element between it and the scroll root, and of the scroll root are read
 *     from app/app/layout.tsx (parsed as TSX, so neither a comment nor an attribute's place can mislead the read);
 *   - one page of the build is loaded, every request off the web server's origin aborted (the mocked API host among
 *     them), and the hrefs of its stylesheets are read;
 *   - a fresh document with only those stylesheets and no app script holds a minimal shell built from those classes:
 *     a header, the scroll root, a tall page, the empty sr-only status line below the fold, and a button further down.
 *     It is a real navigation to a path on the web server's origin that page.route answers with that document (a new
 *     page, so nothing of the app's script survives into it; a document set on about:blank cannot load the build's
 *     stylesheets, which Chromium refuses there, and one set over the app's page would share the app's live script);
 *   - the button is scrolled into the middle of the screen.
 * Then the shell root has not scrolled (fixed by either the scroll root's `relative` or the shell root's
 * `overflow-clip`) and has no overflow to scroll (fixed by the scroll root's `relative` only). Tagged @harness, as the
 * other checks that need no server are.
 */

const LAYOUT = resolve(__dirname, "../src/app/app/layout.tsx");

type Wrapper = { tag: string; classes: string[] };

function attr(el: ts.JsxOpeningLikeElement, name: string): string | null {
  for (const p of el.attributes.properties) {
    if (!ts.isJsxAttribute(p) || p.name.getText() !== name || !p.initializer) continue;
    return ts.isStringLiteral(p.initializer) ? p.initializer.text : null;
  }
  return null;
}

const openingOf = (node: ts.Node): ts.JsxOpeningLikeElement | null =>
  ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;

/**
 * The chain from the shell root (the first element after <MobileGestureProvider> whose classes hold h-dvh and
 * overflow-hidden) down to the scroll root (data-scroll-root="app"), each element's tag and classes, read from the
 * layout's syntax tree.
 */
function shellChain(): Wrapper[] | null {
  const file = ts.createSourceFile(LAYOUT, readFileSync(LAYOUT, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const find = (node: ts.Node): ts.Node | undefined => {
    const open = openingOf(node);
    if (open && attr(open, "data-scroll-root") === "app") return node;
    return ts.forEachChild(node, find);
  };
  const scrollRoot = find(file);
  if (!scrollRoot) return null;
  const chain: Wrapper[] = [];
  for (let n: ts.Node | undefined = scrollRoot; n; n = n.parent) {
    const open = openingOf(n);
    if (!open) continue;
    const tag = open.tagName.getText();
    if (tag === "MobileGestureProvider") return null; // passed it without meeting the shell root
    const classes = (attr(open, "className") ?? "").split(/\s+/).filter(Boolean);
    chain.unshift({ tag, classes });
    if (classes.includes("h-dvh") && classes.includes("overflow-hidden")) {
      // The shell root must sit inside <MobileGestureProvider>, as the app's returned tree does.
      for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
        const o = openingOf(p);
        if (o && o.tagName.getText() === "MobileGestureProvider") return chain;
      }
      return null;
    }
  }
  return null;
}

test.describe("the app shell's root never scrolls (V1-FU-WEB-SHELL-ROOT-SCROLL)", { tag: "@harness" }, () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("an empty sr-only status line below the fold does not let scrollIntoView move the shell root", async ({ page, baseURL }) => {
    const chain = shellChain();
    expect(chain, "the shell root, the elements between, and the scroll root, read from app/app/layout.tsx").not.toBeNull();
    const shell = chain![0];
    const scroll = chain![chain!.length - 1];
    expect(shell.classes).toEqual(expect.arrayContaining(["h-dvh", "overflow-hidden"]));
    expect(scroll.classes).toContain("overflow-y-auto");
    // Every element of the chain is a plain HTML element (a component in between could not be rebuilt here).
    expect(chain!.map((w) => w.tag).filter((t) => !/^[a-z]+$/.test(t)), "components between the shell root and the scroll root").toEqual([]);

    // The build's stylesheets, from one page of it, with nothing leaving the web server's origin. The synthetic
    // document is served at SHELL_PATH, on that origin, once it is built.
    const origin = new URL(baseURL!).origin;
    const SHELL_PATH = "/__shell-root-scroll__";
    let shellDocument = "";
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === SHELL_PATH) return route.fulfill({ status: 200, contentType: "text/html", body: shellDocument });
      return route.continue();
    });
    // "load": its stylesheets have arrived (leaving the page sooner aborts them, and the synthetic page can then
    // come up unstyled).
    await page.goto("/offline", { waitUntil: "load" });
    const sheets = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href));
    expect(sheets.length, "the page links the build's stylesheets").toBeGreaterThan(0);

    // A fresh document: those stylesheets, the shell built from the layout's classes, and no app script.
    const open = (w: Wrapper, attrs = "") => `<${w.tag}${attrs} class="${w.classes.join(" ")}">`;
    const between = chain!.slice(1, -1);
    const header = `<header style="height:80px;flex-shrink:0">Header</header>`;
    shellDocument = `<!doctype html><html><head>${sheets.map((h) => `<link rel="stylesheet" href="${h}">`).join("")}</head>
      <body style="margin:0">
        ${open(shell)}${between.map((w) => open(w) + (w.tag === "main" ? header : "")).join("")}
          ${open(scroll, ' data-scroll-root="app"')}
            <div class="min-h-full">
              <div style="height:1400px">The page</div>
              <div class="space-y-4 p-1"><p role="status" data-testid="status" class="sr-only"></p></div>
              <div style="height:600px"></div>
              <button type="button">Save Business Info</button>
              <div style="height:600px"></div>
            </div>
          </${scroll.tag}>
        ${[...between].reverse().map((w) => `</${w.tag}>`).join("")}</${shell.tag}>
      </body></html>`;
    await page.goto(SHELL_PATH);
    expect(await page.evaluate(() => document.scripts.length), "the synthetic document holds no script").toBe(0);
    expect(
      await page.evaluate(() => Array.from(document.styleSheets).filter((sheet) => sheet.cssRules.length > 0).length),
      "every stylesheet of the build is loaded in the synthetic document",
    ).toBe(sheets.length);

    const shellRoot = page.locator("body > div").first();
    const measure = () =>
      shellRoot.evaluate((root) => {
        const scroller = root.querySelector<HTMLElement>('[data-scroll-root="app"]')!;
        return {
          overflowY: getComputedStyle(root).overflowY,
          supportsClip: typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("overflow", "clip"),
          clientHeight: root.clientHeight,
          scrollHeight: root.scrollHeight,
          scrollTop: root.scrollTop,
          scrollerTop: scroller.scrollTop,
          statusPosition: getComputedStyle(root.querySelector('[data-testid="status"]')!).position,
        };
      });

    // Preconditions: the stylesheet is in force (the shell root clips and is the screen's height) and the status
    // line is absolutely positioned, as at the base.
    const before = await measure();
    if (before.supportsClip) {
      expect(
        before.overflowY,
        `FU-SHELL-ROOT-SCROLL-HARNESS-CLIP: the shell root's computed overflow-y must be clip when supported (got ${before.overflowY})`,
      ).toBe("clip");
    } else {
      expect(before.overflowY, `the shell root's overflow-y fallback (${before.overflowY})`).toBe("hidden");
    }
    expect(before.clientHeight, "the shell root is the screen's height (h-dvh)").toBe(900);
    expect(before.statusPosition, "the sr-only status line is absolutely positioned").toBe("absolute");
    expect(before.scrollTop).toBe(0);

    // The action: the button scrolled to the middle of the screen, as coveringElement and the app's refusal do.
    await page.getByRole("button", { name: "Save Business Info" }).evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
    const after = await measure();
    test.info().annotations.push({ type: "shell root", description: JSON.stringify({ before, after }) });
    expect(after.scrollerTop, "the page scroller moved (the action happened)").toBeGreaterThan(0);

    // Either fix keeps the shell root still; only the scroll root's `relative` takes away the overflow.
    expect.soft(after.scrollTop, "the shell root's scrollTop after scrollIntoView (B or C)").toBe(0);
    expect.soft(after.scrollHeight, "the shell root's scrollHeight, against its clientHeight (B)").toBe(after.clientHeight);
  });
});
