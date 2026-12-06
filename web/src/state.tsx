import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Drill, InstructorStatus, LabTarget, Mission, Phase, Profile, ScopeConfig, SkillDef, TrackDef } from "../../shared/types";
import { api } from "./api";

export type PublicDrill = Omit<Drill, "modelAnswer" | "rubric"> & Partial<Pick<Drill, "modelAnswer" | "rubric">>;

export interface Bootstrap {
  catalog: {
    missions: Mission[];
    skills: SkillDef[];
    tracks: TrackDef[];
    labs: LabTarget[];
    phases: { id: Phase; label: string }[];
    drills: PublicDrill[];
  };
  profile: Profile;
  scope: ScopeConfig;
  instructor: InstructorStatus;
  bridge: { lastSeen: string | null; lastHost: string | null };
  activeMissionId: string | null;
}

// ── Routing (hash based) ───────────────────────────────────────────────────

export type Route =
  | { name: "dashboard" }
  | { name: "missions" }
  | { name: "mission"; id: string }
  | { name: "investigations" }
  | { name: "notes"; id?: string }
  | { name: "instructor" }
  | { name: "drill"; id?: string }
  | { name: "bridge" }
  | { name: "scope" }
  | { name: "profile" };

function parseHash(): Route {
  const [, name = "dashboard", id] = window.location.hash.replace(/^#/, "").split("/");
  switch (name) {
    case "missions":
    case "investigations":
    case "instructor":
    case "bridge":
    case "scope":
    case "profile":
      return { name };
    case "mission":
      return id ? { name: "mission", id } : { name: "missions" };
    case "notes":
      return { name: "notes", id };
    case "drill":
      return { name: "drill", id };
    default:
      return { name: "dashboard" };
  }
}

export function href(r: Route) {
  if (r.name === "mission") return `#/mission/${r.id}`;
  if ((r.name === "notes" || r.name === "drill") && r.id) return `#/${r.name}/${r.id}`;
  return `#/${r.name}`;
}

// ── Context ────────────────────────────────────────────────────────────────

interface Toast {
  id: number;
  text: string;
  kind: "info" | "error";
}

interface AppCtx {
  boot: Bootstrap;
  route: Route;
  go: (r: Route) => void;
  /** Increments whenever the server reports a change. */
  tick: number;
  reviewing: Record<string, boolean>;
  refreshBoot: () => Promise<void>;
  toast: (text: string, kind?: Toast["kind"]) => void;
  mission: (id: string) => Mission | undefined;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

export function AppProvider({ children }: { children: (ready: boolean) => ReactNode }) {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [route, setRoute] = useState<Route>(parseHash);
  const [tick, setTick] = useState(0);
  const [reviewing, setReviewing] = useState<Record<string, boolean>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const refreshBoot = useCallback(async () => {
    setBoot(await api.get<Bootstrap>("/bootstrap"));
  }, []);

  useEffect(() => {
    refreshBoot().catch(() => setTimeout(refreshBoot, 1500));
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [refreshBoot]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    let pending: number | null = null;
    const bump = () => {
      if (pending) return;
      pending = window.setTimeout(() => {
        pending = null;
        setTick((t) => t + 1);
      }, 120);
    };
    for (const ev of ["capture.created", "mission.updated", "chat.updated", "state.changed"]) es.addEventListener(ev, bump);
    es.addEventListener("bridge.seen", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setBoot((b) => (b ? { ...b, bridge: { lastSeen: d.at, lastHost: d.host } } : b));
    });
    es.addEventListener("state.changed", () => refreshBoot());
    es.addEventListener("review.started", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setReviewing((r) => ({ ...r, [d.missionId]: true }));
    });
    es.addEventListener("review.finished", (e) => {
      const d = JSON.parse((e as MessageEvent).data);
      setReviewing((r) => ({ ...r, [d.missionId]: false }));
    });
    return () => es.close();
  }, [refreshBoot]);

  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);

  const go = useCallback((r: Route) => {
    window.location.hash = href(r);
  }, []);

  const value = useMemo<AppCtx | null>(
    () =>
      boot
        ? {
            boot,
            route,
            go,
            tick,
            reviewing,
            refreshBoot,
            toast,
            mission: (id: string) => boot.catalog.missions.find((m) => m.id === id),
          }
        : null,
    [boot, route, go, tick, reviewing, refreshBoot, toast],
  );

  return (
    <Ctx.Provider value={value}>
      {children(Boolean(value))}
      <div className="toast-wrap">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Fetches JSON and refetches when the server reports changes. Keeps stale data while reloading. */
export function useApi<T>(path: string | null, extraDeps: unknown[] = []) {
  const { tick } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api
      .get<T>(path)
      .then((d) => {
        if (live) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, version, ...extraDeps]);
  return { data, error, reload: () => setVersion((v) => v + 1), setData };
}

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
