#!/usr/bin/env bash
# Runs each prompt in evals/cases/ with Claude Code and the working copy of Reasonry, in a fresh copy
# of evals/workspace/ outside the repository, and writes each answer to
# evals/results/<timestamp>/<case>.json. Score the answers by hand against
# evals/fixtures/test-initiative-answer-key.md.
#
# Usage: evals/run-skills.sh [CASE...]   (default: every case). EVAL_BUDGET_USD caps each case (default 5).
# ponytail: no automatic grader; add one when the answer key needs scoring on every change.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/evals/results/$(date +%Y%m%d-%H%M%S)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

cases=("$@")
if [ ${#cases[@]} -eq 0 ]; then
  for f in "$root"/evals/cases/*.md; do cases+=("$(basename "$f" .md)"); done
fi

for name in "${cases[@]}"; do
  ws="$tmp/$name"
  cp -R "$root/evals/workspace" "$ws"
  # The workspace's settings point at the repository's marketplace; --plugin-dir replaces them.
  rm -rf "$ws/.claude"
  # The plugin starts the engine with npx, which prefers an engine the project installed.
  mkdir -p "$ws/node_modules/@push-based" "$ws/node_modules/.bin"
  ln -s "$root/packages/cli" "$ws/node_modules/@push-based/reasonry"
  ln -s ../@push-based/reasonry/bin/reasonry.js "$ws/node_modules/.bin/reasonry"
  echo '{ "private": true, "dependencies": { "@push-based/reasonry": "1" } }' > "$ws/package.json"
  git -C "$ws" init -q
  echo graph.json >> "$ws/.git/info/exclude"
  git -C "$ws" add -A
  git -C "$ws" -c user.name=eval -c user.email=eval@example.com commit -qm "eval workspace"

  echo "Running $name"
  # A headless run can't approve reads outside the workspace, and the skills read their briefs.
  (cd "$ws" && claude -p --plugin-dir "$root/plugins/reasonry" --add-dir "$root/plugins/reasonry" \
    --allowedTools mcp__plugin_reasonry_reasonry-keeper --output-format json --max-budget-usd "${EVAL_BUDGET_USD:-5}" \
    < "$root/evals/cases/$name.md") > "$out/$name.json"
  git -C "$ws" status --short > "$out/$name.changes"
done

echo "Answers in $out"
