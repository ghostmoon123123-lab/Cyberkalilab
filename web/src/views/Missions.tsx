import { useState } from "react";
import { Clock, Lock } from "lucide-react";
import type { MissionSummary, TrackId } from "../../../shared/types";
import { SKILL_LABEL } from "../../../shared/catalog/foundation";
import { useApi, useApp } from "../state";

export function Missions() {
  const { boot, go } = useApp();
  const { data } = useApi<MissionSummary[]>("/missions");
  const [track, setTrack] = useState<TrackId | "all">("all");
  const [status, setStatus] = useState<"all" | "open" | "active" | "done">("all");

  const summaries = data ?? [];
  const filtered = summaries.filter((s) => {
    if (track !== "all" && s.mission.track !== track) return false;
    if (status === "active") return s.state?.status === "active";
    if (status === "done") return s.state?.status === "completed";
    if (status === "open") return !s.state;
    return true;
  });
  const tracks = boot.catalog.tracks.filter((t) => filtered.some((s) => s.mission.track === t.id));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="label">Mission catalogue · {boot.catalog.missions.length} investigations</div>
          <h1>Missions</h1>
          <p>
            Each mission is a complete investigation: one task at a time, reviewed and adapted to your understanding. Tiers are guidance, not gates —
            start anything you're ready for.
          </p>
        </div>
      </div>

      <div className="row wrap" style={{ marginBottom: 22, gap: 12 }}>
        <div className="segmented">
          <button className={track === "all" ? "active" : ""} onClick={() => setTrack("all")}>
            All tracks
          </button>
          {boot.catalog.tracks.map((t) => (
            <button key={t.id} className={track === t.id ? "active" : ""} onClick={() => setTrack(t.id)} title={t.label}>
              {t.code}
            </button>
          ))}
        </div>
        <div className="segmented">
          {(["all", "open", "active", "done"] as const).map((s) => (
            <button key={s} className={status === s ? "active" : ""} onClick={() => setStatus(s)}>
              {s === "all" ? "Any status" : s === "open" ? "Not started" : s === "active" ? "In progress" : "Completed"}
            </button>
          ))}
        </div>
      </div>

      {tracks.map((t) => (
        <section key={t.id} className="track">
          <div className="track-head">
            <span className="track-code">{t.code}</span>
            <h2>{t.label}</h2>
            <p>{t.description}</p>
          </div>
          <div className="mission-grid">
            {filtered
              .filter((s) => s.mission.track === t.id)
              .sort((a, b) => a.mission.tier - b.mission.tier)
              .map((s) => {
                const m = s.mission;
                const st = s.state;
                const done = st?.status === "completed";
                const activeState = st?.status === "active";
                return (
                  <button key={m.id} className={`mission-card ${activeState ? "active" : ""} ${done ? "done" : ""}`} onClick={() => go({ name: "mission", id: m.id })}>
                    <div className="row">
                      <span className="mono amber" style={{ fontSize: 11.5, letterSpacing: "0.06em" }}>
                        {m.code}
                      </span>
                      <span className="badge">TIER {m.tier}</span>
                      <span className="spacer" />
                      {done && <span className="badge ok">{st?.debrief?.grade ?? "Complete"}</span>}
                      {activeState && <span className="badge amber">In progress</span>}
                      {!st && !s.prerequisitesMet && (
                        <span className="badge" title={`Recommended after ${s.missingPrerequisites.join(", ")}`}>
                          <Lock size={10} /> recommended later
                        </span>
                      )}
                    </div>
                    <h3>{m.title}</h3>
                    <p>{m.summary}</p>
                    <div className="row wrap" style={{ gap: 5 }}>
                      {m.skills.slice(0, 4).map((sk) => (
                        <span key={sk} className="chip">
                          {SKILL_LABEL[sk]}
                        </span>
                      ))}
                    </div>
                    <div className="foot">
                      <Clock size={12} /> ~{m.estMinutes} min
                      <span>·</span>
                      {m.objectives.length} objectives
                      <span className="spacer" />
                      {st ? (
                        <span className="mono">
                          {st.objectivesMet.length}/{m.objectives.length} met · {st.findings.length} findings
                        </span>
                      ) : (
                        <span className="mono lab-names" title={m.labs.map((l) => boot.catalog.labs.find((x) => x.id === l)?.name).join(" / ")}>
                          {boot.catalog.labs.find((x) => x.id === m.labs[0])?.name}
                          {m.labs.length > 1 && ` +${m.labs.length - 1}`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
