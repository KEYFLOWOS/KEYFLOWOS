/**
 * FU-KEY-PTT-SPACE-SWALLOWED (board P398): spaceBelongsToControl, the check push-to-talk makes before it takes a Space.
 * The handler itself is exercised through KeyAgent in key-agent-ptt-space.test.tsx; this pins the list and its edges.
 */
import { describe, it, expect } from "vitest";
import * as target from "../space-key-target";
import { SPACE_KEY_OWNERS, spaceBelongsToControl } from "../space-key-target";

function el(html: string): Element {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host.querySelector("[data-t]") ?? host.firstElementChild!;
}

describe("FU-KEY-PTT-SPACE-SWALLOWED: who a Space belongs to", () => {
  it("SK-01: the list is exactly these (a role taken off it gives Space back to push-to-talk on that control)", () => {
    expect([...SPACE_KEY_OWNERS]).toEqual([
      "button", "a[href]", "summary", "input", "textarea", "select", "audio[controls]", "video[controls]",
      "[contenteditable]:not([contenteditable='false'])",
      "[role='button']", "[role='link']", "[role='tab']", "[role='switch']", "[role='checkbox']", "[role='radio']",
      "[role='menuitem']", "[role='menuitemcheckbox']", "[role='menuitemradio']", "[role='option']", "[role='combobox']",
      "[role='slider']", "[role='spinbutton']", "[role='treeitem']", "[role='textbox']", "[role='searchbox']",
    ]);
  });

  it.each([
    ["a button", `<button data-t>Save</button>`],
    ["a disabled button", `<button data-t disabled>Save</button>`],
    ["a link", `<a data-t href="/x">x</a>`],
    ["a summary", `<details><summary data-t>More</summary></details>`],
    ["an input", `<input data-t />`],
    ["a checkbox input", `<input data-t type="checkbox" />`],
    ["a textarea", `<textarea data-t></textarea>`],
    ["a select", `<select data-t><option>1</option></select>`],
    ["an option of a select", `<select><option data-t>1</option></select>`],
    ["an audio player", `<audio data-t controls></audio>`],
    ["a video player", `<video data-t controls></video>`],
    ["an editable box", `<div data-t contenteditable="true">x</div>`],
    ["an editable box written bare", `<div data-t contenteditable>x</div>`],
    ["a plaintext-only editable box", `<div data-t contenteditable="plaintext-only">x</div>`],
    ["text inside an editable box", `<div contenteditable="true"><p><b data-t>x</b></p></div>`],
    ["an icon inside a button", `<button><svg data-t></svg></button>`],
    ["a span deep inside a link", `<a href="/x"><span><em data-t>x</em></span></a>`],
    ["something inside a role=button", `<div role="button" tabindex="0"><span data-t>x</span></div>`],
    ...["button", "link", "tab", "switch", "checkbox", "radio", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "combobox", "slider", "spinbutton", "treeitem", "textbox", "searchbox"]
      .map((role) => [`role=${role}`, `<div data-t role="${role}" tabindex="0">x</div>`]),
  ])("SK-02: %s takes Space", (_name, html) => {
    expect(spaceBelongsToControl(el(html))).toBe(true);
  });

  it.each([
    ["a plain box", `<div data-t>x</div>`],
    ["a paragraph", `<p data-t>x</p>`],
    ["a heading", `<h1 data-t>x</h1>`],
    ["an anchor with no href (not a link)", `<a data-t>x</a>`],
    ["a video with no controls", `<video data-t></video>`],
    ["a box marked not editable", `<div data-t contenteditable="false">x</div>`],
    ["a focusable box with no role", `<div data-t tabindex="0">x</div>`],
    ["a table row (it handles its own keys and cancels them itself)", `<table><tbody><tr data-t role="row" tabindex="0"><td>x</td></tr></tbody></table>`],
    ["a dialog's body", `<div role="dialog"><p data-t>x</p></div>`],
    ["a tab panel's text (the panel is not the tab)", `<div role="tabpanel"><p data-t>x</p></div>`],
    ["a label", `<label data-t>x</label>`],
  ])("SK-03 control: %s does not (push-to-talk may start there)", (_name, html) => {
    expect(spaceBelongsToControl(el(html))).toBe(false);
  });

  it("SK-04: the page itself, the document, the window and nothing at all do not", () => {
    expect(spaceBelongsToControl(document.body)).toBe(false);
    expect(spaceBelongsToControl(document.documentElement)).toBe(false);
    expect(spaceBelongsToControl(document)).toBe(false);
    expect(spaceBelongsToControl(window)).toBe(false);
    expect(spaceBelongsToControl(null)).toBe(false);
  });

  // R1: push-to-talk does not start inside a modal dialog. Read through the module, so this fails as an assertion
  // (not an import error) where insideModalDialog does not exist yet.
  const insideModalDialog = (t: EventTarget | null) => (target as unknown as { insideModalDialog?: (t: EventTarget | null) => boolean }).insideModalDialog?.(t);
  it.each([
    ["a modal dialog's own surface", `<div data-t role="dialog" aria-modal="true" tabindex="-1">x</div>`],
    ["text inside a modal dialog", `<div role="dialog" aria-modal="true"><div><p data-t>x</p></div></div>`],
    ["text inside a modal alert dialog", `<div role="alertdialog" aria-modal="true"><p data-t>x</p></div>`],
  ])("SK-06 RED-BEFORE (R1): %s is inside a modal dialog", (_name, html) => {
    expect(insideModalDialog(el(html))).toBe(true);
  });
  it.each([
    ["text in a dialog that is not modal", `<div role="dialog"><p data-t>x</p></div>`],
    ["text in a dialog marked aria-modal=false", `<div role="dialog" aria-modal="false"><p data-t>x</p></div>`],
    ["a plain box", `<div data-t>x</div>`],
  ])("SK-06 control (R1): %s is not", (_name, html) => {
    expect(insideModalDialog(el(html))).toBe(false);
  });
  it("SK-06 (R1): the page, the window and nothing at all are not inside a modal dialog", () => {
    expect(insideModalDialog(document.body)).toBe(false);
    expect(insideModalDialog(window)).toBe(false);
    expect(insideModalDialog(null)).toBe(false);
  });

  it("SK-07 RED-BEFORE (R1): a modal dialog being open is known from anywhere on the page, and not once it is gone", () => {
    const open = () => (target as unknown as { modalDialogOpen?: () => boolean }).modalDialogOpen?.();
    document.body.innerHTML = "";
    expect(open()).toBe(false);
    const dialog = el(`<div data-t role="dialog" aria-modal="true">x</div>`);
    expect(open()).toBe(true);
    dialog.remove();
    expect(open()).toBe(false);
    el(`<div data-t role="dialog" aria-modal="false">x</div>`);
    expect(open(), "aria-modal=false is not modal").toBe(false);
    document.body.innerHTML = "";
  });

  it("SK-05: a box marked not editable inside an editable one is still inside a control", () => {
    expect(spaceBelongsToControl(el(`<div contenteditable="true"><span data-t contenteditable="false">chip</span></div>`))).toBe(true);
  });
});
