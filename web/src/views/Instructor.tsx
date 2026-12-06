import type { DashboardPayload } from "../../../shared/types";
import { SKILL_LABEL } from "../../../shared/catalog/foundation";
import { useApi, useApp } from "../state";
import { Chat } from "../components/Chat";
import { Panel } from "../ui";

export function Instructor() {
  const { boot, mission } = useApp();
  const { data } = useApi<DashboardPayload>("/dashboard");
  const weakest = data ? (Object.entries(data.skills) as [keyof typeof SKILL_LABEL, number][]).sort((a, b) => a[1] - b[1]).slice(0, 3) : [];
  const active = boot.activeMissionId ? mission(boot.activeMissionId) : null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 320px", height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", minHeight: 0, borderRight: "1px solid var(--line)" }}>
        <div style={{ padding: "18px 24px 14px", borderBottom: "1px solid var(--line)" }}>
          <div className="label">Instructor console · {boot.instructor.model}</div>
          <h1 style={{ margin: "4px 0 0", fontSize: 19, fontWeight: 500 }}>Talk methodology, plan your practice, dig into concepts</h1>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex", maxWidth: 980, width: "100%" }}>
          <Chat
            endpoint="/instructor/chat"
            emptyHint="Mission-specific guidance lives in each workspace. Use this console for planning, concepts and cross-mission questions."
            prompts={[
              "Based on my skill profile, what should I focus on this week — and why?",
              "Walk me through how an experienced tester approaches an unfamiliar host in the first 30 minutes.",
              "Quiz me on reading nmap output. One question at a time.",
              "Explain the difference between a vulnerability, an exploit and a finding.",
            ]}
          />
        </div>
      </div>
      <aside style={{ overflowY: "auto", padding: 16, background: "var(--surface)" }} className="stack">
        <Panel title="What the instructor knows">
          <div className="stack" style={{ gap: 10, fontSize: 12.5 }}>
            <div>
              <div className="label">Profile</div>
              <div className="ink1" style={{ marginTop: 3 }}>
                {boot.profile.experience}
              </div>
            </div>
            <div>
              <div className="label">Weakest areas</div>
              {weakest.map(([k, v]) => (
                <div key={k} className="row" style={{ justifyContent: "space-between", marginTop: 3 }}>
                  <span className="ink1">{SKILL_LABEL[k]}</span>
                  <span className="mono muted">{v}</span>
                </div>
              ))}
            </div>
            <div>
              <div className="label">Active investigation</div>
              <div className="ink1" style={{ marginTop: 3 }}>
                {active ? `${active.code} · ${active.title}` : "None"}
              </div>
            </div>
            <div>
              <div className="label">Authorised scope</div>
              <div className="mono ink1" style={{ marginTop: 3, fontSize: 12 }}>
                {boot.scope.entries.map((e) => e.value).join(", ") || "none"} {boot.scope.attested ? "" : "(not attested)"}
              </div>
            </div>
          </div>
        </Panel>
        <Panel title="Ground rules">
          <ul className="md" style={{ paddingLeft: 16, margin: 0, fontSize: 12.5 }}>
            <li>It teaches the why and asks for your hypothesis before handing over commands.</li>
            <li>It only guides practical work against your attested lab scope.</li>
            <li>It never runs anything — your terminal, your decision.</li>
            <li>No weaponised code: mechanisms, public tooling, minimal proof, remediation.</li>
          </ul>
        </Panel>
      </aside>
    </div>
  );
}
