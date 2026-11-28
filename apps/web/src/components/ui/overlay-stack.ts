"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * P263 R6-11, R7: the overlay layers that are open: the commerce SideSheet and QuickSheet, the dialogs that open over
 * them (components/ui ConfirmDialog, finance's ConfirmDialog, the expense page's BillPayDialog), and ContactSelect's
 * open list. Escape belongs to the topmost layer only: a layer nested inside another is above it; otherwise the one
 * opened last is. (Other overlays with an Escape or a dialog role are a board row of their own.)
 *
 * R7-1: one document listener for every layer, which picks the topmost layer once per Escape. With a listener per
 * layer, a nested layer opened in the same commit as its sheet registered first, closed on Escape, and the microtask
 * checkpoint between listeners let React remove it, so the sheet's listener then found itself topmost and closed too.
 */
type Layer = { opened: number; close: () => void };
const layers = new Map<HTMLElement, Layer>();
let openedCount = 0;

/** Whether `el` is an open layer with no open layer above it. */
export function isTopmostLayer(el: HTMLElement | null): boolean {
  const mine = el ? layers.get(el)?.opened : undefined;
  if (!el || mine === undefined) return false;
  for (const [other, { opened }] of layers) {
    if (other === el || other.contains(el)) continue; // el is nested in other: el is above it
    if (el.contains(other) || opened > mine) return false;
  }
  return true;
}

/** Whether any layer is open (R7-4: the app's Escape shortcut leaves the page alone then). */
export function hasOpenLayers(): boolean {
  return layers.size > 0;
}

/**
 * The one Escape listener. An Escape that a layer's own content already handled (it prevented the default, as Radix's
 * layers and ContactSelect's search field do) is left alone; otherwise the topmost layer has it, and it is marked
 * handled (preventDefault) whether or not that layer closes now (a save in flight, closeDisabled).
 */
function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  for (const [el, layer] of layers) {
    if (!isTopmostLayer(el)) continue;
    e.preventDefault();
    layer.close();
    return;
  }
}

/**
 * Registers the element in `ref` as an open layer while `open`. `close` (the latest one passed) runs on an Escape it has
 * as the topmost layer; with none, the layer still takes the Escape and does nothing with it.
 */
export function useOverlayLayer(open: boolean, ref: { current: HTMLElement | null }, close?: () => void): void {
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    layers.set(el, { opened: ++openedCount, close: () => closeRef.current?.() });
    if (layers.size === 1) document.addEventListener("keydown", onKeyDown);
    return () => {
      layers.delete(el);
      if (layers.size === 0) document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, ref]);
}

/** A layer that closes on an Escape it has as the topmost layer. */
export function useTopmostEscape(open: boolean, ref: { current: HTMLElement | null }, close: () => void): void {
  useOverlayLayer(open, ref, close);
}
