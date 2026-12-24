#!/bin/bash
# Freebuff-only shim: Freebuff ignores SessionStart/UserPromptSubmit/Stop hooks,
# so we run mnemon's prime.sh from a PreToolUse hook, guarded to avoid spam.
# Prime runs at most once every 2 hours (first tool call after that window).

FLAG="${HOME}/.mnemon/.freebuff_primed"

if [ ! -f "$FLAG" ] || [ -n "$(find "$FLAG" -mmin +120 2>/dev/null)" ]; then
  .claude/hooks/mnemon/prime.sh
  touch "$FLAG"
fi

exit 0
