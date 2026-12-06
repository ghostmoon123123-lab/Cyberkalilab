import { useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, ClipboardPaste, Download, Flag, Lightbulb, MessageSquareText, Play, RotateCcw, Send, ShieldAlert, Sparkles, Target } from "lucide-react";
import type { Assessment, Capture, Mission, MissionState, MissionSummary, Submission, TaskRecord } from "../../../shared/types";
import { SKILL_LABEL } from "../../../shared/catalog/foundation";
import { api } from "../api";
import { fmtDate, timeAgo, useApi, useApp } from "../state";
import { CaptureCard, Empty, Markdown, Pips, Tabs, UnderstandingBar } from "../ui";
import { Chat, type ChatHandle } from "../components/Chat";
import { FindingsPanel, MissionNotes } from "./WorkspaceSide";

export function Workspace({ missionId }: { missionId: string }) {
  const { data: summary, error } = useApi<MissionSummary>(`/missions/${missionId}`);
  const { boot } = useApp();

  useEffect(() => {
    if (summary?.state?.status === "active" && boot.activeMissionId !== missionId) {
      api.post(`/missions/${missionId}/activate`).catch(() => undefined);
    }
  }, [summary?.state?.status, missionId, boot.activeMissionId]);

  if (error) return <div className="page crit">{error}</div>;
  if (!summary) return <div className="page muted">Loading…</div>;
  if (!summary.state) return <Briefing summary={summary} />;
  return <ActiveWorkspace mission={summary.mission} state={summary.state} />;
}

// ── Pre-start briefing ─────────────────────────────────────────────────────

