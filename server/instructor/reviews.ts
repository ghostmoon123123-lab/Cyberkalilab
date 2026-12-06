import { z } from "zod";
import type {
  AppData,
  Assessment,
  Capture,
  Debrief,
  Drill,
  Mission,
  MissionState,
  SkillId,
  SkillUpdate,
  TaskRecord,
  TaskSpec,
} from "../../shared/types";
import { MISSIONS, SKILL_IDS } from "../../shared/catalog";
import { structured } from "./claude";
import { ASSESSOR_SYSTEM, DEBRIEF_SYSTEM, DRILL_SYSTEM, debriefPrompt, globalContext, reviewPrompt } from "./prompts";

const PHASES = ["planning", "recon", "enumeration", "analysis", "exploitation", "post-access", "defense", "reporting"] as const;
const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

const str = { type: "string" };
const strArr = { type: "array", items: str };
const skillUpdatesSchema = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["skill", "delta", "reason"],
    properties: { skill: { type: "string", enum: SKILL_IDS }, delta: { type: "integer" }, reason: str },
  },
};

const SkillUpdateZ = z.object({ skill: z.enum(SKILL_IDS as [SkillId, ...SkillId[]]), delta: z.number(), reason: z.string() });

function clampUpdates(updates: z.infer<typeof SkillUpdateZ>[], min: number, max: number): SkillUpdate[] {
  return updates.map((u) => ({ skill: u.skill, delta: Math.max(min, Math.min(max, Math.round(u.delta))), reason: u.reason }));
}

// ── Task review ────────────────────────────────────────────────────────────

function assessmentSchema(objectiveIds: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "understanding",
      "headline",
      "feedback",
      "strengths",
      "gaps",
      "skill_updates",
      "objectives_met",
      "adaptation",
      "suggested_findings",
      "mission_complete",
      "next_task",
    ],
    properties: {
      understanding: { type: "integer", enum: [0, 1, 2, 3, 4] },
      headline: { type: "string", description: "One-line verdict, e.g. 'Correct read of the scan, but no verification.'" },
      feedback: { type: "string", description: "Markdown feedback explaining what happened and why." },
      strengths: strArr,
      gaps: strArr,
      skill_updates: skillUpdatesSchema,
      objectives_met: { type: "array", items: { type: "string", enum: objectiveIds } },
      adaptation: str,
      suggested_findings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "severity", "asset", "description", "evidence", "remediation"],
          properties: {
            title: str,
            severity: { type: "string", enum: SEVERITIES },
            asset: str,
            description: str,
            evidence: str,
            remediation: str,
          },
        },
      },
      mission_complete: { type: "boolean" },
      next_task: {
        anyOf: [
          { type: "null" },
          {
            type: "object",
            additionalProperties: false,
            required: ["title", "instruction", "rationale", "deliverable", "hints", "phase", "difficulty", "objective_ids"],
            properties: {
              title: str,
              instruction: { type: "string", description: "Markdown. What to do, written to make the learner think." },
              rationale: str,
              deliverable: str,
              hints: strArr,
              phase: { type: "string", enum: PHASES },
              difficulty: { type: "integer", enum: [1, 2, 3, 4, 5] },
              objective_ids: { type: "array", items: { type: "string", enum: objectiveIds } },
            },
          },
        ],
      },
    },
  };
}

const AssessmentZ = z.object({
  understanding: z.number().int().min(0).max(4),
  headline: z.string(),
  feedback: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  skill_updates: z.array(SkillUpdateZ),
  objectives_met: z.array(z.string()),
  adaptation: z.string(),
  suggested_findings: z.array(
    z.object({
      title: z.string(),
      severity: z.enum(SEVERITIES),
      asset: z.string(),
      description: z.string(),
      evidence: z.string(),
      remediation: z.string(),
    }),
  ),
  mission_complete: z.boolean(),
  next_task: z
    .object({
      title: z.string(),
      instruction: z.string(),
      rationale: z.string(),
      deliverable: z.string(),
      hints: z.array(z.string()),
      phase: z.enum(PHASES),
      difficulty: z.number().int().min(1).max(5),
      objective_ids: z.array(z.string()),
    })
    .nullable(),
});

