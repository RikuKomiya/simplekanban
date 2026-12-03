#!/usr/bin/env bash

input="$(cat)"
path="$(jq -r '.tool_input.file_path // .tool_input.path // empty' <<< "$input")"
command="$(jq -r '.tool_input.command // empty' <<< "$input")"

deny() {
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "Protected config file. Edit only via explicit user instruction."
    }
  }'
  exit 2
}

case "$path" in
  *.oxfmtrc.json*|*.oxlintrc.json*|*lefthook.yml*|*lint/baseline.json*) deny ;;
esac

case "$command" in
  *.oxfmtrc.json*|*.oxlintrc.json*|*lefthook.yml*|*--write-baseline*) deny ;;
esac
