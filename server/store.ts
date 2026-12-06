import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { ActivityEvent, AppData, Profile, ScopeConfig } from "../shared/types";
import { INITIAL_SKILLS, SKILL_IDS } from "../shared/catalog";

export const DATA_FILE = path.resolve(process.env.CYBERLAB_DATA ?? "data/cyberlab.json");

export const id = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
export const now = () => new Date().toISOString();
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

export const DEFAULT_PROFILE: Profile = {
  handle: "operator",
  experience:
    "Uses Kali Linux regularly. Comfortable with Nmap and network scanning: host discovery, port and version scans, reading basic results.",
  comfortableWith: "Kali Linux, Nmap, basic networking, Linux command line",
  goals:
    "Connect tools and techniques into complete penetration-testing investigations, and become able to independently approach, investigate and assess unfamiliar systems in authorised environments.",
  style:
    "Don't treat me as a beginner. Teach the why, not just the command. Make me form a hypothesis first. Be direct about mistakes.",
};

export const DEFAULT_SCOPE: ScopeConfig = {
  entries: [],
  attested: false,
  attestedAt: null,
  attestation:
    "I own these systems or hold explicit written authorisation to test them, and they are isolated lab systems.",
  allowLoopback: true,
};

function freshData(): AppData {
  return {
    version: 1,
    createdAt: now(),
    profile: { ...DEFAULT_PROFILE },
    skills: { ...INITIAL_SKILLS },
    scope: structuredClone(DEFAULT_SCOPE),
    bridge: { token: crypto.randomBytes(24).toString("base64url"), lastSeen: null, lastHost: null, lastClientVersion: null },
    missions: {},
    activeMissionId: null,
    captures: [],
    notes: [],
    drills: [],
    activity: [],
    globalChat: [],
  };
}

function migrate(raw: Partial<AppData>): AppData {
  const base = freshData();
  const data = { ...base, ...raw } as AppData;
  data.profile = { ...base.profile, ...(raw.profile ?? {}) };
  data.scope = { ...base.scope, ...(raw.scope ?? {}) };
  data.bridge = { ...base.bridge, ...(raw.bridge ?? {}) };
  data.skills = { ...base.skills, ...(raw.skills ?? {}) };
  for (const s of SKILL_IDS) if (typeof data.skills[s] !== "number") data.skills[s] = base.skills[s];
  return data;
}

function load(): AppData {
  try {
    const text = fs.readFileSync(DATA_FILE, "utf8");
    return migrate(JSON.parse(text));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(DATA_FILE, backup);
        console.error(`[store] Could not parse ${DATA_FILE}; a copy was kept at ${backup}`);
      } catch {
        /* ignore */
      }
    }
    return freshData();
  }
}

export const db: AppData = load();

let timer: NodeJS.Timeout | null = null;

function writeNow() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, DATA_FILE);
}

/** Persist soon (debounced). */
export function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    writeNow();
  }, 150);
}

export function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  writeNow();
}

const LIMITS = { captures: 600, activity: 2000, globalChat: 200 };

export function logActivity(type: ActivityEvent["type"], detail: string, missionId: string | null = null) {
  db.activity.push({ id: id("act"), type, at: now(), missionId, detail });
  if (db.activity.length > LIMITS.activity) db.activity.splice(0, db.activity.length - LIMITS.activity);
  save();
}

export function trimCollections() {
  if (db.captures.length > LIMITS.captures) db.captures.splice(0, db.captures.length - LIMITS.captures);
  if (db.globalChat.length > LIMITS.globalChat) db.globalChat.splice(0, db.globalChat.length - LIMITS.globalChat);
}

export function rotateBridgeToken() {
  db.bridge.token = crypto.randomBytes(24).toString("base64url");
  save();
  return db.bridge.token;
}

if (!fs.existsSync(DATA_FILE)) writeNow();
