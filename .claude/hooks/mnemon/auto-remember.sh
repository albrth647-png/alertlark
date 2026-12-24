#!/bin/bash
# Auto-capture: Freebuff runs PostToolUse hooks, so use them to store a short
# note of every meaningful tool call into mnemon. Freebuff does not expose
# SessionStart/UserPromptSubmit/Stop, so this is the automatic capture we get.
INPUT=$(cat 2>/dev/null || true)
[ -z "$INPUT" ] && exit 0

SUMMARY=$(printf '%s' "$INPUT" | python3 -c '
import sys, json
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(0)
name = d.get("tool_name") or d.get("tool") or ""
inp = d.get("tool_input") or d.get("input") or {}
resp = d.get("tool_response") or d.get("output") or d.get("result") or {}
interesting = {"Write","Edit","Bash","str_replace","write_file","run_terminal_command","MultiEdit"}
if name not in interesting:
    sys.exit(0)
parts = []
if name in ("Bash","run_terminal_command"):
    cmd = inp.get("command") or ""
    if cmd:
        parts.append("cmd: " + str(cmd)[:240])
elif name in ("Write","write_file"):
    p = inp.get("path") or inp.get("file_path") or ""
    if p:
        parts.append("write: " + str(p))
elif name in ("Edit","str_replace","MultiEdit"):
    p = inp.get("path") or inp.get("file_path") or ""
    if p:
        parts.append("edit: " + str(p))
if not parts:
    sys.exit(0)
failed = False
if isinstance(resp, dict):
    if resp.get("error") or resp.get("isError") or resp.get("exit_code") not in (None, 0):
        failed = True
out = "; ".join(parts)
if failed:
    out += " (FAILED)"
print(out)
' 2>/dev/null)

[ -z "$SUMMARY" ] && exit 0

# Store in background so the hook never blocks the tool call.
( mnemon remember "$SUMMARY" --cat context --imp 2 --source agent --tags auto,tool >/dev/null 2>&1 ) &
exit 0
