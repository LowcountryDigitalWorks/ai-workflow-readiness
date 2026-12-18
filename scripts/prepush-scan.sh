#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Fail closed before push. Downloads Betterleaks from its official GitHub
# release, checks the archive against the digest on the release API, and
# scans the outgoing commit on this machine. Repository contents are not uploaded.
# The scanned object is the outgoing ref, commit, and tree. The index and the
# worktree are not scanned.

set -eu

VERSION='1.7.4'
ASSET='betterleaks_1.7.4_linux_x64.tar.gz'
API='https://api.github.com/repos/betterleaks/betterleaks/releases/tags/v1.7.4'

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "prepush-scan: missing required command: $1" >&2
    exit 1
  fi
}

need curl
need node
need sha256sum
need tar
need git
need awk
need grep

ROOT=$(git rev-parse --show-toplevel) || {
  echo 'prepush-scan: not a git repository' >&2
  exit 1
}
cd "$ROOT"

TMP=$(mktemp -d)
WORKTREES=''
cleanup() {
  if [ -n "${ROOT:-}" ]; then
    for wt in $WORKTREES; do
      git -C "$ROOT" worktree remove --force "$wt" >/dev/null 2>&1 || true
    done
  fi
  rm -rf "$TMP"
}
trap cleanup EXIT INT HUP TERM

is_sha() {
  printf '%s' "$1" | grep -Eq '^[0-9a-f]{40}$'
}

BIND_OUT="$TMP/outgoing.txt"
set +e
node "$ROOT/scripts/prepush-bind.mjs" --check > "$BIND_OUT"
BIND_STATUS=$?
set -e
if [ "$BIND_STATUS" -ne 0 ]; then
  echo 'prepush-scan: outgoing commit was not accepted. Not pushing.' >&2
  exit 1
fi

if [ ! -s "$BIND_OUT" ]; then
  echo 'prepush-scan: no outgoing commits'
  echo 'prepush-scan: exit 0'
  exit 0
fi

echo 'prepush-scan: fetching Betterleaks release digest'
if ! curl -fsSL --retry 3 --retry-delay 2 \
  -H 'Accept: application/vnd.github+json' \
  -H 'User-Agent: ai-workflow-readiness-prepush' \
  -o "$TMP/release.json" \
  "$API"
then
  echo 'prepush-scan: could not fetch the Betterleaks release API. Not pushing.' >&2
  exit 1
fi

if ! node - "$TMP/release.json" "$ASSET" > "$TMP/release.meta" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
const assetName = process.argv[3];
const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
const asset = (payload.assets || []).find((item) => item && item.name === assetName);
if (!asset || typeof asset.digest !== 'string' || typeof asset.browser_download_url !== 'string') {
  process.stderr.write('prepush-scan: release asset digest was not published\n');
  process.exit(2);
}
if (!asset.digest.startsWith('sha256:')) {
  process.stderr.write('prepush-scan: release digest is not sha256\n');
  process.exit(2);
}
process.stdout.write(asset.digest.slice('sha256:'.length) + '\n' + asset.browser_download_url + '\n');
NODE
then
  echo 'prepush-scan: could not read the Betterleaks digest. Not pushing.' >&2
  exit 1
fi

EXPECTED=$(awk 'NR==1 { print $0 }' "$TMP/release.meta")
URL=$(awk 'NR==2 { print $0 }' "$TMP/release.meta")
if [ -z "$EXPECTED" ] || [ -z "$URL" ]; then
  echo 'prepush-scan: empty digest or download URL. Not pushing.' >&2
  exit 1
fi

CACHE_ROOT="${TMPDIR:-/tmp}/ai-workflow-readiness-betterleaks-$VERSION"
mkdir -p "$CACHE_ROOT"
ARCHIVE="$CACHE_ROOT/$ASSET"

hash_of() {
  sha256sum "$1" | awk 'NR==1 { print $1 }'
}

if [ -f "$ARCHIVE" ]; then
  ACTUAL=$(hash_of "$ARCHIVE")
  if [ "$ACTUAL" != "$EXPECTED" ]; then
    rm -f "$ARCHIVE"
  fi
fi

