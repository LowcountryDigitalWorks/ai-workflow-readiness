#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Fail closed before push. Downloads Betterleaks from its official GitHub
# release, checks the archive against the digest on the release API, and
# scans this repository locally. Repository contents are not uploaded.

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
cleanup() {
  rm -rf "$TMP"
}
trap cleanup EXIT INT HUP TERM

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

if git rev-parse --verify --quiet origin/main >/dev/null 2>&1; then
  RANGE='origin/main..HEAD'
else
  RANGE='HEAD'
fi

FAILED=0

echo 'prepush-scan: scanning the tree at HEAD'
mkdir -p "$TMP/tree"
if ! git archive --format=tar HEAD | tar -x -C "$TMP/tree"; then
  echo 'prepush-scan: could not export HEAD. Not pushing.' >&2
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
  echo 'prepush-scan: Betterleaks reported a finding in the tree. Not pushing.' >&2
  FAILED=1
fi

echo "prepush-scan: scanning commit range $RANGE"
if ! "$BIN" detect \
  --source "$ROOT" \
  --log-opts="$RANGE" \
  --config "$TMP/betterleaks.toml" \
  --redact=100 \
  --ignore-gitleaks-allow \
  --no-banner \
  --exit-code 1
then
  echo 'prepush-scan: Betterleaks reported a finding in commit history. Not pushing.' >&2
  FAILED=1
fi

# Confirmed allowlist: none.
# localhost: is checked only in committed config files. Vite in this repo
# does not set a localhost URL, so there is nothing to allow.
# The search needles below are assembled so this script can look for them
# without storing the contiguous strings in the file it scans.

report_grep() {
  label=$1
  output=$2
  if [ -s "$output" ]; then
    echo "prepush-scan: found $label" >&2
    cat "$output" >&2
    FAILED=1
  fi
}

AGENT_OUT="$TMP/agent.txt"
BIZ_OUT="$TMP/biz.txt"
MAIL_OUT="$TMP/mail.txt"
LINK_OUT="$TMP/links.txt"
KEY_OUT="$TMP/key.txt"
ENV_OUT="$TMP/env.txt"
HOST_OUT="$TMP/host.txt"
MSG_OUT="$TMP/messages.txt"
BRANCH_OUT="$TMP/branch.txt"
: > "$AGENT_OUT"
: > "$BIZ_OUT"
: > "$MAIL_OUT"
: > "$LINK_OUT"
: > "$KEY_OUT"
: > "$ENV_OUT"
: > "$HOST_OUT"

BIZ_NEEDLE=$(printf '%s%s' 'business-' 'operations')
MAIL_NEEDLE=$(printf '%s%s' '@lowcountrydigitalworks.' 'com')
HOST_NEEDLE=$(printf '%s%s' 'localhost' ':')
# Keep these four needles aligned with scripts/public-metadata-check.mjs.
LINK_NEEDLE=$(printf '%s%s' 'cursor.com/' 'agents')
BG_NEEDLE=$(printf '%s%s' 'cursor.com/' 'background-agent')
QUERY_NEEDLE=$(printf '%s%s' 'bcId' '=')
MARKER_NEEDLE=$(printf '%s%s' 'CURSOR_AGENT_' 'PR_BODY')

set +e
git grep --cached -I -n -i -E -e '\bbc-[0-9a-f]{8}' -- . > "$AGENT_OUT"
GIT_STATUS=$?
set -e
if [ "$GIT_STATUS" -gt 1 ]; then
  echo 'prepush-scan: git grep failed' >&2
  exit 1
fi

set +e
git grep --cached -I -n -i -F -e "$BIZ_NEEDLE" -- . > "$BIZ_OUT"
GIT_STATUS=$?
set -e
if [ "$GIT_STATUS" -gt 1 ]; then
  echo 'prepush-scan: git grep failed' >&2
  exit 1
fi

set +e
git grep --cached -I -n -i -F -e "$MAIL_NEEDLE" -- . > "$MAIL_OUT"
GIT_STATUS=$?
set -e
if [ "$GIT_STATUS" -gt 1 ]; then
  echo 'prepush-scan: git grep failed' >&2
  exit 1
fi

