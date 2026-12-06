import { useState } from "react";
import { Eye, EyeOff, RefreshCw } from "lucide-react";
import type { Capture } from "../../../shared/types";
import { api } from "../api";
import { timeAgo, useApi, useApp } from "../state";
import { CaptureCard, CopyButton, Empty, Panel } from "../ui";

interface BridgeInfo {
  token: string;
  lastSeen: string | null;
  lastHost: string | null;
  lastClientVersion: string | null;
  version: string;
}

function Code({ children }: { children: string }) {
  return (
    <div className="codeline">
      <code>{children}</code>
      <CopyButton text={children} />
    </div>
  );
}

const CHEATSHEET: [string, string][] = [
  ["cyberlab status", "Connection, active mission, scope summary"],
  ["cyberlab task", "Print the current task for your active mission"],
  ["cyberlab scope", "Show your authorised targets"],
  ["cyberlab check -- nmap -sV 10.0.0.5", "Dry-run a command against scope without executing it"],
  ["cyberlab run -- nmap -sV -p- 192.168.56.101", "Scope-check, run in a PTY (you see live output), capture to the mission"],
  ["cyberlab run 'nikto -h http://127.0.0.1:3000 | tee nikto.txt'", "Shell form for pipes/redirects — targets are still checked"],
  ["sudo tcpdump -nn -r cap.pcap | cyberlab pipe -c 'tcpdump -r cap.pcap'", "Capture output of something you already ran"],
  ["cyberlab send loot/enum4linux.txt", "Send a saved file as evidence"],
  ["cyberlab ask --last \"why is 139 open but 445 filtered?\"", "Ask the instructor about your last capture, answer streams to the terminal"],
  ["cyberlab explain", "Instructor's analyst reading of the last capture"],
];

