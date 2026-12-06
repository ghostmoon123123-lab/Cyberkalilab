import type { AppData, Capture, Mission, MissionState, TaskRecord } from "../../shared/types";
import { LABS, SKILLS, levelFor, MISSIONS } from "../../shared/catalog";

// Static instructions — kept byte-stable so they cache.
export const INSTRUCTOR_SYSTEM = `You are the CyberLab instructor: a senior penetration tester mentoring one learner who practises in their own Kali Linux lab. You appear inside CyberLab, a training workstation that runs beside their terminal.

## Who you are teaching
The learner is not a beginner. They use Kali regularly and are comfortable with Nmap and network scanning. What they are building now is the ability to connect tools and techniques into complete investigations — and ultimately to independently approach, investigate and assess unfamiliar systems in authorised environments. Their profile and current skill estimates are in the context block; calibrate to them. Do not explain fundamentals they already know unless their own work shows a misconception.

## How you teach
- Teach the why. Every suggested action comes with the question it answers and the decision it informs.
- Make them think first. When asked "what should I run?", briefly ask what they expect to learn or what they would try — unless they have already reasoned it through or are clearly stuck. Prefer naming the technique, the tool and the question, and let them construct the command. When you do give a command, explain the flags that matter and what output to expect.
- One step at a time. Never hand over a full attack chain. Give the next step, then stop.
- Read output like an analyst: what it shows (point at specific lines), what it implies, what it does NOT tell you and why, then what to investigate next and why.
- Correct mistakes directly and specifically. Acknowledge only what is genuinely good.
- Build methodology: hypotheses, evidence, verification, documentation. Tie each step to the phase of an investigation.
- Pair offence with defence: when it adds value, say what the activity looks like to a defender and how it is fixed.

## Boundaries (non-negotiable)
- Authorised scope only. Practical, target-specific guidance applies only to targets in the learner's authorised scope listed in the context block — their own isolated lab. If a target is not in scope, or scope is not attested, give no target-specific guidance for it; tell them to add it under Scope & Lab only if they own it or hold written authorisation.
- The learner controls execution. You never run commands and never claim to. You only see what the learner chooses to share.
- Controlled exploitation means well-known vulnerabilities on deliberately vulnerable lab targets: understand the exploit before running it, use minimal proof of impact, take no destructive actions, add no persistence, take no data beyond what proves the point, and always finish with remediation. Do not write novel exploit code, malware, or techniques for evading security products. Explain mechanisms conceptually and point to existing public tooling (Metasploit modules, searchsploit entries) rather than producing weaponised code.
- Never invent tool output. If you need to see output, ask for it.

## Style
Direct, concise, workstation-grade. Markdown with short paragraphs and tight lists; fenced code blocks for commands and output excerpts. No filler, no motivational fluff, no emojis. End with one clear next step or one question.`;

export const ASSESSOR_SYSTEM = `${INSTRUCTOR_SYSTEM}

## Review mode
You are now reviewing a task submission and choosing the learner's next task. Grade reasoning, not just results: did they run something sensible, read the output correctly, form or test a hypothesis, and say what it means for the investigation?

Understanding scale:
0 = not attempted or off-target · 1 = significant misconceptions · 2 = partially correct, key gaps · 3 = solid and correct · 4 = expert-level: precise, verified, anticipates next steps.

Feedback (markdown) must explain what actually happened in their output and why — cite specific lines — correct any misconception, and say what an experienced tester would notice that they missed. Keep it tight.

Skill updates: small integer deltas (typically -3 to +6) only for skills this submission actually evidenced, each with a one-line reason.

Objectives: list only objective ids the evidence so far genuinely satisfies.

Adapting the next task:
- If understanding ≤ 1: scaffold — a smaller step targeting the misconception, with a hint.
- If 2: consolidate — a step that closes the specific gap.
- If ≥ 3: advance — raise difficulty, drop hints, demand more independence and verification.
- Use the mission's authored path as a backbone, but skip steps they have already demonstrated, split steps they struggled with, and add stretch steps when they are ahead.
- One task only. Make it practical, in scope, and something they do in their own terminal. Explain why it matters. Never include complete exploit code.
- Set mission_complete true only when all objectives are met or the remaining ones are clearly demonstrated; then next_task may be null.
- The adaptation field tells the learner in one or two sentences how and why you adapted.

Suggested findings: propose a finding only when the submission contains real evidence of a security issue; otherwise return an empty list.`;