export interface ReviewResult {
  assessment: Assessment;
  nextTask: TaskSpec | null;
}

export async function reviewWithInstructor(
  data: AppData,
  mission: Mission,
  state: MissionState,
  task: TaskRecord,
  interpretation: string,
  captures: Capture[],
): Promise<ReviewResult> {
  const objectiveIds = mission.objectives.map((o) => o.id);
  const { value, model } = await structured({
    system: ASSESSOR_SYSTEM,
    prompt: reviewPrompt(data, mission, state, task, interpretation, captures),
    schema: assessmentSchema(objectiveIds),
    parse: (v) => AssessmentZ.parse(v),
  });
  const n = state.tasks.filter((t) => t.source === "instructor").length + 1;
  const next = value.next_task;
  return {
    assessment: {
      understanding: value.understanding as Assessment["understanding"],
      headline: value.headline,
      feedback: value.feedback,
      strengths: value.strengths,
      gaps: value.gaps,
      skillUpdates: clampUpdates(value.skill_updates, -5, 8),
      objectivesMet: value.objectives_met.filter((o) => objectiveIds.includes(o)),
      adaptation: value.adaptation,
      suggestedFindings: value.suggested_findings,
      missionComplete: value.mission_complete,
      source: "instructor",
      model,
    },
    nextTask:
      next && !value.mission_complete
        ? {
            id: `${mission.id}-i${n}-${Date.now().toString(36)}`,
            title: next.title,
            instruction: next.instruction,
            rationale: next.rationale,
            deliverable: next.deliverable,
            hints: next.hints,
            phase: next.phase,
            difficulty: next.difficulty as TaskSpec["difficulty"],
            objectiveIds: next.objective_ids.filter((o) => objectiveIds.includes(o)),
            source: "instructor",
          }
        : null,
  };
}

/** Offline review: self-check against the deliverable and continue on the authored path. */
export function reviewOffline(mission: Mission, state: MissionState, task: TaskRecord, interpretation: string, reason: string): ReviewResult {
  const used = new Set(state.tasks.map((t) => t.id));
  const next = mission.seedTasks.find((t) => !used.has(t.id)) ?? null;
  const thin = interpretation.trim().length < 120;
  return {
    assessment: {
      understanding: thin ? 1 : 2,
      headline: "Self-review — instructor offline",
      feedback: [
        `> ${reason}`,
        "",
        "Check your submission against the deliverable before moving on:",
        "",
        `- **Deliverable:** ${task.deliverable}`,
        `- **Why it matters:** ${task.rationale}`,
        "",
        "Ask yourself: did I cite specific lines of output? Did I say what the output does *not* prove? Do I know what I'd do next and why?",
        thin ? "\nYour analysis is short — an assessor would expect the reasoning behind each conclusion." : "",
      ].join("\n"),
      strengths: [],
      gaps: thin ? ["Analysis too brief to evidence reasoning"] : [],
      skillUpdates: mission.skills.slice(0, 2).map((s) => ({ skill: s, delta: thin ? 0 : 1, reason: "Practice credit (offline)" })),
      objectivesMet: task.objectiveIds,
      adaptation: next ? "Continuing on the authored path. Connect the instructor for adaptive tasks." : "Authored path complete.",
      suggestedFindings: [],
      missionComplete: !next,
      source: "offline",
      model: null,
    },
    nextTask: next,
  };
}

// ── Drill grading ──────────────────────────────────────────────────────────

const drillSchema = {
  type: "object",
  additionalProperties: false,
  required: ["score", "verdict", "feedback", "skill_updates"],
  properties: {
    score: { type: "integer", description: "0-100" },
    verdict: { type: "string", enum: ["strong", "solid", "partial", "missed"] },
    feedback: str,
    skill_updates: skillUpdatesSchema,
  },
};
const DrillZ = z.object({
  score: z.number(),
  verdict: z.enum(["strong", "solid", "partial", "missed"]),
  feedback: z.string(),
  skill_updates: z.array(SkillUpdateZ),
});

