#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."

DB_PORT=8101
DB_NAME=nimantran-check-ddb
started_db=""
failed=()

cleanup() { if [ -n "$started_db" ]; then docker stop "$DB_NAME" >/dev/null 2>&1; fi; }
trap cleanup EXIT

step() { printf '\n==== %s\n' "$1"; }

added_lines() {
  local base
  base=$(git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD)
  git diff "$base" -U0 -- "$@" | grep -E '^\+' | grep -vE '^\+\+\+ '
  git ls-files --others --exclude-standard -- "$@" | while read -r f; do sed 's/^/+/' "$f"; done
}

check_comments() {
  step "no new comments"
  local hits
  hits=$(
    added_lines '*.js' '*.jsx' '*.mjs' '*.cjs' | grep -E '^\+\s*(//|/\*)|[;,{}()]\s*//\s'
    added_lines '*.css' | grep -E '/\*'
    added_lines '*.html' | grep -E '<!--'
    added_lines '*.sh' | grep -E '^\+\s*#([^!]|$)'
  )
  if [ -n "$hits" ]; then
    echo "This branch adds comments. Remove them; put the why in the PR or a README:"
    echo "$hits" | head -20
    failed+=("no new comments")
  else
    echo "ok"
  fi
}

start_db() {
  if curl -s -o /dev/null "http://localhost:$DB_PORT"; then return 0; fi
  if ! docker info >/dev/null 2>&1; then
    echo "DynamoDB Local isn't on port $DB_PORT and Docker isn't running. Start Docker and run again."
    return 1
  fi
  docker run --rm -d --name "$DB_NAME" -p "127.0.0.1:$DB_PORT:8000" amazon/dynamodb-local >/dev/null || return 1
  started_db=1
  for _ in $(seq 1 30); do curl -s -o /dev/null "http://localhost:$DB_PORT" && return 0; sleep 1; done
  echo "DynamoDB Local didn't start."
  return 1
}

install_all() {
  step "dependencies"
  local dir ok=1
  for dir in . app aws aws/infra aws/voice; do
    if [ ! -d "$dir/node_modules" ]; then (cd "$dir" && npm ci --silent) || { failed+=("npm ci in $dir"); ok=""; }; fi
  done
  [ -n "$ok" ] && echo "ok"
}

suite() {
  local name=$1 dir=$2 script=${3:-test}
  step "$name ($dir)"
  local log
  log=$(mktemp)
  if (cd "$dir" && npm run "$script" >"$log" 2>&1); then
    tail -n 9 "$log"
  else
    cat "$log"
    failed+=("$name")
  fi
  rm -f "$log"
}

check_comments
install_all
suite root .
suite app app
suite "app build" app build
suite infra aws/infra
suite voice aws/voice
step "DynamoDB Local"
if start_db; then echo "ok"; suite aws aws; else failed+=("aws: no DynamoDB Local"); fi

step "result"
if [ ${#failed[@]} -eq 0 ]; then
  echo "all checks passed"
else
  printf 'FAILED: %s\n' "${failed[@]}"
  exit 1
fi
