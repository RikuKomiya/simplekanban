#!/usr/bin/env bash

set -u

input="$(cat)"
command="$(jq -r '.tool_input.command // empty' <<< "$input")"

case "$command" in
  *" > "*|*" >> "*|*"sed -i"*|*"perl -i"*|*"tee "*|*"cat >"*|*"printf "*|*"echo "*|*"touch "*|*"mv "*|*"cp "*|*"install "*)
    is_mutating_command=1
    ;;
  *)
    is_mutating_command=0
    ;;
esac

if [ "$is_mutating_command" -ne 1 ]; then
  exit 0
fi

candidate_files=()
while IFS= read -r file; do
  candidate_files+=("$file")
done < <(
  printf '%s\n' "$command" \
    | grep -Eo '([[:alnum:]_./-]+)\.(ts|tsx|js|jsx|cjs|mjs)' \
    | awk '!seen[$0]++'
)

if [ "${#candidate_files[@]}" -eq 0 ]; then
  exit 0
fi

formatted_files=()
diagnostics=()

for file in "${candidate_files[@]}"; do
  if [ ! -f "$file" ]; then
    continue
  fi

  case "$file" in
    *.ts|*.tsx|*.js|*.jsx|*.cjs|*.mjs)
      formatted_files+=("$file")
      node_modules/.bin/oxfmt "$file" >/dev/null 2>&1 || true
      node_modules/.bin/oxlint --fix "$file" >/dev/null 2>&1 || true
      diag="$(node_modules/.bin/oxlint "$file" 2>&1 | grep -v '^Finished in' | grep -v '^Found 0 ' | head -50)"
      if [ -n "$diag" ]; then
        diagnostics+=("[$file]")
        diagnostics+=("$diag")
      fi
      ;;
  esac
done

if [ "${#formatted_files[@]}" -eq 0 ] && [ "${#diagnostics[@]}" -eq 0 ]; then
  exit 0
fi

summary=""

if [ "${#formatted_files[@]}" -gt 0 ]; then
  summary="Checked files: $(printf '%s ' "${formatted_files[@]}")"
fi

if [ "${#diagnostics[@]}" -gt 0 ]; then
  diag_text="$(printf '%s\n' "${diagnostics[@]}")"
  if [ -n "$summary" ]; then
    summary="${summary}"$'\n\n'"$diag_text"
  else
    summary="$diag_text"
  fi
fi

jq -Rn --arg msg "$summary" '{
  hookSpecificOutput: {
    hookEventName: "PostToolUse",
    additionalContext: $msg
  }
}'
