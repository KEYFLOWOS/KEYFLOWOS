/**
 * FU-KEY-PTT-SPACE-SWALLOWED (board P398; WCAG 2.1.1): who a Space key press belongs to.
 *
 * Push-to-talk listens for Space on `window`. Space is also how a keyboard presses a button, a link styled as one, a
 * tab, a switch, a checkbox or a menu item, how it types a space in a field, and how it plays a video. A Space on any
 * of those, or on anything inside one, is theirs: push-to-talk must neither start on it nor cancel it (a cancelled
 * keydown stops the browser from activating the control).
 *
 * This is the list of what uses Space. A control added to the app with a role that is not here gets Space taken from
 * it again: add the role here, with its case in key-agent-ptt-space.test.tsx.
 */
export const SPACE_KEY_OWNERS: readonly string[] = [
  // elements
  "button",
  "a[href]",
  "summary",
  "input",
  "textarea",
  "select",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  // ARIA roles a keyboard presses, picks or types in with Space
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='menuitem']",
  "[role='menuitemcheckbox']",
  "[role='menuitemradio']",
  "[role='option']",
  "[role='combobox']",
  "[role='slider']",
  "[role='spinbutton']",
  "[role='treeitem']",
  "[role='textbox']",
  "[role='searchbox']",
];

const SELECTOR = SPACE_KEY_OWNERS.join(", ");

/** Whether a Space pressed on this target belongs to a control (the target itself, or one it is inside). */
export function spaceBelongsToControl(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return target.closest(SELECTOR) !== null;
}

/** A modal dialog (aria-modal="true" or native <dialog open>): while one is open, the page behind it is inert. */
const MODAL = "[aria-modal='true'], dialog[open]";

/**
 * Whether a modal dialog is open anywhere on the page (R1). Push-to-talk does not start then: not from the dialog,
 * and not from the page behind it either (a click on the dialog's padding leaves focus on <body>).
 */
export function modalDialogOpen(): boolean {
  return typeof document !== "undefined" && document.querySelector(MODAL) !== null;
}
