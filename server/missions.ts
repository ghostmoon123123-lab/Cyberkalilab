import type { Capture, ChatMessage, Finding, FindingDraft, MissionState, TaskRecord, TaskSpec } from "../shared/types";
import { MISSION_BY_ID } from "../shared/catalog";
import { db, id, logActivity, now, save, trimCollections } from "./store";
import { broadcast } from "./events";
import { applySkillUpdates } from "./progress";
import { checkCommandScope, outputScopeWarnings, resolverWith } from "./scope";
import { InstructorRefusal, InstructorUnavailable, describeError, instructorStatus, streamText } from "./instructor/claude";
import { captureLimits, globalContext, INSTRUCTOR_SYSTEM, missionContext, renderCapture } from "./instructor/prompts";
import { debriefOffline, debriefWithInstructor, reviewOffline, reviewWithInstructor } from "./instructor/reviews";
import type Anthropic from "@anthropic-ai/sdk";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function getMission(missionId: string) {
  const mission = MISSION_BY_ID[missionId];
  if (!mission) throw new HttpError(404, `Unknown mission ${missionId}`);
  return mission;
}

export function getState(missionId: string): MissionState {
  const state = db.missions[missionId];
  if (!state) throw new HttpError(409, "Mission has not been started.");
  return state;
}

function toRecord(spec: TaskSpec): TaskRecord {
  return { ...spec, status: "active", createdAt: now(), submissionIds: [], hintsUsed: 0 };
}

// ── Lifecycle ──────────────────────────────────────────────────────────────

export function startMission(missionId: string, target: string) {
  const mission = getMission(missionId);
  const existing = db.missions[missionId];
  if (existing) {
    db.activeMissionId = missionId;
    save();
    return existing;
  }
  const first = toRecord(mission.seedTasks[0]);
  const state: MissionState = {
    missionId,
    status: "active",
    startedAt: now(),
    completedAt: null,
    target: target.trim(),
    tasks: [first],
    currentTaskId: first.id,
    submissions: [],
    objectivesMet: [],
    chat: [],
    findings: [],
    debrief: null,
  };
  db.missions[missionId] = state;
  db.activeMissionId = missionId;
  logActivity("mission_started", `${mission.code} ${mission.title}`, missionId);
  save();
  broadcast("mission.updated", { missionId });
  return state;
}

export function setActiveMission(missionId: string | null) {
  if (missionId) getState(missionId);
  db.activeMissionId = missionId;
  save();
  broadcast("state.changed", {});
}

export function updateMissionMeta(missionId: string, patch: { target?: string }) {
  const state = getState(missionId);
  if (typeof patch.target === "string") state.target = patch.target.trim();
  save();
  broadcast("mission.updated", { missionId });
  return state;
}

export function revealHint(missionId: string, taskId: string) {
  const state = getState(missionId);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw new HttpError(404, "Unknown task");
  task.hintsUsed = Math.min(task.hints.length, (task.hintsUsed ?? 0) + 1);
  save();
  broadcast("mission.updated", { missionId });
  return task;
}

export function toggleObjective(missionId: string, objectiveId: string, met: boolean) {
  const state = getState(missionId);
  const set = new Set(state.objectivesMet);
  if (met) set.add(objectiveId);
  else set.delete(objectiveId);
  state.objectivesMet = [...set];
  save();
  broadcast("mission.updated", { missionId });
  return state;
}

const reviewing = new Set<string>();

export async function submitTask(missionId: string, input: { taskId: string; interpretation: string; captureIds: string[] }) {
  const mission = getMission(missionId);
  const state = getState(missionId);
  if (state.status !== "active") throw new HttpError(409, "Mission is already complete.");
  const task = state.tasks.find((t) => t.id === input.taskId);
  if (!task) throw new HttpError(404, "Unknown task");
  if (task.id !== state.currentTaskId) throw new HttpError(409, "That task is no longer current.");
  if (!input.interpretation.trim()) throw new HttpError(400, "Write your analysis before submitting — the review grades your reasoning.");
  if (reviewing.has(missionId)) throw new HttpError(409, "A review is already in progress for this mission.");

  const captures = input.captureIds
    .map((cid) => db.captures.find((c) => c.id === cid))
    .filter((c): c is Capture => Boolean(c));
  const outOfScope = captures.filter((c) => c.scope.status === "out-of-scope");
  if (outOfScope.length) {
    throw new HttpError(400, "One or more attached captures target systems outside your authorised scope. Remove them before submitting.");
  }

  const submission = {
    id: id("sub"),
    taskId: task.id,
    interpretation: input.interpretation.trim(),
    captureIds: captures.map((c) => c.id),
    createdAt: now(),
    assessment: null,
  };

  reviewing.add(missionId);
  broadcast("review.started", { missionId, taskId: task.id });
  try {
    let result;
    const status = await instructorStatus();
    if (!status.online) {
      result = reviewOffline(mission, state, task, submission.interpretation, status.detail);
    } else {
      try {
        result = await reviewWithInstructor(db, mission, state, task, submission.interpretation, captures);
      } catch (err) {
        if (err instanceof InstructorRefusal) throw new HttpError(422, err.message);
        if (err instanceof InstructorUnavailable) result = reviewOffline(mission, state, task, submission.interpretation, describeError(err));
        else throw new HttpError(502, describeError(err));
      }
    }

    const sub = { ...submission, assessment: result.assessment };
    state.submissions.push(sub);
    task.submissionIds.push(sub.id);
    task.status = "done";
    applySkillUpdates(db, result.assessment.skillUpdates);
    state.objectivesMet = [...new Set([...state.objectivesMet, ...result.assessment.objectivesMet])];

    if (result.nextTask) {
      const next = toRecord(result.nextTask);
      state.tasks.push(next);
      state.currentTaskId = next.id;
    } else {
      state.currentTaskId = null;
    }

    logActivity("task_submitted", `${mission.code}: ${task.title} — ${result.assessment.headline}`, missionId);
    save();
    broadcast("mission.updated", { missionId });
    return { submission: sub, nextTaskId: state.currentTaskId, missionComplete: result.assessment.missionComplete || !result.nextTask };
  } finally {
    reviewing.delete(missionId);
    broadcast("review.finished", { missionId });
  }
}

