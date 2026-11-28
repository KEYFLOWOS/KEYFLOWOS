# P263 browser matrix

Browser checks for the commerce `SideSheet` and the layers over it (P263 rounds 3 to 7): focus and caret across a
layout flip, the shared Escape stack, the ConfirmDialogs, ContactSelect's list and the app's Escape shortcut. They run
on the real components of a web checkout, bundled with esbuild, in Chromium, Firefox or WebKit.

There is no `next dev`, no API and no database. The bundle mounts the components on a small page (`harness.tsx`, one
mode per scenario, chosen by `?mode=`). `next/*`, `@sentry/nextjs` and the upload hooks are stubbed (`stubs/`). The
router stub records `router.push` in `window.H.pushes`, and reads the pathname from `?path=`. Every API request is
aborted or fulfilled locally by the scripts' Playwright routes. Nothing leaves the machine, and nothing under `apps/`
changes.

## Run

```bash
# from anywhere; <checkout> is a KEYFLOWOS checkout with its dependencies installed (pnpm install)
tools/p263-browser-matrix/run.sh <checkout> [chromium|firefox|webkit]
```

Examples, for P263's head:

```bash
git worktree add /tmp/p263 origin/pkt/V1-FU-SIDESHEET-LAYOUT-FLIP-FOCUS   # or any commit
tools/p263-browser-matrix/run.sh /tmp/p263 chromium
PLAYWRIGHT_BROWSERS_PATH=/path/to/browsers tools/p263-browser-matrix/run.sh /tmp/p263 webkit
```

`run.sh`:
1. builds `head.js` (the browser bundle) and `ssr.cjs` (a server render, for the hydration check) from `<checkout>`;
2. writes `head.html` and `headh.html` (the server-rendered page, hydrated by the same bundle) into `$OUT`;
3. serves `$OUT` with `python3 -m http.server` on 127.0.0.1;
4. runs the scripts below in the engine given, printing one line per check. `leak2` only runs in Chromium, because it
   uses CDP.

The output is evidence to read, not a pass/fail gate: compare each line with the expectations in the P263 PROGRESS
comments on the control-room issue (#273), or with another engine's run.

## Environment

| Variable | Default | What |
|---|---|---|
| `ENGINE` (or argument 2) | `chromium` | `chromium`, `firefox` or `webkit` (Playwright's browser types) |
| `PORT` | `8763` | the static server's port; the scripts use `HARNESS_URL=http://127.0.0.1:$PORT` |
| `OUT` | a new temp dir | where the bundle, pages and `check-<engine>-head.out` go |
| `PLAYWRIGHT_BROWSERS_PATH` | Playwright's default | where the engine's browser is installed (`npx playwright install firefox webkit`; WebKit also needs `npx playwright install-deps webkit`) |
| `PLAYWRIGHT_MODULE` | `playwright` | the Playwright package to load, if it does not resolve from `<checkout>/apps/web` |
| `ESBUILD_MODULE` | the checkout's | esbuild's `lib/main.js`, if it is not found in the checkout (resolved, or the newest `esbuild@*` in `node_modules/.pnpm`) |

`NEXT_PUBLIC_API_BASE_URL` is not read: the bundle defines it as `http://api.invalid`, and the scripts' routes answer
or abort anything that is not the static server.

## Scripts

| Script | Checks |
|---|---|
| `check.cjs` | T2 to T10: the expense sheet's caret and typing across desktop to phone to desktop; ContactSelect search and Quick Add draft across a flip; closeDisabled; the opening animation and initial focus; child effects (layout effect in the document, autoFocus); retained elements; two sheets; clicks not escaping the sheet; focus on the shell's Close and the footer |
| `compose.cjs` | native and React blur and focus counts on a focused field across flips (P274-1) |
| `esc274.cjs` | autoFocus kept after the open frame; Escape closes the top sheet only, then focus returns to the opener |
| `r6.cjs` | R6-1 to R6-5: a phone mount keeps autoFocus and mount-effect focus; `<body>` left alone; a child moving focus in the flip commit; the opener removed; handled Escape and ContactSelect's list |
| `r7.cjs` | R7-1 to R7-5: a nested layer opened in the same commit closes alone; Escape in Quick Add; finance `loading`; the app's Escape shortcut on `/app/expenses/exp_1`; finance ConfirmDialog semantics and focus |
| `r8.cjs` | R8 (P263 R8 or later): A6 a sheet opened with a dialog keeps focus on the dialog; F5 focus moves to the dialog when its action goes in flight; F7 finance's closing dialog takes no click (the backdrop click is an untrusted `click()`, as the page has no stylesheet); F8 kf:escape closes the topmost layer and holds one in flight; IME, an Escape during a composition closes nothing (Chromium only, through CDP `Input.imeSetComposition`) |
| `dlg.cjs` | Escape in a ConfirmDialog (ui, finance) or BillPayDialog over a sheet closes the dialog, then the sheet |
| `outer.cjs` | a caller's AnimatePresence removes the sheet at once |
| `hydrate.cjs` | hydrateRoot of a sheet rendered open on the server: no recoverable error |
| `caret.cjs` | P274-7: selection and caret (input and textarea) across desktop to phone to desktop |
| `inflight.cjs` | the ui ConfirmDialog's `inFlight`: Cancel and Confirm disabled, Escape and the backdrop inert, then Escape cancels and focus returns |
| `leak2.cjs` | DOM nodes and listeners after 5, 20 and 60 mount, open and unmount cycles (Chromium only, CDP) |

The harness's modes need the components as they are at P263 R7 or later (for example `inFlight` and the overlay
stack). On an older head, a mode whose component is missing fails to build, or its check prints what it finds.
