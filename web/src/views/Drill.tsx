import { useEffect, useState } from "react";
import { ScanLine, Send } from "lucide-react";
import type { Drill, DrillAttempt } from "../../../shared/types";
import { SKILL_LABEL } from "../../../shared/catalog/foundation";
import { api } from "../api";
import { fmtDate, useApi, useApp, type PublicDrill } from "../state";
import { Markdown, Panel } from "../ui";

interface DrillPayload {
  drill: PublicDrill;
  attempts: DrillAttempt[];
  done?: boolean;
}

export function DrillView({ drillId }: { drillId?: string }) {
  const { boot, go, toast } = useApp();
  const { data, reload } = useApi<DrillPayload>(drillId ? `/drills/${drillId}` : "/drills/today");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ attempt: DrillAttempt; drill: Drill } | null>(null);

  useEffect(() => {
    setAnswer("");
    setResult(null);
  }, [drillId]);

  if (!data) return <div className="page muted">Loading…</div>;
  const d = data.drill;
  const last = result?.attempt ?? data.attempts[data.attempts.length - 1] ?? null;
  const full = result?.drill ?? (d.modelAnswer ? (d as Drill) : null);

  async function submit() {
    setBusy(true);
    try {
      const r = await api.post<{ attempt: DrillAttempt; drill: Drill }>(`/drills/${d.id}/attempt`, { answer });
      setResult(r);
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">
            Output-interpretation drill · {SKILL_LABEL[d.skill]} {!drillId && "· today's pick"}
          </div>
          <h1>{d.title}</h1>
          <p>{d.context}</p>
        </div>
      </div>

      <div className="grid g-12">
        <div className="span-8 stack" style={{ gap: 14, alignContent: "start" }}>
          <div className="term">
            <div className="term-head">
              <div className="term-cmd">
                <span className="prompt">$</span>
                {d.command}
              </div>
              <div className="term-meta">lab sample</div>
            </div>
            <pre style={{ maxHeight: 460 }}>{d.output}</pre>
          </div>

          <Panel title="Question">
            <div style={{ fontSize: 14.5, fontWeight: 500, marginBottom: 12 }}>{d.question}</div>
            {!result && (
              <>
                <textarea
                  className="textarea"
                  rows={8}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Answer as you would explain it to a teammate. Cite specific lines."
                />
                <div className="row" style={{ marginTop: 10 }}>
                  <span className="hint">{boot.instructor.online ? "Graded by the instructor against an expert rubric." : "Instructor offline — you'll see the reference answer to self-check."}</span>
                  <span className="spacer" />
                  <button className="btn primary" onClick={submit} disabled={!answer.trim() || busy}>
                    {busy ? <span className="spinner" /> : <Send size={13} />} Submit answer
                  </button>
                </div>
              </>
            )}
          </Panel>

          {last && (
            <Panel
              title={result ? "Review" : `Previous attempt · ${fmtDate(last.createdAt)}`}
              meta={
                <span className="verdict">
                  {last.score !== null && <b className="amber num">{last.score}/100</b>}
                  <span>{last.verdict}</span>
                </span>
              }
            >
              <Markdown>{last.feedback}</Markdown>
              {last.skillUpdates.length > 0 && (
                <div className="deltas" style={{ marginTop: 12 }}>
                  {last.skillUpdates.map((u, i) => (
                    <span key={i} className="delta" title={u.reason}>
                      {SKILL_LABEL[u.skill]} <b className={u.delta < 0 ? "neg" : ""}>{u.delta >= 0 ? `+${u.delta}` : u.delta}</b>
                    </span>
                  ))}
                </div>
              )}
            </Panel>
          )}

          {full?.modelAnswer && (
            <Panel title="Reference answer">
              <Markdown>{full.modelAnswer}</Markdown>
              {full.rubric && (
                <>
                  <div className="divider" />
                  <div className="label" style={{ marginBottom: 6 }}>
                    What an expert answer covers
                  </div>
                  <ul className="md" style={{ paddingLeft: 18, fontSize: 12.5 }}>
                    {full.rubric.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>
          )}
        </div>

        <div className="span-4">
          <Panel title="Drill library" meta={<span>{boot.catalog.drills.length} drills</span>} flush>
            {boot.catalog.drills.map((x) => (
              <button key={x.id} className="list-item" onClick={() => go({ name: "drill", id: x.id })} style={x.id === d.id ? { background: "var(--raised)", boxShadow: "inset 2px 0 0 var(--amber)" } : undefined}>
                <ScanLine size={14} className={x.id === d.id ? "amber" : "dim"} />
                <div style={{ minWidth: 0 }}>
                  <div className="title">{x.title}</div>
                  <div className="sub">{SKILL_LABEL[x.skill]}</div>
                </div>
              </button>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
