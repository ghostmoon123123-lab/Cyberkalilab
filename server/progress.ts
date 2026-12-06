import type {
  AppData,
  DailyDirective,
  DashboardPayload,
  Mission,
  MissionSummary,
  Phase,
  Recommendation,
  SkillId,
  SkillUpdate,
} from "../shared/types";
import { DRILLS, MISSIONS, MISSION_BY_ID, PHASES, SKILL_LABEL, SKILLS } from "../shared/catalog";
import { today } from "./store";

export function prerequisiteStatus(data: AppData, mission: Mission) {
  const missing = mission.prerequisites.filter((p) => data.missions[p]?.status !== "completed");
  return { met: missing.length === 0, missing };
}

export function missionSummary(data: AppData, mission: Mission): MissionSummary {
  const { met, missing } = prerequisiteStatus(data, mission);
  return { mission, state: data.missions[mission.id] ?? null, prerequisitesMet: met, missingPrerequisites: missing };
}

export function applySkillUpdates(data: AppData, updates: SkillUpdate[]) {
  for (const u of updates) {
    const current = data.skills[u.skill] ?? 0;
    // Diminishing returns near the top so mastery has to be earned.
    const delta = u.delta > 0 ? Math.max(1, Math.round(u.delta * (1 - current / 140))) : u.delta;
    data.skills[u.skill] = Math.max(0, Math.min(100, current + delta));
  }
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function averageSkill(data: AppData) {
  const vals = Object.values(data.skills);
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function recommendations(data: AppData, limit = 3): Recommendation[] {
  const avg = averageSkill(data);
  const targetTier = avg < 30 ? 1 : avg < 60 ? 2 : 3;
  const recs: Recommendation[] = [];
  for (const m of MISSIONS) {
    const st = data.missions[m.id];
    if (st) continue; // started or completed
    const { met, missing } = prerequisiteStatus(data, m);
    const weakest = [...m.skills].sort((a, b) => data.skills[a] - data.skills[b])[0];
    const need = m.skills.reduce((acc, s) => acc + (100 - data.skills[s]) / 100, 0) / m.skills.length;
    const fit = 1 - Math.abs(m.tier - targetTier) * 0.35;
    const score = need * 1.2 + fit + (met ? 0.6 : -0.8) + (m.track === "capstone" && !met ? -2 : 0);
    const reason = met
      ? `Builds ${SKILL_LABEL[weakest]} (${data.skills[weakest]}/100), one of your weaker areas.`
      : `Builds ${SKILL_LABEL[weakest]}. Recommended after ${missing.map((id) => MISSION_BY_ID[id]?.code ?? id).join(", ")}.`;
    recs.push({ missionId: m.id, reason, score: Math.round(score * 100) / 100 });
  }
  return recs.sort((a, b) => b.score - a.score).slice(0, limit);
}

function dayOf(iso: string) {
  return iso.slice(0, 10);
}

const PRACTICE_TYPES = new Set(["task_submitted", "drill", "mission_completed"]);

export function streak(data: AppData): number {
  const days = new Set(data.activity.filter((a) => PRACTICE_TYPES.has(a.type)).map((a) => dayOf(a.at)));
  let count = 0;
  const d = new Date();
  if (!days.has(today(d))) d.setUTCDate(d.getUTCDate() - 1); // today isn't over yet
  while (days.has(today(d))) {
    count++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return count;
}

export function drillOfTheDay(data: AppData) {
  const day = today();
  const recent = new Set(data.drills.slice(-6).map((d) => d.drillId));
  const doneToday = data.drills.find((d) => dayOf(d.createdAt) === day);
  if (doneToday) return { drill: DRILLS.find((d) => d.id === doneToday.drillId) ?? DRILLS[0], done: true };
  const ranked = [...DRILLS]
    .filter((d) => !recent.has(d.id))
    .sort((a, b) => data.skills[a.skill] - data.skills[b.skill]);
  const pool = ranked.slice(0, Math.max(3, Math.ceil(ranked.length / 3)));
  const pick = pool.length ? pool[hash(day) % pool.length] : DRILLS[hash(day) % DRILLS.length];
  return { drill: pick, done: false };
}

export function directives(data: AppData): DailyDirective[] {
  const day = today();
  const submittedToday = data.activity.some((a) => a.type === "task_submitted" && dayOf(a.at) === day);
  const startedToday = data.activity.some((a) => a.type === "mission_started" && dayOf(a.at) === day);
  const out: DailyDirective[] = [];

  const active = data.activeMissionId ? data.missions[data.activeMissionId] : null;
  if (active && active.status === "active") {
    const m = MISSION_BY_ID[active.missionId];
    const task = active.tasks.find((t) => t.id === active.currentTaskId);
    out.push({
      id: "mission",
      kind: "mission",
      title: `Advance ${m.code}`,
      detail: task ? `Next task: ${task.title}` : "Review your findings and complete the mission.",
      done: submittedToday,
      missionId: m.id,
    });
  } else {
    const rec = recommendations(data, 1)[0];
    const m = rec ? MISSION_BY_ID[rec.missionId] : MISSIONS[0];
    out.push({
      id: "mission",
      kind: "mission",
      title: `Open ${m.code}: ${m.title}`,
      detail: rec?.reason ?? m.summary,
      done: startedToday || submittedToday,
      missionId: m.id,
    });
  }

  const { drill, done } = drillOfTheDay(data);
  out.push({
    id: "drill",
    kind: "drill",
    title: `Drill: ${drill.title}`,
    detail: `Output interpretation · ${SKILL_LABEL[drill.skill]}`,
    done,
    drillId: drill.id,
  });

  const documented =
    data.notes.some((n) => dayOf(n.updatedAt) === day) ||
    Object.values(data.missions).some((s) => s.findings.some((f) => dayOf(f.updatedAt) === day));
  out.push({
    id: "document",
    kind: "document",
    title: "Write it down",
    detail: "Record a note or a finding from today's work — evidence you can't find later doesn't exist.",
    done: documented,
  });
  return out;
}

export function dashboard(data: AppData): DashboardPayload {
  const states = Object.values(data.missions);
  const active = data.activeMissionId && data.missions[data.activeMissionId]?.status === "active" ? MISSION_BY_ID[data.activeMissionId] : null;

  const phaseCounts = new Map<Phase, number>(PHASES.map((p) => [p.id, 0]));
  for (const s of states) for (const t of s.tasks) if (t.status === "done") phaseCounts.set(t.phase, (phaseCounts.get(t.phase) ?? 0) + 1);

  const weekActivity: { date: string; count: number }[] = [];
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 13);
  for (let i = 0; i < 14; i++) {
    const day = today(d);
    weekActivity.push({ date: day, count: data.activity.filter((a) => PRACTICE_TYPES.has(a.type) && dayOf(a.at) === day).length });
    d.setUTCDate(d.getUTCDate() + 1);
  }

  return {
    profile: data.profile,
    skills: data.skills,
    directives: directives(data),
    streak: streak(data),
    weekActivity,
    activeMission: active ? missionSummary(data, active) : null,
    recommendations: recommendations(data),
    recentNotes: [...data.notes].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
    completed: states
      .filter((s) => s.status === "completed")
      .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
      .map((s) => ({
        missionId: s.missionId,
        title: MISSION_BY_ID[s.missionId]?.title ?? s.missionId,
        code: MISSION_BY_ID[s.missionId]?.code ?? s.missionId,
        completedAt: s.completedAt ?? s.startedAt,
        findings: s.findings.length,
        grade: s.debrief?.grade ?? null,
      })),
    phaseCoverage: [...phaseCounts.entries()].map(([phase, tasks]) => ({ phase, tasks })),
    totals: {
      tasks: states.reduce((a, s) => a + s.tasks.filter((t) => t.status === "done").length, 0),
      missions: states.filter((s) => s.status === "completed").length,
      findings: states.reduce((a, s) => a + s.findings.length, 0),
      drills: data.drills.length,
      captures: data.captures.length,
    },
    scopeReady: data.scope.attested && data.scope.entries.length > 0,
    bridgeLastSeen: data.bridge.lastSeen,
  };
}

export function weakestSkills(data: AppData, n = 3): SkillId[] {
  return SKILLS.map((s) => s.id).sort((a, b) => data.skills[a] - data.skills[b]).slice(0, n);
}
