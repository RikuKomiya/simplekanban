#!/usr/bin/env bash

input="$(cat)"
command="$(jq -r '.tool_input.command // empty' <<< "$input")"

case "$command" in
  *.oxfmtrc.json*|*.oxlintrc.json*|*lefthook.yml*|*--write-baseline*)
    jq -n '{
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "Protected config file referenced in Bash command. Edit only via explicit user instruction."
      }
    }'
    exit 2
    ;;
esac
