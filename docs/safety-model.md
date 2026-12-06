# Safety model

CyberLab trains offensive skills, so its guardrails are enforced in code, not left to your good intentions.

## Authorisation and scope

- **Explicit scope.** Practical work is restricted to the targets listed in **Scope & Lab**: single IPs, CIDR blocks, last-octet ranges, wildcards and hostnames (including `*.lab`).
- **Attestation.** Scope must be attested ("I own these systems or hold explicit written authorisation…"). Changing the target list removes the attestation until you re-attest. Without attestation, every command with a target is refused. Loopback (Docker labs on Kali) is allowed separately with its own toggle.
- **Checks before execution.** `cyberlab run`, `check` and `pipe -c` extract every target from the command and refuse if any is outside scope. The bridge exits with code 3 and nothing runs.
- **Checks after execution.** Every capture is scanned for IPv4 addresses outside scope. Out-of-scope captures can't be submitted for review, and outside addresses that appear in output are flagged with "don't pursue".
- **Instructor boundary.** The system prompt tells the instructor to guide practical work only against the attested scope.

The scope engine is deliberately conservative. Anything that looks like a target is checked. Tool flags and filenames with common extensions are ignored. The tests are in `server/scope.test.ts`.

## Execution control

CyberLab has no way to run commands. The server exposes no exec endpoint. The bridge runs only the command you typed, and only after the scope check passes. The instructor's answers are text that you can read, question and decide whether to act on.

## Instructor content policy

The instructor's system prompt sets these boundaries:

- It teaches mechanisms, methodology and interpretation.
- Controlled exploitation means **public, well-documented techniques against intentionally vulnerable lab targets**. That includes Metasploitable modules, DVWA and Juice Shop challenges, and known misconfigurations. The focus is minimal proof, impact and remediation.
- It does **not** write novel exploit code, malware, persistence implants or detection-evasion techniques.
- It never invents terminal output. If it hasn't seen the evidence, it says so.
- Every exploitation mission has a defensive angle: what the attack looks like in logs, and how to fix it.

When the API declines a request (`stop_reason: refusal`), the refusal is shown as a refusal and is not stored as instruction. Server-side fallbacks can be turned off with `CYBERLAB_FALLBACKS=off`.

## Workstation exposure

- By default the server binds `127.0.0.1`, and the UI and API refuse any non-loopback client.
- The bridge endpoints (`/api/agent/*`) need a bearer token, compared in constant time. You can rotate it at any time.
- Data lives in one local JSON file. Only instructor requests leave the machine, and those go to the Anthropic API.
