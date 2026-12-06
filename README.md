# CyberLab

A training workstation that runs next to your Kali Linux setup. It is built for someone who already knows Kali and Nmap and wants to learn how to chain tools and techniques into a complete penetration-testing investigation.

You work in your own terminal. CyberLab gives you one task at a time. It takes the evidence you capture from Kali and has Claude review your reasoning, acting as your instructor. It then adapts your next task to the understanding you showed.

```
┌──────────── Kali (your terminal, your decisions) ─────────────┐        ┌──────── CyberLab workstation ────────┐
│ $ cyberlab run -- nmap -sV -p- 192.168.56.101                 │        │ Ops Center · Missions · Workspace     │
│   ├─ scope check (refused + exit 3 if out of scope)           │──────▶ │ evidence → Claude review → next task  │
│   ├─ runs in a real PTY, you watch live output                │        │ findings · notes · debrief · report   │
│   └─ capture filed to the active mission                      │ ◀───── │ cyberlab ask / explain (streams back) │
└───────────────────────────────────────────────────────────────┘        └───────────────────────────────────────┘
```

## What's inside

| Area | What it gives you |
|---|---|
| **Ops Center** | Three daily directives: practise, analyse and document. Also KPIs, your active investigation, a capability matrix, methodology coverage by phase, a 14-day activity strip, recommended missions, recent notes and closed investigations. |
| **Missions** | 19 investigations across 8 tracks: Reconnaissance, Enumeration, Network Security, Web Application, Vulnerability Analysis, Controlled Exploitation, Defensive Security, and a Capstone against an unfamiliar box. Tiers are guidance, not gates. |
| **Mission workspace** | Objectives, an investigation timeline, briefing and lab setup. It shows **one current task** at a time, each with *why this matters*, *bring back* and graded hints. You get a terminal-capture evidence panel, an analysis box, the instructor's review and adaptation, an instructor chat that knows the mission context, a findings register, mission notes, a debrief and a Markdown report export. |
| **Drills** | 12 short exercises in reading real tool output: nmap reasons, gobuster noise, SMB null sessions, tcpdump, auth.log, nikto, headers, searchsploit, `sudo -l`, FTP captures and critiquing a scan. Claude grades each answer against an expert rubric. |
| **Instructor** | A console for conversations that span missions: planning your week, explaining concepts, quizzes. |
| **Field Notes** | Markdown notes with tags and pins. They link to missions and autosave. |
| **Kali Bridge** | Install and pairing steps, link status, a live capture feed and a command cheatsheet. |
| **Scope & Lab** | Authorised targets (IP, CIDR, range, wildcard, hostname), an attestation, a loopback toggle, a command tester and lab setup guides. |

### How the instructor teaches

- **It assumes you're not a beginner.** Your profile says you're comfortable with Kali, Nmap and scanning. It doesn't re-explain those, and it pushes on methodology, interpretation and judgement.
- **It asks for your hypothesis first.** It explains *why* before *how*, and gives you the reasoning to choose a command, not just the command.
- **It reviews each submission.** You get an understanding score (0–4), strengths and gaps, objectives met, suggested findings, and changes to your skill profile that are based only on evidence.
- **It adapts the next task to that score.** At ≤1 it scaffolds the same idea. At 2 it consolidates from a new angle. At ≥3 it advances or adds complexity. The authored path stays as the backbone.
- **It debriefs you at the end of each mission.** You get a grade from Foundational to Independent, what you did well and what to practise next.

Without credentials, CyberLab runs in **offline mode**. Missions follow their authored path with structured self-review, and drills show the reference answer and rubric.

## Quick start

Requirements: Node 20+ on the machine that runs CyberLab, and Python 3 on Kali (standard library only).

```bash
npm install
ant auth login        # or: export ANTHROPIC_API_KEY=...
npm run build
npm start             # → http://127.0.0.1:7331
```

For development, `npm run dev` starts the API on :7331 and Vite with hot reload on :5173.

Then:

1. Go to **Scope & Lab**. Add your lab network, for example `192.168.56.0/24`, and attest that you own or are authorised to test it.
2. Go to **Kali Bridge**. Copy the install and `cyberlab setup` commands onto Kali.
3. In **Missions**, start one. Do the task in Kali with `cyberlab run -- <command>`, select the captures and write your analysis. Then submit.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | API key. `ant auth login` works too and is picked up automatically. |
| `CYBERLAB_MODEL` | `claude-opus-5-5` | Instructor model |
| `CYBERLAB_CHAT_EFFORT` / `CYBERLAB_REVIEW_EFFORT` | `medium` / `high` | Reasoning effort for chat and for reviews |
| `CYBERLAB_FALLBACKS` | on | Set `off` to disable server-side model fallback when a request is refused |
| `CYBERLAB_PORT` | `7331` | HTTP port |
| `CYBERLAB_HOST` | `127.0.0.1` | Bind address. Set it to a host-only interface IP if Kali is a VM. |
| `CYBERLAB_ALLOW_REMOTE_UI` | off | By default the UI and API answer loopback only. The bridge endpoints use a token. |
| `CYBERLAB_DATA` | `data/cyberlab.json` | Location of the local data store |

All of your data stays in one local JSON file. Nothing leaves your machine except the instructor requests to the Anthropic API.

## Scripts

```bash
npm run dev         # API + Vite dev server
npm run build       # production web build → dist/web
npm start           # serve API + built UI
npm run typecheck   # web + server
npm test            # scope engine tests
```

## Documentation

- [docs/kali-integration.md](docs/kali-integration.md): the integration options and how each one keeps you in control
- [docs/safety-model.md](docs/safety-model.md): scope enforcement, authorisation and what the instructor won't do
- [docs/architecture.md](docs/architecture.md): how the code is laid out and how a submission moves through it
- [docs/labs.md](docs/labs.md): recommended lab targets and network layouts

## Ground rules

CyberLab is for **systems you own or are explicitly authorised to test**. It enforces that rule with tooling, not only a disclaimer, and the instructor follows the same rule. The controlled-exploitation missions use public, well-documented techniques against intentionally vulnerable labs. They emphasise minimal proof, impact and remediation, and they never involve writing novel exploits, malware or evasion.
