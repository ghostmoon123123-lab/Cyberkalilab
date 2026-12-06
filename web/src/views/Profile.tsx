import { useState } from "react";
import { RefreshCw } from "lucide-react";
import type { DashboardPayload, InstructorStatus, Profile } from "../../../shared/types";
import { api } from "../api";
import { useApi, useApp } from "../state";
import { CopyButton, Panel, SkillMatrix } from "../ui";

const FIELDS: { key: keyof Profile; label: string; rows: number; hint: string }[] = [
  { key: "experience", label: "Experience", rows: 3, hint: "Where you are now. The instructor calibrates depth and pacing to this." },
  { key: "comfortableWith", label: "Comfortable with", rows: 2, hint: "Tools and concepts it shouldn't re-explain." },
  { key: "goals", label: "Goals", rows: 3, hint: "What capability you're building toward." },
  { key: "style", label: "Coaching style", rows: 3, hint: "How you want to be taught." },
];

export function ProfileView() {
  const { boot, refreshBoot, toast } = useApp();
  const [p, setP] = useState<Profile>(boot.profile);
  const [status, setStatus] = useState<InstructorStatus>(boot.instructor);
  const [checking, setChecking] = useState(false);
  const { data } = useApi<DashboardPayload>("/dashboard");
  const dirty = JSON.stringify(p) !== JSON.stringify(boot.profile);

  async function save() {
    try {
      await api.put("/profile", p);
      await refreshBoot();
      toast("Profile saved — the instructor uses it from the next message");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function recheck() {
    setChecking(true);
    try {
      setStatus(await api.get<InstructorStatus>("/instructor/status?force=1"));
      await refreshBoot();
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Environment</div>
          <h1>Operator Profile</h1>
          <p>What the instructor knows about you. It's injected into every review and conversation, so keep it honest.</p>
        </div>
      </div>

      <div className="grid g-12">
        <div className="span-7">
          <Panel title="Profile">
            <div className="field" style={{ marginTop: 0 }}>
              <label className="label">Handle</label>
              <input className="input" style={{ maxWidth: 280 }} value={p.handle} onChange={(e) => setP({ ...p, handle: e.target.value })} />
            </div>
            {FIELDS.map((f) => (
              <div key={f.key} className="field">
                <label className="label">{f.label}</label>
                <textarea className="textarea" rows={f.rows} value={p[f.key]} onChange={(e) => setP({ ...p, [f.key]: e.target.value })} />
                <div className="hint">{f.hint}</div>
              </div>
            ))}
            <div className="row" style={{ marginTop: 14 }}>
              <span className="spacer" />
              <button className="btn primary" disabled={!dirty} onClick={save}>
                Save profile
              </button>
            </div>
          </Panel>
        </div>

        <div className="span-5 stack" style={{ gap: 14, alignContent: "start" }}>
          <Panel
            title="Instructor link"
            meta={
              <button className="btn sm ghost" onClick={recheck} disabled={checking}>
                <RefreshCw size={12} className={checking ? "spin" : ""} /> Re-check
              </button>
            }
          >
            <div className="kv">
              <span>State</span>
              <span>
                <span className={`led ${status.online ? "on" : "warn"}`} /> {status.online ? "Online" : "Offline mode"}
              </span>
              <span>Model</span>
              <span className="mono">{status.model}</span>
              <span>Detail</span>
              <span>{status.detail}</span>
            </div>
            {!status.online && (
              <div className="stack" style={{ gap: 8, marginTop: 14 }}>
                <div className="ink1" style={{ fontSize: 13 }}>
                  Offline mode still works — authored tasks and self-review — but adaptive coaching needs the API. On the machine running CyberLab:
                </div>
                <div className="codeline">
                  <code>ant auth login</code>
                  <CopyButton text="ant auth login" />
                </div>
                <div className="hint">
                  Browser sign-in to a Claude Console account — or set <code>ANTHROPIC_API_KEY</code>. Then restart CyberLab and press Re-check.
                </div>
              </div>
            )}
          </Panel>

          <Panel title="Capability matrix" meta={<span>evidence-based</span>}>
            {data && <SkillMatrix skills={data.skills} />}
            <div className="hint" style={{ marginTop: 10 }}>
              Scores move only when the instructor sees evidence in your submissions and drills — with diminishing returns as you climb.
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