export function Bridge() {
  const { data: info, reload } = useApi<BridgeInfo>("/bridge");
  const { data: feed } = useApi<Capture[]>("/captures?limit=12");
  const { boot, go, toast, mission } = useApp();
  const [reveal, setReveal] = useState(false);
  const origin = window.location.origin.replace(":5173", ":7331");
  const connected = info?.lastSeen && Date.now() - new Date(info.lastSeen).getTime() < 10 * 60_000;

  async function rotate() {
    if (!confirm("Rotate the bridge token? Existing Kali bridge configs stop working until you re-run setup.")) return;
    await api.post("/bridge/rotate", {});
    reload();
    toast("Token rotated — re-run setup on Kali", "info");
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Environment</div>
          <h1>Kali Bridge</h1>
          <p>
            A small stdlib-only Python CLI on your Kali box. You keep typing commands yourself — the bridge checks each target against your
            authorised scope, runs it in a real PTY so you see live output, and files the output as evidence for the instructor.
          </p>
        </div>
      </div>

      <div className="grid g-12">
        <div className="span-7 stack" style={{ gap: 14, alignContent: "start" }}>
          <Panel title="1 · Install on Kali">
            <ol className="steps">
              <li>
                <div className="t">Download the bridge</div>
                <Code>{`mkdir -p ~/.local/bin && curl -fsSL ${origin}/bridge/cyberlab.py -o ~/.local/bin/cyberlab && chmod +x ~/.local/bin/cyberlab`}</Code>
                <div className="hint">
                  Read it first if you like — it's ~500 lines of Python with no dependencies. If Kali is a VM and CyberLab runs on the host, start
                  CyberLab with <code>CYBERLAB_HOST=&lt;host-only IP&gt;</code> or tunnel: <code>ssh -L 7331:127.0.0.1:7331 you@host</code>.
                </div>
              </li>
              <li>
                <div className="t">Pair it with this workstation</div>
                <Code>{`cyberlab setup --server ${origin} --token ${reveal && info ? info.token : "<token>"}`}</Code>
                <div className="row" style={{ marginTop: 8 }}>
                  <span className="mono dim" style={{ fontSize: 12 }}>
                    token {reveal && info ? info.token : "•".repeat(24)}
                  </span>
                  <button className="btn sm ghost" onClick={() => setReveal(!reveal)}>
                    {reveal ? <EyeOff size={12} /> : <Eye size={12} />} {reveal ? "Hide" : "Reveal"}
                  </button>
                  {info && <CopyButton text={info.token} label="Copy token" />}
                  <span className="spacer" />
                  <button className="btn sm ghost danger" onClick={rotate}>
                    <RefreshCw size={12} /> Rotate
                  </button>
                </div>
              </li>
              <li>
                <div className="t">Verify</div>
                <Code>cyberlab status</Code>
              </li>
            </ol>
          </Panel>

          <Panel title="2 · Daily use">
            <div className="cheats">
              {CHEATSHEET.map(([cmd, what]) => (
                <div key={cmd} className="cheat">
                  <code>{cmd}</code>
                  <span>{what}</span>
                </div>
              ))}
            </div>
            <div className="hint" style={{ marginTop: 10 }}>
              Exit code 3 means the bridge refused because a target is outside scope — nothing was executed.
            </div>
          </Panel>

          <Panel title="Integration modes">
            <div className="stack" style={{ gap: 12, fontSize: 13 }}>
              <div>
                <b>Wrapped runs</b> <span className="muted">— </span>
                <span className="ink1">
                  <code>cyberlab run</code> for anything that touches a target. Strongest guarantees: pre-execution scope check plus clean capture.
                </span>
              </div>
              <div>
                <b>Side-by-side tmux</b> <span className="muted">— </span>
                <span className="ink1">
                  Left pane your shell, right pane <code>cyberlab ask</code>. Answers stream into the terminal; nothing ever executes on its own.
                </span>
              </div>
              <div>
                <b>After the fact</b> <span className="muted">— </span>
                <span className="ink1">
                  <code>pipe</code> and <code>send</code> for tool output you already have (pcaps, saved scans). Output is scope-scanned on arrival.
                </span>
              </div>
              <div>
                <b>Browser only</b> <span className="muted">— </span>
                <span className="ink1">Paste output into the mission workspace. Same review pipeline, no install.</span>
              </div>
            </div>
          </Panel>
        </div>

        <div className="span-5 stack" style={{ gap: 14, alignContent: "start" }}>
          <Panel title="Link status">
            <div className="kv">
              <span>State</span>
              <span>
                <span className={`led ${connected ? "on" : info?.lastSeen ? "warn" : ""}`} /> {connected ? "Connected" : info?.lastSeen ? "Idle" : "Never paired"}
              </span>
              <span>Last contact</span>
              <span className="mono">{timeAgo(info?.lastSeen ?? null)}</span>
              <span>Host</span>
              <span className="mono">{info?.lastHost ?? "—"}</span>
              <span>Client</span>
              <span className="mono">
                {info?.lastClientVersion ?? "—"} {info && info.lastClientVersion && info.lastClientVersion !== info.version && <span className="amber">(server expects {info.version})</span>}
              </span>
              <span>Scope</span>
              <span className="mono">{boot.scope.attested ? `${boot.scope.entries.length} attested target(s)` : "not attested — runs refused"}</span>
            </div>
          </Panel>

          <Panel title="Live capture feed" meta={<span>newest first</span>} flush>
            {(feed ?? []).length === 0 ? (
              <Empty title="No captures yet">Run something through the bridge and it appears here instantly.</Empty>
            ) : (
              <div className="stack" style={{ gap: 8, padding: 10 }}>
                {(feed ?? []).map((c) => (
                  <CaptureCard
                    key={c.id}
                    capture={c}
                    compact
                    actions={
                      c.missionId ? (
                        <button className="btn sm ghost" onClick={() => go({ name: "mission", id: c.missionId! })}>
                          {mission(c.missionId)?.code ?? "mission"}
                        </button>
                      ) : boot.activeMissionId ? (
                        <button className="btn sm ghost" onClick={() => api.patch(`/captures/${c.id}`, { missionId: boot.activeMissionId })}>
                          → {mission(boot.activeMissionId)?.code}
                        </button>
                      ) : (
                        <span className="dim">unassigned</span>
                      )
                    }
                  />
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