export async function completeMission(missionId: string) {
  const mission = getMission(missionId);
  const state = getState(missionId);
  if (state.status === "completed") return state;
  let debrief;
  const status = await instructorStatus();
  if (status.online) {
    try {
      debrief = await debriefWithInstructor(db, mission, state);
    } catch (err) {
      if (err instanceof InstructorRefusal) debrief = debriefOffline(mission, state);
      else if (err instanceof InstructorUnavailable) debrief = debriefOffline(mission, state);
      else throw new HttpError(502, describeError(err));
    }
  } else {
    debrief = debriefOffline(mission, state);
  }
  state.debrief = debrief;
  state.status = "completed";
  state.completedAt = now();
  state.currentTaskId = null;
  for (const t of state.tasks) if (t.status === "active") t.status = "done";
  if (db.activeMissionId === missionId) db.activeMissionId = null;
  logActivity("mission_completed", `${mission.code} ${mission.title} — ${debrief.grade}`, missionId);
  save();
  broadcast("mission.updated", { missionId });
  return state;
}

export function resetMission(missionId: string) {
  getMission(missionId);
  delete db.missions[missionId];
  if (db.activeMissionId === missionId) db.activeMissionId = null;
  save();
  broadcast("mission.updated", { missionId });
}

// ── Findings ───────────────────────────────────────────────────────────────

export function addFinding(missionId: string, draft: Partial<FindingDraft> & { impact?: string }) {
  const mission = getMission(missionId);
  const state = getState(missionId);
  const f: Finding = {
    id: id("fnd"),
    missionId,
    title: draft.title?.trim() || "Untitled finding",
    severity: draft.severity ?? "medium",
    asset: draft.asset ?? state.target ?? "",
    description: draft.description ?? "",
    evidence: draft.evidence ?? "",
    impact: draft.impact ?? "",
    remediation: draft.remediation ?? "",
    status: "draft",
    createdAt: now(),
    updatedAt: now(),
  };
  state.findings.push(f);
  logActivity("finding", `${mission.code}: ${f.title}`, missionId);
  save();
  broadcast("mission.updated", { missionId });
  return f;
}

export function updateFinding(missionId: string, findingId: string, patch: Partial<Finding>) {
  const state = getState(missionId);
  const f = state.findings.find((x) => x.id === findingId);
  if (!f) throw new HttpError(404, "Unknown finding");
  const allowed: (keyof Finding)[] = ["title", "severity", "asset", "description", "evidence", "impact", "remediation", "status"];
  for (const k of allowed) if (k in patch) (f as unknown as Record<string, unknown>)[k] = patch[k];
  f.updatedAt = now();
  save();
  broadcast("mission.updated", { missionId });
  return f;
}

export function deleteFinding(missionId: string, findingId: string) {
  const state = getState(missionId);
  state.findings = state.findings.filter((f) => f.id !== findingId);
  save();
  broadcast("mission.updated", { missionId });
}

// ── Captures ───────────────────────────────────────────────────────────────

