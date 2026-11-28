#!/usr/bin/env bash
# P263 browser matrix: builds the real SideSheet, dialogs, ContactSelect and expense form from a web checkout into one
# esbuild bundle, serves it, and runs the T2-T10 and R5-R7 checks in one engine. See README.md.
set -euo pipefail
WEB_ROOT=$(cd "${1:?usage: run.sh <repo checkout> [chromium|firefox|webkit]}" && pwd)
ENGINE=${2:-chromium}
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-$(mktemp -d)}
PORT=${PORT:-8763}
export ENGINE OUT VARIANTS=head HARNESS_URL="http://127.0.0.1:${PORT}"

echo "web checkout: $WEB_ROOT ($(git -C "$WEB_ROOT" rev-parse --short HEAD 2>/dev/null || echo '?')), engine: $ENGINE, out: $OUT"
node "$HERE/build.mjs" "$WEB_ROOT" "$OUT/head.js"
printf '<!doctype html><html><head><meta charset="utf-8"><title>p263</title></head><body><div id="root"></div><script type="module" src="./head.js"></script></body></html>' > "$OUT/head.html"
# the server-rendered page for the hydration check (hydrate.cjs): the same bundle, hydrating the SSR output
node "$HERE/build.mjs" "$WEB_ROOT" "$OUT/ssr.cjs" ssr-entry.tsx node
SSR=$(node "$OUT/ssr.cjs")
printf '<!doctype html><html><head><meta charset="utf-8"><title>p263</title></head><body><div id="root">%s</div><script type="module" src="./head.js"></script></body></html>' "$SSR" > "$OUT/headh.html"

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$OUT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
sleep 1

# Playwright is resolved from the web checkout's apps/web (or PLAYWRIGHT_MODULE)
cd "$WEB_ROOT/apps/web"
for s in check compose esc274 r6 r7 r8 dlg outer hydrate caret inflight; do
  echo "=== $s"
  node "$HERE/$s.cjs"
done
echo "(T2-T10 are also written to $OUT/check-$ENGINE-head.out)"
if [ "$ENGINE" = chromium ]; then echo "=== leak2 (CDP: Chromium only)"; node "$HERE/leak2.cjs"; fi
