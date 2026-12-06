# AI Room

A small self-hosted "room" where **you and several AI coding assistants work on a task together in one window**: Claude Code, OpenAI Codex (GPT) and Google Antigravity (Gemini). No copy-pasting answers from one assistant to another.

Each assistant has a **role**, and only one of them may change your files:

| Assistant | Role | Can do |
|---|---|---|
| **Claude** | lead and the only executor | answers first, does all the work in its *cabinet*, closes every round with a summary |
| **GPT** | auditor | reviews plans and changes for bugs, risks and security issues |
| **Gemini** | researcher, second opinion | checks facts on the web (versions, store rules, docs), suggests simpler paths |

The UI and the assistants' instructions are in Russian; the code is small and easy to translate.

## How it works

**Hall (conference room).** You write → Claude answers or proposes a plan → GPT and Gemini review it *in parallel* → Claude replies to every remark ("accept" / "reject, because…") and lists open questions under "decide yourself". Everyone in the hall can read the project and search the web; nobody can change anything.

**Cabinet (workroom).** "🛠 To the cabinet" sends Claude a task. Claude works in its **own git clone** of the project, on its own branch, with full tools (shell, edits, tests, web). When it finishes, GPT reviews the diff and Gemini checks the facts, Claude sums up, and you press **Accept** (merge into the project), **Reject**, or send a follow-up. **Push to GitHub** is a separate button: the room pushes, never an AI.

**Boxes.** Every assistant runs inside a [bubblewrap](https://github.com/containers/bubblewrap) sandbox: the whole system is read-only, SSH/GPG keys, GitHub login, cloud credentials, your other projects and the *other* assistants' logins are hidden; only its own work folder is writable. `<project>/secrets/` is hidden too.

**Heavy-task queue.** Builds and tests run one at a time through `heavy <command>` (a `flock` queue with a memory cap and low CPU priority), shared by the cabinet and your own terminal, so an old laptop stays usable. An optional Claude Code hook blocks such commands without the `heavy` prefix.

**Voice and phone.** The page has a dictation button (Web Speech API in Chrome / Samsung Internet) and a phone layout. For remote access use a private network such as Tailscale (`tailscale serve`), never a public port.

## Requirements

- Linux with `bwrap` (bubblewrap) and `systemd --user`
- Python 3.11+ with `aiohttp`
- the assistants' CLIs, each logged in once interactively:
  - [Claude Code](https://docs.claude.com/en/docs/claude-code) (`claude`)
  - [Codex CLI](https://developers.openai.com/codex) (`codex`, also bundled with the ChatGPT desktop app)
  - [Antigravity CLI](https://antigravity.google) (`agy`) — optional; the room skips Gemini if it is missing

## Install

```bash
git clone https://github.com/YRAL8/ai-room.git ~/projects/ai-room
cd ~/projects/ai-room
pip install aiohttp            # or: sudo apt install python3-aiohttp

# optional: the heavy-task queue and the Claude Code hook
install -m 755 tools/heavy ~/.local/bin/heavy
install -m 755 tools/require-heavy.py ~/.claude/hooks/require-heavy.sh   # then add it as a PreToolUse(Bash) hook

# run as a user service
mkdir -p ~/.config/systemd/user
cp deploy/ai-room.service ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now ai-room

# open it
./start.sh                     # or add deploy/ai-room.desktop to ~/.local/share/applications
```

Projects are the folders in `~/projects`; each room is bound to one project (a git repository).

## Configuration

Optional `data/config.json` (never committed):

```json
{
  "claude_bin": "/path/to/claude",
  "codex_bin": "/path/to/codex",
  "gemini_bin": "/path/to/agy",
  "extra_hidden": ["backups", "wallets"],
  "cabinet_memory": "5G"
}
```

- `extra_hidden`: more folders in your home directory to hide from every assistant.
- Environment: `ROOM_CODEX_EFFORT` (default `medium`), `ROOM_GEMINI_MODEL` (default `gemini-4-hydrogen-medium`).
- `data/origins.txt`: extra trusted origins, one per line, e.g. your `https://<machine>.<tailnet>.ts.net`.

## Adding another assistant

An assistant is a CLI that can answer a prompt non-interactively and resume a conversation. In `room.py`:

1. add it to `NAMES`, `AGENTS` (speaking order) and `CREDS` (its login folders, hidden from the others);
2. give it a role in `ROLES`;
3. write `<name>_cmd()` (how to call it) and a branch in `parse()` (how to read its answer);
4. add a button and a colour in `static/`.

## Security notes

- The server listens on `127.0.0.1` only. The API needs the token from `data/token` (passed in the URL fragment, so it never reaches server logs) and a same-origin request.
- Model output is rendered with `textContent`, never as HTML.
- The boxes are a strong barrier, not a perfect one: assistants still have network access (they need it), and anything inside the visible project folder can be read. Keep secrets out of the project or in `secrets/`.
- Each assistant's own login folder is writable for that assistant, because its CLI needs it.

## License

MIT
