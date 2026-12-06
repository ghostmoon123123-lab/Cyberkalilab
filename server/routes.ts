import express, { type NextFunction, type Request, type Response } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Drill, Note } from "../shared/types";
import { DRILLS, DRILL_BY_ID, LABS, MISSIONS, PHASES, SKILLS, TRACKS } from "../shared/catalog";
import { db, id, logActivity, now, rotateBridgeToken, save } from "./store";
import { broadcast, subscribe } from "./events";
import { applySkillUpdates, dashboard, drillOfTheDay, missionSummary } from "./progress";
import { checkCommandScope, parseScopeEntry, resolverWith } from "./scope";
import {
  HttpError,
  addFinding,
  assignCapture,
  clearChat,
  completeMission,
  createCapture,
  deleteCapture,
  deleteFinding,
  getMission,
  getState,
  resetMission,
  revealHint,
  runChat,
  setActiveMission,
  startMission,
  submitTask,
  toggleObjective,
  updateFinding,
  updateMissionMeta,
} from "./missions";
import { describeError, instructorStatus, MODEL } from "./instructor/claude";
import { gradeDrill } from "./instructor/reviews";
import { missionReport } from "./report";

export const BRIDGE_VERSION = "1.0.0";
const BRIDGE_SCRIPT = path.resolve("bridge/cyberlab.py");

const router = express.Router();

const body = <T extends z.ZodTypeAny>(schema: T, req: Request): z.infer<T> => {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return parsed.data;
};

function publicDrill(d: Drill) {
  const { modelAnswer: _m, rubric: _r, ...rest } = d;
  return rest;
}