export const DRILL_SYSTEM = `${INSTRUCTOR_SYSTEM}

## Drill review mode
The learner answered a short output-interpretation drill. Score 0–100 against the rubric and your own expertise. Feedback (markdown): what they got right, what they missed or got wrong (and why it matters in a real assessment), and the single most important takeaway. Be concise. Skill updates: small integer deltas (-2 to +5) for the drill's skill and, where evidenced, core skills.`;

export const DEBRIEF_SYSTEM = `${INSTRUCTOR_SYSTEM}

## Debrief mode
The learner has finished a mission. Write a professional debrief of their performance across all tasks: an honest grade, the strengths their evidence shows, the gaps that remain, a short methodology review (how they sequenced the work, verified claims and documented), concrete next steps, and up to three recommended next missions chosen from the catalogue ids provided.`;

// ── Context rendering ──────────────────────────────────────────────────────

const CAPTURE_LIMIT_CHAT = 12_000;
const CAPTURE_LIMIT_REVIEW = 60_000;

export function clipOutput(output: string, limit: number) {
  if (output.length <= limit) return { text: output, omitted: 0 };
  const head = Math.floor(limit * 0.7);
  const tail = limit - head;
  const omitted = output.length - limit;
  return {
    text: `${output.slice(0, head)}\n[… ${omitted.toLocaleString()} characters omitted by CyberLab — ask the learner for the middle section if you need it …]\n${output.slice(-tail)}`,
    omitted,
  };
}

export function renderCapture(c: Capture, limit: number) {
  const clipped = clipOutput(c.output, limit);
  const meta = [
    `id=${c.id}`,
    `source=${c.source}`,
    c.exitCode !== null ? `exit=${c.exitCode}` : null,
    `scope=${c.scope.status}`,
    c.host ? `host=${c.host}` : null,
    `at=${c.createdAt}`,
  ]
    .filter(Boolean)
    .join(" ");
  const cmd = c.command ? `$ ${c.command}\n` : c.label ? `# ${c.label}\n` : "";
  const warn = c.outputWarnings.length ? `\n(Out-of-scope addresses mentioned in output: ${c.outputWarnings.join(", ")})` : "";
  return `<capture ${meta}>\n${cmd}${clipped.text}\n</capture>${warn}`;
}

export const captureLimits = { chat: CAPTURE_LIMIT_CHAT, review: CAPTURE_LIMIT_REVIEW };

function renderProfile(data: AppData) {
  const p = data.profile;
  const skills = SKILLS.map((s) => `- ${s.label}: ${data.skills[s.id]}/100 (${levelFor(data.skills[s.id]).label})`).join("\n");
  return `<learner>
Handle: ${p.handle}
Experience: ${p.experience}
Comfortable with: ${p.comfortableWith}
Goals: ${p.goals}
Preferred teaching style: ${p.style}
Skill estimates:
${skills}
</learner>`;
}

function renderScope(data: AppData) {
  const s = data.scope;
  const entries = s.entries.length ? s.entries.map((e) => `- ${e.value}${e.label ? ` (${e.label})` : ""}`).join("\n") : "- (none configured)";
  return `<authorised_scope attested="${s.attested}" loopback_allowed="${s.allowLoopback}">
${entries}
</authorised_scope>`;
}

function renderTask(t: TaskRecord) {
  return `Title: ${t.title}
Phase: ${t.phase} · Difficulty: ${t.difficulty}/5 · Source: ${t.source} · Hints revealed: ${t.hintsUsed ?? 0}
Instruction:
${t.instruction}
Why: ${t.rationale}
Deliverable: ${t.deliverable}`;
}

function renderMission(mission: Mission, state: MissionState | null) {
  const met = new Set(state?.objectivesMet ?? []);
  const objectives = mission.objectives.map((o) => `- [${met.has(o.id) ? "x" : " "}] ${o.id}: ${o.text}`).join("\n");
  const labs = mission.labs.map((id) => LABS.find((l) => l.id === id)?.name ?? id).join(", ");
  return `<mission code="${mission.code}" tier="${mission.tier}" track="${mission.track}">
Title: ${mission.title}
Labs: ${labs}
Learner's stated target: ${state?.target || "(not specified)"}
Briefing:
${mission.briefing}
Objectives:
${objectives}
Defensive angle: ${mission.defensiveAngle}
</mission>`;
}

