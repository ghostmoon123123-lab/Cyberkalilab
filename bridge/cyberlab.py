#!/usr/bin/env python3
"""
cyberlab — Kali bridge for the CyberLab training workstation.

You stay in control: this tool never runs anything you didn't type. It wraps
commands you choose, checks their targets against your authorised scope,
shows output live in your terminal, and shares it with your CyberLab mission
so the instructor can help you interpret it.

  cyberlab setup                 connect to CyberLab (server URL + bridge token)
  cyberlab status                show mission, current task, scope and instructor
  cyberlab task                  print the current task
  cyberlab run -- <command…>     scope-check, run, capture and share a command
  cyberlab run "cmd | tee x"     same, through your shell (pipes, redirects)
  <command> | cyberlab pipe      share output you already have (-c "cmd" to label)
  cyberlab send <file>           share a file (nmap -oN output, notes, logs)
  cyberlab ask "question"        ask the instructor from your terminal
  cyberlab explain               ask the instructor to analyse your last capture
  cyberlab check -- <command…>   scope-check without running
  cyberlab scope                 show your authorised scope

Only standard-library Python 3 is required (stock Kali is fine).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import getpass
import json
import os
import pty
import re
import shlex
import socket
import stat
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

VERSION = "1.0.0"
CONFIG_PATH = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "cyberlab" / "bridge.json"
MAX_SEND = 1_500_000  # characters

# ── terminal styling ───────────────────────────────────────────────────────

USE_COLOR = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None


def c(code: str, text: str) -> str:
    return f"\033[{code}m{text}\033[0m" if USE_COLOR else text


AMBER = lambda t: c("38;5;214", t)  # noqa: E731
DIM = lambda t: c("2", t)  # noqa: E731
RED = lambda t: c("38;5;203", t)  # noqa: E731
GREEN = lambda t: c("38;5;114", t)  # noqa: E731
BOLD = lambda t: c("1", t)  # noqa: E731


def info(msg: str) -> None:
    print(f"{AMBER('▸ cyberlab')} {msg}", file=sys.stderr)


def fail(msg: str, code: int = 1) -> "NoReturn":  # type: ignore[name-defined]
    print(f"{RED('✖ cyberlab')} {msg}", file=sys.stderr)
    sys.exit(code)


# ── configuration ──────────────────────────────────────────────────────────


def load_config() -> dict:
    cfg = {}
    if CONFIG_PATH.exists():
        try:
            cfg = json.loads(CONFIG_PATH.read_text())
        except json.JSONDecodeError:
            fail(f"{CONFIG_PATH} is not valid JSON — run `cyberlab setup` again.")
    if os.environ.get("CYBERLAB_URL"):
        cfg["server"] = os.environ["CYBERLAB_URL"]
    if os.environ.get("CYBERLAB_TOKEN"):
        cfg["token"] = os.environ["CYBERLAB_TOKEN"]
    return cfg


def save_config(cfg: dict) -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2))
    CONFIG_PATH.chmod(stat.S_IRUSR | stat.S_IWUSR)


# ── HTTP ───────────────────────────────────────────────────────────────────


class Api:
    def __init__(self, cfg: dict):
        if not cfg.get("server") or not cfg.get("token"):
            fail("not configured — run `cyberlab setup` (token is in CyberLab → Kali Bridge).")
        self.base = cfg["server"].rstrip("/")
        self.token = cfg["token"]

    def _request(self, method: str, path: str, payload: dict | None = None, timeout: float = 30):
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(f"{self.base}/api/agent{path}", data=data, method=method)
        req.add_header("Authorization", f"Bearer {self.token}")
        req.add_header("X-CyberLab-Host", socket.gethostname())
        req.add_header("X-CyberLab-Version", VERSION)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            return urllib.request.urlopen(req, timeout=timeout)
        except urllib.error.HTTPError as e:
            try:
                detail = json.loads(e.read().decode()).get("error", e.reason)
            except Exception:  # noqa: BLE001
                detail = e.reason
            fail(f"{detail} (HTTP {e.code})")
        except urllib.error.URLError as e:
            fail(f"cannot reach CyberLab at {self.base} ({e.reason}). Is it running?", 2)

    def get(self, path: str) -> dict:
        with self._request("GET", path) as r:
            return json.loads(r.read().decode())

    def post(self, path: str, payload: dict, timeout: float = 60) -> dict:
        with self._request("POST", path, payload, timeout) as r:
            return json.loads(r.read().decode())

    def stream(self, path: str, payload: dict):
        return self._request("POST", path, payload, timeout=600)


# ── scope helpers ──────────────────────────────────────────────────────────

_HOST_RE = re.compile(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", re.I)
_URL_RE = re.compile(r"\b[a-z][a-z0-9+.-]*://[^\s'\"<>]+", re.I)
_FILE_EXT = {
    "txt", "xml", "json", "nmap", "gnmap", "lst", "list", "log", "csv", "py", "sh", "rb", "pl", "c", "html", "htm",
    "php", "asp", "aspx", "jsp", "md", "conf", "cfg", "ini", "yaml", "yml", "pcap", "pcapng", "out", "zip", "gz",
    "tar", "key", "pem", "crt", "db", "sql", "bak", "exe", "dll", "so", "jar", "war", "nse", "server", "local",
}


def candidate_hosts(command: str) -> set[str]:
    hosts: set[str] = set()
    for m in _URL_RE.finditer(command):
        h = urllib.parse.urlparse(m.group(0)).hostname
        if h:
            hosts.add(h.lower())
    for word in re.split(r"[\s'\";,|&()<>`]+", command)[1:]:
        if word.startswith("-"):
            if "=" not in word:
                continue
            word = word.split("=", 1)[1]
        if word.startswith("//") or word.startswith("\\\\"):
            word = re.split(r"[/\\]", word.lstrip("/\\"), maxsplit=1)[0]
        elif "/" in word or "\\" in word:
            continue
        word = word.rsplit("@", 1)[-1]
        word = re.sub(r":\d+$", "", word)
        if word.lower() == "localhost":
            hosts.add("localhost")
        elif _HOST_RE.match(word):
            tld = word.rsplit(".", 1)[-1].lower()
            if tld.isalpha() and tld not in _FILE_EXT:
                hosts.add(word.lower())
    return hosts


def resolve_local(hosts: set[str]) -> dict[str, list[str]]:
    """Resolve hostnames on this machine (honours /etc/hosts), with a short timeout."""

    def lookup(h: str) -> list[str]:
        try:
            return sorted({ai[4][0] for ai in socket.getaddrinfo(h, None, socket.AF_INET)})
        except OSError:
            return []

    out: dict[str, list[str]] = {}
    if not hosts:
        return out
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(lookup, h): h for h in hosts}
        done, _ = concurrent.futures.wait(futures, timeout=2.0)
        for f in done:
            ips = f.result()
            if ips:
                out[futures[f]] = ips
    return out


def scope_check(api: Api, command: str, resolved: dict | None = None) -> dict:
    if resolved is None:
        resolved = resolve_local(candidate_hosts(command))
    return api.post("/scope-check", {"command": command, "resolved": resolved})


def print_verdict(v: dict) -> None:
    status = v.get("status")
    targets = ", ".join(v.get("targets", [])) or "—"
    if status == "in-scope":
        info(f"scope {GREEN('✓ in scope')} {DIM('·')} {targets}")
    elif status == "out-of-scope":
        print(RED("━" * 64), file=sys.stderr)
        print(RED("  OUT OF SCOPE — not running."), file=sys.stderr)
        for r in v.get("reasons", []):
            print(f"  · {r}", file=sys.stderr)
        print(DIM("  Add a target in CyberLab → Scope & Lab only if you own it or hold"), file=sys.stderr)
        print(DIM("  written authorisation to test it."), file=sys.stderr)
        print(RED("━" * 64), file=sys.stderr)
    else:
        info(f"scope {DIM('· no network target')}")


# ── output clean-up ────────────────────────────────────────────────────────

_ANSI_RE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)|\x1b[@-Z\\-_]")


def clean_output(raw: str) -> str:
    text = _ANSI_RE.sub("", raw).replace("\r\n", "\n")
    lines = []
    for line in text.split("\n"):
        # carriage returns overwrite the line (progress bars) — keep the final state
        lines.append(line.split("\r")[-1] if "\r" in line else line)
    text = "\n".join(lines)
    if len(text) > MAX_SEND:
        head, tail = text[: MAX_SEND // 2], text[-MAX_SEND // 2 :]
        text = f"{head}\n[… {len(text) - MAX_SEND} characters dropped by cyberlab bridge …]\n{tail}"
    return text


# ── commands ───────────────────────────────────────────────────────────────


def cmd_setup(args: argparse.Namespace) -> None:
    cfg = load_config()
    server = args.server or input(f"CyberLab URL [{cfg.get('server', 'http://127.0.0.1:7331')}]: ").strip() or cfg.get(
        "server", "http://127.0.0.1:7331"
    )
    token = args.token or getpass.getpass("Bridge token (CyberLab → Kali Bridge): ").strip() or cfg.get("token", "")
    cfg.update({"server": server.rstrip("/"), "token": token})
    ctx = Api(cfg).get("/context")
    save_config(cfg)
    info(f"connected to {BOLD(server)} {DIM(f'(config: {CONFIG_PATH})')}")
    print_context(ctx)


def print_context(ctx: dict) -> None:
    m, t, s, ins = ctx.get("mission"), ctx.get("task"), ctx.get("scope", {}), ctx.get("instructor", {})
    print(f"  {DIM('mission')}     {BOLD(m['code'] + '  ' + m['title']) if m else DIM('none active — open one in CyberLab')}")
    if m and m.get("target"):
        print(f"  {DIM('target')}      {m['target']}")
    print(f"  {DIM('task')}        {t['title'] if t else '—'}")
    entries = ", ".join(e["value"] for e in s.get("entries", [])) or "none"
    attested = GREEN("attested") if s.get("attested") else RED("NOT attested")
    print(f"  {DIM('scope')}       {entries} {DIM('·')} {attested}{DIM(' · loopback allowed') if s.get('allowLoopback') else ''}")
    print(f"  {DIM('instructor')}  {GREEN('online') if ins.get('online') else RED('offline')} {DIM('· ' + ins.get('detail', ''))}")


def cmd_status(args: argparse.Namespace) -> None:
    api = Api(load_config())
    info(f"{api.base}")
    print_context(api.get("/context"))


def cmd_task(args: argparse.Namespace) -> None:
    ctx = Api(load_config()).get("/context")
    t, m = ctx.get("task"), ctx.get("mission")
    if not t:
        fail("no active task — start or open a mission in CyberLab.")
    print(f"\n{AMBER(m['code'])}  {BOLD(t['title'])}  {DIM('[' + t['phase'] + ']')}\n")
    print(t["instruction"].strip(), "\n")
    print(f"{DIM('why ')} {t['rationale']}")
    print(f"{DIM('bring back')} {t['deliverable']}\n")


def send_capture(api: Api, payload: dict) -> dict:
    res = api.post("/captures", payload)
    where = res.get("missionId") or "inbox"
    msg = f"captured {DIM(res['id'])} → {BOLD(where)}"
    if res.get("outputWarnings"):
        msg += f" {RED('· out-of-scope addresses in output: ' + ', '.join(res['outputWarnings']))}"
    info(msg)
    return res


def cmd_run(args: argparse.Namespace) -> None:
    argv = list(args.command)
    if argv and argv[0] == "--":
        argv = argv[1:]
    if not argv:
        fail("nothing to run. Usage: cyberlab run -- nmap -sV 10.0.0.5")
    use_shell = len(argv) == 1 and re.search(r"[\s|;&<>$`]", argv[0]) is not None
    command = argv[0] if use_shell else shlex.join(argv)
    exec_argv = [os.environ.get("SHELL", "/bin/bash"), "-c", argv[0]] if use_shell else argv

    api = Api(load_config())
    resolved = resolve_local(candidate_hosts(command))
    verdict = scope_check(api, command, resolved)
    print_verdict(verdict)
    if verdict.get("status") == "out-of-scope":
        sys.exit(3)

    chunks: list[bytes] = []

    def reader(fd: int) -> bytes:
        data = os.read(fd, 4096)
        chunks.append(data)
        return data

    start = time.time()
    try:
        status = pty.spawn(exec_argv, reader)
    except FileNotFoundError:
        fail(f"command not found: {exec_argv[0]}", 127)
    duration_ms = int((time.time() - start) * 1000)
    exit_code = os.waitstatus_to_exitcode(status) if hasattr(os, "waitstatus_to_exitcode") else status >> 8

    if args.no_send:
        info(f"exit {exit_code} · not sent (--no-send)")
        return
    output = clean_output(b"".join(chunks).decode("utf-8", errors="replace"))
    send_capture(
        api,
        {
            "command": command,
            "label": args.label,
            "output": output,
            "exitCode": exit_code,
            "cwd": os.getcwd(),
            "host": socket.gethostname(),
            "durationMs": duration_ms,
            "missionId": args.mission,
            "resolved": resolved,
        },
    )
    info(DIM(f"exit {exit_code} · {duration_ms / 1000:.1f}s · `cyberlab explain` for analysis"))
    sys.exit(exit_code)


def cmd_pipe(args: argparse.Namespace) -> None:
    if sys.stdin.isatty():
        fail("pipe output into me, e.g.  nmap -sV 10.0.0.5 | cyberlab pipe -c 'nmap -sV 10.0.0.5'")
    data = []
    for line in sys.stdin:
        if not args.quiet:
            sys.stdout.write(line)
            sys.stdout.flush()
        data.append(line)
    api = Api(load_config())
    resolved: dict = {}
    if args.command:
        resolved = resolve_local(candidate_hosts(args.command))
        verdict = scope_check(api, args.command, resolved)
        if verdict.get("status") == "out-of-scope":
            print_verdict(verdict)
            fail("not sharing output from an out-of-scope command.", 3)
    send_capture(
        api,
        {
            "command": args.command,
            "label": args.label or "piped output",
            "output": clean_output("".join(data)),
            "host": socket.gethostname(),
            "missionId": args.mission,
            "resolved": resolved,
        },
    )


def cmd_send(args: argparse.Namespace) -> None:
    path = Path(args.file)
    if not path.is_file():
        fail(f"no such file: {path}")
    text = path.read_text(errors="replace")
    api = Api(load_config())
    send_capture(
        api,
        {
            "command": args.command,
            "label": args.label or path.name,
            "output": clean_output(text),
            "host": socket.gethostname(),
            "cwd": str(path.resolve().parent),
            "missionId": args.mission,
            "source": "file",
        },
    )


def stream_answer(api: Api, payload: dict) -> None:
    with api.stream("/ask", payload) as resp:
        print(f"\n{AMBER('instructor')} {DIM('─' * 52)}\n")
        while True:
            chunk = resp.read1(1024) if hasattr(resp, "read1") else resp.read(256)
            if not chunk:
                break
            sys.stdout.write(chunk.decode("utf-8", errors="replace"))
            sys.stdout.flush()
    print(f"\n{DIM('─' * 63)}")
    print(DIM("  The answer is saved in your mission's instructor panel.\n"))


def cmd_ask(args: argparse.Namespace) -> None:
    question = " ".join(args.question).strip()
    if not question:
        fail('usage: cyberlab ask "why is port 445 filtered but 139 open?"')
    stream_answer(Api(load_config()), {"question": question, "lastCapture": args.last})


def cmd_explain(args: argparse.Namespace) -> None:
    extra = " ".join(args.focus).strip()
    q = "Explain my last terminal output: what it shows, what it implies, what it does not tell me, and what I should investigate next — and why."
    if extra:
        q += f" Focus: {extra}"
    stream_answer(Api(load_config()), {"question": q, "lastCapture": True})


def cmd_check(args: argparse.Namespace) -> None:
    argv = list(args.command)
    if argv and argv[0] == "--":
        argv = argv[1:]
    command = argv[0] if len(argv) == 1 else shlex.join(argv)
    v = scope_check(Api(load_config()), command)
    print_verdict(v)
    if v.get("status") != "out-of-scope":
        for r in v.get("reasons", []):
            print(DIM(f"  · {r}"), file=sys.stderr)
    sys.exit(3 if v.get("status") == "out-of-scope" else 0)


def cmd_scope(args: argparse.Namespace) -> None:
    s = Api(load_config()).get("/context").get("scope", {})
    print(f"\n{BOLD('Authorised scope')}  {GREEN('attested') if s.get('attested') else RED('not attested')}\n")
    for e in s.get("entries", []):
        print(f"  {e['value']:<24} {DIM(e.get('label') or '')}")
    if s.get("allowLoopback"):
        print(f"  {'127.0.0.0/8':<24} {DIM('loopback (local Docker labs)')}")
    if not s.get("entries"):
        print(DIM("  (no targets — add your lab in CyberLab → Scope & Lab)"))
    print()


def main() -> None:
    p = argparse.ArgumentParser(prog="cyberlab", description="Kali bridge for CyberLab.", formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--version", action="version", version=f"cyberlab bridge {VERSION}")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("setup", help="connect to CyberLab")
    s.add_argument("--server")
    s.add_argument("--token")
    s.set_defaults(fn=cmd_setup)

    sub.add_parser("status", help="show mission, task, scope, instructor").set_defaults(fn=cmd_status)
    sub.add_parser("task", help="print the current task").set_defaults(fn=cmd_task)
    sub.add_parser("scope", help="show authorised scope").set_defaults(fn=cmd_scope)

    r = sub.add_parser("run", help="scope-check, run, capture and share a command")
    r.add_argument("-l", "--label")
    r.add_argument("-m", "--mission", help="mission id (defaults to the active mission)")
    r.add_argument("--no-send", action="store_true", help="run with scope check but don't share output")
    r.add_argument("command", nargs=argparse.REMAINDER)
    r.set_defaults(fn=cmd_run)

    pp = sub.add_parser("pipe", help="share piped output")
    pp.add_argument("-c", "--command", help="the command that produced the output (scope-checked)")
    pp.add_argument("-l", "--label")
    pp.add_argument("-m", "--mission")
    pp.add_argument("-q", "--quiet", action="store_true", help="don't echo input")
    pp.set_defaults(fn=cmd_pipe)

    sd = sub.add_parser("send", help="share a file")
    sd.add_argument("file")
    sd.add_argument("-c", "--command")
    sd.add_argument("-l", "--label")
    sd.add_argument("-m", "--mission")
    sd.set_defaults(fn=cmd_send)

    a = sub.add_parser("ask", help="ask the instructor")
    a.add_argument("--last", action="store_true", help="attach your last capture")
    a.add_argument("question", nargs=argparse.REMAINDER)
    a.set_defaults(fn=cmd_ask)

    e = sub.add_parser("explain", help="analyse your last capture")
    e.add_argument("focus", nargs=argparse.REMAINDER)
    e.set_defaults(fn=cmd_explain)

    ck = sub.add_parser("check", help="scope-check a command without running it")
    ck.add_argument("command", nargs=argparse.REMAINDER)
    ck.set_defaults(fn=cmd_check)

    args = p.parse_args()
    try:
        args.fn(args)
    except KeyboardInterrupt:
        print()
        sys.exit(130)


if __name__ == "__main__":
    main()
