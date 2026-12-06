import { ArrowRight, Check, FileText, Radar, ScanLine, ShieldAlert, TerminalSquare } from "lucide-react";
import type { DashboardPayload } from "../../../shared/types";
import { fmtDate, timeAgo, useApi, useApp } from "../state";
import { Empty, Panel, Pips, SkillMatrix } from "../ui";

export function Dashboard() {
  const { data } = useApi<DashboardPayload>("/dashboard");
  const { go, mission, boot } = useApp();
  if (!data) return <div className="page muted">Loading…</div>;

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? "Late shift" : hour < 12 ? "Morning brief" : hour < 18 ? "Afternoon brief" : "Evening brief";
  const doneCount = data.directives.filter((d) => d.done).length;
  const active = data.activeMission;
  const activeTask = active?.state?.tasks.find((t) => t.id === active.state?.currentTaskId);
  const maxDay = Math.max(1, ...data.weekActivity.map((d) => d.count));
  const today = now.toISOString().slice(0, 10);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">
            {greeting} · {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </div>
          <h1>
            {data.profile.handle ? `${data.profile.handle}, ` : ""}
            {doneCount === 3 ? "today's directives are complete." : `${3 - doneCount} directive${3 - doneCount === 1 ? "" : "s"} open today.`}
          </h1>
          <p>Practise, analyse, document. Skills move only when your evidence and reasoning do.</p>
        </div>
      </div>

      {(!data.scopeReady || !boot.instructor.online) && (
        <div className="grid" style={{ gridTemplateColumns: "1fr", marginBottom: 14 }}>
          {!data.scopeReady && (
            <div className="callout crit row" style={{ gap: 12 }}>
              <ShieldAlert size={16} className="crit" />
              <span>
                <b className="ink1">Scope not attested.</b> Practical work stays locked until you list your lab targets and confirm you are authorised to test them.
              </span>
              <span className="spacer" />
              <button className="btn sm" onClick={() => go({ name: "scope" })}>
                Configure scope
              </button>
            </div>
          )}
          {!boot.instructor.online && (
            <div className="callout row" style={{ gap: 12 }}>
              <span>
                <b className="ink1">Instructor offline.</b> {boot.instructor.detail} Missions still run on their authored path with self-review.
              </span>
            </div>
          )}
        </div>
      )}

      <div className="kpis" style={{ marginBottom: 14 }}>
        <Kpi label="Practice streak" value={data.streak} unit={data.streak === 1 ? "day" : "days"} />
        <Kpi label="Tasks evidenced" value={data.totals.tasks} />
        <Kpi label="Investigations closed" value={data.totals.missions} unit={`/ ${boot.catalog.missions.length}`} />
        <Kpi label="Findings recorded" value={data.totals.findings} />
        <Kpi label="Drills answered" value={data.totals.drills} />
      </div>

      <div className="grid g-12">
        <div className="span-7">
          <Panel title="Today's directives" meta={<span>{doneCount}/3 complete</span>} flush>
            {data.directives.map((d) => (
              <div
                key={d.id}
                className={`directive ${d.done ? "done" : ""}`}
                onClick={() => {
                  if (d.kind === "mission" && d.missionId) go({ name: "mission", id: d.missionId });
                  else if (d.kind === "drill") go({ name: "drill", id: d.drillId });
                  else go({ name: "notes" });
                }}
              >
                <span className="directive-check">{d.done && <Check size={11} />}</span>
                <div>
                  <div className="directive-title">{d.title}</div>
                  <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                    {d.detail}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="directive-kind">{d.kind === "mission" ? "Practice" : d.kind === "drill" ? "Analyse" : "Document"}</div>
                  <ArrowRight size={14} className="dim" style={{ marginTop: 6 }} />
                </div>
              </div>
            ))}
          </Panel>
        </div>

        <div className="span-5">
          <Panel title="Active investigation" meta={active ? <span className="mono">{active.mission.code}</span> : null}>
            {active && active.state ? (
              <div className="stack" style={{ gap: 12 }}>
                <div>
                  <div style={{ fontSize: 15.5, fontWeight: 500 }}>{active.mission.title}</div>
                  <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                    Target <span className="mono ink1">{active.state.target || "—"}</span> · started {timeAgo(active.state.startedAt)}
                  </div>
                </div>
                <div className="row" style={{ gap: 14 }}>
                  <Stat label="Objectives" value={`${active.state.objectivesMet.length}/${active.mission.objectives.length}`} />
                  <Stat label="Steps" value={String(active.state.tasks.filter((t) => t.status === "done").length)} />
                  <Stat label="Findings" value={String(active.state.findings.length)} />
                </div>
                {activeTask && (
                  <div className="callout">
                    <span className="label">Current task · {activeTask.phase}</span>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <span className="ink1" style={{ fontWeight: 500 }}>
                        {activeTask.title}
                      </span>
                      <Pips value={activeTask.difficulty} />
                    </div>
                  </div>
                )}
                <button className="btn primary" style={{ justifySelf: "start" }} onClick={() => go({ name: "mission", id: active.mission.id })}>
                  <Radar size={14} /> Resume investigation
                </button>
              </div>
            ) : (
              <Empty title="No active investigation">
                Pick a mission below or from the{" "}
                <a href="#/missions" onClick={(e) => (e.preventDefault(), go({ name: "missions" }))}>
                  catalogue
                </a>
                .
              </Empty>
            )}
          </Panel>
        </div>

        <div className="span-7">
          <Panel title="Capability matrix" meta={<span>0–100 · L1 Aware → L5 Expert</span>}>
            <SkillMatrix skills={data.skills} />
          </Panel>
        </div>

        <div className="span-5 stack" style={{ gap: 14, alignContent: "start" }}>
          <Panel title="Methodology coverage" meta={<span>tasks per phase</span>}>
            <div className="phases">
              {data.phaseCoverage.map((p) => (
                <div key={p.phase} className={`phase ${p.tasks ? "has" : "none"}`} title={`${p.tasks} task(s) completed in ${p.phase}`}>
                  <div className="label" style={{ fontSize: 9.5 }}>
                    {boot.catalog.phases.find((x) => x.id === p.phase)?.label}
                  </div>
                  <div className="phase-count num">{p.tasks}</div>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="Practice activity" meta={<span>last 14 days</span>}>
            <div className="strip" role="img" aria-label="Practice activity over the last 14 days">
              {data.weekActivity.map((d) => (
                <div
                  key={d.date}
                  className={`strip-bar ${d.count ? "" : "zero"} ${d.date === today ? "today" : ""}`}
                  style={{ height: d.count ? `${Math.max(8, (d.count / maxDay) * 100)}%` : 2 }}
                  title={`${fmtDate(d.date)}: ${d.count} practice event${d.count === 1 ? "" : "s"}`}
                />
              ))}
            </div>
            <div className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
              <span className="label" style={{ fontSize: 9.5 }}>
                {fmtDate(data.weekActivity[0]?.date)}
              </span>
              <span className="label" style={{ fontSize: 9.5 }}>
                Today
              </span>
            </div>
          </Panel>
        </div>

        <div className="span-4">
          <Panel title="Recommended challenges" flush>
            {data.recommendations.map((r) => {
              const m = mission(r.missionId)!;
              return (
                <button key={r.missionId} className="list-item" onClick={() => go({ name: "mission", id: m.id })}>
                  <span className="badge amber">{m.code}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="title">{m.title}</div>
                    <div className="sub">{r.reason}</div>
                  </div>
                </button>
              );
            })}
          </Panel>
        </div>

        <div className="span-4">
          <Panel title="Field notes" meta={<a href="#/notes">All notes</a>} flush>
            {data.recentNotes.length === 0 && <Empty title="No notes yet">Capture methodology, commands that worked, and lessons.</Empty>}
            {data.recentNotes.map((n) => (
              <button key={n.id} className="list-item" onClick={() => go({ name: "notes", id: n.id })}>
                <FileText size={14} className="dim" />
                <div style={{ minWidth: 0 }}>
                  <div className="title">{n.title}</div>
                  <div className="sub">
                    {n.missionId ? `${mission(n.missionId)?.code ?? ""} · ` : ""}
                    {timeAgo(n.updatedAt)}
                  </div>
                </div>
              </button>
            ))}
          </Panel>
        </div>

        <div className="span-4">
          <Panel title="Completed investigations" meta={<a href="#/investigations">Archive</a>} flush>
            {data.completed.length === 0 && <Empty title="Nothing closed yet">Complete a mission to receive a debrief and a report.</Empty>}
            {data.completed.slice(0, 5).map((c) => (
              <button key={c.missionId} className="list-item" onClick={() => go({ name: "mission", id: c.missionId })}>
                <span className="badge">{c.code}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="title">{c.title}</div>
                  <div className="sub">
                    {fmtDate(c.completedAt)} · {c.findings} finding{c.findings === 1 ? "" : "s"}
                  </div>
                </div>
                {c.grade && <span className="badge ok">{c.grade}</span>}
              </button>
            ))}
          </Panel>
        </div>
      </div>

      <div className="row muted" style={{ marginTop: 18, fontSize: 12, gap: 16 }}>
        <span className="row" style={{ gap: 6 }}>
          <TerminalSquare size={13} /> Bridge last seen {timeAgo(data.bridgeLastSeen)}
        </span>
        <span className="row" style={{ gap: 6 }}>
          <ScanLine size={13} /> {data.totals.captures} terminal captures on record
        </span>
      </div>
    </div>
  );
}

function Kpi({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="kpi-val num">
        {value}
        {unit && <small>{unit}</small>}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="label" style={{ fontSize: 9.5 }}>
        {label}
      </div>
      <div className="mono" style={{ fontSize: 16, marginTop: 2 }}>
        {value}
      </div>
    </div>
  );
}