export async function createCapture(input: {
  source: Capture["source"];
  command?: string | null;
  label?: string | null;
  output: string;
  exitCode?: number | null;
  cwd?: string | null;
  host?: string | null;
  durationMs?: number | null;
  missionId?: string | null;
  resolved?: Record<string, string[]>;
}) {
  const missionId = input.missionId === undefined ? db.activeMissionId : input.missionId;
  if (missionId && !MISSION_BY_ID[missionId]) throw new HttpError(404, "Unknown mission");
  const output = input.output.replace(/\r\n/g, "\n");
  const capture: Capture = {
    id: id("cap"),
    missionId: missionId ?? null,
    source: input.source,
    command: input.command?.trim() || null,
    label: input.label?.trim() || null,
    output,
    exitCode: typeof input.exitCode === "number" ? input.exitCode : null,
    cwd: input.cwd ?? null,
    host: input.host ?? null,
    durationMs: typeof input.durationMs === "number" ? input.durationMs : null,
    createdAt: now(),
    scope: await checkCommandScope(input.command ?? null, db.scope, resolverWith(input.resolved)),
    outputWarnings: outputScopeWarnings(output, db.scope),
  };
  db.captures.push(capture);
  trimCollections();
  logActivity("capture", capture.command ?? capture.label ?? "output", capture.missionId);
  save();
  broadcast("capture.created", { id: capture.id, missionId: capture.missionId });
  return capture;
}

export function assignCapture(captureId: string, missionId: string | null) {
  const c = db.captures.find((x) => x.id === captureId);
  if (!c) throw new HttpError(404, "Unknown capture");
  c.missionId = missionId;
  save();
  broadcast("capture.created", { id: c.id, missionId });
  return c;
}

export function deleteCapture(captureId: string) {
  db.captures = db.captures.filter((c) => c.id !== captureId);
  save();
  broadcast("capture.created", {});
}

// ── Chat ───────────────────────────────────────────────────────────────────

export type ChatSink = {
  delta: (text: string) => void;
  reset: () => void;
};

function toApiMessages(history: ChatMessage[]): Anthropic.Beta.BetaMessageParam[] {
  const msgs: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history) {
    if (m.refused) continue;
    let content = m.content;
    if (m.role === "user" && m.captureId) {
      const cap = db.captures.find((c) => c.id === m.captureId);
      if (cap) content = `${renderCapture(cap, captureLimits.chat)}\n\n${content}`;
    }
    msgs.push({ role: m.role, content });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  return msgs;
}

export async function runChat(opts: {
  missionId: string | null;
  text: string;
  captureId?: string | null;
  sink: ChatSink;
  signal?: AbortSignal;
}): Promise<ChatMessage> {
  const text = opts.text.trim();
  if (!text) throw new HttpError(400, "Empty message");
  const status = await instructorStatus();
  if (!status.online) throw new HttpError(503, status.detail);

  const mission = opts.missionId ? getMission(opts.missionId) : null;
  const state = opts.missionId ? getState(opts.missionId) : null;
  const log = state ? state.chat : db.globalChat;

  const history = toApiMessages(log.slice(-30));
  const recentCaptures = mission
    ? db.captures.filter((c) => c.missionId === mission.id && c.id !== opts.captureId && c.scope.status !== "out-of-scope").slice(-3)
    : [];
  const context = mission ? missionContext(db, mission, state, { captures: recentCaptures }) : globalContext(db);

  let attached = "";
  if (opts.captureId) {
    const cap = db.captures.find((c) => c.id === opts.captureId);
    if (!cap) throw new HttpError(404, "Unknown capture");
    if (cap.scope.status === "out-of-scope") {
      throw new HttpError(400, "That capture targets a system outside your authorised scope, so the instructor won't analyse it.");
    }
    attached = `${renderCapture(cap, captureLimits.chat)}\n\n`;
  }

  const userMsg: ChatMessage = { id: id("msg"), role: "user", content: text, createdAt: now(), captureId: opts.captureId ?? null };
  log.push(userMsg);
  save();
  broadcast("chat.updated", { missionId: opts.missionId });

  const apiMessages: Anthropic.Beta.BetaMessageParam[] = [
    ...history,
    { role: "user", content: `<context>\n${context}\n</context>\n\n${attached}${text}` },
  ];

  try {
    const result = await streamText({
      system: INSTRUCTOR_SYSTEM,
      messages: apiMessages,
      onText: opts.sink.delta,
      onReset: opts.sink.reset,
      signal: opts.signal,
    });
    const reply: ChatMessage = result.refused
      ? {
          id: id("msg"),
          role: "assistant",
          content: `The instructor declined this one${result.refusalCategory ? ` (${result.refusalCategory})` : ""}. Reframe it around your lab target and the learning goal — e.g. what you observed and what you're trying to understand.`,
          createdAt: now(),
          refused: true,
          model: result.model,
        }
      : { id: id("msg"), role: "assistant", content: result.text, createdAt: now(), model: result.model };
    log.push(reply);
    if (log === db.globalChat) trimCollections();
    save();
    broadcast("chat.updated", { missionId: opts.missionId });
    return reply;
  } catch (err) {
    // Roll back the unanswered user turn so history stays well-formed.
    const idx = log.indexOf(userMsg);
    if (idx !== -1) log.splice(idx, 1);
    save();
    broadcast("chat.updated", { missionId: opts.missionId });
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, describeError(err));
  }
}

export function clearChat(missionId: string | null) {
  if (missionId) getState(missionId).chat = [];
  else db.globalChat = [];
  save();
  broadcast("chat.updated", { missionId });
}
