#!/usr/bin/env bash

input="$(cat)"
command="$(jq -r '.tool_input.command // empty' <<< "$input")"

case "$command" in
  *git*commit*) ;;
  *) exit 0 ;;
esac

guard_out="$(bun "$(dirname "$0")/../../scripts/lint-ratchet.ts" --guard 2>&1)"
if [ $? -ne 0 ]; then
  jq -Rn --arg msg "$guard_out" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: $msg
    }
  }'
  exit 2
fi

case "$command" in
  "git commit"*) ;;
  *) exit 0 ;;
esac

flags="${command%% -m *}"
case "$flags" in
  *"--no-verify"*)
    jq -n '{
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "--no-verify is not allowed for agents. Fix lint/type errors before committing."
      }
    }'
    exit 2
    ;;
esac

lint_out="$(bun scripts/lint-ratchet.ts 2>&1)"
if [ $? -ne 0 ]; then
  jq -Rn --arg msg "$lint_out" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Lint errors must be fixed before committing:\n" + $msg)
    }
  }'
  exit 2
fi

tsc_out="$(bun run typecheck 2>&1)"
if [ $? -ne 0 ]; then
  jq -Rn --arg msg "$tsc_out" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Type errors must be fixed before committing:\n" + $msg)
    }
  }'
  exit 2
fi
