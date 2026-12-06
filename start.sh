#!/usr/bin/env bash
# Opens the AI Room in the browser (the server runs as the user service "ai-room").
cd "$(dirname "$0")"
systemctl --user is-active -q ai-room || systemctl --user start ai-room
sleep 1
xdg-open "http://127.0.0.1:8765/#$(cat data/token)" >/dev/null 2>&1 &
