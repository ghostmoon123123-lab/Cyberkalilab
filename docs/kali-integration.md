# Kali integration

The design rule is **AI guidance in context, with execution always in your hands**. CyberLab never executes anything by itself. Commands run only when you type them in your terminal.

Below are the integration options, from the most integrated to the least.

## 1. Wrapped runs: `cyberlab run`

```bash
cyberlab run -- nmap -sV -sC -p- 192.168.56.101
cyberlab run 'gobuster dir -u http://dvwa.lab -w /usr/share/wordlists/dirb/common.txt | tee gb.txt'
```

1. The bridge pulls every target out of the command line: IPs, CIDRs, ranges, wildcards and hostnames. It resolves hostnames **on Kali**, using your `/etc/hosts`, and asks the workstation for a verdict.
2. If any target is outside your attested scope, it **refuses and exits with code 3**. Nothing runs.
3. If the command is in scope, it runs inside a real PTY. You see live, colourised output and can interact with the tool as usual. The output is captured, cleaned of ANSI escapes and filed to your active mission. Output that mentions addresses outside scope is flagged.

This option gives the strongest guarantees. Use it for anything that touches a target.

## 2. Side-by-side tmux

The workflow most people settle on:

```bash
tmux new -s lab \; split-window -h \; select-pane -L
# left: your shell          right: questions
cyberlab ask "nmap says 139 open but 445 filtered — what does that combination usually mean?"
cyberlab ask --last "what would you verify first and why?"
cyberlab explain            # analyst reading of your last capture
cyberlab task               # what am I supposed to be doing again?
```

Answers stream into the terminal and are saved to the mission's chat, so the workspace stays in sync. The instructor can see your mission, your current task, your scope, recent captures and your skill profile.

## 3. After the fact: `pipe` and `send`

When you already have the output, such as a pcap you analysed, a saved scan or a tool you ran outside the wrapper:

```bash
tcpdump -nn -r capture.pcap 'tcp port 21' | cyberlab pipe -c "tcpdump -nn -r capture.pcap 'tcp port 21'"
cyberlab send loot/enum4linux-192.168.56.101.txt
```

If you pass a command with `-c`, it is scope-checked. The output itself is always scanned for out-of-scope addresses.

## 4. Browser only

Paste output into the workspace's evidence panel. The review pipeline is the same and nothing needs installing, but you give up the pre-execution scope check.

## Network layouts

| Layout | Setup |
|---|---|
| CyberLab runs **on Kali** | Nothing extra. The bridge talks to `127.0.0.1:7331`. |
| Kali is a **VM**, CyberLab runs on the host | Start CyberLab with `CYBERLAB_HOST=<host-only adapter IP>`, for example `192.168.56.1`. Then run `cyberlab setup --server http://192.168.56.1:7331 --token …`. The UI still only answers loopback. Only the token-authenticated bridge endpoints are reachable from the VM. |
| Prefer not to bind beyond loopback | From Kali: `ssh -N -L 7331:127.0.0.1:7331 you@host`, then pair with `http://127.0.0.1:7331`. |

## Bridge reference

```
cyberlab setup --server URL --token TOKEN   pair with the workstation (config: ~/.config/cyberlab/bridge.json, 0600)
cyberlab status                             link, active mission, scope summary
cyberlab task                               current task for the active mission
cyberlab scope                              authorised targets
cyberlab check -- <command>                 dry-run scope check, never executes
cyberlab run -- <argv…> | run '<shell>'     scope-check, run in PTY, capture
cyberlab pipe [-c CMD] [-l LABEL]           capture stdin
cyberlab send FILE                          capture a file
cyberlab ask [--last] "question"            ask the instructor (streams)
cyberlab explain                            analyse the last capture
```

The bridge uses only the Python 3 standard library and is a single file, so you can read all of it before you install it. To revoke a paired client, use **Kali Bridge → Rotate**.

## Ideas explored but not built (by design)

- **An instructor that executes commands for you.** Rejected. It takes away the decision you're trying to learn, and it conflicts with keeping execution under your control.
- **Shell-hook capture** of every command via `PROMPT_COMMAND` or `preexec`. Rejected because it captures too much (passwords typed into tools, unrelated work) and skips the scope check before execution. The explicit wrapper is the better trade.
- **asciinema or `script` recordings.** These work with `send`, but full sessions are noisy. One focused capture per question gives better reviews.