function sseStream(res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  return (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Streams an instructor reply as SSE: delta / reset / done / error. */
async function chatOverSse(req: Request, res: Response, missionId: string | null) {
  const { text, captureId } = body(z.object({ text: z.string().min(1).max(20_000), captureId: z.string().nullish() }), req);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  // Validate before switching to a stream so errors return as plain JSON.
  if (missionId) getState(missionId);
  const status = await instructorStatus();
  if (!status.online) throw new HttpError(503, status.detail);
  const send = sseStream(res);
  try {
    const reply = await runChat({
      missionId,
      text,
      captureId: captureId ?? null,
      signal: abort.signal,
      sink: { delta: (t) => send("delta", { text: t }), reset: () => send("reset", {}) },
    });
    send("done", reply);
  } catch (err) {
    send("error", { message: err instanceof HttpError ? err.message : describeError(err) });
  }
  res.end();
}

// ── Bootstrap / status ─────────────────────────────────────────────────────

router.get("/events", (_req, res) => subscribe(res));

router.get("/bootstrap", async (_req, res) => {
  res.json({
    catalog: { missions: MISSIONS, skills: SKILLS, tracks: TRACKS, labs: LABS, phases: PHASES, drills: DRILLS.map(publicDrill) },
    profile: db.profile,
    scope: db.scope,
    instructor: await instructorStatus(),
    bridge: { lastSeen: db.bridge.lastSeen, lastHost: db.bridge.lastHost },
    activeMissionId: db.activeMissionId,
  });
});

router.get("/instructor/status", async (req, res) => {
  res.json(await instructorStatus(req.query.force === "1"));
});

router.get("/dashboard", (_req, res) => res.json(dashboard(db)));

// ── Missions ───────────────────────────────────────────────────────────────

router.get("/missions", (_req, res) => res.json(MISSIONS.map((m) => missionSummary(db, m))));

router.get("/missions/:id", (req, res) => res.json(missionSummary(db, getMission(req.params.id))));

router.post("/missions/:id/start", (req, res) => {
  const { target } = body(z.object({ target: z.string().max(300).default("") }), req);
  startMission(req.params.id, target);
  res.json(missionSummary(db, getMission(req.params.id)));
});

router.post("/missions/:id/activate", (req, res) => {
  setActiveMission(req.params.id);
  res.json({ ok: true });
});

router.patch("/missions/:id", (req, res) => {
  const patch = body(z.object({ target: z.string().max(300).optional() }), req);
  updateMissionMeta(req.params.id, patch);
  res.json(missionSummary(db, getMission(req.params.id)));
});

router.delete("/missions/:id", (req, res) => {
  resetMission(req.params.id);
  res.json({ ok: true });
});

router.post("/missions/:id/tasks/:taskId/hint", (req, res) => {
  res.json(revealHint(req.params.id, req.params.taskId));
});

router.post("/missions/:id/objectives/:oid", (req, res) => {
  const { met } = body(z.object({ met: z.boolean() }), req);
  toggleObjective(req.params.id, req.params.oid, met);
  res.json(missionSummary(db, getMission(req.params.id)));
});

router.post("/missions/:id/submit", async (req, res) => {
  const input = body(
    z.object({ taskId: z.string(), interpretation: z.string().max(40_000), captureIds: z.array(z.string()).max(12).default([]) }),
    req,
  );
  const result = await submitTask(req.params.id, input);
  res.json({ ...result, summary: missionSummary(db, getMission(req.params.id)) });
});

router.post("/missions/:id/complete", async (req, res) => {
  await completeMission(req.params.id);
  res.json(missionSummary(db, getMission(req.params.id)));
});

router.get("/missions/:id/report", (req, res) => {
  const mission = getMission(req.params.id);
  const md = missionReport(db, mission, getState(mission.id));
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${mission.code}-report.md"`);
  res.send(md);
});

router.get("/missions/:id/chat", (req, res) => res.json(getState(req.params.id).chat));
router.post("/missions/:id/chat", (req, res) => chatOverSse(req, res, req.params.id));
router.delete("/missions/:id/chat", (req, res) => {
  clearChat(req.params.id);
  res.json({ ok: true });
});

const FindingZ = z.object({
  title: z.string().max(300).optional(),
  severity: z.enum(["critical", "high", "medium", "low", "info"]).optional(),
  asset: z.string().max(500).optional(),
  description: z.string().max(20_000).optional(),
  evidence: z.string().max(60_000).optional(),
  impact: z.string().max(10_000).optional(),
  remediation: z.string().max(20_000).optional(),
  status: z.enum(["draft", "confirmed"]).optional(),
});

router.post("/missions/:id/findings", (req, res) => res.json(addFinding(req.params.id, body(FindingZ, req))));
router.patch("/missions/:id/findings/:fid", (req, res) => res.json(updateFinding(req.params.id, req.params.fid, body(FindingZ, req))));
router.delete("/missions/:id/findings/:fid", (req, res) => {
  deleteFinding(req.params.id, req.params.fid);
  res.json({ ok: true });
});

// ── Captures ───────────────────────────────────────────────────────────────

router.get("/captures", (req, res) => {
  const missionId = typeof req.query.missionId === "string" ? req.query.missionId : undefined;
  const limit = Math.min(200, Number(req.query.limit ?? 100));
  let list = db.captures;
  if (missionId === "none") list = list.filter((c) => !c.missionId);
  else if (missionId) list = list.filter((c) => c.missionId === missionId);
  res.json(list.slice(-limit).reverse());
});

router.post("/captures", async (req, res) => {
  const input = body(
    z.object({
      command: z.string().max(4000).nullish(),
      label: z.string().max(300).nullish(),
      output: z.string().min(1).max(2_000_000),
      missionId: z.string().nullish(),
    }),
    req,
  );
  res.json(await createCapture({ source: "paste", ...input, missionId: input.missionId ?? undefined }));
});

router.patch("/captures/:id", (req, res) => {
  const { missionId } = body(z.object({ missionId: z.string().nullable() }), req);
  res.json(assignCapture(req.params.id, missionId));
});

router.delete("/captures/:id", (req, res) => {
  deleteCapture(req.params.id);
  res.json({ ok: true });
});

// ── Scope & profile ────────────────────────────────────────────────────────

router.get("/scope", (_req, res) => res.json(db.scope));

router.put("/scope", (req, res) => {
  const input = body(
    z.object({
      entries: z.array(z.object({ value: z.string().min(1).max(200), label: z.string().max(200).default("") })).max(100),
      attested: z.boolean(),
      /** Must be true to keep attestation when the target list changes. */
      reattest: z.boolean().default(false),
      allowLoopback: z.boolean(),
    }),
    req,
  );
  const invalid = input.entries.filter((e) => !parseScopeEntry(e.value)).map((e) => e.value);
  if (invalid.length) throw new HttpError(400, `Not a valid IP, CIDR, range or hostname: ${invalid.join(", ")}`);
  const before = db.scope.entries.map((e) => e.value).sort().join("|");
  const after = input.entries.map((e) => e.value.trim()).sort().join("|");
  const changed = before !== after;
  db.scope.entries = input.entries.map((e) => {
    const existing = db.scope.entries.find((x) => x.value === e.value.trim());
    return { id: existing?.id ?? id("scp"), value: e.value.trim(), label: e.label.trim(), addedAt: existing?.addedAt ?? now() };
  });
  db.scope.allowLoopback = input.allowLoopback;
  // Any change to the target list requires a fresh attestation.
  const attested = input.attested && (!changed || input.reattest) && db.scope.entries.length > 0;
  if (attested && (!db.scope.attested || changed)) db.scope.attestedAt = now();
  db.scope.attested = attested;
  if (!attested) db.scope.attestedAt = null;
  save();
  broadcast("state.changed", {});
  res.json(db.scope);
});

router.post("/scope/check", async (req, res) => {
  const { command } = body(z.object({ command: z.string().max(4000) }), req);
  res.json(await checkCommandScope(command, db.scope));
});

router.get("/profile", (_req, res) => res.json(db.profile));
router.put("/profile", (req, res) => {
  const p = body(
    z.object({
      handle: z.string().max(60),
      experience: z.string().max(2000),
      comfortableWith: z.string().max(1000),
      goals: z.string().max(2000),
      style: z.string().max(2000),
    }),
    req,
  );
  db.profile = p;
  save();
  broadcast("state.changed", {});
  res.json(db.profile);
});

router.get("/skills", (_req, res) => res.json(db.skills));

// ── Notes ──────────────────────────────────────────────────────────────────

const NoteZ = z.object({
  title: z.string().max(300).optional(),
  body: z.string().max(200_000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  missionId: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
});

router.get("/notes", (req, res) => {
  const missionId = typeof req.query.missionId === "string" ? req.query.missionId : undefined;
  const list = missionId ? db.notes.filter((n) => n.missionId === missionId) : db.notes;
  res.json([...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

router.post("/notes", (req, res) => {
  const n = body(NoteZ, req);
  const note: Note = {
    id: id("note"),
    title: n.title?.trim() || "Untitled note",
    body: n.body ?? "",
    tags: n.tags ?? [],
    missionId: n.missionId ?? null,
    pinned: n.pinned ?? false,
    createdAt: now(),
    updatedAt: now(),
  };
  db.notes.push(note);
  logActivity("note", note.title, note.missionId);
  save();
  broadcast("state.changed", {});
  res.json(note);
});

router.patch("/notes/:id", (req, res) => {
  const note = db.notes.find((x) => x.id === req.params.id);
  if (!note) throw new HttpError(404, "Unknown note");
  const n = body(NoteZ, req);
  Object.assign(note, Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined)), { updatedAt: now() });
  save();
  broadcast("state.changed", {});
  res.json(note);
});

router.delete("/notes/:id", (req, res) => {
  db.notes = db.notes.filter((n) => n.id !== req.params.id);
  save();
  broadcast("state.changed", {});
  res.json({ ok: true });
});

// ── Drills ─────────────────────────────────────────────────────────────────

function drillView(drillId: string) {
  const d = DRILL_BY_ID[drillId];
  if (!d) throw new HttpError(404, "Unknown drill");
  const attempts = db.drills.filter((a) => a.drillId === drillId);
  return { drill: attempts.length ? d : publicDrill(d), attempts };
}

router.get("/drills/today", (_req, res) => {
  const { drill, done } = drillOfTheDay(db);
  res.json({ ...drillView(drill.id), done });
});

router.get("/drills/:id", (req, res) => res.json(drillView(req.params.id)));

router.post("/drills/:id/attempt", async (req, res) => {
  const d = DRILL_BY_ID[req.params.id];
  if (!d) throw new HttpError(404, "Unknown drill");
  const { answer } = body(z.object({ answer: z.string().min(1).max(20_000) }), req);
  const status = await instructorStatus();
  let graded: { score: number | null; verdict: string; feedback: string; skillUpdates: { skill: typeof d.skill; delta: number; reason: string }[] };
  let source: "instructor" | "offline" = "instructor";
  if (status.online) {
    try {
      graded = await gradeDrill(db, d, answer);
    } catch (err) {
      throw new HttpError(502, describeError(err));
    }
  } else {
    source = "offline";
    graded = {
      score: null,
      verdict: "self-check",
      feedback: `> ${status.detail}\n\nCompare your answer with the reference answer below and the rubric:\n\n${d.rubric.map((r) => `- ${r}`).join("\n")}`,
      skillUpdates: [{ skill: d.skill, delta: 1, reason: "Practice credit (offline)" }],
    };
  }
  const attempt = { id: id("drl"), drillId: d.id, answer, createdAt: now(), source, ...graded };
  db.drills.push(attempt);
  applySkillUpdates(db, attempt.skillUpdates);
  logActivity("drill", `${d.title} — ${attempt.score ?? "self-check"}`);
  save();
  broadcast("state.changed", {});
  res.json({ attempt, drill: d });
});

// ── Global instructor ──────────────────────────────────────────────────────

router.get("/instructor/chat", (_req, res) => res.json(db.globalChat));
router.post("/instructor/chat", (req, res) => chatOverSse(req, res, null));
router.delete("/instructor/chat", (_req, res) => {
  clearChat(null);
  res.json({ ok: true });
});

// ── Bridge management (UI) ─────────────────────────────────────────────────

router.get("/bridge", (_req, res) => {
  res.json({ ...db.bridge, version: BRIDGE_VERSION, model: MODEL });
});

router.post("/bridge/rotate", (_req, res) => {
  rotateBridgeToken();
  res.json({ token: db.bridge.token });
});

// ── Agent API (used by the Kali bridge, token-authenticated) ───────────────

export const agent = express.Router();

agent.use((req, _res, next) => {
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(token);
  const b = Buffer.from(db.bridge.token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, "Invalid bridge token. Run `cyberlab setup` with the token from CyberLab → Kali Bridge.");
  db.bridge.lastSeen = now();
  db.bridge.lastHost = (req.get("x-cyberlab-host") ?? "").slice(0, 120) || db.bridge.lastHost;
  db.bridge.lastClientVersion = (req.get("x-cyberlab-version") ?? "").slice(0, 20) || db.bridge.lastClientVersion;
  save();
  broadcast("bridge.seen", { at: db.bridge.lastSeen, host: db.bridge.lastHost });
  next();
});

agent.get("/context", async (_req, res) => {
  const missionId = db.activeMissionId;
  const mission = missionId ? MISSIONS.find((m) => m.id === missionId) : null;
  const state = missionId ? db.missions[missionId] : null;
  const task = state?.tasks.find((t) => t.id === state.currentTaskId) ?? null;
  res.json({
    serverVersion: BRIDGE_VERSION,
    mission: mission ? { id: mission.id, code: mission.code, title: mission.title, target: state?.target ?? "" } : null,
    task: task ? { id: task.id, title: task.title, instruction: task.instruction, rationale: task.rationale, deliverable: task.deliverable, phase: task.phase } : null,
    scope: db.scope,
    instructor: await instructorStatus(),
  });
});

const Resolved = z.record(z.string(), z.array(z.string()).max(16)).default({});

agent.post("/scope-check", async (req, res) => {
  const { command, resolved } = body(z.object({ command: z.string().max(4000), resolved: Resolved }), req);
  res.json(await checkCommandScope(command, db.scope, resolverWith(resolved)));
});

agent.post("/captures", async (req, res) => {
  const input = body(
    z.object({
      command: z.string().max(4000).nullish(),
      label: z.string().max(300).nullish(),
      output: z.string().max(2_000_000),
      exitCode: z.number().int().nullish(),
      cwd: z.string().max(1000).nullish(),
      host: z.string().max(200).nullish(),
      durationMs: z.number().nullish(),
      missionId: z.string().nullish(),
      source: z.enum(["bridge", "file"]).default("bridge"),
      resolved: Resolved,
    }),
    req,
  );
  const capture = await createCapture({ ...input, missionId: input.missionId ?? undefined });
  res.json({ id: capture.id, missionId: capture.missionId, scope: capture.scope, outputWarnings: capture.outputWarnings });
});

agent.post("/ask", async (req, res) => {
  const { question, captureId, lastCapture } = body(
    z.object({ question: z.string().min(1).max(20_000), captureId: z.string().nullish(), lastCapture: z.boolean().default(false) }),
    req,
  );
  let cid = captureId ?? null;
  if (!cid && lastCapture) {
    const last = [...db.captures].reverse().find((c) => !db.activeMissionId || c.missionId === db.activeMissionId);
    cid = last?.id ?? null;
  }
  const status = await instructorStatus();
  if (!status.online) throw new HttpError(503, `Instructor offline: ${status.detail}`);
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" });
  try {
    await runChat({
      missionId: db.activeMissionId,
      text: question,
      captureId: cid,
      signal: abort.signal,
      sink: { delta: (t) => res.write(t), reset: () => res.write("\n\n[instructor switched models — restarting answer]\n\n") },
    });
    res.write("\n");
  } catch (err) {
    res.write(`\n[cyberlab] ${err instanceof HttpError ? err.message : describeError(err)}\n`);
  }
  res.end();
});

// ── Bridge script download ─────────────────────────────────────────────────

export const bridgeFiles = express.Router();

bridgeFiles.get("/cyberlab.py", (_req, res) => {
  res.setHeader("Content-Type", "text/x-python; charset=utf-8");
  res.send(fs.readFileSync(BRIDGE_SCRIPT, "utf8"));
});

export { router };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof SyntaxError && "body" in (err as object)) {
    res.status(400).json({ error: "Malformed JSON body" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: err instanceof Error ? err.message : "Internal error" });
}
