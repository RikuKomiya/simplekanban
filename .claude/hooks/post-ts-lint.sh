#!/usr/bin/env bash

input="$(cat)"
file="$(jq -r '.tool_input.file_path // .tool_input.path // empty' <<< "$input")"

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.cjs|*.mjs)
    node_modules/.bin/oxfmt "$file" >/dev/null 2>&1 || true
    node_modules/.bin/oxlint --fix "$file" >/dev/null 2>&1 || true
    diag="$(node_modules/.bin/oxlint "$file" 2>&1 | grep -v '^Finished in' | grep -v '^Found 0 ' | head -50)"
    ;;
  *) exit 0 ;;
esac

if [ -n "$diag" ]; then
  jq -Rn --arg msg "$diag" '{
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: $msg
    }
  }'
fi