function Briefing({ summary }: { summary: MissionSummary }) {
  const { boot, go, toast, mission: findMission } = useApp();
  const m = summary.mission;
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const labs = m.labs.map((id) => boot.catalog.labs.find((l) => l.id === id)!).filter(Boolean);
  const scopeReady = boot.scope.attested && boot.scope.entries.length > 0;

  async function start() {
    setBusy(true);
    try {
      await api.post(`/missions/${m.id}/start`, { target });
      toast(`${m.code} started — first task is ready.`);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <div className="page-head">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <span className="mono amber">{m.code}</span>
            <span className="badge">TIER {m.tier}</span>
            <span className="badge">{boot.catalog.tracks.find((t) => t.id === m.track)?.label}</span>
            <span className="muted" style={{ fontSize: 12 }}>
              ~{m.estMinutes} min
            </span>
          </div>
          <h1>{m.title}</h1>
          <p>{m.summary}</p>
        </div>
      </div>

      <div className="grid g-12">
        <div className="span-7 stack" style={{ gap: 14, alignContent: "start" }}>
          <div className="panel">
            <div className="panel-head">
              <span className="label">Briefing</span>
            </div>
            <div className="panel-body">
              <Markdown>{m.briefing}</Markdown>
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">
              <span className="label">Objectives</span>
            </div>
            <div className="panel-body">
              {m.objectives.map((o, i) => (
                <div key={o.id} className="objective">
                  <span className="mono dim">{String(i + 1).padStart(2, "0")}</span>
                  {o.text}
                </div>
              ))}
              <div className="divider" />
              <div className="label" style={{ marginBottom: 6 }}>
                Defensive angle
              </div>
              <div className="ink1" style={{ fontSize: 12.5 }}>
                {m.defensiveAngle}
              </div>
            </div>
          </div>
        </div>

        <div className="span-5 stack" style={{ gap: 14, alignContent: "start" }}>
          <div className="panel">
            <div className="panel-head">
              <span className="label">Begin investigation</span>
            </div>
            <div className="panel-body stack">
              {!summary.prerequisitesMet && (
                <div className="callout">
                  <span className="label">Recommended first</span>
                  {summary.missingPrerequisites.map((p) => findMission(p)?.code).join(", ")} — you can start anyway if you already have those skills.
                </div>
              )}
              {!scopeReady && (
                <div className="callout crit">
                  <span className="label">Scope not attested</span>
                  You can read the briefing, but list and attest your lab targets before practical work.{" "}
                  <a href="#/scope" onClick={(e) => (e.preventDefault(), go({ name: "scope" }))}>
                    Scope & Lab →
                  </a>
                </div>
              )}
              <div className="field">
                <label className="label" htmlFor="target">
                  Lab target
                </label>
                <input
                  id="target"
                  className="input mono"
                  placeholder={labs[0]?.exampleScope ?? "192.168.56.101"}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
                <span className="hint">The host or range you'll work against. It must be inside your authorised scope.</span>
              </div>
              <button className="btn primary" disabled={busy} onClick={start} style={{ justifySelf: "start" }}>
                {busy ? <span className="spinner" /> : <Play size={13} />} Start {m.code}
              </button>
            </div>
          </div>

          {labs.map((l) => (
            <div key={l.id} className="panel">
              <div className="panel-head">
                <span className="label">Lab · {l.name}</span>
                <div className="meta">{l.kind}</div>
              </div>
              <div className="panel-body">
                <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>
                  {l.description}
                </p>
                <Markdown>{l.setup}</Markdown>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Active workspace ───────────────────────────────────────────────────────

type SideTab = "instructor" | "findings" | "notes";

function ActiveWorkspace({ mission, state }: { mission: Mission; state: MissionState }) {
  const { go, toast, reviewing, boot } = useApp();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [side, setSide] = useState<SideTab>("instructor");
  const [chatAttachment, setChatAttachment] = useState<Capture | null>(null);
  const chatRef = useRef<ChatHandle | null>(null);
  const isReviewing = !!reviewing[mission.id];

  const current = state.tasks.find((t) => t.id === state.currentTaskId) ?? null;
  const selected = state.tasks.find((t) => t.id === selectedTaskId) ?? current ?? state.tasks[state.tasks.length - 1];
  const viewingCurrent = !!current && selected?.id === current.id;

  const lastAssessed = useMemo(() => [...state.submissions].reverse().find((s) => s.assessment), [state.submissions]);

  async function toggleObjective(id: string, met: boolean) {
    await api.post(`/missions/${mission.id}/objectives/${id}`, { met });
  }

  async function completeMission() {
    if (!confirm("Close this investigation and generate your debrief?")) return;
    try {
      toast("Generating debrief…");
      await api.post(`/missions/${mission.id}/complete`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function reset() {
    if (!confirm(`Reset ${mission.code}? All tasks, chat and findings for this mission will be deleted.`)) return;
    await api.del(`/missions/${mission.id}`);
    go({ name: "missions" });
  }

  function explain(c: Capture) {
    setSide("instructor");
    chatRef.current?.ask("Explain this output: what it shows, what it implies, what it does not tell me, and what I should investigate next — and why.", c.id);
  }

  return (
    <div className="ws">
      {/* LEFT ─ brief, objectives, timeline */}
      <aside className="ws-col ws-left">
        <div className="ws-section">
          <span className="label">Objectives · {state.objectivesMet.length}/{mission.objectives.length}</span>
          {mission.objectives.map((o) => {
            const met = state.objectivesMet.includes(o.id);
            return (
              <label key={o.id} className={`objective checkbox ${met ? "met" : ""}`}>
                <input type="checkbox" checked={met} onChange={(e) => toggleObjective(o.id, e.target.checked)} disabled={state.status === "completed"} />
                <span>{o.text}</span>
              </label>
            );
          })}
        </div>
        <div className="ws-section">
          <span className="label">Investigation path</span>
          <div className="timeline">
            {state.tasks.map((t, i) => {
              const sub = state.submissions.filter((s) => s.taskId === t.id).pop();
              return (
                <div
                  key={t.id}
                  className={`tl-item ${t.id === state.currentTaskId ? "current" : ""} ${t.status === "done" ? "done" : ""} ${selected?.id === t.id ? "selected" : ""}`}
                  onClick={() => setSelectedTaskId(t.id)}
                >
                  <span className="tl-dot">{i + 1}</span>
                  <div>
                    <div className="tl-title">{t.title}</div>
                    <div className="tl-meta">
                      <span>{t.phase}</span>
                      {t.source === "instructor" && (
                        <span className="amber" title="Generated for you by the instructor">
                          adaptive
                        </span>
                      )}
                      {sub?.assessment && (
                        <span className="understanding" title={`Understanding ${sub.assessment.understanding}/4`}>
                          {[1, 2, 3, 4].map((n) => (
                            <i key={n} className={n <= sub.assessment!.understanding ? "on" : ""} style={{ width: 8, height: 3 }} />
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="ws-section">
          <span className="label">Briefing</span>
          <Markdown>{mission.briefing}</Markdown>
        </div>
        <div className="ws-section">
          <span className="label">Lab</span>
          {mission.labs.map((l) => (
            <div key={l} className="muted" style={{ fontSize: 12.5 }}>
              {boot.catalog.labs.find((x) => x.id === l)?.name}
            </div>
          ))}
        </div>
      </aside>

      {/* CENTER ─ task, evidence, analysis, review */}
      <section className="ws-col ws-center">
        <div className="ws-head">
          <div className="row wrap" style={{ gap: 10, rowGap: 8 }}>
            <span className="mono amber" style={{ whiteSpace: "nowrap" }}>{mission.code}</span>
            <span className="badge">TIER {mission.tier}</span>
            {state.status === "completed" ? <span className="badge ok">Completed · {state.debrief?.grade}</span> : <span className="badge amber">Active</span>}
            <TargetEditor missionId={mission.id} value={state.target} disabled={state.status === "completed"} />
            <span className="spacer" />
            <a className="btn sm ghost" href={`/api/missions/${mission.id}/report`} title="Download Markdown report">
              <Download size={13} /> Report
            </a>
            {state.status === "active" && (
              <button className="btn sm" onClick={completeMission} disabled={isReviewing}>
                <Flag size={13} /> Complete
              </button>
            )}
            <button className="btn sm icon ghost danger" onClick={reset} title="Reset mission">
              <RotateCcw size={13} />
            </button>
          </div>
          <h1>{mission.title}</h1>
        </div>

        <div className="ws-body">
          {state.status === "completed" && state.debrief && viewingCurrent === false && !selectedTaskId && <DebriefView state={state} />}

          {state.status === "active" && !current && (
            <div className="callout ok" style={{ marginBottom: 16 }}>
              <span className="label">Path complete</span>
              Every task on this path has been reviewed. Check your objectives and findings, then <b>Complete</b> the mission to receive your debrief.
            </div>
          )}

          {lastAssessed && viewingCurrent && state.status === "active" && (
            <ReviewCard
              assessment={lastAssessed.assessment!}
              title={`Review · ${state.tasks.find((t) => t.id === lastAssessed.taskId)?.title ?? ""}`}
              missionId={mission.id}
              collapsedByDefault={false}
            />
          )}

          {selected && (state.status === "active" || selectedTaskId) && (
            <TaskCard task={selected} missionId={mission.id} isCurrent={viewingCurrent} />
          )}

          {selected && !viewingCurrent && (state.status === "active" || selectedTaskId) && <PastSubmission state={state} task={selected} missionId={mission.id} />}

          {viewingCurrent && current && <Submit mission={mission} task={current} onExplain={explain} onAttach={(c) => (setChatAttachment(c), setSide("instructor"))} reviewing={isReviewing} />}

          {state.status === "completed" && selectedTaskId && (
            <button className="btn sm ghost" style={{ marginTop: 16 }} onClick={() => setSelectedTaskId(null)}>
              ← Back to debrief
            </button>
          )}
        </div>
      </section>

      {/* RIGHT ─ instructor / findings / notes */}
      <aside className="ws-col ws-side">
        <Tabs<SideTab>
          value={side}
          onChange={setSide}
          items={[
            { id: "instructor", label: <><MessageSquareText size={13} /> Instructor</> },
            { id: "findings", label: <><Target size={13} /> Findings</>, count: state.findings.length },
            { id: "notes", label: <><BookMarked size={13} /> Notes</> },
          ]}
        />
        <div style={{ display: side === "instructor" ? "flex" : "none", flex: 1, minHeight: 0 }}>
          <Chat
            endpoint={`/missions/${mission.id}/chat`}
            register={(h) => (chatRef.current = h)}
            attachment={chatAttachment}
            onClearAttachment={() => setChatAttachment(null)}
            emptyHint="It sees your mission, current task, scope, recent captures and skill profile."
            prompts={[
              "Before I run anything — what should I be trying to learn in this task?",
              "I'm stuck. Give me a nudge, not the answer.",
              "What would a defender see from what I've done so far?",
            ]}
          />
        </div>
        {side === "findings" && <FindingsPanel mission={mission} state={state} />}
        {side === "notes" && <MissionNotes mission={mission} />}
      </aside>
    </div>
  );
}

function TargetEditor({ missionId, value, disabled }: { missionId: string; value: string; disabled: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="label">Target</span>
      <input
        className="input mono"
        style={{ width: 170, height: 24, padding: "0 8px", fontSize: 12 }}
        value={v}
        disabled={disabled}
        placeholder="not set"
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && api.patch(`/missions/${missionId}`, { target: v })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </span>
  );
}

// ── Task card ──────────────────────────────────────────────────────────────

function TaskCard({ task, missionId, isCurrent }: { task: TaskRecord; missionId: string; isCurrent: boolean }) {
  const revealed = task.hints.slice(0, task.hintsUsed ?? 0);
  return (
    <article className="task-card" style={{ marginTop: 16 }}>
      <div className="task-card-head">
        <span className="label">{isCurrent ? "Current task" : task.status === "done" ? "Completed task" : "Task"}</span>
        <span className="badge">{task.phase}</span>
        {task.source === "instructor" && (
          <span className="badge amber" title="Generated for you from your previous submission">
            <Sparkles size={10} /> adaptive
          </span>
        )}
        <span className="spacer" />
        <Pips value={task.difficulty} />
      </div>
      <h2>{task.title}</h2>
      <Markdown>{task.instruction}</Markdown>
      <div className="task-why">
        <div>
          <span className="label">Why this matters</span>
          <p>{task.rationale}</p>
        </div>
        <div>
          <span className="label">Bring back</span>
          <p>{task.deliverable}</p>
        </div>
      </div>
      {task.hints.length > 0 && (
        <div className="hints">
          <div className="row">
            <span className="label">
              Hints · {revealed.length}/{task.hints.length} revealed
            </span>
            <span className="spacer" />
            {isCurrent && revealed.length < task.hints.length && (
              <button className="btn sm ghost" onClick={() => api.post(`/missions/${missionId}/tasks/${task.id}/hint`)} title="Hint use is visible to the reviewer">
                <Lightbulb size={13} /> Reveal a hint
              </button>
            )}
          </div>
          {revealed.map((h, i) => (
            <div key={i} className="hint-item">
              <Markdown>{h}</Markdown>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

// ── Evidence + analysis + submit ───────────────────────────────────────────

function Submit(props: { mission: Mission; task: TaskRecord; onExplain: (c: Capture) => void; onAttach: (c: Capture) => void; reviewing: boolean }) {
  const { mission, task } = props;
  const { toast, boot } = useApp();
  const { data: captures } = useApi<Capture[]>(`/captures?missionId=${mission.id}&limit=60`);
  const { data: inbox } = useApi<Capture[]>(`/captures?missionId=none&limit=10`);
  const [selected, setSelected] = useState<string[]>([]);
  const draftKey = `cyberlab.draft.${mission.id}.${task.id}`;
  const [analysis, setAnalysis] = useState(() => localStorage.getItem(draftKey) ?? "");
  const [paste, setPaste] = useState<{ open: boolean; command: string; output: string }>({ open: false, command: "", output: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => localStorage.setItem(draftKey, analysis), [analysis, draftKey]);

  async function addPaste() {
    try {
      const c = await api.post<Capture>("/captures", { command: paste.command || null, label: paste.command ? null : "pasted output", output: paste.output, missionId: mission.id });
      setSelected((s) => [...s, c.id]);
      setPaste({ open: false, command: "", output: "" });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function submit() {
    setBusy(true);
    try {
      await api.post(`/missions/${mission.id}/submit`, { taskId: task.id, interpretation: analysis, captureIds: selected });
      localStorage.removeItem(draftKey);
      setAnalysis("");
      setSelected([]);
      document.querySelector(".ws-center")?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const list = captures ?? [];
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <div className="section-title">
        <span className="label">Evidence · terminal captures</span>
        <div className="meta">
          <span className="muted" style={{ fontSize: 12 }}>
            {selected.length} attached
          </span>
          <button className="btn sm" onClick={() => setPaste((p) => ({ ...p, open: !p.open }))}>
            <ClipboardPaste size={13} /> Paste output
          </button>
        </div>
      </div>

      {paste.open && (
        <div className="panel" style={{ marginBottom: 10 }}>
          <div className="panel-body stack">
            <input className="input mono" placeholder="Command that produced it (scope-checked) — optional" value={paste.command} onChange={(e) => setPaste({ ...paste, command: e.target.value })} />
            <textarea className="textarea mono" rows={8} placeholder="Paste terminal output…" value={paste.output} onChange={(e) => setPaste({ ...paste, output: e.target.value })} />
            <div className="row">
              <span className="hint">Prefer the Kali bridge: `cyberlab run -- &lt;command&gt;` captures automatically.</span>
              <span className="spacer" />
              <button className="btn sm ghost" onClick={() => setPaste({ open: false, command: "", output: "" })}>
                Cancel
              </button>
              <button className="btn sm primary" disabled={!paste.output.trim()} onClick={addPaste}>
                Add capture
              </button>
            </div>
          </div>
        </div>
      )}

      {list.length === 0 && (
        <div className="panel">
          <Empty title="No captures for this mission yet">
            In Kali: <span className="mono ink1">cyberlab run -- nmap -sV {props.mission ? "<target>" : ""}</span> — or paste output above.
            {!boot.bridge.lastSeen && (
              <>
                {" "}
                <a href="#/bridge">Set up the bridge →</a>
              </>
            )}
          </Empty>
        </div>
      )}
      {list.map((c) => (
        <CaptureCard
          key={c.id}
          capture={c}
          selected={selected.includes(c.id)}
          onToggle={() => toggle(c.id)}
          actions={
            c.scope.status !== "out-of-scope" && boot.instructor.online ? (
              <>
                <button className="btn sm ghost" onClick={() => props.onExplain(c)} title="Ask the instructor to analyse this output">
                  Explain
                </button>
                <button className="btn sm ghost" onClick={() => props.onAttach(c)} title="Attach to your next instructor message">
                  Ask…
                </button>
              </>
            ) : null
          }
        />
      ))}
      {inbox && inbox.length > 0 && (
        <div className="callout" style={{ marginTop: 10 }}>
          <span className="label">Unassigned captures</span>
          <div className="stack" style={{ gap: 4 }}>
            {inbox.slice(0, 4).map((c) => (
              <div key={c.id} className="row">
                <span className="mono" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.command ?? c.label} <span className="dim">· {timeAgo(c.createdAt)}</span>
                </span>
                <span className="spacer" />
                <button className="btn sm ghost" onClick={() => api.patch(`/captures/${c.id}`, { missionId: mission.id })}>
                  Move here
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="section-title">
        <span className="label">Your analysis</span>
        <div className="meta">
          <span className="muted" style={{ fontSize: 12 }}>
            Graded on reasoning, not just results
          </span>
        </div>
      </div>
      <textarea
        className="textarea"
        rows={9}
        value={analysis}
        onChange={(e) => setAnalysis(e.target.value)}
        placeholder={
          "What did you run, and why?\nWhat does the output show — cite specific lines.\nWhat does it NOT prove?\nWhat's your hypothesis, and what would you do next?"
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && analysis.trim() && !busy) submit();
        }}
      />
      <div className="row" style={{ marginTop: 10 }}>
        {selected.some((id) => list.find((c) => c.id === id)?.scope.status === "out-of-scope") && (
          <span className="crit row" style={{ gap: 6, fontSize: 12.5 }}>
            <ShieldAlert size={13} /> Remove out-of-scope captures
          </span>
        )}
        <span className="hint">{boot.instructor.online ? "The instructor reviews, explains, and adapts your next task." : "Instructor offline — you'll get a self-review and the next authored task."}</span>
        <span className="spacer" />
        <button className="btn primary" disabled={!analysis.trim() || busy || props.reviewing} onClick={submit}>
          {busy || props.reviewing ? <span className="spinner" /> : <Send size={13} />} Submit for review
        </button>
      </div>
      {(busy || props.reviewing) && (
        <div className="reviewing">
          <span className="spinner" />
          <div>
            <div style={{ fontWeight: 500 }}>The instructor is reviewing your work</div>
            <div className="muted" style={{ fontSize: 12.5 }}>
              Reading your evidence, checking your reasoning against the objectives, and choosing the next step for your level.
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Review / assessment ────────────────────────────────────────────────────

function ReviewCard({ assessment: a, title, missionId, collapsedByDefault }: { assessment: Assessment; title: string; missionId: string; collapsedByDefault: boolean }) {
  const [open, setOpen] = useState(!collapsedByDefault);
  const { toast } = useApp();
  return (
    <div className="assessment" style={{ marginTop: 0 }}>
      <div className="assessment-head" onClick={() => setOpen(!open)} style={{ cursor: "pointer" }}>
        <span className="label" style={{ flex: "1 1 220px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={title}>
          {title}
        </span>
        {a.source === "offline" && <span className="badge">self-review</span>}
        <UnderstandingBar value={a.understanding} />
      </div>
      {open && (
        <div className="panel-body stack" style={{ gap: 12 }}>
          <div style={{ fontWeight: 500, fontSize: 14.5 }}>{a.headline}</div>
          <Markdown>{a.feedback}</Markdown>
          {(a.strengths.length > 0 || a.gaps.length > 0) && (
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <div>
                <span className="label ok">What was right</span>
                <ul className="md" style={{ marginTop: 6, paddingLeft: 18, fontSize: 12.5 }}>
                  {a.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <span className="label crit">Gaps</span>
                <ul className="md" style={{ marginTop: 6, paddingLeft: 18, fontSize: 12.5 }}>
                  {a.gaps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {a.skillUpdates.length > 0 && (
            <div className="deltas">
              {a.skillUpdates.map((u, i) => (
                <span key={i} className="delta" title={u.reason}>
                  {SKILL_LABEL[u.skill]} <b className={u.delta < 0 ? "neg" : ""}>{u.delta >= 0 ? `+${u.delta}` : u.delta}</b>
                </span>
              ))}
            </div>
          )}
          {a.adaptation && (
            <div className="callout">
              <span className="label">How your next task adapts</span>
              {a.adaptation}
            </div>
          )}
          {a.suggestedFindings.length > 0 && (
            <div>
              <span className="label">Suggested findings</span>
              <div className="stack" style={{ marginTop: 6, gap: 6 }}>
                {a.suggestedFindings.map((f, i) => (
                  <div key={i} className="row" style={{ border: "1px solid var(--line)", borderRadius: 4, padding: "8px 10px" }}>
                    <span className={`sev ${f.severity}`}>{f.severity}</span>
                    <span style={{ fontWeight: 500 }}>{f.title}</span>
                    <span className="spacer" />
                    <button
                      className="btn sm"
                      onClick={async () => {
                        await api.post(`/missions/${missionId}/findings`, f);
                        toast("Finding added as draft.");
                      }}
                    >
                      Add to findings
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PastSubmission({ state, task, missionId }: { state: MissionState; task: TaskRecord; missionId: string }) {
  const subs: Submission[] = state.submissions.filter((s) => s.taskId === task.id);
  const { data: captures } = useApi<Capture[]>(`/captures?missionId=${missionId}&limit=200`);
  if (!subs.length) return null;
  return (
    <>
      {subs.map((s) => (
        <div key={s.id}>
          <div className="section-title">
            <span className="label">Your analysis · {fmtDate(s.createdAt)}</span>
          </div>
          <div className="panel">
            <div className="panel-body" style={{ whiteSpace: "pre-wrap", color: "var(--ink-1)" }}>
              {s.interpretation}
            </div>
          </div>
          {s.captureIds.map((cid) => {
            const c = captures?.find((x) => x.id === cid);
            return c ? (
              <div key={cid} style={{ marginTop: 8 }}>
                <CaptureCard capture={c} />
              </div>
            ) : null;
          })}
          {s.assessment && (
            <div style={{ marginTop: 14 }}>
              <ReviewCard assessment={s.assessment} title="Instructor review" missionId={missionId} collapsedByDefault={false} />
            </div>
          )}
        </div>
      ))}
    </>
  );
}

function DebriefView({ state }: { state: MissionState }) {
  const { go, mission } = useApp();
  const d = state.debrief!;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="panel">
        <div className="panel-head">
          <span className="label">Mission debrief</span>
          <div className="meta">
            {d.source === "offline" ? "offline" : "instructor"} · {fmtDate(d.createdAt)}
          </div>
        </div>
        <div className="panel-body stack" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 14 }}>
            <div>
              <div className="label">Grade</div>
              <div style={{ fontSize: 22, fontWeight: 500, marginTop: 2 }} className="amber">
                {d.grade}
              </div>
            </div>
            <div style={{ borderLeft: "1px solid var(--line)", paddingLeft: 14 }} className="ink1">
              {d.summary}
            </div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <div>
              <span className="label ok">Strengths</span>
              <ul className="md" style={{ paddingLeft: 18, fontSize: 12.5 }}>
                {d.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <span className="label crit">Gaps</span>
              <ul className="md" style={{ paddingLeft: 18, fontSize: 12.5 }}>
                {d.gaps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
          <div>
            <span className="label">Methodology review</span>
            <div style={{ marginTop: 6 }}>
              <Markdown>{d.methodologyReview}</Markdown>
            </div>
          </div>
          {d.nextSteps.length > 0 && (
            <div>
              <span className="label">Next steps</span>
              <ul className="md" style={{ paddingLeft: 18, fontSize: 12.5 }}>
                {d.nextSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {d.recommendedMissions.length > 0 && (
            <div className="row wrap">
              <span className="label">Go next</span>
              {d.recommendedMissions.map((id) => (
                <button key={id} className="btn sm" onClick={() => go({ name: "mission", id })}>
                  <span className="mono amber">{mission(id)?.code}</span> {mission(id)?.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12.5 }}>
        Select any step in the investigation path to revisit your analysis and the instructor's review.
      </div>
    </div>
  );
}