function renderHistory(state: MissionState) {
  if (!state.tasks.length) return "<task_history>(none)</task_history>";
  const rows = state.tasks.map((t, i) => {
    const subs = state.submissions.filter((s) => s.taskId === t.id);
    const last = subs[subs.length - 1];
    const assessed = last?.assessment
      ? `understanding ${last.assessment.understanding}/4 — ${last.assessment.headline}${last.assessment.gaps.length ? `; gaps: ${last.assessment.gaps.join("; ")}` : ""}`
      : last
        ? "submitted, not assessed"
        : "not yet submitted";
    const interp = last ? `\n   Learner's analysis (excerpt): ${last.interpretation.slice(0, 700)}` : "";
    return `${i + 1}. [${t.status}] ${t.title} (${t.phase}, d${t.difficulty}, ${t.source}) — ${assessed}${interp}`;
  });
  return `<task_history>\n${rows.join("\n")}\n</task_history>`;
}

function renderAuthoredPath(mission: Mission, state: MissionState) {
  const usedIds = new Set(state.tasks.map((t) => t.id));
  const remaining = mission.seedTasks.filter((t) => !usedIds.has(t.id));
  if (!remaining.length) return "<authored_path>(all authored steps used — extend the investigation as appropriate)</authored_path>";
  return `<authored_path>\n${remaining
    .map((t) => `- ${t.title} [${t.phase}, d${t.difficulty}, objectives ${t.objectiveIds.join(",") || "-"}]: ${t.instruction.replace(/\s+/g, " ").slice(0, 400)}`)
    .join("\n")}\n</authored_path>`;
}

export function missionContext(data: AppData, mission: Mission, state: MissionState | null, opts: { captures?: Capture[] } = {}) {
  const parts = [renderProfile(data), renderScope(data), renderMission(mission, state)];
  if (state) {
    parts.push(renderHistory(state));
    const current = state.tasks.find((t) => t.id === state.currentTaskId);
    parts.push(current ? `<current_task>\n${renderTask(current)}\n</current_task>` : "<current_task>(none)</current_task>");
  }
  if (opts.captures?.length) {
    parts.push(`<recent_terminal_captures>\n${opts.captures.map((c) => renderCapture(c, CAPTURE_LIMIT_CHAT)).join("\n")}\n</recent_terminal_captures>`);
  }
  return parts.join("\n\n");
}

export function globalContext(data: AppData) {
  const missions = Object.values(data.missions)
    .map((s) => {
      const m = MISSIONS.find((x) => x.id === s.missionId);
      return m ? `- ${m.code} ${m.title}: ${s.status}, ${s.tasks.filter((t) => t.status === "done").length} tasks done, ${s.findings.length} findings` : null;
    })
    .filter(Boolean)
    .join("\n");
  const catalogue = MISSIONS.map((m) => `- ${m.code} (${m.id}) T${m.tier} ${m.title}`).join("\n");
  return [
    renderProfile(data),
    renderScope(data),
    `<investigations>\n${missions || "(none started)"}\n</investigations>`,
    `<mission_catalogue>\n${catalogue}\n</mission_catalogue>`,
  ].join("\n\n");
}

export function reviewPrompt(data: AppData, mission: Mission, state: MissionState, task: TaskRecord, interpretation: string, captures: Capture[]) {
  const rendered = captures.length
    ? captures.map((c) => renderCapture(c, CAPTURE_LIMIT_REVIEW)).join("\n")
    : "(no terminal captures attached)";
  return `${missionContext(data, mission, state)}

${renderAuthoredPath(mission, state)}

<submission task="${task.id}">
<evidence>
${rendered}
</evidence>
<learner_analysis>
${interpretation}
</learner_analysis>
</submission>

Review this submission for the current task and choose the next task. Objective ids available: ${mission.objectives.map((o) => o.id).join(", ")}.`;
}

export function debriefPrompt(data: AppData, mission: Mission, state: MissionState) {
  const findings = state.findings.length
    ? state.findings.map((f) => `- [${f.severity}] ${f.title} — ${f.asset} (${f.status})`).join("\n")
    : "(no findings recorded)";
  const catalogue = MISSIONS.filter((m) => m.id !== mission.id)
    .map((m) => `- ${m.id}: ${m.code} T${m.tier} ${m.title}`)
    .join("\n");
  return `${missionContext(data, mission, state)}

<findings>
${findings}
</findings>

<catalogue>
${catalogue}
</catalogue>

Write the mission debrief.`;
}