export async function gradeDrill(data: AppData, drill: Drill, answer: string) {
  const prompt = `${globalContext(data)}

<drill id="${drill.id}" skill="${drill.skill}">
Title: ${drill.title}
Context: ${drill.context}
<terminal>
$ ${drill.command}
${drill.output}
</terminal>
Question: ${drill.question}
Rubric:
${drill.rubric.map((r) => `- ${r}`).join("\n")}
Reference answer (do not reveal verbatim; use for grading):
${drill.modelAnswer}
</drill>

<learner_answer>
${answer}
</learner_answer>

Grade the answer.`;
  const { value } = await structured({ system: DRILL_SYSTEM, prompt, schema: drillSchema, parse: (v) => DrillZ.parse(v), effort: "medium" });
  return {
    score: Math.max(0, Math.min(100, Math.round(value.score))),
    verdict: value.verdict,
    feedback: value.feedback,
    skillUpdates: clampUpdates(value.skill_updates, -2, 5),
  };
}

// ── Mission debrief ────────────────────────────────────────────────────────

const GRADES = ["Independent", "Proficient", "Developing", "Foundational"] as const;
const debriefSchema = {
  type: "object",
  additionalProperties: false,
  required: ["grade", "summary", "strengths", "gaps", "methodology_review", "next_steps", "recommended_missions"],
  properties: {
    grade: { type: "string", enum: GRADES },
    summary: str,
    strengths: strArr,
    gaps: strArr,
    methodology_review: { type: "string", description: "Markdown." },
    next_steps: strArr,
    recommended_missions: { type: "array", items: { type: "string", enum: MISSIONS.map((m) => m.id) } },
  },
};
const DebriefZ = z.object({
  grade: z.enum(GRADES),
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  methodology_review: z.string(),
  next_steps: z.array(z.string()),
  recommended_missions: z.array(z.string()),
});

export async function debriefWithInstructor(data: AppData, mission: Mission, state: MissionState): Promise<Debrief> {
  const { value } = await structured({ system: DEBRIEF_SYSTEM, prompt: debriefPrompt(data, mission, state), schema: debriefSchema, parse: (v) => DebriefZ.parse(v) });
  return {
    grade: value.grade,
    summary: value.summary,
    strengths: value.strengths,
    gaps: value.gaps,
    methodologyReview: value.methodology_review,
    nextSteps: value.next_steps,
    recommendedMissions: value.recommended_missions.filter((id) => id !== mission.id).slice(0, 3),
    source: "instructor",
    createdAt: new Date().toISOString(),
  };
}

export function debriefOffline(mission: Mission, state: MissionState): Debrief {
  const scores: number[] = state.submissions.map((s) => Number(s.assessment?.understanding ?? 0));
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const grade: Debrief["grade"] = avg >= 3.5 ? "Independent" : avg >= 2.7 ? "Proficient" : avg >= 1.8 ? "Developing" : "Foundational";
  const metCount = state.objectivesMet.length;
  return {
    grade,
    summary: `${state.tasks.filter((t) => t.status === "done").length} tasks completed, ${metCount}/${mission.objectives.length} objectives met, ${state.findings.length} findings recorded. Generated offline from your task history.`,
    strengths: [],
    gaps: mission.objectives.filter((o) => !state.objectivesMet.includes(o.id)).map((o) => `Objective not evidenced: ${o.text}`),
    methodologyReview: "Connect the instructor for a full methodology review of this investigation.",
    nextSteps: [mission.defensiveAngle],
    recommendedMissions: MISSIONS.filter((m) => m.prerequisites.includes(mission.id)).map((m) => m.id).slice(0, 3),
    source: "offline",
    createdAt: new Date().toISOString(),
  };
}
