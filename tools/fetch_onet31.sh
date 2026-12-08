#!/usr/bin/env bash
# Fetch the pinned O*NET 31.0 CSV archive into a run's workspace and verify it byte-for-byte (LC-D14d).
# The official host is not reachable from cloud runs; a public GitHub copy is used ONLY because its sha256 and size
# must equal the pinned official archive (SRC-ONET-DB-31.0). Any mismatch aborts. Nothing in that repo is executed.
# usage: tools/fetch_onet31.sh [DEST]   -> DEST/db_31_0_csv/*.csv (default /tmp/onet31)
set -euo pipefail
DEST="${1:-/tmp/onet31}"
PIN=55033fc68b4c13ec23e7f74dc6378660f6e854e75d55d6e333ae0a761d3987cd
SIZE=16237378
mkdir -p "$DEST"
if [ ! -f "$DEST/db_31_0_csv.zip" ]; then
  TMP="$(mktemp -d)"
  GIT_LFS_SKIP_SMUDGE=1 git clone -q --depth 1 --filter=blob:none --sparse https://github.com/sumukhbhat22/farehire "$TMP/src"
  git -C "$TMP/src" sparse-checkout set datasets/raw/onet
  cp "$TMP/src/datasets/raw/onet/db_31_0_csv.zip" "$DEST/db_31_0_csv.zip"
  rm -rf "$TMP"
fi
GOT=$(sha256sum "$DEST/db_31_0_csv.zip" | cut -d' ' -f1)
BYTES=$(stat -c %s "$DEST/db_31_0_csv.zip")
if [ "$GOT" != "$PIN" ] || [ "$BYTES" != "$SIZE" ]; then echo "ONET31 MISMATCH $GOT $BYTES" >&2; rm -f "$DEST/db_31_0_csv.zip"; exit 1; fi
python3 -I -c "
import zipfile,sys
z=zipfile.ZipFile(sys.argv[1])
assert all('..' not in n and not n.startswith('/') for n in z.namelist())
z.extractall(sys.argv[2])" "$DEST/db_31_0_csv.zip" "$DEST"
echo "ONET31 OK $GOT $BYTES -> $DEST/db_31_0_csv"
