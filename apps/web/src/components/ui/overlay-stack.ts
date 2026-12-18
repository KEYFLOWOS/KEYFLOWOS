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
 *
 * R8 (F9): "opened last" is the order the layers' effects ran in. Layers opened in one commit that are not nested in
 * each other are ordered by React's effect order: the one later in the JSX is opened after, so it is on top.
 */
type Layer = { opened: number; close: () => void; stopPropagation: () => boolean };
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

/**
 * P307: Whether `el` is the topmost modal layer (for Tab focus trapping).
 * Yields to any sibling layer opened after `el` and to any nested modal dialog
 * (`role="dialog"`, `role="alertdialog"`, or `aria-modal="true"`), while NOT
 * yielding to a non-modal nested dropdown (such as ContactSelect's listbox).
 */
export function isTopmostModalLayer(el: HTMLElement | null): boolean {
  const mine = el ? layers.get(el)?.opened : undefined;
  if (!el || mine === undefined) return false;
  for (const [other, { opened }] of layers) {
    if (other === el || other.contains(el)) continue;
    if (el.contains(other)) {
      const isModal =
        other.getAttribute("aria-modal") === "true" ||
        other.getAttribute("role") === "dialog" ||
        other.getAttribute("role") === "alertdialog" ||
        other.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]') !== null;
      if (isModal) return false;
      continue;
    }
    if (opened > mine) return false;
  }
  return true;
}

/**
 * R8 (A2, F1): an Escape that ends an IME composition (isComposing; keyCode 229 where a browser reports the composition
 * only so) belongs to the composition: no layer, and not the app's Escape shortcut, takes it.
 */
export function isComposingKey(e: { isComposing?: boolean; keyCode?: number }): boolean {
  return e.isComposing === true || e.keyCode === 229;
}

/**
 * R8 (A6): whether focus is in an open layer above `el` (a layer nested in it, or one opened after it that is not around
 * it). A sheet's open frame leaves such focus where it is.
 */
export function focusIsInLayerAbove(el: HTMLElement | null): boolean {
  const mine = el ? layers.get(el)?.opened : undefined;
  const active = document.activeElement;
  if (!el || mine === undefined || !active) return false;
  for (const [other, { opened }] of layers) {
    if (other === el || !other.contains(active) || other.contains(el)) continue;
    if (el.contains(other) || opened > mine) return true;
  }
  return false;
}

/**
 * R8 (F8): the topmost layer takes a "close what is on top" request that is not a key (kf:escape, which the mobile back
 * gesture sends): its close runs (a layer whose action is in flight does nothing with it). Returns whether a layer was
 * open; with none, the request is the page's.
 */
export function closeTopmostLayer(): boolean {
  for (const [el, layer] of layers) {
    if (!isTopmostLayer(el)) continue;
    layer.close();
    return true;
  }
  return false;
}

/** Whether any layer is open. */
export function hasOpenLayers(): boolean {
  return layers.size > 0;
}

/**
 * The one Escape listener. An Escape that a layer's own content already handled (it prevented the default, as Radix's
 * layers and ContactSelect's search field do) is left alone; otherwise the topmost layer has it, and it is marked
 * handled (preventDefault) whether or not that layer closes now (a save in flight, closeDisabled).
 */
const handledEvents = new WeakSet<Event>();

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isModalElement(el: HTMLElement): boolean {
  return (
    el.getAttribute("aria-modal") === "true" ||
    el.getAttribute("role") === "dialog" ||
    el.getAttribute("role") === "alertdialog" ||
    el.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]') !== null
  );
}

function trapTabInModal(e: KeyboardEvent): void {
  for (const [el] of layers) {
    if (!isTopmostModalLayer(el) || !isModalElement(el)) continue;
    const focusables = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (node) => !node.hasAttribute("disabled") && node.getAttribute("aria-hidden") !== "true",
    );
    if (focusables.length === 0) {
      e.preventDefault();
      el.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (!active || !el.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
      return;
    }
    if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
      return;
    }
    return;
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (handledEvents.has(e)) return;
  if (e.key !== "Escape" || isComposingKey(e) || e.defaultPrevented) return;
  for (const [el, layer] of layers) {
    if (!isTopmostLayer(el)) continue;
    handledEvents.add(e);
    e.preventDefault();
    if (layer.stopPropagation()) e.stopPropagation();
    layer.close();
    return;
  }
}

/**
 * Global Tab focus trap fallback registered on `window` (bubble phase) so any
 * dialog with its own element- or document-level focus trap (e.g. Commerce
 * SideSheet's P307 trap) runs first and sets `e.defaultPrevented`, while all
 * other `useOverlayLayer` modals automatically receive Tab / Shift+Tab wrap.
 */
function onWindowTabKeyDown(e: KeyboardEvent) {
  if (e.key !== "Tab" || e.defaultPrevented || handledEvents.has(e)) return;
  handledEvents.add(e);
  trapTabInModal(e);
}

/**
 * A layer's own onKeyDown for an Escape that ends an IME composition: the stack leaves such an Escape alone (it is the
 * composition's), so a layer that must keep it from the app's window Escape shortcuts stops it here, element-scoped.
 */
export function stopComposingEscape(e: { key: string; nativeEvent: { isComposing?: boolean; keyCode?: number }; stopPropagation: () => void }): void {
  if (e.key === "Escape" && isComposingKey(e.nativeEvent)) e.stopPropagation();
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Registers the element in `ref` as an open layer while `open`. `close` (the latest one passed) runs on an Escape it has
 * as the topmost layer; with none, the layer still takes the Escape and does nothing with it.
 * Passing `{ stopPropagation: true }` also stops Escape from bubbling to window listeners when this layer is topmost
 * (default `false` preserves P263 R8 BP1 propagation with `defaultPrevented = true`).
 */
export function useOverlayLayer(
  open: boolean,
  ref: { current: HTMLElement | null },
  close?: () => void,
  options?: { stopPropagation?: boolean },
): void {
  const closeRef = useRef(close);
  const stopPropagationRef = useRef(Boolean(options?.stopPropagation));
  useIsomorphicLayoutEffect(() => {
    closeRef.current = close;
    stopPropagationRef.current = Boolean(options?.stopPropagation);
  });
  // R8 (F6): the element registered. When the element in `ref` is replaced while the layer is open (a keyed remount),
  // the new element takes the old one's place in the stack, in the same order.
  const registered = useRef<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    registered.current = el;
    layers.set(el, {
      opened: ++openedCount,
      close: () => closeRef.current?.(),
      stopPropagation: () => stopPropagationRef.current,
    });
    if (layers.size === 1) {
      document.addEventListener("keydown", onKeyDown);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keydown", onWindowTabKeyDown);
    }
    return () => {
      const current = registered.current;
      registered.current = null;
      if (current) layers.delete(current);
      if (layers.size === 0) {
        document.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keydown", onWindowTabKeyDown);
      }
    };
  }, [open, ref]);
  useIsomorphicLayoutEffect(() => {
    const was = registered.current;
    const el = ref.current;
    if (!open || !was || !el || el === was) return;
    const layer = layers.get(was);
    if (!layer) return;
    layers.delete(was);
    layers.set(el, layer);
    registered.current = el;
  });
}

/** A layer that closes on an Escape it has as the topmost layer. */
export function useTopmostEscape(open: boolean, ref: { current: HTMLElement | null }, close: () => void): void {
  useOverlayLayer(open, ref, close);
}