if [ ! -f "$ARCHIVE" ]; then
  echo 'prepush-scan: downloading Betterleaks linux x64'
  if ! curl -fsSL --retry 3 --retry-delay 2 -o "$ARCHIVE.partial" "$URL"; then
    rm -f "$ARCHIVE.partial"
    echo 'prepush-scan: download failed. Not pushing.' >&2
    exit 1
  fi
  ACTUAL=$(hash_of "$ARCHIVE.partial")
  if [ "$ACTUAL" != "$EXPECTED" ]; then
    rm -f "$ARCHIVE.partial"
    echo 'prepush-scan: archive SHA256 does not match the release API. Not pushing.' >&2
    exit 1
  fi
  mv "$ARCHIVE.partial" "$ARCHIVE"
else
  ACTUAL=$(hash_of "$ARCHIVE")
  if [ "$ACTUAL" != "$EXPECTED" ]; then
    echo 'prepush-scan: cached archive does not match the release API. Not pushing.' >&2
    exit 1
  fi
fi

mkdir -p "$TMP/bin"
if ! tar -xzf "$ARCHIVE" -C "$TMP/bin"; then
  echo 'prepush-scan: could not extract Betterleaks. Not pushing.' >&2
  exit 1
fi
BIN="$TMP/bin/betterleaks"
if [ ! -x "$BIN" ]; then
  echo 'prepush-scan: Betterleaks binary missing after extract. Not pushing.' >&2
  exit 1
fi

cat > "$TMP/betterleaks.toml" <<'EOF'
title = "prepush-default"

[extend]
useDefault = true
EOF

FAILED=0

while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  case "$line" in
    OUTGOING\ ref=*\ commit=*\ tree=*\ base=*) ;;
    *)
      echo 'prepush-scan: ambiguous identity (manifest). Not pushing.' >&2
      exit 1
      ;;
  esac
  rest=${line#OUTGOING ref=}
  ref=${rest%% commit=*}
  rest=${rest#* commit=}
  commit=${rest%% tree=*}
  rest=${rest#* tree=}
  tree=${rest%% base=*}
  base=${rest#* base=}
  if ! is_sha "$commit" || ! is_sha "$tree"; then
    echo 'prepush-scan: ambiguous identity (manifest). Not pushing.' >&2
    exit 1
  fi
  if [ "$base" != '-' ] && ! is_sha "$base"; then
    echo 'prepush-scan: ambiguous identity (manifest). Not pushing.' >&2
    exit 1
  fi
  resolved=$(git rev-parse --verify "${commit}^{commit}")
  actual_tree=$(git rev-parse --verify "${commit}^{tree}")
  if [ "$resolved" != "$commit" ] || [ "$actual_tree" != "$tree" ]; then
    echo 'prepush-scan: ambiguous identity (tree-mismatch). Not pushing.' >&2
    exit 1
  fi

  echo "prepush-scan: ref $ref commit $commit tree $tree"
  rm -rf "$TMP/tree"
  mkdir -p "$TMP/tree"
  if ! git archive --format=tar "$commit" | tar -x -C "$TMP/tree"; then
    echo 'prepush-scan: could not export the outgoing commit. Not pushing.' >&2
    exit 1
  fi
  if ! "$BIN" detect \
    --no-git \
    --source "$TMP/tree" \
    --config "$TMP/betterleaks.toml" \
    --redact=100 \
    --ignore-gitleaks-allow \
    --no-banner \
    --exit-code 1
  then
    echo 'prepush-scan: Betterleaks reported a finding in the outgoing tree. Not pushing.' >&2
    FAILED=1
  fi

  if [ "$base" = '-' ]; then
    RANGE=$commit
  else
    RANGE="$base..$commit"
  fi
  WT="$TMP/wt-$commit"
  if ! git worktree add --detach "$WT" "$commit"; then
    echo 'prepush-scan: could not check out the outgoing commit. Not pushing.' >&2
    exit 1
  fi
  WORKTREES="$WORKTREES $WT"
  echo "prepush-scan: scanning commit range $RANGE"
  if ! "$BIN" detect \
    --source "$WT" \
    --log-opts="$RANGE" \
    --config "$TMP/betterleaks.toml" \
    --redact=100 \
    --ignore-gitleaks-allow \
    --no-banner \
    --exit-code 1
  then
    echo 'prepush-scan: Betterleaks reported a finding in outgoing history. Not pushing.' >&2
    FAILED=1
  fi
  git -C "$ROOT" worktree remove --force "$WT"
  WORKTREES=''
done < "$BIND_OUT"

if [ "$FAILED" -ne 0 ]; then
  echo 'prepush-scan: failed. Not pushing.' >&2
  exit 1
fi

echo 'prepush-scan: exit 0'
exit 0