for needle in "$LINK_NEEDLE" "$BG_NEEDLE" "$QUERY_NEEDLE" "$MARKER_NEEDLE"; do
  set +e
  git grep --cached -I -n -i -F -e "$needle" -- . >> "$LINK_OUT"
  GIT_STATUS=$?
  set -e
  if [ "$GIT_STATUS" -gt 1 ]; then
    echo 'prepush-scan: git grep failed' >&2
    exit 1
  fi
done

set +e
git grep --cached -I -n -E -e '-----BEGIN (RSA |OPENSSH |EC |DSA |PGP )?PRIVATE KEY-----' -- . > "$KEY_OUT"
GIT_STATUS=$?
set -e
if [ "$GIT_STATUS" -gt 1 ]; then
  echo 'prepush-scan: git grep failed' >&2
  exit 1
fi

set +e
git ls-files | grep -E '(^|/)\.env($|\.)' > "$ENV_OUT"
ENV_STATUS=$?
set -e
if [ "$ENV_STATUS" -gt 1 ]; then
  echo 'prepush-scan: could not list tracked files' >&2
  exit 1
fi

for config in \
  vite.config.ts \
  playwright.config.ts \
  eslint.config.js \
  tsconfig.json \
  tsconfig.pure.json \
  package.json \
  .nvmrc \
  .github/workflows/ci.yml
do
  if [ -f "$config" ]; then
    set +e
    grep -n -F "$HOST_NEEDLE" "$config" >> "$HOST_OUT"
    HOST_STATUS=$?
    set -e
    if [ "$HOST_STATUS" -gt 1 ]; then
      echo 'prepush-scan: config grep failed' >&2
      exit 1
    fi
  fi
done

git log "$RANGE" --format='%H%n%B%n' > "$TMP/log.txt"
BRANCH=$(git rev-parse --abbrev-ref HEAD)
printf '%s\n' "$BRANCH" > "$TMP/branch-name.txt"

text_scan() {
  outfile=$1
  shift
  set +e
  grep "$@" >> "$outfile"
  status=$?
  set -e
  if [ "$status" -gt 1 ]; then
    echo 'prepush-scan: commit message scan failed' >&2
    exit 1
  fi
}

text_scan "$MSG_OUT" -n -i -E -e '\bbc-[0-9a-f]{8}' "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$BIZ_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$MAIL_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$LINK_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$BG_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$QUERY_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$MSG_OUT" -n -i -F -e "$MARKER_NEEDLE" "$TMP/log.txt" "$TMP/branch-name.txt"
text_scan "$BRANCH_OUT" -n -E -e '-----BEGIN (RSA |OPENSSH |EC |DSA |PGP )?PRIVATE KEY-----' "$TMP/log.txt" "$TMP/branch-name.txt"

echo 'prepush-scan: checking private metadata patterns'
find "$TMP/tree" -type f > "$TMP/files.txt"
while IFS= read -r file; do
  if ! node "$ROOT/scripts/public-metadata-check.mjs" "$file"; then
    FAILED=1
  fi
done < "$TMP/files.txt"
if ! node "$ROOT/scripts/public-metadata-check.mjs" "$TMP/log.txt"; then
  FAILED=1
fi
if ! node "$ROOT/scripts/public-metadata-check.mjs" "$TMP/branch-name.txt"; then
  FAILED=1
fi

report_grep 'an agent-id-shaped string in the staged tree' "$AGENT_OUT"
report_grep 'a forbidden repository string in the staged tree' "$BIZ_OUT"
report_grep 'a forbidden email in the staged tree' "$MAIL_OUT"
report_grep 'a private session or link marker in the staged tree' "$LINK_OUT"
report_grep 'a private key in the staged tree' "$KEY_OUT"
report_grep 'a tracked .env file' "$ENV_OUT"
report_grep 'localhost: in committed config' "$HOST_OUT"
report_grep 'a forbidden string in commit messages or the branch name' "$MSG_OUT"
report_grep 'a private key in commit messages or the branch name' "$BRANCH_OUT"

if [ "$FAILED" -ne 0 ]; then
  echo 'prepush-scan: failed. Not pushing.' >&2
  exit 1
fi

echo 'prepush-scan: exit 0'
exit 0
