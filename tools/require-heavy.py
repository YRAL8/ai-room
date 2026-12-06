#!/usr/bin/env python3
"""PreToolUse(Bash): heavy builds/tests must go through the shared `heavy` queue.

Only real commands count: heredoc bodies and quoted strings are removed before
matching, so text that merely mentions "flutter test" is not blocked.
"""
import json
import re
import sys

cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "") or ""

# drop heredoc bodies: <<'EOF' ... EOF  /  <<EOF ... EOF  /  <<-EOF
cmd = re.sub(r"<<-?\s*(['\"]?)(\w+)\1[^\n]*\n.*?\n\s*\2\s*(\n|$)", "\n", cmd, flags=re.S)
# drop quoted strings
cmd = re.sub(r"'[^']*'", "''", cmd)
cmd = re.sub(r'"(\\.|[^"\\])*"', '""', cmd)

HEAVY = re.compile(r"^(flutter\s+(build|test)\b|\./gradlew\b|gradle\b|cargo\s+(build|test)\b|npm\s+run\s+build\b|dart\s+test\b)")
for segment in re.split(r"&&|\|\||[;|&\n()]", cmd):
    words = segment.strip()
    words = re.sub(r"^(\w+=\S*\s+)+", "", words)          # leading VAR=value
    words = re.sub(r"^(sudo|time|nice(\s+-n\s*\d+)?|timeout\s+\S+)\s+", "", words)
    if words.startswith("heavy ") or words == "heavy":
        continue
    if HEAVY.match(words):
        print("Heavy build/test commands must run through the shared queue: prefix them with "
              "'heavy' (e.g. heavy flutter test). Check the queue with 'heavy --status'.", file=sys.stderr)
        sys.exit(2)
sys.exit(0)
