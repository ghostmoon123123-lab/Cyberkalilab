// Shared domain types for the CyberLab server and web client.

export type SkillId =
  | "recon"
  | "enumeration"
  | "network"
  | "web"
  | "vuln"
  | "exploitation"
  | "defense"
  | "interpretation"
  | "hypothesis"
  | "methodology"
  | "reporting";

export type TrackId =
  | "recon"
  | "enumeration"
  | "network"
  | "web"
  | "vuln"
  | "exploitation"
  | "defense"
  | "capstone";

export type Phase =
  | "planning"
  | "recon"
  | "enumeration"
  | "analysis"
  | "exploitation"
  | "post-access"
  | "defense"
  | "reporting";

export interface SkillDef {
  id: SkillId;
  label: string;
  kind: "domain" | "core";
  description: string;
}

export interface TrackDef {
  id: TrackId;
  label: string;
  code: string;
  description: string;
}

export interface LabTarget {
  id: string;
  name: string;
  kind: string;
  description: string;
  setup: string; // markdown
  exampleScope: string;
}

export interface Objective {
  id: string;
  text: string;
}

export interface TaskSpec {
  id: string;
  title: string;
  /** What to do — markdown. Written to make the learner think, not to paste. */
  instruction: string;
  /** Why this step matters in a real investigation. */
  rationale: string;
  /** What evidence and reasoning to bring back. */
  deliverable: string;
  hints: string[];
  phase: Phase;
  difficulty: 1 | 2 | 3 | 4 | 5;
  source: "authored" | "instructor";
  objectiveIds: string[];
}

export interface Mission {
  id: string;
  code: string;
  title: string;
  track: TrackId;
  tier: 1 | 2 | 3;
  summary: string;
  briefing: string; // markdown
  labs: string[]; // LabTarget ids
  estMinutes: number;
  objectives: Objective[];
  skills: SkillId[];
  prerequisites: string[];
  seedTasks: TaskSpec[];
  defensiveAngle: string;
}

export interface Drill {
  id: string;
  skill: SkillId;
  title: string;
  context: string;
  command: string;
  output: string;
  question: string;
  rubric: string[];
  modelAnswer: string; // markdown, revealed after attempt
}

export type ScopeStatus = "in-scope" | "out-of-scope" | "no-target" | "unchecked";

export interface ScopeVerdict {
  status: ScopeStatus;
  targets: string[];
  outOfScope: string[];
  reasons: string[];
}

export interface Capture {
  id: string;
  missionId: string | null;
  source: "bridge" | "paste" | "file";
  command: string | null;
  label: string | null;
  output: string;
  exitCode: number | null;
  cwd: string | null;
  host: string | null;
  durationMs: number | null;
  createdAt: string;
  scope: ScopeVerdict;
  /** Addresses mentioned in the output that fall outside scope (informational). */
  outputWarnings: string[];
}

export type Understanding = 0 | 1 | 2 | 3 | 4;

export interface SkillUpdate {
  skill: SkillId;
  delta: number;
  reason: string;
}

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface FindingDraft {
  title: string;
  severity: Severity;
  asset: string;
  description: string;
  evidence: string;
  remediation: string;
}

export interface Finding extends FindingDraft {
  id: string;
  missionId: string;
  impact: string;
  status: "draft" | "confirmed";
  createdAt: string;
  updatedAt: string;
}

export interface Assessment {
  understanding: Understanding;
  headline: string;
  feedback: string; // markdown
  strengths: string[];
  gaps: string[];
  skillUpdates: SkillUpdate[];
  objectivesMet: string[];
  adaptation: string;
  suggestedFindings: FindingDraft[];
  missionComplete: boolean;
  source: "instructor" | "offline";
  model: string | null;
}

export interface Submission {
  id: string;
  taskId: string;
  interpretation: string;
  captureIds: string[];
  createdAt: string;
  assessment: Assessment | null;
}

export interface TaskRecord extends TaskSpec {
  status: "active" | "done";
  createdAt: string;
  submissionIds: string[];
  hintsUsed: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  refused?: boolean;
  captureId?: string | null;
  model?: string | null;
}

export interface Debrief {
  grade: "Independent" | "Proficient" | "Developing" | "Foundational";
  summary: string;
  strengths: string[];
  gaps: string[];
  methodologyReview: string;
  nextSteps: string[];
  recommendedMissions: string[];
  source: "instructor" | "offline";
  createdAt: string;
}

export interface MissionState {
  missionId: string;
  status: "active" | "completed";
  startedAt: string;
  completedAt: string | null;
  target: string;
  tasks: TaskRecord[];
  currentTaskId: string | null;
  submissions: Submission[];
  objectivesMet: string[];
  chat: ChatMessage[];
  findings: Finding[];
  debrief: Debrief | null;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  missionId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScopeEntry {
  id: string;
  value: string;
  label: string;
  addedAt: string;
}

export interface ScopeConfig {
  entries: ScopeEntry[];
  attested: boolean;
  attestedAt: string | null;
  attestation: string;
  allowLoopback: boolean;
}

export interface Profile {
  handle: string;
  experience: string;
  comfortableWith: string;
  goals: string;
  style: string;
}

export interface DrillAttempt {
  id: string;
  drillId: string;
  answer: string;
  createdAt: string;
  score: number | null;
  verdict: string;
  feedback: string;
  skillUpdates: SkillUpdate[];
  source: "instructor" | "offline";
}

export interface ActivityEvent {
  id: string;
  type:
    | "mission_started"
    | "task_submitted"
    | "mission_completed"
    | "drill"
    | "note"
    | "finding"
    | "capture";
  at: string;
  missionId: string | null;
  detail: string;
}

export interface BridgeState {
  token: string;
  lastSeen: string | null;
  lastHost: string | null;
  lastClientVersion: string | null;
}

export interface AppData {
  version: 1;
  createdAt: string;
  profile: Profile;
  skills: Record<SkillId, number>;
  scope: ScopeConfig;
  bridge: BridgeState;
  missions: Record<string, MissionState>;
  activeMissionId: string | null;
  captures: Capture[];
  notes: Note[];
  drills: DrillAttempt[];
  activity: ActivityEvent[];
  globalChat: ChatMessage[];
}

// ---- API payloads -------------------------------------------------------

export interface InstructorStatus {
  online: boolean;
  model: string;
  detail: string;
}

export interface MissionSummary {
  mission: Mission;
  state: MissionState | null;
  prerequisitesMet: boolean;
  missingPrerequisites: string[];
}

export interface Recommendation {
  missionId: string;
  reason: string;
  score: number;
}

export interface DailyDirective {
  id: string;
  kind: "mission" | "drill" | "document";
  title: string;
  detail: string;
  done: boolean;
  missionId?: string;
  drillId?: string;
}

export interface DashboardPayload {
  profile: Profile;
  skills: Record<SkillId, number>;
  directives: DailyDirective[];
  streak: number;
  weekActivity: { date: string; count: number }[];
  activeMission: MissionSummary | null;
  recommendations: Recommendation[];
  recentNotes: Note[];
  completed: {
    missionId: string;
    title: string;
    code: string;
    completedAt: string;
    findings: number;
    grade: string | null;
  }[];
  phaseCoverage: { phase: Phase; tasks: number }[];
  totals: { tasks: number; missions: number; findings: number; drills: number; captures: number };
  scopeReady: boolean;
  bridgeLastSeen: string | null;
}
