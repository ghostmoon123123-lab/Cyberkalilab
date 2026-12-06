import { useState } from "react";
import { Download } from "lucide-react";
import type { Finding, MissionSummary, Severity } from "../../../shared/types";
import { fmtDate, useApi, useApp } from "../state";
import { Empty, Panel, SeverityTag } from "../ui";

const SEV: Severity[] = ["critical", "high", "medium", "low", "info"];

export function Investigations() {
  const { data } = useApi<MissionSummary[]>("/missions");
  const { go } = useApp();
  const [sev, setSev] = useState<Severity | "all">("all");
  const started = (data ?? []).filter((s) => s.state).sort((a, b) => (b.state!.startedAt > a.state!.startedAt ? 1 : -1));
  const findings: (Finding & { code: string })[] = started.flatMap((s) => s.state!.findings.map((f) => ({ ...f, code: s.mission.code })));
  const shown = findings.filter((f) => sev === "all" || f.severity === sev).sort((a, b) => SEV.indexOf(a.severity) - SEV.indexOf(b.severity));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Case archive</div>
          <h1>Investigations</h1>
          <p>Every mission you've opened, with its evidence trail, findings and debrief. Export any of them as a Markdown report.</p>
        </div>
      </div>

      <div className="stack" style={{ gap: 14 }}>
        <Panel title="Cases" meta={<span>{started.length} opened</span>} flush>
          {started.length === 0 ? (
            <Empty title="No investigations yet">
              Start one from <a href="#/missions">Missions</a>.
            </Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Mission</th>
                  <th>Status</th>
                  <th>Target</th>
                  <th>Opened</th>
                  <th>Steps</th>
                  <th>Objectives</th>
                  <th>Findings</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {started.map(({ mission: m, state: s }) => {
                  const counts = SEV.map((x) => [x, s!.findings.filter((f) => f.severity === x).length] as const).filter(([, n]) => n);
                  return (
                    <tr key={m.id} onClick={() => go({ name: "mission", id: m.id })}>
                      <td>
                        <span className="mono amber" style={{ marginRight: 10 }}>
                          {m.code}
                        </span>
                        {m.title}
                      </td>
                      <td>{s!.status === "completed" ? <span className="badge ok">{s!.debrief?.grade ?? "complete"}</span> : <span className="badge amber">active</span>}</td>
                      <td className="mono muted">{s!.target || "—"}</td>
                      <td className="muted">{fmtDate(s!.startedAt)}</td>
                      <td className="mono">{s!.tasks.filter((t) => t.status === "done").length}</td>
                      <td className="mono">
                        {s!.objectivesMet.length}/{m.objectives.length}
                      </td>
                      <td>
                        <span className="row" style={{ gap: 10 }}>
                          {counts.length === 0 && <span className="dim">—</span>}
                          {counts.map(([x, n]) => (
                            <span key={x} className={`sev ${x}`} title={`${n} ${x}`}>
                              {n}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <a className="btn sm ghost" href={`/api/missions/${m.id}/report`} title="Download Markdown report">
                          <Download size={13} />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel
          title="Findings register"
          meta={
            <div className="segmented">
              {(["all", ...SEV] as const).map((x) => (
                <button key={x} className={sev === x ? "active" : ""} onClick={() => setSev(x)}>
                  {x}
                </button>
              ))}
            </div>
          }
          flush
        >
          {shown.length === 0 ? (
            <Empty title="No findings">Findings you record during missions appear here.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>Severity</th>
                  <th>Finding</th>
                  <th>Asset</th>
                  <th>Mission</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f.id} onClick={() => go({ name: "mission", id: f.missionId })}>
                    <td>
                      <SeverityTag severity={f.severity} />
                    </td>
                    <td style={{ fontWeight: 500 }}>{f.title}</td>
                    <td className="mono muted">{f.asset || "—"}</td>
                    <td className="mono amber">{f.code}</td>
                    <td>{f.status === "confirmed" ? <span className="badge ok">confirmed</span> : <span className="badge">draft</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  );
}
