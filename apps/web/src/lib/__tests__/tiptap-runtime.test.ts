/**
 * P378a: the rich-text editor (tiptap 2 on ProseMirror; email-editor.tsx and documents' rich-section-editor.tsx)
 * behaves the same after prosemirror-view moves from 1.41.6 to 1.42.3+ (GHSA-c8x8-7fp4-3x9w, XSS in paste handling)
 * and prosemirror-model with it. Nothing else in the web suite mounts the editor.
 *
 *   TT-01  content round-trips (paragraphs, marks, lists, headings)
 *   TT-02  a link is set and read back, and an unsafe protocol is not
 *   TT-03  pasted HTML keeps its text and drops script, event handlers and javascript: links
 *   TT-04  the editor's nodes are prosemirror-model's own (one copy: a second breaks instanceof checks)
 */
import { describe, it, expect, afterEach } from "vitest";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { Node as PMNode, Fragment } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";

// jsdom has no ClipboardEvent; prosemirror-view's pasteHTML builds one to carry the pasted HTML.
if (typeof globalThis.ClipboardEvent === "undefined") {
  class ClipboardEventShim extends Event {
    clipboardData: DataTransfer | null;
    constructor(type: string, init?: EventInit & { clipboardData?: DataTransfer | null }) {
      super(type, init);
      this.clipboardData = init?.clipboardData ?? null;
    }
  }
  (globalThis as { ClipboardEvent?: unknown }).ClipboardEvent = ClipboardEventShim;
}

let editor: Editor | null = null;
const make = (content: string) => {
  editor = new Editor({ element: document.createElement("div"), extensions: [StarterKit, Underline, Link.configure({ openOnClick: false })], content });
  return editor;
};

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe("P378a: the tiptap editor on the patched ProseMirror", () => {
  it("TT-01 content round-trips", () => {
    const html = "<h2>Offer</h2><p>Hello <strong>bold</strong> and <em>italic</em> <u>under</u></p><ul><li><p>one</p></li><li><p>two</p></li></ul>";
    expect(make(html).getHTML()).toBe(html);
  });

  it("TT-02 a link is set and read back; a javascript: link is not", () => {
    const e = make("<p>Book now</p>");
    e.commands.selectAll();
    e.commands.setLink({ href: "https://example.com/book" });
    expect(e.getHTML()).toContain('href="https://example.com/book"');
    e.commands.selectAll();
    e.commands.unsetLink();
    e.commands.setLink({ href: "javascript:alert(1)" });
    expect(e.getHTML()).not.toMatch(/javascript:/i);
  });

  it("TT-03 pasted HTML keeps its text and drops script, handlers and javascript: links", () => {
    const e = make("<p></p>");
    e.view.pasteHTML(
      '<p>Hi <img src="x" onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">click</a> <a href="https://ok.example">ok</a></p>',
    );
    const out = e.getHTML();
    expect(out).toContain("Hi");
    expect(out).toContain("click");
    expect(out).toContain('href="https://ok.example"');
    expect(out).not.toMatch(/onerror|<script|alert\(|javascript:/i);
  });

  it("TT-04 the editor's nodes and state are prosemirror-model's and prosemirror-state's own", () => {
    const e = make("<p>x</p>");
    expect(e.state.doc instanceof PMNode).toBe(true);
    expect(e.state instanceof EditorState).toBe(true);
    expect(e.schema.nodes.paragraph.create(null, Fragment.empty) instanceof PMNode).toBe(true);
    expect(e.view.state.doc.firstChild instanceof PMNode).toBe(true);
  });
});
