import { useEffect, useState } from "react";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import type { Finding, Mission, MissionState, Note, Severity } from "../../../shared/types";
import { api } from "../api";
import { timeAgo, useApi, useApp } from "../state";
import { Empty, SeverityTag } from "../ui";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export function FindingsPanel({ mission, state }: { mission: Mission; state: MissionState }) {
  const [editing, setEditing] = useState<string | null>(null);
  const { toast } = useApp();
  const order = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  const findings = [...state.findings].sort((a, b) => order[a.severity] - order[b.severity]);

  async function create() {
    try {
      const f = await api.post<Finding>(`/missions/${mission.id}/findings`, { title: "New finding", asset: state.target });
      setEditing(f.id);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <div style={{ overflowY: "auto", flex: 1 }}>
      <div className="row" style={{ padding: "12px 14px", borderBottom: "1px solid var(--line)" }}>
        <span className="muted" style={{ fontSize: 12.5 }}>
          Evidence-backed issues for your report.
        </span>
        <span className="spacer" />
        <button className="btn sm" onClick={create} disabled={state.status === "completed"}>
          <Plus size={13} /> New
        </button>
      </div>
      {findings.length === 0 && <Empty title="No findings yet">Record issues as you confirm them — the instructor will also suggest findings from your evidence.</Empty>}
      {findings.map((f) =>
        editing === f.id ? (
          <FindingEditor key={f.id} missionId={mission.id} finding={f} onClose={() => setEditing(null)} />
        ) : (
          <button key={f.id} className="list-item" onClick={() => setEditing(f.id)} style={{ alignItems: "flex-start" }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="row" style={{ gap: 8 }}>
                <SeverityTag severity={f.severity} />
                {f.status === "confirmed" ? <span className="badge ok">confirmed</span> : <span className="badge">draft</span>}
              </div>
              <div className="title" style={{ marginTop: 5 }}>
                {f.title}
              </div>
              <div className="sub mono">{f.asset || "no asset"}</div>
            </div>
          </button>
        ),
      )}
    </div>
  );
}

function FindingEditor({ missionId, finding, onClose }: { missionId: string; finding: Finding; onClose: () => void }) {
  const [f, setF] = useState(finding);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Finding>(k: K, v: Finding[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    setSaving(true);
    await api.patch(`/missions/${missionId}/findings/${f.id}`, {
      title: f.title,
      severity: f.severity,
      asset: f.asset,
      description: f.description,
      evidence: f.evidence,
      impact: f.impact,
      remediation: f.remediation,
      status: f.status,
    });
    setSaving(false);
    onClose();
  }

  return (
    <div style={{ padding: 14, borderBottom: "1px solid var(--line)", background: "var(--raised)" }}>
      <div className="field">
        <label className="label">Title</label>
        <input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} autoFocus />
      </div>
      <div className="row" style={{ marginTop: 12, gap: 10 }}>
        <div className="field" style={{ flex: 1 }}>
          <label className="label">Severity</label>
          <select className="select" value={f.severity} onChange={(e) => set("severity", e.target.value as Severity)}>
            {SEVERITIES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: 1, marginTop: 0 }}>
          <label className="label">Status</label>
          <select className="select" value={f.status} onChange={(e) => set("status", e.target.value as Finding["status"])}>
            <option value="draft">draft</option>
            <option value="confirmed">confirmed</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label className="label">Affected asset</label>
        <input className="input mono" value={f.asset} onChange={(e) => set("asset", e.target.value)} placeholder="192.168.56.101:445/tcp" />
      </div>
      <div className="field">
        <label className="label">Description</label>
        <textarea className="textarea" rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
      </div>
      <div className="field">
        <label className="label">Evidence</label>
        <textarea className="textarea mono" rows={4} value={f.evidence} onChange={(e) => set("evidence", e.target.value)} placeholder="Minimal request/response or output that proves it" />
      </div>
      <div className="field">
        <label className="label">Impact</label>
        <textarea className="textarea" rows={2} value={f.impact} onChange={(e) => set("impact", e.target.value)} />
      </div>
      <div className="field">
        <label className="label">Remediation</label>
        <textarea className="textarea" rows={3} value={f.remediation} onChange={(e) => set("remediation", e.target.value)} />
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button
          className="btn sm ghost danger"
          onClick={async () => {
            if (!confirm("Delete this finding?")) return;
            await api.del(`/missions/${missionId}/findings/${f.id}`);
            onClose();
          }}
        >
          <Trash2 size={13} /> Delete
        </button>
        <span className="spacer" />
        <button className="btn sm ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn sm primary" onClick={save} disabled={saving}>
          Save finding
        </button>
      </div>
    </div>
  );
}

export function MissionNotes({ mission }: { mission: Mission }) {
  const { data: notes, reload } = useApi<Note[]>(`/notes?missionId=${mission.id}`);
  const { go } = useApp();
  const [draft, setDraft] = useState({ title: "", body: "" });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = notes?.find((n) => n.id === openId) ?? null;
  const [body, setBody] = useState("");
  useEffect(() => setBody(open?.body ?? ""), [open?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add() {
    if (!draft.body.trim() && !draft.title.trim()) return;
    await api.post("/notes", { title: draft.title || `${mission.code} note`, body: draft.body, missionId: mission.id, tags: [mission.track] });
    setDraft({ title: "", body: "" });
    reload();
  }

  return (
    <div style={{ overflowY: "auto", flex: 1 }}>
      <div style={{ padding: 14, borderBottom: "1px solid var(--line)" }} className="stack">
        <input className="input" placeholder="Note title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <textarea
          className="textarea mono"
          rows={5}
          placeholder={"Asset inventory, commands that worked, what you learned…\n(Markdown supported)"}
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
        <div className="row">
          <span className="hint">Saved to Field Notes, linked to {mission.code}.</span>
          <span className="spacer" />
          <button className="btn sm primary" onClick={add} disabled={!draft.body.trim() && !draft.title.trim()}>
            Save note
          </button>
        </div>
      </div>
      {(notes ?? []).length === 0 && <Empty title="No notes for this mission" />}
      {(notes ?? []).map((n) => (
        <div key={n.id} style={{ borderBottom: "1px solid var(--line)" }}>
          <button className="list-item" onClick={() => setOpenId(openId === n.id ? null : n.id)} style={{ borderBottom: 0 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="title">{n.title}</div>
              <div className="sub">{timeAgo(n.updatedAt)}</div>
            </div>
            <span
              className="btn sm icon ghost"
              onClick={(e) => {
                e.stopPropagation();
                go({ name: "notes", id: n.id });
              }}
              title="Open in Field Notes"
            >
              <ExternalLink size={12} />
            </span>
          </button>
          {openId === n.id && (
            <div style={{ padding: "0 14px 14px" }}>
              <textarea
                className="textarea mono"
                rows={8}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onBlur={() => body !== n.body && api.patch(`/notes/${n.id}`, { body })}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
